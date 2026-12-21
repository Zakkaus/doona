import type {Group} from '../../api/model';

export type ScoreRow = {
  id: string;
  name: string;
  nodeName: boolean;
  probe: number | null;
  failures: number | null;
  avoided: number | null;
  // Bits per second, as the contract reports them.
  tx: string | null;
  rx: string | null;
  // Set only when it explains the member's place: it is excluded, or its evaluation is still pending.
  state: 'excluded' | 'pending' | null;
};
// The rows a Score group's basis lists.
export const scoreLimit = 5;
const measuredFields = ['probe', 'failures', 'avoided', 'tx', 'rx'] as const;
const measured = (row: ScoreRow) => measuredFields.some(field => row[field] !== null);

// What a Score group measured of its members: the one in place on TCP, then by probe delay, then those with only other
// measurements, then the rest. Null for any other policy, and for a Score group whose engine reports none of it.
export function scoreBasis(g: Group) {
  if (g.policy.kind !== 'score') return null;
  const rows = g.members.map((member): ScoreRow => {
    const state = member.coverage?.state;
    return {
      id: member.id,
      name: member.name,
      nodeName: member.kind === 'node',
      probe: member.probe_rtt_ms ?? null,
      failures: member.fail_streak ?? null,
      avoided: member.avoided_targets ?? null,
      tx: member.sustained_tx_bps ?? null,
      rx: member.sustained_rx_bps ?? null,
      state: state === 'excluded' || state === 'pending' ? state : null
    };
  });
  if (!rows.some(row => row.state || measured(row))) return null;
  const inPlace = g.runtime.selection.tcp?.member_id;
  const order = (row: ScoreRow) => (row.id === inPlace ? -1 : (row.probe ?? (measured(row) ? Number.MAX_SAFE_INTEGER : Number.MAX_VALUE)));
  rows.sort((a, b) => order(a) - order(b));
  return {rows: rows.slice(0, scoreLimit), more: Math.max(0, rows.length - scoreLimit)};
}
