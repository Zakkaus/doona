import type {ConfigSource, DnsRoutingRule, DnsRuleList, RoutingRule, RuleSource} from '../api/model';
import type {Key} from '../i18n';
import {blockFields, isBareName, scanConfig, uncomment, unquote, type TextBlock} from './text';

export function sourceFor(list: ConfigSource[], source: RuleSource | null | undefined) {
  if (!source) return undefined;
  return list.find(item => item.id === source.source_id);
}

// `target` spans what a listed rule writes after its arrow or fallback colon, with the space before it.
// `open` and `close` wrap an added rule in a block the text does not have yet.
export type RuleAnchor = {
  from: number;
  to: number;
  indent: string;
  text: string;
  target?: {from: number; to: number; foldCase?: boolean};
  condition?: {from: number; to: number};
  open?: string;
  close?: string;
};
// A listed rule as the anchor reads it: where it is, whether it is the fallback, and the target written after the
// arrow (an outbound, a DNS upstream or action).
type Listed = {kind: 'rule' | 'fallback'; expression: string; source: RuleSource | null};
type Placement = {
  // The blocks the rule's statement may sit directly inside.
  within: (blocks: TextBlock[]) => TextBlock[];
  fallbacks: string[];
  target: string;
  // honk resolves DNS upstream names without regard to case, so the list may spell one differently from the source.
  foldCase?: boolean;
  bareInclude?: boolean;
  // Also takes a `direct(…)` target with options, which honk lists as `direct`, its `must` apart.
  options?: boolean;
};

const compact = (value: string) =>
  scanConfig(value)
    .tokens.filter(token => token.kind !== 'comment')
    .map(token => value.slice(token.from, token.to))
    .join('');

function anchorAt(source: ConfigSource, rule: Listed, place: Placement, scan?: ReturnType<typeof scanConfig>): RuleAnchor | null {
  if (!rule.source || rule.source.source_id !== source.id) return null;
  const text = source.content;
  let line = rule.source.line - 1;
  const {blocks, tokens} = scan ?? scanConfig(text);
  const start = tokens.findIndex(token => token.line === line && token.kind !== 'comment');
  if (start === -1 || tokens[start].parens !== 0) return null;
  // A rule continues onto later lines while its parentheses stay open.
  const actual = [];
  for (let i = start; i < tokens.length && (tokens[i].line === line || tokens[i].parens > 0); i++) {
    if (tokens[i].kind !== 'comment') actual.push(tokens[i]);
    if (tokens[i].line !== line) line = tokens[i].line;
  }
  const first = actual[0];
  const last = actual.at(-1)!;
  const within = place.within(blocks).some(block => first.from > block.open && last.to <= block.close && first.depth === block.depth + 1);
  if (!within && !(place.bareInclude && source.kind === 'include' && !blocks.length && first.depth === 0)) return null;
  const fallback = actual.length >= 3 && place.fallbacks.includes(text.slice(first.from, first.to)) && text.slice(actual[1].from, actual[1].to) === ':';
  if ((rule.kind === 'fallback') !== fallback) return null;
  // The line must still hold this rule: a source shifted since the list was read would otherwise edit its neighbour.
  const fold = (value: string) => (place.foldCase ? value.toLowerCase() : value);
  const bare = (from: number, to: number) => compact(text.slice(from, to));
  const arrow = fallback ? actual[1] : actual.find(token => token.parens === 0 && text.slice(token.from, token.to) === '->');
  const target = compact(place.target);
  if (!arrow) return null;
  const written = bare(arrow.to, last.to);
  const options = place.options ? /^direct\((.*)\)$/.exec(written) : null;
  if (fold(options ? `direct${options[1].split(',').includes('must') ? '(must)' : ''}` : written) !== fold(target)) return null;
  // The display expression may end with its target, as the contract shows it (`pname(curl) -> direct`), or not.
  const shown = compact(rule.expression);
  const suffix = [written, target].find(end => fold(shown).endsWith(fold('->' + end)));
  const condition = suffix === undefined ? shown : shown.slice(0, -suffix.length - 2);
  if (!fallback && !rule.expression.includes('<redacted>') && bare(first.from, arrow.from) !== condition) return null;
  const from = text.lastIndexOf('\n', first.from - 1) + 1;
  const newline = text.indexOf('\n', last.to);
  const to = newline === -1 ? text.length : newline + 1;
  const conditionEnd = actual[actual.indexOf(arrow) - 1];
  return {
    from,
    to,
    indent: text.slice(from, first.from),
    text: text.slice(from, to),
    target: {from: arrow.to, to: last.to, ...(place.foldCase ? {foldCase: true} : {})},
    ...(!fallback && conditionEnd ? {condition: {from: first.from, to: conditionEnd.to}} : {})
  };
}

// `options` is for pausing, which keeps the line as written; an edit would drop a target's options.
export function ruleAnchor(source: ConfigSource, rule: RoutingRule, scan?: ReturnType<typeof scanConfig>, options = false): RuleAnchor | null {
  return anchorAt(
    source,
    rule,
    {
      within: blocks => blocks.filter(block => block.name === 'routing'),
      fallbacks: ['fallback'],
      bareInclude: true,
      options,
      target: (rule.outbound ?? '') + (rule.must ? '(must)' : '')
    },
    scan
  );
}

export type DnsRuleListId = 'request' | 'response';
// What a DNS rule writes after its arrow: an upstream name for `upstream` and `requery`, else the action itself.
export const dnsRuleTarget = (rule: Pick<DnsRoutingRule, 'action' | 'upstream'>) =>
  rule.action === 'upstream' || rule.action === 'requery' ? (rule.upstream ?? '') : rule.action;
export type DnsPipelineRule = DnsRuleList['routing'][number] & {rule_id: string};
export type DnsPipelineList = {id: string; titleKey: Key; noteKey: Key; resolver: string; rules: DnsPipelineRule[]};
// The lists of honk's flat DNS pipeline, in the order the DNS tab shows them after request and response. A list without
// rules, or one the backend does not send, is left out.
export function dnsPipelineLists(data: DnsRuleList | undefined): DnsPipelineList[] {
  const list = (id: string, titleKey: Key, noteKey: Key, rules: DnsRuleList['routing'] | undefined, resolver = ''): DnsPipelineList => ({
    id,
    titleKey,
    noteKey,
    resolver,
    // These rows carry no id; a link names one by its list and place.
    rules: (rules ?? []).map(rule => ({...rule, rule_id: `${id}:${rule.kind === 'fallback' ? 'fallback' : rule.index}`}))
  });
  return [
    list('routing', 'rule.dns.routing', 'rule.dns.requestNote', data?.routing),
    list('node_host', 'rule.dns.nodeHost', 'rule.dns.nodeHostNote', data?.node_host),
    ...(data?.resolvers ?? []).map(({resolver, response}) =>
      list(`resolver:${resolver}`, 'rule.dns.resolverResponse', 'rule.dns.resolverResponseNote', response, resolver)
    )
  ].filter(item => item.rules.length);
}
// Under a flat `routing` configuration honk still sends request and response lists, each only a fallback nobody wrote;
// those are not offered.
export const dnsListShown = (data: DnsRuleList | undefined, list: DnsRuleListId) =>
  !data?.routing?.length || data[list].some(rule => rule.kind === 'rule' || rule.source);
// The rules of the flat list that takes a request rule under a flat `routing` configuration; undefined under any other.
export const dnsFlatRules = (data: DnsRuleList | undefined): DnsPipelineRule[] | undefined =>
  dnsListShown(data, 'request') ? undefined : dnsPipelineLists(data).find(({id}) => id === 'routing')?.rules;
// A pipeline rule's statement, split into its condition and the stages after its first arrow. The fallback stays whole,
// as in the other lists.
export function dnsPipelineParts({kind, expression}: Pick<DnsPipelineRule, 'kind' | 'expression'>): {condition: string; target: string} {
  if (kind === 'fallback') return {condition: expression, target: expression.replace(/^fallback:\s*/, '')};
  const arrow = scanConfig(expression).tokens.find(token => token.parens === 0 && expression.slice(token.from, token.to) === '->');
  return arrow ? {condition: expression.slice(0, arrow.from).trim(), target: expression.slice(arrow.to).trim()} : {condition: expression, target: '—'};
}
// A DNS rule sits in `dns { routing { request { … } response { … } } }`; honk also reads `default:` as the fallback.
const named = (blocks: TextBlock[], name: string) => blocks.filter(block => block.name === name);
const dnsRoutingBlocks = (blocks: TextBlock[]) => named(blocks, 'dns').flatMap(dns => named(dns.children, 'routing'));
const dnsListBlocks = (blocks: TextBlock[], list: DnsRuleListId) => dnsRoutingBlocks(blocks).flatMap(routing => named(routing.children, list));
export function dnsRuleAnchor(source: ConfigSource, rule: DnsRoutingRule, list: DnsRuleListId, scan?: ReturnType<typeof scanConfig>): RuleAnchor | null {
  return anchorAt(
    source,
    rule,
    {
      within: blocks => dnsListBlocks(blocks, list),
      fallbacks: ['fallback', 'default'],
      target: dnsRuleTarget(rule),
      foldCase: true
    },
    scan
  );
}
// A flat `dns { routing { … } }` rule, located only while its statement is that one line: honk continues a statement on a
// next line that starts with a connector or opens the block of a `response` stage, and a splice would cut it apart.
export function dnsPipelineAnchor(source: ConfigSource, rule: DnsPipelineRule, scan = scanConfig(source.content)): RuleAnchor | null {
  const anchor = anchorAt(source, rule, {within: dnsRoutingBlocks, fallbacks: ['fallback'], target: dnsPipelineParts(rule).target}, scan);
  const next = anchor && scan.tokens.find(token => token.from >= anchor.target!.to && token.kind !== 'comment');
  return next && /^(->|\|>|\{)/.test(source.content.slice(next.from, next.to)) ? null : anchor;
}
// Where a rule goes at the end of a flat list that lists no fallback: before the brace that closes its last rule's block,
// with only blank lines and comments between them. The scan reads unquoted regexes differently than honk does, so the
// block it finds is not trusted.
export function dnsPipelineEnd(sources: ConfigSource[], rules: DnsPipelineRule[]): {source: ConfigSource; anchor: RuleAnchor} | null {
  const last = rules.at(-1);
  const source = last && sourceFor(sources, last.source);
  const rule = source?.writable ? dnsPipelineAnchor(source, last!) : null;
  const rest = rule && /^((?:[ \t]*(?:#.*)?\r?\n)*)([ \t]*\})/.exec(source!.content.slice(rule.to));
  if (!rule || !rest) return null;
  const from = rule.to + rest[1].length;
  return {source: source!, anchor: {from, to: from + rest[2].length, indent: rule.indent, text: rest[2]}};
}
// Where a rule goes at the end of a DNS list that writes no fallback: before the line closing the list's block, indented
// as its rules are. Only a list written as one block, in a writable source, whose closing brace starts its line qualifies.
// A list with no block at all gets a new one, `open` and `close` around the rule, at the end of the one
// `dns { routing { … } }` block under the same conditions; honk reads an absent list as empty. honk refuses such a block
// beside flat rules, so a `routing` block whose first statement is not a list has no place for one.
export function dnsListEnd(sources: ConfigSource[], list: DnsRuleListId): {source: ConfigSource; anchor: RuleAnchor} | null {
  const routings = sources.flatMap(source => {
    const {blocks, tokens} = scanConfig(source.content);
    return dnsRoutingBlocks(blocks).map(block => ({source, block, first: tokens.find(token => token.from > block.open && token.kind !== 'comment')}));
  });
  if (routings.some(({source, block, first}) => first && first.from < block.close && !/^(request|response)$/.test(source.content.slice(first.from, first.to))))
    return null;
  const lists = routings.flatMap(({source, block}) => named(block.children, list).map(block => ({source, block})));
  if (lists.length) {
    const end = lists.length === 1 ? blockEnd(lists[0].source, lists[0].block) : null;
    return end && {source: end.source, anchor: end.anchor};
  }
  const end = routings.length === 1 ? blockEnd(routings[0].source, routings[0].block) : null;
  if (!end) return null;
  const {closing, anchor} = end;
  const {indent} = anchor;
  const step = indent.startsWith(closing) && indent.length > closing.length ? indent.slice(closing.length) : '    ';
  return {source: end.source, anchor: {...anchor, indent: indent + step, open: `${indent}${list} {\n`, close: `${indent}}\n`}};
}
function blockEnd(source: ConfigSource, block: TextBlock): {source: ConfigSource; anchor: RuleAnchor; closing: string} | null {
  const text = source.content!;
  if (!source.writable) return null;
  const from = text.lastIndexOf('\n', block.close - 1) + 1;
  const closing = text.slice(from, block.close);
  if (from <= block.open || !/^[ \t]*$/.test(closing)) return null;
  const newline = text.indexOf('\n', block.close);
  const to = newline === -1 ? text.length : newline + 1;
  const inner = text.slice(block.open + 1, block.close).match(/\n([ \t]+)\S/)?.[1] ?? closing + (closing.slice(0, closing.length / block.depth) || '    ');
  return {source, anchor: {from, to, indent: inner, text: text.slice(from, to)}, closing};
}
// The upstreams `dns { upstream { … } }` defines, in the order written: each name with its quotes, since honk keeps a
// key's quotes in its name and `->` must repeat the key verbatim, and the address it is written with.
export function dnsUpstreams(text: string, scan = scanConfig(text)): Array<{name: string; address: string}> {
  return scan.blocks
    .filter(block => block.name === 'dns')
    .flatMap(dns => dns.children.filter(child => child.name === 'upstream'))
    .flatMap(upstream =>
      blockFields(text, upstream, scan.tokens).map(field => ({
        name: text.slice(field.from, scan.tokens.find(token => token.from === field.from)!.to),
        address: unquote(field.value)
      }))
    );
}
export const dnsUpstreamNames = (text: string, scan = scanConfig(text)): string[] => dnsUpstreams(text, scan).map(upstream => upstream.name);

// The names a flat rule can target: the upstreams, then the resolvers `dns { resolver { … } }` declares, those as
// `name { … }` before those as `name: chain`. honk accepts only bare names there; a `response` block belongs to the chain before it.
export function dnsPipelineNames(text: string, scan = scanConfig(text)): string[] {
  const resolvers = named(scan.blocks, 'dns')
    .flatMap(dns => named(dns.children, 'resolver'))
    .flatMap(resolver => [...resolver.children.filter(block => block.name !== 'response'), ...blockFields(text, resolver, scan.tokens)])
    .filter(entry => text.startsWith(entry.name, entry.from))
    .map(entry => entry.name);
  return [...dnsUpstreamNames(text, scan), ...resolvers].filter(isBareName);
}

export const ruleLine = (condition: string, outbound: string, must = false) => `${condition} -> ${outbound}${must ? '(must)' : ''}`;

export function addRule(text: string, anchor: RuleAnchor, condition: string, outbound: string, must: boolean): string | null {
  return text.slice(anchor.from, anchor.to) === anchor.text
    ? text.slice(0, anchor.from) +
        (anchor.open ?? '') +
        `${anchor.indent}${ruleLine(condition, outbound, must)}\n` +
        (anchor.close ?? '') +
        text.slice(anchor.from)
    : null;
}

// Rewrites only the rule's target, so its condition and any comment after it stay as written.
export function replaceRuleTarget(text: string, anchor: RuleAnchor, outbound: string, must: boolean): string | null {
  if (!anchor.target || text.slice(anchor.from, anchor.to) !== anchor.text) return null;
  const target = `${outbound}${must ? '(must)' : ''}`;
  const fold = (value: string) => (anchor.target?.foldCase ? value.toLowerCase() : value);
  if (fold(compact(text.slice(anchor.target.from, anchor.target.to))) === fold(compact(target))) return text;
  return text.slice(0, anchor.target.from) + ` ${target}` + text.slice(anchor.target.to);
}

export function removeRule(text: string, anchor: RuleAnchor): string | null {
  return text.slice(anchor.from, anchor.to) === anchor.text ? text.slice(0, anchor.from) + text.slice(anchor.to) : null;
}

// A rule paused in its file: its text follows this marker in a comment directly inside a top-level `routing` block, where
// honk does not read it. The marker is the one doona's Android app writes.
const PAUSED = '# doona:paused ';
export type PausedRule = {rule_id: string; kind: 'rule'; expression: string; outbound: string; must: boolean; source: RuleSource; anchor: RuleAnchor};

// Every paused rule in the sources, file by file in line order. Other comments are never rules, and neither is a marked
// text without a condition, an arrow and a target.
export function pausedRules(sources: ConfigSource[]): PausedRule[] {
  return sources.flatMap(source => {
    const text = source.content;
    if (!text?.includes(PAUSED)) return [];
    const {blocks, tokens} = scanConfig(text);
    const routing = named(blocks, 'routing');
    return tokens.flatMap(token => {
      if (token.kind !== 'comment' || token.depth !== 1 || token.parens !== 0 || !routing.some(block => token.from > block.open && token.to <= block.close))
        return [];
      const raw = text.slice(token.from, token.to).trimEnd();
      const from = text.lastIndexOf('\n', token.from - 1) + 1;
      const indent = text.slice(from, token.from);
      if (!raw.startsWith(PAUSED) || indent.trim()) return [];
      const to = Math.min(token.to + 1, text.length);
      const payload = raw.slice(PAUSED.length).trim();
      const expression = uncomment(payload).trim();
      const {condition, target} = dnsPipelineParts({kind: 'rule', expression});
      // Without an arrow the condition is the whole text.
      if (!condition || !target || condition === expression) return [];
      // Resumed, a brace outside quotes would close the block or open another.
      if (/[{}]/.test(expression.replace(/'[^']*'|"[^"]*"/g, ''))) return [];
      const line = token.line + 1;
      return [
        {
          // The text keeps the id from passing to the rule that moves up to this line when this one is removed.
          rule_id: `paused:${source.id}:${line}:${payload}`,
          kind: 'rule' as const,
          expression: condition,
          outbound: target.replace(/\s*\(\s*must\s*\)$/, ''),
          must: /\(\s*must\s*\)$/.test(target),
          source: {file: source.path, source_id: source.id, line, column: null},
          anchor: {from, to, indent, text: text.slice(from, to)}
        }
      ];
    });
  });
}

// honk's rules, the fallback last, with the paused ones where they are written: before the first rule of the same file
// below it, else after the last one above it, else before the first of a later file, else before the fallback. honk lists
// the sources in the order it loads them.
export function withPaused(rules: RoutingRule[], paused: PausedRule[], sources: ConfigSource[] = []): Array<RoutingRule | PausedRule> {
  const order = new Map(sources.map((source, at) => [source.id, at]));
  const entries: Array<RoutingRule | PausedRule> = [...rules];
  for (const rule of paused) {
    const same = entries.flatMap((entry, at) =>
      entry.kind === 'rule' && entry.source?.source_id === rule.source.source_id ? [{at, line: entry.source.line}] : []
    );
    const below = same.find(entry => entry.line > rule.source.line);
    const above = same.filter(entry => entry.line < rule.source.line).at(-1);
    const later = entries.findIndex(entry => entry.kind === 'rule' && order.get(entry.source?.source_id ?? '')! > order.get(rule.source.source_id)!);
    const fallback = entries.findIndex(entry => entry.kind === 'fallback');
    const end = later !== -1 ? later : fallback !== -1 ? fallback : entries.length;
    entries.splice(below?.at ?? (above ? above.at + 1 : end), 0, rule);
  }
  return entries;
}

// Whether a located rule fits one comment line: it has its line to itself, but for a comment after it, inside a block.
// A bare include has no block, so its comments are not read back.
export function pausable({text, from, indent, target}: RuleAnchor, scan: ReturnType<typeof scanConfig>): boolean {
  if (!target || !scan.blocks.length || indent.trim()) return false;
  const end = target.to - from;
  return !text.slice(0, end).includes('\n') && /^\s*(#.*)?\s*$/.test(text.slice(end));
}

// Pausing only puts the marker before the rule and resuming only takes it out, so the rest of the line stays as written.
export function pauseRule(text: string, anchor: RuleAnchor): string | null {
  const at = anchor.from + anchor.indent.length;
  return text.slice(anchor.from, anchor.to) === anchor.text ? text.slice(0, at) + PAUSED + text.slice(at) : null;
}

export function resumeRule(text: string, anchor: RuleAnchor): string | null {
  const at = anchor.from + anchor.indent.length;
  return text.slice(anchor.from, anchor.to) === anchor.text ? text.slice(0, at) + text.slice(at + PAUSED.length) : null;
}

// Replace the located condition and target, retaining trailing markers and comments inside a continued condition.
export function replaceRule(text: string, anchor: RuleAnchor, condition: string, outbound: string, must: boolean): string | null {
  const targeted = replaceRuleTarget(text, anchor, outbound, must);
  if (targeted === null || !anchor.condition) return targeted;
  const {from, to} = anchor.condition;
  if (text.slice(from, to) === condition) return targeted;
  const newline = anchor.text.includes('\r\n') ? '\r\n' : '\n';
  const comments = scanConfig(text.slice(from, to))
    .tokens.filter(token => token.kind === 'comment')
    .map(token => text.slice(from + token.from, from + token.to).replace(/\r$/, '') + newline + anchor.indent)
    .join('');
  return targeted.slice(0, from) + comments + condition + targeted.slice(to);
}

export function addFallback(text: string, anchor: RuleAnchor, target: string): string | null {
  return text.slice(anchor.from, anchor.to) === anchor.text
    ? text.slice(0, anchor.from) + (anchor.open ?? '') + `${anchor.indent}fallback: ${target}\n` + (anchor.close ?? '') + text.slice(anchor.from)
    : null;
}
