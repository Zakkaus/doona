import {LocalError} from '../api/error';
import {scanConfig, unquote, type TextBlock, type TextToken} from './text';

// The marker lets mode changes remove their catch-all without touching authored rules.
export type OutboundMode = {mode: 'rule'} | {mode: 'direct'} | {mode: 'global'; target: string};

const MODE_MARK = '# doona: outbound mode';
// LAN and multicast destinations stay with the authored rules, as the preset promises.
const MODE_MATCH = "l4proto(tcp, udp) && !dip(geoip:private) && !dip(224.0.0.0/3, 'ff00::/8')";
// The marker alone identifies the line, so a hand-edited condition or spacing still reads and is still removed.
function modeRanges(text: string, blocks: TextBlock[], tokens: TextToken[]) {
  return tokens
    .filter(
      token =>
        token.kind === 'comment' &&
        text.slice(token.from, token.to).trim() === MODE_MARK &&
        blocks.some(block => block.name === 'routing' && token.from > block.open && token.to < block.close && token.depth === 1)
    )
    .flatMap(token => {
      const from = text.lastIndexOf('\n', token.from - 1) + 1;
      const line = tokens.filter(item => item.from >= from && item.to <= token.from);
      // A line that also opens or closes a section is not doona's to remove.
      if (line.some(item => item.depth !== 1)) return [];
      const arrow = line.findIndex(item => item.parens === 0 && text.slice(item.from, item.to) === '->');
      const target = arrow === -1 || arrow === line.length - 1 ? '' : text.slice(line[arrow + 1].from, token.from).trim();
      return [{from, to: token.to + (text[token.to] === '\n' ? 1 : 0), target}];
    });
}

export function readMode(text: string): OutboundMode {
  const {blocks, tokens} = scanConfig(text);
  const found = modeRanges(text, blocks, tokens).find(range => range.target);
  return found ? (found.target === 'direct' ? {mode: 'direct'} : {mode: 'global', target: found.target}) : {mode: 'rule'};
}

export function writeMode(text: string, next: OutboundMode, extendedMust = false): string {
  const scanned = scanConfig(text);
  for (const range of modeRanges(text, scanned.blocks, scanned.tokens).reverse()) text = text.slice(0, range.from) + text.slice(range.to);
  if (next.mode === 'rule') return text;
  const {blocks, tokens} = scanConfig(text);
  const ruleTokens = extendedMust ? tokens.filter(token => token.kind !== 'comment') : tokens;
  const block = blocks.find(block => block.name === 'routing');
  if (!block) throw new LocalError('act.modeNoRouting');
  const body = text.slice(block.open + 1, block.close);
  const indent = body.match(/\n([ \t]+)\S/)?.[1] ?? '    ';
  let at = block.open + 1;
  if (text[at] === '\n') at++;
  let ordinary: string | null = null;
  // The line an arrow sits on, as the refusal names it.
  const lineOf = (at: number) => {
    const end = text.indexOf('\n', at);
    return text.slice(text.lastIndexOf('\n', at - 1) + 1, end === -1 ? undefined : end).trim();
  };
  // Mandatory rules must form a prefix or the catch-all cannot preserve their precedence.
  for (let i = 0; i < ruleTokens.length; i++) {
    const arrow = ruleTokens[i];
    if (arrow.from <= block.open || arrow.to > block.close || arrow.depth !== 1 || arrow.parens !== 0 || text.slice(arrow.from, arrow.to) !== '->') continue;
    const raw = (index: number) => (ruleTokens[index] ? text.slice(ruleTokens[index].from, ruleTokens[index].to) : '');
    let tail = i + 1;
    let mandatory = extendedMust && raw(tail).startsWith('must_');
    if (raw(i + 2) === '(') {
      if (extendedMust) {
        // dae accepts must as a bare argument alongside a mark, and must_<outbound> as a shorthand.
        for (tail = i + 3; tail < ruleTokens.length && ruleTokens[tail].parens > 0; tail++) {
          if (['(', ','].includes(raw(tail - 1)) && unquote(raw(tail)) === 'must' && [',', ')'].includes(raw(tail + 1))) mandatory = true;
          if (raw(tail) === ')') break;
        }
      } else if (raw(i + 3) === 'must' && raw(i + 4) === ')') {
        mandatory = true;
        tail = i + 4;
      }
    }
    if (!mandatory) {
      ordinary ??= lineOf(arrow.from);
      continue;
    }
    if (ordinary !== null) throw new LocalError('act.modeInterleaved', ordinary);
    const endOfTarget = ruleTokens[tail].to;
    const end = text.indexOf('\n', endOfTarget);
    at = end !== -1 && end < block.close ? end + 1 : endOfTarget;
    const following = ruleTokens[tail + 1];
    if (following && following.from < at && following.kind !== 'comment') throw new LocalError('act.modeInterleaved', lineOf(following.from));
  }
  const outbound = next.mode === 'direct' ? 'direct' : next.target;
  return text.slice(0, at) + (text[at - 1] === '\n' ? '' : '\n') + `${indent}${MODE_MATCH} -> ${outbound} ${MODE_MARK}\n` + text.slice(at);
}

export const sameMode = (a: OutboundMode, b: OutboundMode) => a.mode === b.mode && (a.mode !== 'global' || b.mode !== 'global' || a.target === b.target);

export function modeRuleLines(text: string): number[] {
  const scanned = scanConfig(text);
  return modeRanges(text, scanned.blocks, scanned.tokens).map(range => text.slice(0, range.from).split('\n').length);
}
