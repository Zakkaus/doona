import type {Group} from '../../api/model';
import {preferredMeasurement} from '../../api/selectors';

export type ScoreRow = {
  id: string;
  name: string;
  nodeName: boolean;
  base: number | null;
  penalty: number | null;
  offset: number | null;
  sorting: number | null;
  selected: boolean;
  rank: number | null;
};
type Observation = Group['runtime']['health'][number];
// The rows a Score group's ranking lists before the member in place, when that one ranks lower or has no rank.
export const scoreLimit = 5;
// The averages a ranking can name as its metric, read from the same observation; another metric has no value here.
const metricFields = ['latency_ms', 'moving_avg_ms', 'avg10_ms'] as const;
const metricValue = (h: Observation, metric: string | null) => {
  const field = metricFields.find(name => name === metric);
  return field ? (h[field] ?? null) : null;
};

// How a Score group ranks its members on TCP: the metric each is measured by, what the group adds to it, and the
// sorting latency it compares, lowest first. Only members with a sorting latency rank; the rest follow without one. A
// member is read from its TCP rows, data or shared, that carry a ranking. The member in place is kept when it falls past
// the limit. Null for any other policy, and for a Score group whose engine reports no ranking.
export function scoreRanking(g: Group) {
  if (g.policy.kind !== 'score') return null;
  const byMember = new Map<string, Observation[]>();
  for (const row of g.runtime.health) {
    if (row.transport !== 'tcp' || row.purpose === 'dns' || !row.ranking || row.sorting_latency_ms === null) continue;
    const list = byMember.get(row.member_id);
    if (list) list.push(row);
    else byMember.set(row.member_id, [row]);
  }
  const selection = g.runtime.selection.tcp;
  let metric: string | null = null;
  let reason: string | null = null;
  const rows: ScoreRow[] = g.members.map(member => {
    const health = preferredMeasurement(byMember.get(member.id) ?? []);
    const ranking = health?.ranking ?? null;
    metric ??= ranking?.metric ?? null;
    const selected = member.id === selection?.member_id;
    if (selected) reason = ranking?.reason ?? null;
    return {
      id: member.id,
      name: member.name,
      nodeName: member.kind === 'node',
      base: health && ranking ? metricValue(health, ranking.metric) : null,
      penalty: ranking?.recovery_penalty_ms ?? null,
      offset: ranking?.group_offset_ms ?? null,
      sorting: health?.sorting_latency_ms ?? null,
      selected,
      rank: null
    };
  });
  const ranked = rows.filter(row => row.sorting !== null).sort((a, b) => a.sorting! - b.sorting!);
  if (!ranked.length) return null;
  ranked.forEach((row, index) => (row.rank = index + 1));
  const ordered = [...ranked, ...rows.filter(row => row.sorting === null)];
  const top = ordered.slice(0, scoreLimit);
  const kept = ordered.findIndex(row => row.selected);
  if (kept >= scoreLimit) top.push(ordered[kept]);
  return {
    rows: top,
    metric,
    more: ordered.length - top.length,
    current: kept < 0 ? null : ordered[kept],
    // What keeps the member in place, apart from where it sorts: a pin, or the ranking's own reason.
    pinned: selection?.source === 'override',
    reason: reason as string | null
  };
}
