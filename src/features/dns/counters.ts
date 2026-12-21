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

// The same counters for a tab that has no log to chart: the cache's as figures led by its hit rate, the outcomes as
// bars against the largest, the coalesced queries as figures. Each reads a dash while there are no counters.
export function dnsCounterStats(stats: HonkDnsStats | null | undefined, locale: string, t: Translator) {
  const count = (counter: Row[0]) => (stats ? parseU64(stats.counters[counter]) : null);
  const text = (value: bigint | null) => (value === null ? '—' : formatNumber(value, locale));
  const facts = (rows: readonly Row[]) => rows.map(([counter, label]) => ({label: t(label), value: text(count(counter))}));
  const [cache, coalesced, outcomes] = groups;
  const hit = count('cache_hit');
  const miss = count('cache_miss');
  const asked = hit === null || miss === null ? 0n : hit + miss;
  const ended = outcomes.rows.map(([counter, label]) => ({label: t(label), count: count(counter)}));
  const top = ended.reduce((most, {count}) => (count !== null && count > most ? count : most), 1n);
  return {
    cache: [
      {label: t('dns.chart.cacheRate'), value: asked ? t('ui.percent', {n: Math.round((Number(hit) * 100) / Number(asked))}) : '—'},
      ...facts(cache.rows)
    ],
    outcomes: ended.map(({label, count}) => ({label, value: text(count), pct: count === null ? 0 : (Number(count) / Number(top)) * 100})),
    coalesced: facts(coalesced.rows)
  };
}
