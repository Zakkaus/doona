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
