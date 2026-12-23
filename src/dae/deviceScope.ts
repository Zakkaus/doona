import {ipLiteral, macLiteral} from '../api/selectors';
import {parseConditions} from './conditions';
import {applyEdits, scanConfig, type TextToken} from './text';

// Which LAN devices may use the proxy, kept as `direct(must)` rules at the head of the routing: `except` sends the listed
// devices direct, `only` every other one. A device is a MAC address, an IP address or a CIDR range. The
// dialog's part is in deviceScopeEdit.ts, so the Rules page loads only what its templates need.
export type DeviceScope = {mode: 'all' | 'only' | 'except'; devices: string[]};

// A device in the form honk reports its address in, or undefined for text that names none. A range of one address is
// that address.
export function deviceLiteral(text: string): string | undefined {
  const [address, prefix, ...rest] = text.trim().split('/');
  if (prefix === undefined) return macLiteral(address) ?? ipLiteral(address);
  const ip = ipLiteral(address);
  const bits = ip?.includes(':') ? 128 : 32;
  if (!ip || rest.length || !/^(?:0|[1-9]\d{0,2})$/.test(prefix) || Number(prefix) > bits) return undefined;
  return Number(prefix) === bits ? ip : `${ip}/${prefix}`;
}
export const deviceKind = (device: string) => (macLiteral(device) ? 'mac' : 'sip');

export type ScopeKey = 'only' | 'mac' | 'sip';
// One scope rule: its whole lines, and its condition within them.
type ScopeLine = {from: number; to: number; condition: {from: number; to: number}; key: ScopeKey; devices: string[]};
// Null for any other rule, such as one that adds a condition or mixes both forms: that one is the reader's own.
function scopeLine(text: string, statement: TextToken[]): ScopeLine | null {
  const raw = (token: TextToken) => text.slice(token.from, token.to);
  const arrow = statement.findIndex(token => raw(token) === '->');
  const target = statement.slice(arrow + 1);
  if (arrow < 1 || target.map(raw).join('') !== 'direct(must)') return null;
  const condition = {from: statement[0].from, to: statement[arrow - 1].to};
  // An address written without quotes would read as a `key: value` argument.
  const quoted = text.slice(condition.from, condition.to).replace(/([(,]\s*)([\da-f.]*:[\da-f.]*:[\da-f.:/]*)(?=\s*[,)])/gi, "$1'$2'");
  const rows = parseConditions(quoted, ['mac', 'sip']);
  if (!rows || new Set(rows.map(row => row.kind)).size !== rows.length || rows.some(row => row.negate !== rows[0].negate)) return null;
  if (!rows[0].negate && rows.length > 1) return null;
  const devices = rows.flatMap(row =>
    row.value.split(', ').map(value => {
      const device = deviceLiteral(value);
      return device && deviceKind(device) === row.kind ? device : undefined;
    })
  );
  if (!devices.every(device => device !== undefined)) return null;
  const from = text.lastIndexOf('\n', condition.from - 1) + 1;
  const end = target.at(-1)!.to;
  const newline = text.indexOf('\n', end);
  const to = newline === -1 ? text.length : newline + 1;
  if (text.slice(from, condition.from).trim() || !/^\s*(#.*)?\s*$/.test(text.slice(end, to))) return null;
  return {from, to, condition, key: rows[0].negate ? 'only' : (rows[0].kind as ScopeKey), devices};
}

// The scope rules that lead the top-level routing, and the line its first rule starts at. Null without a routing statement on a line of its own.
export function leadingScope(text: string) {
  const {blocks, tokens} = scanConfig(text);
  const statements: TextToken[][] = [];
  for (const block of blocks.filter(block => block.name === 'routing')) {
    // Counted from the block's own brace, as an unquoted `(` elsewhere leaves the scanner's count raised.
    let parens = 0;
    let line = -1;
    for (const token of tokens) {
      if (token.from <= block.open || token.from >= block.close || token.kind === 'comment') continue;
      if (token.line !== line && parens === 0) statements.push([]);
      statements.at(-1)!.push(token);
      line = token.line;
      const raw = text.slice(token.from, token.to);
      if (raw === '(') parens++;
      else if (raw === ')') parens = Math.max(0, parens - 1);
    }
  }
  const rules = statements.filter(([first]) => text.slice(first.from, first.to) !== 'fallback');
  const first = (rules[0] ?? statements[0])?.[0];
  if (!first) return null;
  const at = text.lastIndexOf('\n', first.from - 1) + 1;
  const indent = text.slice(at, first.from);
  if (indent.trim()) return null;
  const lines: ScopeLine[] = [];
  for (const rule of rules) {
    const line = scopeLine(text, rule);
    if (!line || (lines.length && (line.key === 'only' || lines[0].key === 'only'))) break;
    lines.push(line);
  }
  return {lines, at, indent, first: first.line + 1};
}

// The scope rules as written, for a template that replaces the routing around them.
export const deviceScopeLines = (text: string): string[] => leadingScope(text)?.lines.map(line => text.slice(line.from, line.to).trimEnd()) ?? [];

// The text without its scope, which belongs to no template.
export const withoutDeviceScope = (text: string): string =>
  applyEdits(
    text,
    (leadingScope(text)?.lines ?? []).map(({from, to}) => ({from, to, text: ''}))
  );
