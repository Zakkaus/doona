import {expect, it} from 'vitest';
import type {HonkDnsStats} from '../../api/model';
import {translate, type Translator} from '../../i18n';
import {dnsCounters, dnsCounterStats} from './counters';

const t: Translator = (key, params) => translate('en', key, params);

const stats = (counters: Record<string, string>) =>
  ({observed_at: '2026-12-15T00:00:00Z', counter_since: '2026-12-12T00:00:00Z', counters}) as unknown as HonkDnsStats;

it('groups the cache, coalescing and outcome counters, with thousands separated', () => {
  const groups = dnsCounters(stats({cache_hit: '48210', cache_miss: '9384', cache_stale: '0', outcome_servfail: '86'}), 'en-US', t);
  expect(groups.map(group => group.id)).toEqual(['cache', 'coalesced', 'outcomes']);
  expect(groups[0].rows).toEqual([
    ['Hit', '48,210'],
    ['Miss', '9,384'],
    ['Stale', '0']
  ]);
  expect(groups[2].rows).toContainEqual(['SERVFAIL', '86']);
});

it('reads a counter that is missing or no count as a dash', () => {
  const groups = dnsCounters(stats({cache_hit: '12', cache_miss: '-3'}), 'en-US', t);
  expect(groups[0].rows).toEqual([
    ['Hit', '12'],
    ['Miss', '—'],
    ['Stale', '—']
  ]);
});

it('gives the figures and bars a tab without a log shows, dashes while there is nothing to count', () => {
  const view = dnsCounterStats(stats({cache_hit: '300', cache_miss: '100', outcome_positive: '200', outcome_nxdomain: '50'}), 'en-US', t);
  expect(view.cache.slice(0, 2).map(fact => fact.value)).toEqual(['75%', '300']);
  expect(view.outcomes.map(row => [row.value, row.pct])).toEqual([
    ['200', 100],
    ['—', 0],
    ['50', 25],
    ['—', 0],
    ['—', 0],
    ['—', 0]
  ]);
  expect(dnsCounterStats(undefined, 'en-US', t).cache.map(fact => fact.value)).toEqual(['—', '—', '—', '—']);
});
