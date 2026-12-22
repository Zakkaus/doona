import {expect, it} from 'vitest';
import type {ConfigSource, DnsRoutingRule, RoutingRule} from '../api/model';
import {
  addRule,
  dnsListEnd,
  dnsPipelineAnchor,
  dnsPipelineEnd,
  dnsPipelineNames,
  dnsRuleAnchor,
  dnsUpstreamNames,
  removeRule,
  replaceRule,
  addFallback,
  pausable,
  pausedRules,
  pauseRule,
  replaceRuleTarget,
  resumeRule,
  ruleAnchor,
  sourceFor,
  withPaused,
  type DnsPipelineRule
} from './ruleText';
import {scanConfig} from './text';

const rule: RoutingRule = {
  rule_id: 'r1',
  index: 0,
  kind: 'rule',
  expression: 'l4proto(<redacted>)',
  outbound: 'mix',
  must: false,
  source: {file: '<redacted>', source_id: 'source', line: 2, column: 3},
  upload_bytes: '0',
  download_bytes: '0'
};
const text = 'routing {\n  l4proto(tcp, udp) -> mix # keep\n  fallback: direct\n}\n';
const source = {id: 'source', content: text} as ConfigSource;

it('anchors redacted display rules and fallbacks by kind, source identity and location', () => {
  const anchor = ruleAnchor(source, rule)!;
  expect(removeRule(text, anchor)).toBe('routing {\n  fallback: direct\n}\n');
  const fallback = ruleAnchor(source, {...rule, kind: 'fallback', expression: 'fallback: direct', outbound: 'direct', source: {...rule.source!, line: 3}})!;
  expect(addRule(text, fallback, 'dip(2001:db8::1)', 'direct', false)).toBe(
    'routing {\n  l4proto(tcp, udp) -> mix # keep\n  dip(2001:db8::1) -> direct\n  fallback: direct\n}\n'
  );
});

it('refuses changed source anchors, unavailable identities and non-routing locations', () => {
  const anchor = ruleAnchor(source, rule)!;
  const changed = text.replace('mix', 'block');
  expect(addRule(changed, anchor, 'dip(a)', 'direct', true)).toBeNull();
  expect(removeRule(changed, anchor)).toBeNull();
  expect(ruleAnchor({...source, id: 'other'}, rule)).toBeNull();
  expect(ruleAnchor({...source, content: text.replace('routing {', 'dns {')}, rule)).toBeNull();
  expect(ruleAnchor({...source, content: 'l4proto(tcp, udp) -> mix\n'}, {...rule, source: {...rule.source!, line: 1}})).toBeNull();
  expect(ruleAnchor(source, {...rule, source: {...rule.source!, line: 4}})).toBeNull();
  expect(ruleAnchor(source, {...rule, kind: 'fallback', expression: 'fallback: direct'})).toBeNull();
  expect(ruleAnchor(source, {...rule, source: {...rule.source!, line: 3}})).toBeNull();
});

it('anchors a rule whose display expression ends with its outbound', () => {
  const shown = {...rule, expression: 'l4proto(tcp, udp) -> mix'};
  expect(ruleAnchor(source, shown)).toEqual(ruleAnchor(source, {...shown, expression: 'l4proto(tcp, udp)'}));
  expect(ruleAnchor(source, shown)).not.toBeNull();
  expect(ruleAnchor(source, {...shown, expression: 'l4proto(tcp) -> mix'})).toBeNull();
  expect(ruleAnchor(source, {...shown, expression: 'l4proto(tcp, udp) -> mix(must)'})).toBeNull();
});

it('replaces only the target of a rule, keeping its condition, continuation lines and comment', () => {
  expect(replaceRuleTarget(text, ruleAnchor(source, rule)!, 'proxy', true)).toBe(text.replace('-> mix #', '-> proxy(must) #'));
  const fallback = ruleAnchor(source, {...rule, kind: 'fallback', expression: 'fallback: direct', outbound: 'direct', source: {...rule.source!, line: 3}})!;
  expect(replaceRuleTarget(text, fallback, 'block', false)).toBe(text.replace('fallback: direct', 'fallback: block'));
  const multi = 'routing {\n  domain(suffix: a.com,\n    suffix: b.com) ->proxy(must)\n}\n';
  const anchor = ruleAnchor({id: 'source', content: multi} as ConfigSource, {...rule, outbound: 'proxy', must: true})!;
  expect(replaceRuleTarget(multi, anchor, 'direct', false)).toBe(multi.replace('->proxy(must)', '-> direct'));
  expect(replaceRuleTarget(text.replace('mix', 'block'), ruleAnchor(source, rule)!, 'proxy', false)).toBeNull();
  // An insertion point, such as the end of a DNS list, has no target to replace.
  expect(replaceRuleTarget(multi, {...anchor, target: undefined}, 'direct', false)).toBeNull();
});

it('links rule sources by ID even when display names match', () => {
  const sources = [
    {id: 'a', path: 'rules.dae'},
    {id: 'b', path: '/etc/other/rules.dae'}
  ] as ConfigSource[];
  const source = {file: 'rules.dae', source_id: 'a', line: 1, column: null};
  expect(sourceFor(sources, source)?.id).toBe('a');
  expect(sourceFor(sources.slice(1), source)).toBeUndefined();
  expect(sourceFor(sources, {...source, source_id: 'b'})?.id).toBe('b');
  expect(sourceFor(sources, {...source, source_id: 'missing'})).toBeUndefined();
});

it('removes a rule continued over several lines as a whole and leaves the rest byte-identical', () => {
  const head = 'routing {\n  pname(a) -> direct\n';
  const multi = '  domain(suffix: a.com,\n    # mirror\n    suffix: b.com) -> proxy # tail\n';
  const tail = '  fallback: direct\n}\n';
  const content = head + multi + tail;
  const anchor = ruleAnchor({id: 'source', content} as ConfigSource, {...rule, outbound: 'proxy', source: {...rule.source!, line: 3}})!;
  expect(removeRule(content, anchor)).toBe(head + tail);
  expect(addRule(content, anchor, 'dip(a)', 'direct', false)).toBe(head + '  dip(a) -> direct\n' + multi + tail);
});

it('refuses a line that no longer holds the listed rule', () => {
  const content = 'routing {\n  pname(a) -> direct\n  fallback: direct\n}\n';
  const listed: RoutingRule = {...rule, expression: 'pname(b)', outbound: 'direct', source: {...rule.source!, line: 2}};
  expect(ruleAnchor({id: 'source', content} as ConfigSource, listed)).toBeNull();
  expect(ruleAnchor({id: 'source', content} as ConfigSource, {...listed, expression: 'pname(a)', outbound: 'block'})).toBeNull();
});

const dnsText = `dns {
  upstream {
    googledns: 'tcp+udp://8.8.8.8:53'
    alidns: 'udp://223.5.5.5:53'
  }
  routing {
    request {
      qname(geosite: cn) -> alidns
      fallback: googledns
    }
    response {
      ip(geoip: private) -> reject
      default: accept
    }
  }
}
routing {
  qname(geosite: cn) -> alidns
  fallback: direct
}
`;
const dnsSource = {id: 'dns', content: dnsText} as ConfigSource;
const dnsRule = (
  line: number,
  expression: string,
  action: DnsRoutingRule['action'],
  upstream: string | null,
  kind: 'rule' | 'fallback' = 'rule'
): DnsRoutingRule => ({
  rule_id: `r${line}`,
  index: 0,
  expression,
  action,
  upstream,
  kind,
  source: {file: 'config.dae', source_id: 'dns', line, column: 7}
});

it('anchors DNS rules inside their own list and inserts before them', () => {
  // honk resolves upstream names without regard to case, so the list may spell one differently.
  const request = dnsRule(8, 'qname(geosite: cn) -> alidns', 'upstream', 'AliDNS');
  const anchor = dnsRuleAnchor(dnsSource, request, 'request')!;
  expect(addRule(dnsText, anchor, 'qtype(HTTPS)', 'reject', false)).toContain(
    '    request {\n      qtype(HTTPS) -> reject\n      qname(geosite: cn) -> alidns\n'
  );
  expect(removeRule(dnsText, anchor)).not.toContain('      qname(geosite: cn) -> alidns');
  expect(dnsRuleAnchor(dnsSource, request, 'response')).toBeNull();
  expect(dnsRuleAnchor(dnsSource, dnsRule(9, 'fallback: googledns', 'upstream', 'googledns', 'fallback'), 'request')).not.toBeNull();
  expect(dnsRuleAnchor(dnsSource, dnsRule(13, 'default: accept', 'accept', null, 'fallback'), 'response')).not.toBeNull();
  expect(dnsRuleAnchor(dnsSource, dnsRule(12, 'ip(geoip: private) -> reject', 'reject', null), 'response')).not.toBeNull();
});

it('refuses a DNS anchor whose line no longer holds the listed rule', () => {
  expect(dnsRuleAnchor(dnsSource, dnsRule(8, 'qname(geosite: cn) -> alidns', 'upstream', 'googledns'), 'request')).toBeNull();
  expect(dnsRuleAnchor(dnsSource, dnsRule(8, 'qname(geosite: us) -> alidns', 'upstream', 'alidns'), 'request')).toBeNull();
  expect(dnsRuleAnchor(dnsSource, dnsRule(12, 'ip(geoip: private) -> reject', 'accept', null), 'response')).toBeNull();
  // The traffic routing block is not a DNS list, even when a line there reads the same.
  expect(dnsRuleAnchor(dnsSource, dnsRule(18, 'qname(geosite: cn) -> alidns', 'upstream', 'alidns'), 'request')).toBeNull();
  // Several statements on one line cannot be spliced one at a time.
  const inline = {...dnsSource, content: 'dns {\n  routing {\n    request { qname(geosite: cn) -> alidns; fallback: googledns }\n  }\n}\n'};
  expect(dnsRuleAnchor(inline, dnsRule(3, 'qname(geosite: cn) -> alidns', 'upstream', 'alidns'), 'request')).toBeNull();
});

it('reads the upstream names a dns section defines', () => {
  expect(dnsUpstreamNames(dnsText)).toEqual(['googledns', 'alidns']);
  expect(dnsUpstreamNames('routing {\n  fallback: direct\n}\n')).toEqual([]);
});

it("keeps an upstream key's quotes, as honk does, and anchors a rule by the name the list returns", () => {
  const text = "dns {\n  upstream {\n    'my dns': 'udp://1.1.1.1:53'\n  }\n  routing {\n    request {\n      qtype(A) -> 'my dns'\n    }\n  }\n}\n";
  const source = {id: 'dns', content: text} as ConfigSource;
  expect(dnsUpstreamNames(text)).toEqual(["'my dns'"]);
  expect(dnsUpstreamNames("dns {\n  upstream {\n    \"my dns\": 'udp://1.1.1.1:53'\n    alidns: 'udp://223.5.5.5:53'\n  }\n}\n")).toEqual([
    '"my dns"',
    'alidns'
  ]);
  // GET /dns/rules gives the upstream with its quotes; the expression may or may not end with the target.
  for (const expression of ["qtype(A) -> 'my dns'", 'qtype(A)']) {
    expect(dnsRuleAnchor(source, dnsRule(7, expression, 'upstream', "'my dns'"), 'request')).not.toBeNull();
  }
  // honk would not resolve these to the key the line names.
  expect(dnsRuleAnchor(source, dnsRule(7, "qtype(A) -> 'my dns'", 'upstream', 'my dns'), 'request')).toBeNull();
  expect(dnsRuleAnchor(source, dnsRule(7, "qtype(A) -> 'my dns'", 'upstream', '"my dns"'), 'request')).toBeNull();
  expect(dnsRuleAnchor(source, dnsRule(7, "qtype(AAAA) -> 'my dns'", 'upstream', "'my dns'"), 'request')).toBeNull();
});

it('appends to a DNS list that writes no fallback, before the line closing its block', () => {
  const text =
    'dns {\n  routing {\n    request {\n    }\n    response {\n      ip(geoip: private) -> reject # private\n    }\n  }\n}\nrouting {\n  fallback: direct\n}\n';
  const source = {id: 'dns', content: text, writable: true} as ConfigSource;
  const request = dnsListEnd([source], 'request')!;
  expect(request.source).toBe(source);
  expect(addRule(text, request.anchor, 'qtype(A)', "'my dns'", false)).toContain("    request {\n      qtype(A) -> 'my dns'\n    }\n    response {");
  const response = dnsListEnd([source], 'response')!;
  expect(addRule(text, response.anchor, 'qtype(A)', 'accept', false)).toContain(
    '      ip(geoip: private) -> reject # private\n      qtype(A) -> accept\n    }\n  }\n}\n'
  );
  // An empty block indented with tabs takes one more tab.
  const tabbed = 'dns {\n\trouting {\n\t\trequest {\n\t\t}\n\t}\n}\n';
  const end = dnsListEnd([{...source, content: tabbed}], 'request')!;
  expect(addRule(tabbed, end.anchor, 'qtype(A)', 'reject', false)).toBe('dns {\n\trouting {\n\t\trequest {\n\t\t\tqtype(A) -> reject\n\t\t}\n\t}\n}\n');
  // A block closed on a line that holds more, a read-only source, or two blocks to choose between: no end.
  expect(dnsListEnd([{...source, content: 'dns {\n  routing {\n    request {}\n  }\n}\n'}], 'request')).toBeNull();
  expect(dnsListEnd([{...source, writable: false}], 'request')).toBeNull();
  expect(dnsListEnd([source, {...source, id: 'other'}], 'request')).toBeNull();
});

it('creates an absent DNS list block at the end of the dns routing block', () => {
  const text = 'dns {\n  routing {\n    request {\n      fallback: asis\n    }\n  }\n}\n';
  const source = {id: 'dns', content: text, writable: true} as ConfigSource;
  const response = dnsListEnd([source], 'response')!;
  expect(response.source).toBe(source);
  expect(addRule(text, response.anchor, 'ip(geoip: private)', 'reject', false)).toBe(
    'dns {\n  routing {\n    request {\n      fallback: asis\n    }\n    response {\n      ip(geoip: private) -> reject\n    }\n  }\n}\n'
  );
  // No fallback is written: honk gives a created list the fallback an absent one has (request: default, response: accept).
  // honk-config's parser reads both results with no diagnostics.
  const withUpstream =
    "dns {\n  upstream {\n    alidns: 'udp://223.5.5.5:53'\n  }\n  routing {\n    response {\n      upstream(alidns) -> accept\n    }\n  }\n}\n";
  const request = dnsListEnd([{...source, content: withUpstream}], 'request')!;
  expect(addRule(withUpstream, request.anchor, 'qname(suffix: cn)', 'alidns', false)).toBe(
    "dns {\n  upstream {\n    alidns: 'udp://223.5.5.5:53'\n  }\n  routing {\n    response {\n      upstream(alidns) -> accept\n    }\n    request {\n      qname(suffix: cn) -> alidns\n    }\n  }\n}\n"
  );
  // An empty routing block indented with tabs nests one tab per level.
  const tabbed = 'dns {\n\trouting {\n\t}\n}\n';
  const end = dnsListEnd([{...source, content: tabbed}], 'response')!;
  expect(addRule(tabbed, end.anchor, 'qtype(A)', 'accept', false)).toBe('dns {\n\trouting {\n\t\tresponse {\n\t\t\tqtype(A) -> accept\n\t\t}\n\t}\n}\n');
  // No routing block, one closed on a line that holds more, a read-only source, or two to choose between: no end.
  expect(dnsListEnd([{...source, content: 'dns {\n  upstream {\n  }\n}\n'}], 'response')).toBeNull();
  expect(dnsListEnd([{...source, content: 'dns {\n  routing {}\n}\n'}], 'response')).toBeNull();
  expect(dnsListEnd([{...source, writable: false}], 'response')).toBeNull();
  expect(dnsListEnd([source, {...source, id: 'other'}], 'response')).toBeNull();
});

it('edits and removes a located bare include, retaining markers and all surrounding bytes', () => {
  const content = '# header\r\n  pname(curl) -> direct # doona: custom\r\n# footer\r\n';
  const source = {id: 'source', kind: 'include', content} as ConfigSource;
  const listed = {...rule, expression: 'pname(curl)', outbound: 'direct'};
  const anchor = ruleAnchor(source, listed)!;
  expect(anchor).not.toBeNull();
  expect(replaceRule(content, anchor, '!pname(firefox) && dport(443)', 'block', true)).toBe(
    content.replace('pname(curl) -> direct', '!pname(firefox) && dport(443) -> block(must)')
  );
  expect(removeRule(content, anchor)).toBe('# header\r\n# footer\r\n');
  expect(replaceRule(content.replace('curl', 'wget'), anchor, 'pname(firefox)', 'block', false)).toBeNull();
  expect(ruleAnchor({...source, content: content.replace('curl', 'wget')}, listed)).toBeNull();
  expect(ruleAnchor({...source, kind: 'main'}, listed)).toBeNull();
  expect(ruleAnchor({...source, content: content + 'dns {}\n'}, listed)).toBeNull();
});

it('retains comments inside a replaced multiline condition and the trailing marker', () => {
  const content = 'routing {\n  pname(curl,\n    # keep this note\n    wget) -> direct # doona: custom\n  fallback: direct\n}\n';
  const source = {id: 'source', content} as ConfigSource;
  const anchor = ruleAnchor(source, {...rule, expression: 'pname(curl, wget)', outbound: 'direct'})!;
  expect(replaceRule(content, anchor, '!pname(firefox)', 'block', false)).toBe(
    'routing {\n  # keep this note\n  !pname(firefox) -> block # doona: custom\n  fallback: direct\n}\n'
  );
  const quoted = content.replace('pname(curl,\n    # keep this note\n    wget)', 'pname("a b")');
  expect(ruleAnchor({...source, content: quoted}, {...rule, expression: 'pname("ab")', outbound: 'direct'})).toBeNull();
});

it('changes DNS conditions and fallback actions without rewriting their trailers', () => {
  const content = dnsText.replace('qname(geosite: cn) -> alidns', 'qname(geosite: cn) -> alidns # doona: request');
  const source = {...dnsSource, content};
  const anchor = dnsRuleAnchor(source, dnsRule(8, 'qname(geosite: cn)', 'upstream', 'alidns'), 'request')!;
  expect(replaceRule(content, anchor, '!qtype(AAAA) && sip(192.0.2.0/24)', 'reject', false)).toBe(
    content.replace('qname(geosite: cn) -> alidns #', '!qtype(AAAA) && sip(192.0.2.0/24) -> reject #')
  );
  const fallback = dnsRuleAnchor(source, dnsRule(13, 'default: accept', 'accept', null, 'fallback'), 'response')!;
  expect(replaceRule(content, fallback, '', 'googledns', false)).toBe(content.replace('default: accept', 'default: googledns'));
  const absent = {...source, writable: true, content: content.replace('      default: accept\n', '')};
  const end = dnsListEnd([absent], 'response')!.anchor;
  expect(addFallback(absent.content, end, 'reject')).toBe(content.replace('default: accept', 'fallback: reject'));
  expect(addFallback(absent.content.replace('ip(geoip: private)', 'ip(geoip: cn)'), {...end, text: 'wrong'}, 'reject')).toBeNull();
});

it('keeps target whitespace byte-identical when only the condition changes', () => {
  const content = 'routing {\n  pname(curl) ->direct( must ) # marker\n}\n';
  const source = {id: 'source', content} as ConfigSource;
  const anchor = ruleAnchor(source, {...rule, expression: 'pname(curl)', outbound: 'direct', must: true})!;
  expect(replaceRule(content, anchor, 'pname(wget)', 'direct', true)).toBe(content.replace('pname(curl)', 'pname(wget)'));
});

it('keeps a DNS upstream spelling when the selected target is unchanged', () => {
  const content = dnsText.replace('qname(geosite: cn) -> alidns', 'qname(geosite: cn) -> AliDNS');
  const source = {...dnsSource, content};
  const anchor = dnsRuleAnchor(source, dnsRule(8, 'qname(geosite: cn)', 'upstream', 'alidns'), 'request')!;
  expect(replaceRule(content, anchor, 'qtype(AAAA)', 'alidns', false)).toBe(content.replace('qname(geosite: cn) -> AliDNS', 'qtype(AAAA) -> AliDNS'));
});

const flatText = `dns {
  upstream {
    AliDNS: 'udp://223.5.5.5:53'
    'my dns': 'udp://1.1.1.1:53'
  }
  resolver {
    local {
      upstream: alidns
      response { rcode(3) -> reject }
    }
    smart: fallback(alidns, local, accept: resp_ip(geoip: cn))
      -> forward(local, timeout: 2s)
      -> response { fallback: accept }
    last: local
  }
  routing {
    qname(geosite: cn) -> Smart -> ttl(60..300) |> prefer(ipv4) # keep
    qtype(HTTPS) -> forward(local, timeout: 2s)
    qtype(A) -> local
      # note
      |> ttl(90)
    qtype(TXT) -> local -> response {
      rcode(3) -> reject
    }
    fallback: smart
  }
}
`;
const flatSource = {id: 'dns', content: flatText, writable: true} as ConfigSource;
const flatRule = (line: number, expression: string, kind: 'rule' | 'fallback' = 'rule'): DnsPipelineRule => ({
  rule_id: `routing:${line}`,
  index: 0,
  kind,
  expression,
  target: '[]',
  source: {file: 'config.dae', source_id: 'dns', line, column: 5}
});

it('edits only the condition of a flat DNS rule and keeps its chain as written', () => {
  const chain = 'Smart -> ttl(60..300) |> prefer(ipv4)';
  const anchor = dnsPipelineAnchor(flatSource, flatRule(17, `qname(geosite: cn) -> ${chain}`))!;
  expect(replaceRule(flatText, anchor, 'qtype(AAAA)', chain, false)).toBe(flatText.replace('qname(geosite: cn) -> Smart', 'qtype(AAAA) -> Smart'));
  expect(replaceRule(flatText, anchor, 'qname(geosite: cn)', 'reject(nxdomain)', false)).toBe(flatText.replace(chain, 'reject(nxdomain)'));
  // Names differ by case only: the choice is written as it was made.
  const forward = dnsPipelineAnchor(flatSource, flatRule(18, 'qtype(HTTPS) -> forward(local, timeout: 2s)'))!;
  expect(replaceRule(flatText, forward, 'qtype(HTTPS)', 'forward(Local, timeout: 2s)', false)).toBe(
    flatText.replace('forward(local, timeout: 2s)\n    q', 'forward(Local, timeout: 2s)\n    q')
  );
  expect(removeRule(flatText, forward)).toBe(flatText.replace('    qtype(HTTPS) -> forward(local, timeout: 2s)\n', ''));
});

it('adds a flat DNS rule before a rule or the fallback, at the indent of the block', () => {
  const first = dnsPipelineAnchor(flatSource, flatRule(17, 'qname(geosite: cn) -> Smart -> ttl(60..300) |> prefer(ipv4)'))!;
  expect(addRule(flatText, first, 'qtype(MX)', 'reject', false)).toBe(flatText.replace('  routing {\n', '  routing {\n    qtype(MX) -> reject\n'));
  const fallback = dnsPipelineAnchor(flatSource, flatRule(25, 'fallback: smart', 'fallback'))!;
  expect(addRule(flatText, fallback, 'qtype(MX)', 'reject', false)).toBe(
    flatText.replace('    fallback: smart', '    qtype(MX) -> reject\n    fallback: smart')
  );
  expect(replaceRule(flatText, fallback, '', 'local', false)).toBe(flatText.replace('fallback: smart', 'fallback: local'));
});

it('refuses flat DNS rules that span lines, moved, or sit in another block', () => {
  // honk joins the lines of a chain with spaces and lists a response stage without its block.
  expect(dnsPipelineAnchor(flatSource, flatRule(19, 'qtype(A) -> local |> ttl(90)'))).toBeNull();
  expect(dnsPipelineAnchor(flatSource, flatRule(19, 'qtype(A) -> local'))).toBeNull();
  expect(dnsPipelineAnchor(flatSource, flatRule(22, 'qtype(TXT) -> local -> response'))).toBeNull();
  const opened = {...flatSource, content: flatText.replace('-> response {\n      rcode', '-> response\n    {\n      rcode')};
  expect(dnsPipelineAnchor(opened, flatRule(22, 'qtype(TXT) -> local -> response'))).toBeNull();
  expect(dnsPipelineAnchor(flatSource, flatRule(18, 'qtype(HTTPS) -> local'))).toBeNull();
  expect(dnsPipelineAnchor(flatSource, flatRule(18, 'qtype(AAAA) -> forward(local, timeout: 2s)'))).toBeNull();
  expect(dnsPipelineAnchor(flatSource, flatRule(23, 'rcode(3) -> reject'))).toBeNull();
  // Flat routing reads no `default:`, and a rule in a request block belongs to that list.
  expect(
    dnsPipelineAnchor({...flatSource, content: flatText.replace('fallback: smart', 'default: smart')}, flatRule(25, 'default: smart', 'fallback'))
  ).toBeNull();
  expect(dnsPipelineAnchor(dnsSource, flatRule(8, 'qname(geosite: cn) -> alidns'))).toBeNull();
});

it('appends to a flat DNS list after its last rule', () => {
  const list = (body: string) => `dns {\n  routing {\n${body}  }\n}\n`;
  const end = (body: string, line: number, expression: string, writable = true) => {
    const source = {...flatSource, content: list(body), writable};
    const found = dnsPipelineEnd([source], [flatRule(line, expression)]);
    return found && addRule(source.content, found.anchor, 'qtype(MX)', 'reject', false);
  };
  const body = '    qtype(A) -> local\n\n    # note\n';
  expect(end(body, 3, 'qtype(A) -> local')).toBe(list(body + '    qtype(MX) -> reject\n'));
  expect(end(body, 3, 'qtype(A) -> local', false)).toBeNull();
  expect(dnsPipelineEnd([flatSource], [])).toBeNull();
  // A rule honk did not list as the last one follows.
  expect(end(body + '    qtype(AAAA) -> local\n', 3, 'qtype(A) -> local')).toBeNull();
  // honk reads these unquoted braces and quotes as text, the scan does not.
  const nested = (regex: string) => `    qtype(A) -> local -> response {\n      cname(regex: ${regex}) -> reject\n    }\n`;
  expect(end(nested(String.raw`^a\}$`), 3, 'qtype(A) -> local -> response')).toBeNull();
  expect(end(`    qname(regex: ^a'b$) -> reject\n${nested("^c'd$")}`, 4, 'qtype(A) -> local -> response')).toBeNull();
  const open = String.raw`    qname(regex: ^a\{$) -> reject` + '\n';
  expect(end(open, 3, String.raw`qname(regex: ^a\{$) -> reject`)).toBe(list(open + '    qtype(MX) -> reject\n'));
});

it('names the upstreams and resolvers a flat DNS rule can target', () => {
  expect(dnsPipelineNames(flatText)).toEqual(['AliDNS', 'local', 'smart', 'last']);
});

it('opens no request or response block in a flat DNS routing block', () => {
  for (const body of [
    '    # note\n    qtype(A) -> local\n',
    '    fallback: local\n',
    '    qtype(A) -> local -> response {\n      rcode(3) -> reject\n    }\n'
  ]) {
    const source = {...flatSource, content: `dns {\n  routing {\n${body}  }\n}\n`};
    expect([dnsListEnd([source], 'request'), dnsListEnd([source], 'response')]).toEqual([null, null]);
  }
});

it('finds paused rules only by their marker, directly inside a top-level routing block', () => {
  const content = [
    '# doona:paused dip(a) -> direct',
    'routing {',
    '  # pname(plain) -> direct',
    '  # doona:paused fallback: block',
    '  # doona:paused # reminder',
    '  # doona:paused pname(x)',
    '  # doona:paused -> direct',
    '  # doona:paused pname(curl) -> direct } routing { fallback: block',
    '  # doona:paused pname(curl) && dport(443) -> mix(must) # keep',
    '  pname(wget) -> direct # doona:paused pname(x) -> direct',
    '  fallback: direct',
    '}',
    'dns { routing {',
    '  # doona:paused qname(a) -> direct',
    '} }'
  ].join('\n');
  expect(pausedRules([{...source, path: 'config.dae', content}])).toEqual([
    {
      rule_id: 'paused:source:9:pname(curl) && dport(443) -> mix(must) # keep',
      kind: 'rule',
      expression: 'pname(curl) && dport(443)',
      outbound: 'mix',
      must: true,
      source: {file: 'config.dae', source_id: 'source', line: 9, column: null},
      anchor: expect.objectContaining({indent: '  '})
    }
  ]);
});

it.each(['\n', '\r\n'])('pauses a rule in the form the Android app writes and resumes it to the original text (%j)', newline => {
  const original = ['routing {', "\tl4proto(tcp, udp)  ->  mix # keep '#' ", '\tfallback: direct', '}', ''].join(newline);
  const at = {...source, content: original};
  const anchor = ruleAnchor(at, rule)!;
  expect(pausable(anchor, scanConfig(original))).toBe(true);
  const paused = pauseRule(original, anchor)!;
  expect(paused.split(newline)[1]).toBe("\t# doona:paused l4proto(tcp, udp)  ->  mix # keep '#' ");
  expect(pauseRule(paused, anchor)).toBeNull();
  const [held] = pausedRules([{...at, content: paused}]);
  expect(resumeRule(paused, held.anchor)).toBe(original);
  expect(resumeRule(original, held.anchor)).toBeNull();
  expect(removeRule(paused, held.anchor)).toBe(removeRule(original, anchor));
});

it.each([
  ['direct(mark: 0x100)', false],
  ['direct(mark: 0x100, must)', true]
])('locates a rule to %s by its outbound only for pausing', (target, must) => {
  const content = `routing {\n  pname(curl) -> ${target} # keep\n}\n`;
  const listed = {...rule, expression: `pname(curl) -> ${target}`, outbound: 'direct', must};
  expect([ruleAnchor({...source, content}, listed), ruleAnchor({...source, content}, listed, undefined, true)?.from]).toEqual([null, 10]);
});

it('gives a paused rule that moves up a line another id than the one removed above it', () => {
  const ids = (...lines: string[]) => pausedRules([{...source, content: ['routing {', ...lines, '}'].join('\n')}]).map(held => held.rule_id);
  const [first, second] = ['# doona:paused dip(a) -> direct', '# doona:paused dip(b) -> direct'];
  expect(ids(second)[0]).not.toBe(ids(first, second)[0]);
});

it('does not pause a rule over several lines or in a bare include', () => {
  const fits = (content: string, line: number, kind: ConfigSource['kind'] = 'main') => {
    const anchor = ruleAnchor({...source, kind, content}, {...rule, source: {...rule.source!, line}})!;
    return pausable(anchor, scanConfig(content));
  };
  expect(fits('routing {\n  l4proto(tcp,\n    udp) -> mix\n}\n', 2)).toBe(false);
  expect(fits('l4proto(tcp) -> mix\n', 1, 'include')).toBe(false);
});

it('places paused rules before the next rule of their file, else after the last one, else before the fallback', () => {
  const loaded = (id: string, source_id: string, line: number, kind: 'rule' | 'fallback' = 'rule') => ({
    ...rule,
    rule_id: id,
    kind,
    source: {...rule.source!, source_id, line}
  });
  const held = (id: string, ...lines: number[]) =>
    pausedRules([
      {
        ...source,
        id,
        content: ['routing {', ...Array.from({length: 9}, (_, i) => (lines.includes(i + 2) ? '# doona:paused dip(a) -> direct' : '')), '}'].join('\n')
      }
    ]);
  const rules = [loaded('a4', 'a', 4), loaded('b3', 'b', 3), loaded('a7', 'a', 7), loaded('end', 'a', 9, 'fallback')];
  const paused = [...held('a', 2, 5, 6, 8), ...held('b', 5), ...held('c', 2)];
  const ids = (entries: ReturnType<typeof withPaused>) => entries.map(entry => entry.rule_id.split(':', 3).join(':'));
  expect(ids(withPaused(rules, paused))).toEqual(['paused:a:2', 'a4', 'b3', 'paused:b:5', 'paused:a:5', 'paused:a:6', 'a7', 'paused:a:8', 'paused:c:2', 'end']);
  // A file with no running rule keeps its paused one before the later files' rules.
  const files = ['a', 'b'].map(id => ({...source, id}));
  expect(ids(withPaused([loaded('b3', 'b', 3), rules.at(-1)!], held('a', 2), files))).toEqual(['paused:a:2', 'b3', 'end']);
});
