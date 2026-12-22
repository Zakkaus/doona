import {formatNumber, type Key, type Translator} from '../../i18n';
import {parseU64} from '../../api/u64';
import type {HonkDnsStats} from '../../api/model';

// The counters of honk's DNS engine worth a line on the statistics tab, in groups; the rest (persistence, transport and
// admission faults) are the engine's own bookkeeping and stay out. Each counts events since `counter_since`.
type Row = readonly [counter: keyof HonkDnsStats['counters'], label: Key];
const groups: ReadonlyArray<{id: string; title: Key; rows: readonly Row[]}> = [
  {
    id: 'cache',
    title: 'dns.chart.cache',
    rows: [
      ['cache_hit', 'dns.counters.hit'],
      ['cache_miss', 'dns.counters.miss'],
      ['cache_stale', 'dns.counters.stale']
    ]
  },
  {
    id: 'coalesced',
    title: 'dns.counters.coalesced',
    rows: [
      ['singleflight_amplification_avoided', 'dns.counters.avoided'],
      ['singleflight_retry', 'dns.counters.retried'],
      ['singleflight_cancel', 'dns.counters.cancelled'],
      ['singleflight_rejected', 'dns.counters.rejected']
    ]
  },
  {
    id: 'outcomes',
    title: 'dns.chart.outcomes',
    rows: [
      ['outcome_positive', 'dns.counters.positive'],
      ['outcome_nodata', 'dns.counters.nodata'],
      ['outcome_nxdomain', 'dns.outcome.nxdomain'],
      ['outcome_servfail', 'dns.counters.servfail'],
      ['outcome_rejected', 'dns.counters.rejected'],
      ['outcome_error', 'ui.error']
    ]
  }
];

// A counter the backend leaves out, or sends in a form that is no count, reads a dash.
export function dnsCounters(stats: HonkDnsStats, locale: string, t: Translator) {
  return groups.map(group => ({
    id: group.id,
    title: t(group.title),
    rows: group.rows.map(([counter, label]) => {
      const value = parseU64(stats.counters[counter]);
      return [t(label), value === null ? '—' : formatNumber(value, locale)] as [string, string];
    })
  }));
}

// The same counters where there is no log to chart: the cache's hit rate, the share of queries that ended each way and
// the share that failed. A counter that is missing or no count is left at none, and leaves the failure rate unknown.
export function dnsCounterShares(stats: HonkDnsStats) {
  const count = (counter: Row[0]) => parseU64(stats.counters[counter]);
  const hit = count('cache_hit');
  const miss = count('cache_miss');
  const asked = hit === null || miss === null ? 0 : Number(hit + miss);
  const outcomes = groups[2].rows.map(([id, label]) => ({id, label, count: Number(count(id) ?? 0n)}));
  const total = outcomes.reduce((sum, row) => sum + row.count, 0);
  // Of all queries, cache hits included. A query a rule rejects did not fail.
  const whole = groups[2].rows.every(([id]) => count(id) !== null);
  const failed = Number((count('outcome_servfail') ?? 0n) + (count('outcome_error') ?? 0n));
  return {hitRate: asked ? Number(hit) / asked : null, outcomes, total, failed, failureRate: whole && total ? failed / total : null};
}
