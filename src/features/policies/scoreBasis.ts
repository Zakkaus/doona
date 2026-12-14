import type {Group} from '../../api/model';
import {preferredObservation} from '../../api/selectors';

export type ScoreRow = {
  id: string;
  name: string;
  nodeName: boolean;
  base: number | null;
  penalty: number | null;
  offset: number | null;
  sorting: number | null;
  selected: boolean;
  rank: number;
};
type Observation = Group['runtime']['health'][number];
// The rows a Score group's ranking lists before the member in place, when that one ranks lower.
export const scoreLimit = 5;

// How a Score group ranks its members on TCP: the latency each is measured by, what the group adds to it, and the sum
// it sorts on, lowest first; the member in place is kept when it ranks past the limit. Null for any other policy, and
// for a Score group whose engine reports no ranking.
export function scoreRanking(g: Group): {rows: ScoreRow[]; metric: string | null; more: number} | null {
  if (g.policy.kind !== 'score') return null;
  const byMember = new Map<string, Observation[]>();
  for (const row of g.runtime.health) {
    if (row.transport !== 'tcp' || row.purpose === 'dns') continue;
    const list = byMember.get(row.member_id);
    if (list) list.push(row);
    else byMember.set(row.member_id, [row]);
  }
  const current = g.runtime.selection.tcp?.member_id;
  let metric: string | null = null;
  const rows: ScoreRow[] = g.members.map(member => {
    const health = preferredObservation(byMember.get(member.id) ?? []);
    const ranking = health?.ranking ?? null;
    metric ??= ranking?.metric ?? null;
    const sorting = health?.sorting_latency_ms ?? null;
    const penalty = ranking?.recovery_penalty_ms ?? null;
    const offset = ranking?.group_offset_ms ?? null;
    return {
      id: member.id,
      name: member.name,
      nodeName: member.kind === 'node',
      base: ranking && sorting !== null ? sorting - (penalty ?? 0) - (offset ?? 0) : null,
      penalty,
      offset,
      sorting: ranking ? sorting : null,
      selected: member.id === current,
      rank: 0
    };
  });
  if (!rows.some(row => row.sorting !== null)) return null;
  rows.sort((a, b) => (a.sorting ?? Infinity) - (b.sorting ?? Infinity));
  rows.forEach((row, index) => (row.rank = index + 1));
  const top = rows.slice(0, scoreLimit);
  const kept = rows.findIndex(row => row.selected);
  if (kept >= scoreLimit) top.push(rows[kept]);
  return {rows: top, metric, more: rows.length - top.length};
}
