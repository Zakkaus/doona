import {expect, it} from 'vitest';
import type {ConfigSource, DnsRoutingRule, RoutingRule} from '../api/model';
import {addRule, dnsListEnd, dnsRuleAnchor, dnsUpstreamNames, removeRule, replaceRule, addFallback, replaceRuleTarget, ruleAnchor, sourceFor} from './ruleText';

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
