import type {ConfigSource} from '../api/model';
import {isBareName, isQuotable, quote, scanConfig, uncomment, unquote, type TextBlock} from './text';

// Protocol spellings from honk-config/src/parser/dns.rs; the API validates the final configuration too.
const schemes = ['udp:', 'tcp:', 'tcp+udp:', 'udp+tcp:', 'tls:', 'https:', 'quic:', 'h3:', 'http3:'];
export function isDnsServerUrl(value: string): boolean {
  try {
    const url = new URL(value);
    return schemes.includes(url.protocol) && !!url.hostname && (!url.port || (+url.port > 0 && +url.port <= 65535)) && isQuotable(value) && !/\s/.test(value);
  } catch {
    return false;
  }
}
// A rule reads these names as actions.
export const isDnsServerName = (value: string) => isBareName(value) && !['asis', 'reject', 'accept'].includes(value.toLowerCase());
// honk resolves the names without regard to case.
export const sameDnsServer = (a: string, b: string) => a.toLowerCase() === b.toLowerCase();

type Range = {from: number; to: number};
// One `name: 'address' -> outbound` line of a `dns { upstream { … } }` block.
export type DnsServer = {
  name: string;
  address: string;
  outbound: string | null;
  // The whole entry without a comment after it, and its name and address as written.
  entry: Range;
  key: Range;
  url: Range;
  line: number;
  // That whole line, which tells whether anything on it changed.
  written: string;
  // False for an entry this editor does not wholly read: one that continues on the next line, shares its own, or holds
  // more than a one-word name, an address and `-> outbound`.
  editable: boolean;
};

const named = (blocks: TextBlock[], name: string) => blocks.filter(block => block.name === name);
const upstreamBlocks = (blocks: TextBlock[]) => named(blocks, 'dns').flatMap(dns => named(dns.children, 'upstream'));

export function readDnsServers(text: string): DnsServer[] {
  const {blocks, tokens} = scanConfig(text);
  const raw = (range: Range) => text.slice(range.from, range.to);
  const written = text.split('\n');
  return upstreamBlocks(blocks).flatMap(block => {
    const servers: DnsServer[] = [];
    const inside = tokens.filter(token => token.from > block.open && token.from < block.close && token.kind !== 'comment');
    for (const line of new Set(inside.map(token => token.line))) {
      const words = inside.filter(token => token.line === line);
      const at = words.findIndex(token => raw(token) === ':');
      // honk takes all that precedes the first colon as the name.
      const [keys, colon, value] = [words.slice(0, at), words[at], words.slice(at + 1)];
      if (at < 1 || raw(keys[0]) === '->') {
        // honk reads a line that starts with a connector as the rest of the entry above it.
        const above = servers.at(-1);
        if (above) above.editable = false;
        continue;
      }
      const key = {from: keys[0].from, to: keys.at(-1)!.to};
      const arrow = value.findIndex(token => raw(token) === '->');
      const address = arrow < 0 ? value : value.slice(0, arrow);
      const target = arrow < 0 ? [] : value.slice(arrow + 1);
      const quoted = address.length === 1 && address[0].kind === 'quoted';
      // One quoted word, or bare tokens with nothing between them and no `outbound:` glued on.
      const plain =
        (quoted ||
          (address.length > 0 &&
            address.every((token, i) => token.kind !== 'quoted' && (!i || token.from === address[i - 1].to)) &&
            !raw({from: address[0].from, to: address.at(-1)!.to}).includes('outbound:'))) &&
        (arrow < 0 || target.length === 1);
      const shown = plain ? address : value;
      const url = shown.length ? {from: shown[0].from, to: shown.at(-1)!.to} : {from: colon.to, to: colon.to};
      servers.push({
        name: unquote(raw(key)),
        address: quoted && plain ? unquote(raw(url)) : raw(url),
        outbound: plain && target.length ? unquote(raw(target[0])) : null,
        entry: {from: key.from, to: (value.at(-1) ?? colon).to},
        key,
        url,
        line,
        written: written[line],
        editable: keys.length === 1 && plain
      });
    }
    return servers;
  });
}

// honk sends a request no rule matches to `default` while no request fallback is written, in `routing` or its `request`.
export function writesRequestFallback(text: string): boolean {
  const {blocks, tokens} = scanConfig(text);
  const routing = named(blocks, 'dns').flatMap(dns => named(dns.children, 'routing'));
  return [...routing, ...routing.flatMap(block => named(block.children, 'request'))].some(block =>
    tokens.some(
      (token, i) =>
        token.depth === block.depth + 1 &&
        token.from > block.open &&
        token.from < block.close &&
        /^(fallback|default)$/.test(text.slice(token.from, token.to)) &&
        tokens[i + 1] &&
        text.slice(tokens[i + 1].from, tokens[i + 1].to) === ':'
    )
  );
}

// The lines that name a server: rules, fallbacks and resolver chains. A name in a condition counts in `upstream()`
// alone, since `qname(keyword: google)` does not mean a server called google.
// The stages of honk's flat pipeline, called in a chain or written as the fields of a resolver block.
const stages = ['drop_qtype', 'cache', 'project', 'prefer', 'ttl', 'timeout', 'ecs', 'reject', 'reply'];
const valueCalls = new Set(['qname', 'cname', 'qtype', 'qclass', 'rcode', 'sip', 'ip', 'resp_ip', 'subtag', 'ingress', ...stages]);
export function dnsServerUses(text: string, name: string): Array<{line: number; statement: string}> {
  const {blocks, tokens} = scanConfig(text);
  const readers = named(blocks, 'dns').flatMap(dns => dns.children.filter(block => ['routing', 'resolver', 'node_host'].includes(block.name)));
  const lines = new Set<number>();
  for (const block of readers) {
    const inside = tokens.filter(token => token.from > block.open && token.from < block.close && token.kind !== 'comment');
    const calls: string[] = [];
    let opened = '';
    // The line of a resolver's stage field, whose value names no server.
    let field = -1;
    inside.forEach((token, i) => {
      const raw = text.slice(token.from, token.to);
      // `ali|>ttl(9)` is one token: a server, then a stage that opens a call.
      const names = token.kind === 'quoted' ? [unquote(raw)] : raw.split('|>');
      if (raw === '(') calls.push(opened);
      else if (raw === ')') calls.pop();
      if (token.kind === 'symbol') return;
      const next = inside[i + 1];
      // A key, a function or a block header is not a target.
      if (next && /^[:({]$/.test(text.slice(next.from, next.to))) opened = names.pop()!.replace(/^!/, '');
      if (block.name === 'resolver' && token.depth === block.depth + 2 && next && text[next.from] === ':' && stages.includes(raw)) field = token.line;
      if (token.line === field || calls.some(call => valueCalls.has(call))) return;
      // honk takes a whole argument or target as the name, spaces and all.
      if (token.kind === 'text') names.push(/^(?:(?!->|&&|\|>)[^\n,(){}:#'"])*/.exec(text.slice(token.from))![0].trim());
      if (names.some(item => sameDnsServer(item, name))) lines.add(token.line);
    });
  }
  const written = text.split('\n');
  return [...lines].map(line => ({line, statement: uncomment(written[line]).trim()}));
}

// Where a new server goes: the writable file that already lists servers, else one with a `dns` section, else the main file.
export function dnsServerTarget(sources: ConfigSource[]): ConfigSource | undefined {
  const writable = sources.filter(source => source.writable);
  const blocks = (source: ConfigSource) => scanConfig(source.content).blocks;
  return (
    writable.find(source => upstreamBlocks(blocks(source)).length) ??
    writable.find(source => named(blocks(source), 'dns').length) ??
    writable.find(source => source.kind === 'main')
  );
}

// Puts `lines` before the block's closing brace, indented as its first line is; a block on one line is opened up.
function appendTo(text: string, block: TextBlock, lines: (indent: string, step: string) => string[]): string {
  const eol = text.includes('\r\n') ? '\r\n' : '\n';
  const start = text.lastIndexOf('\n', block.close - 1) + 1;
  const closing = /^[ \t]*/.exec(text.slice(start))![0];
  const ownLine = start > block.open && start + closing.length === block.close;
  const first = /\n([ \t]+)\S/.exec(text.slice(block.open + 1, block.close))?.[1];
  const step = first?.startsWith(closing) && first.length > closing.length ? first.slice(closing.length) : '  ';
  const written = lines(ownLine && first ? first : closing + step, step).join(eol) + eol;
  return ownLine
    ? text.slice(0, start) + written + text.slice(start)
    : text.slice(0, block.close).trimEnd() + eol + written + closing + text.slice(block.close);
}

export function addDnsServer(text: string, name: string, address: string): string {
  const {blocks} = scanConfig(text);
  const entry = `${name}: ${quote(address)}`;
  const [upstream] = upstreamBlocks(blocks);
  if (upstream) return appendTo(text, upstream, indent => [indent + entry]);
  const wrapped = (indent: string, step: string) => [`${indent}upstream {`, indent + step + entry, `${indent}}`];
  const [dns] = named(blocks, 'dns');
  if (dns) return appendTo(text, dns, wrapped);
  const eol = text.includes('\r\n') ? '\r\n' : '\n';
  return text + (!text || text.endsWith('\n') ? '' : eol) + ['dns {', ...wrapped('  ', '  '), '}', ''].join(eol);
}

// Rewrites only what changed, so the quotes, an outbound and a comment stay as written.
export function editDnsServer(text: string, server: DnsServer, name: string, address: string): string {
  const {key, url} = server;
  const next = address === server.address ? text : text.slice(0, url.from) + quote(address) + text.slice(url.to);
  return name === server.name ? next : next.slice(0, key.from) + name + next.slice(key.to);
}

export function removeDnsServer(text: string, {entry}: DnsServer): string {
  const from = text.lastIndexOf('\n', entry.from - 1) + 1;
  const newline = text.indexOf('\n', entry.to);
  const to = newline < 0 ? text.length : newline + 1;
  const alone = !text.slice(from, entry.from).trim() && /^\s*(#.*)?\s*$/.test(text.slice(entry.to, to));
  return alone ? text.slice(0, from) + text.slice(to) : text.slice(0, entry.from) + text.slice(entry.to);
}
