import type {DnsLogList, DnsLogRecord} from '../../api/model';
import {percentile} from '../../ui/charts/layout';
import type {Translator} from '../../i18n';
import {compareNames, formatLatency} from '../../i18n/format';
import type {dnsCounterShares} from './counters';
import {ranked} from '../shared/ranked';

// Mutually exclusive outcomes: a cache hit counts as that whatever its status, then uncached records by status.
export const dnsOutcomes = ['cached', 'answered', 'nxdomain', 'failed'] as const;
export type DnsOutcome = (typeof dnsOutcomes)[number];
const outcomeOf = (record: DnsLogRecord): DnsOutcome =>
  record.cached ? 'cached' : record.status === 'NOERROR' ? 'answered' : record.status === 'NXDOMAIN' ? 'nxdomain' : 'failed';

export type LatencySample = {id: string; value: number; outcome: DnsOutcome; name: string; upstream: string};
type UpstreamLatency = {upstream: string; median: number; samples: LatencySample[]};

// What the loaded records say about speed and outcomes. Latency only counts uncached lookups that reached an
// upstream, since a cache hit or a failure before sending measures nothing about the upstream.
export function dnsAnalysis(records: DnsLogRecord[], locale: string) {
  const counts: Record<DnsOutcome, number> = {cached: 0, answered: 0, nxdomain: 0, failed: 0};
  const samples: LatencySample[] = [];
  for (const record of records) {
    const outcome = outcomeOf(record);
    counts[outcome]++;
    if (!record.cached && record.upstream !== null)
      samples.push({id: record.id, value: record.elapsed_ms, outcome, name: record.question.name, upstream: record.upstream});
  }
  const sorted = samples.map(sample => sample.value).sort((a, b) => a - b);
  const byUpstream = new Map<string, LatencySample[]>();
  for (const sample of samples) {
    const list = byUpstream.get(sample.upstream);
    if (list) list.push(sample);
    else byUpstream.set(sample.upstream, [sample]);
  }
  const upstreams: UpstreamLatency[] = [...byUpstream].map(([upstream, list]) => ({
    upstream,
    median: percentile(
      list.map(sample => sample.value).sort((a, b) => a - b),
      50
    )!,
    samples: list
  }));
  upstreams.sort((a, b) => b.samples.length - a.samples.length || compareNames(locale)(a.upstream, b.upstream));
  const uncached = records.length - counts.cached;
  return {
    domains: ranked(
      records.map(record => record.question.name.replace(/\.$/, '')),
      8
    ),
    // A record without a source was asked by the resolver itself.
    devices: ranked(
      records.map(record => (record.src === null ? null : clientAddress(record.src))),
      8
    ),
    total: records.length,
    counts,
    uncached,
    samples,
    typical: percentile(sorted, 50),
    slowest: percentile(sorted, 95),
    // A failure is a lookup that got no answer; NXDOMAIN is an answer.
    failureRate: uncached ? counts.failed / uncached : null,
    cacheRate: records.length ? counts.cached / records.length : null,
    upstreams
  };
}
export type DnsAnalysis = ReturnType<typeof dnsAnalysis>;

const percent = (share: number | null, t: Translator) => t('ui.percent', {n: share === null ? 0 : Math.round(share * 100)});
// A share is never rounded to 0% or 100% when that would contradict a cell the waffle draws or leaves out.
export function shareText(count: number, total: number, t: Translator) {
  const share = total ? count / total : 0;
  return count > 0 && share < 0.005 ? '<' + t('ui.percent', {n: 1}) : count < total && share > 0.995 ? '>' + t('ui.percent', {n: 99}) : percent(share, t);
}

// The headline figures. Without a log, `counted` gives the ones honk's counters know and the others read a dash.
export function dnsFacts(a: DnsAnalysis, counted: ReturnType<typeof dnsCounterShares> | null, unlogged: boolean, t: Translator) {
  const known = (value: string) => (unlogged ? '—' : value);
  return {
    median: known(formatLatency(a.typical, t)),
    p95: known(formatLatency(a.slowest, t)),
    cacheRate: counted?.hitRate != null ? percent(counted.hitRate, t) : known(percent(a.cacheRate, t)),
    failureRate: counted?.failureRate != null ? shareText(counted.failed, counted.total, t) : known(percent(a.failureRate, t)),
    failed: (counted?.failureRate != null ? counted.failed : a.counts.failed) > 0
  };
}

// The client's address without its port; IPv6 stays in its brackets.
export const clientAddress = (src: string) => src.replace(/:\d+$/, '');

// A page that stops before the log does with fewer records than asked for: the backend cut it to fit one response.
export const shortPage = (list: DnsLogList | undefined, limit: number | undefined) => !!list?.next_cursor && limit !== undefined && list.records.length < limit;
