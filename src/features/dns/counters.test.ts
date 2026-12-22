import {expect, it} from 'vitest';
import type {HonkDnsStats} from '../../api/model';
import {translate, type Translator} from '../../i18n';
import {dnsCounters, dnsCounterShares} from './counters';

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

it('gives the hit rate and the outcomes a page without a log shows', () => {
  const view = dnsCounterShares(stats({cache_hit: '300', cache_miss: '100', outcome_positive: '200', outcome_nxdomain: '50'}));
  expect(view.hitRate).toBe(0.75);
  expect(view.outcomes.map(row => row.count)).toEqual([200, 0, 50, 0, 0, 0]);
  expect(view.total).toBe(250);
  expect(dnsCounterShares(stats({cache_hit: '300'})).hitRate).toBeNull();
});

it('counts SERVFAIL and errors as failures of all queries', () => {
  const outcomes = {outcome_positive: '150', outcome_nodata: '10', outcome_nxdomain: '10', outcome_servfail: '15', outcome_rejected: '10', outcome_error: '5'};
  expect(dnsCounterShares(stats(outcomes)).failureRate).toBe(0.1);
  const none = Object.fromEntries(Object.keys(outcomes).map(counter => [counter, '0']));
  expect(dnsCounterShares(stats(none)).failureRate).toBeNull();
  const {outcome_nodata, ...missing} = outcomes;
  expect(dnsCounterShares(stats(missing)).failureRate).toBeNull();
  expect(dnsCounterShares(stats({...outcomes, outcome_nodata: '-1'})).failureRate).toBeNull();
});
