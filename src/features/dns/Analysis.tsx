import {formatLatency, localTime} from '../../i18n/format';
import {useMemo, useState, type ReactNode} from 'react';
import {LOCALE, useLang, useT} from '../../i18n';
import {useDnsCacheCard, useDnsStatsTab} from './useDns';
import {MissingData, MissingNotice, useMissing} from '../shared/MissingData';
import {Card, Bar, ChartWait, Empty, ErrorMessage, Kv, Link, Meter, Note, Segmented, SkeletonBody, TextTooltip} from '../../ui/ui';
import type {DnsLogRecord} from '../../api/model';
import {usePalette, Beeswarm, FactStrip, LegendItem, Waffle, type ChartFact, type SwarmPoint} from '../../ui/charts';
import {dnsAnalysis, dnsOutcomes, shortPage, type DnsAnalysis as Analysis, type DnsOutcome} from './stats';
import {dnsCounters, dnsCounterShares} from './counters';
import AlertTriangle from '../../ui/icons/AlertTriangle';
import Clock from '../../ui/icons/Clock';
import Data from '../../ui/icons/Data';
import SpeedFast from '../../ui/icons/SpeedFast';

const labels: Record<DnsOutcome, 'dns.outcome.cached' | 'dns.outcome.answered' | 'dns.outcome.nxdomain' | 'dns.outcome.failed'> = {
  cached: 'dns.outcome.cached',
  answered: 'dns.outcome.answered',
  nxdomain: 'dns.outcome.nxdomain',
  failed: 'dns.outcome.failed'
};

// Where the statistics lead besides the configuration: the cache tab, and the log filtered to a ranked domain or device.
type StatsLinks = {cache: string | null; log: (by: 'domain' | 'device', value: string) => string};

export function DnsStats({enabled, links}: {enabled: boolean | undefined; links: StatsLinks}) {
  const t = useT();
  const {log, counters, cacheListed, configHref} = useDnsStatsTab(enabled);
  // A log switched off in Settings and holding nothing counts as no log.
  const missing = useMissing('dns_log', enabled === false || log.data?.records.length === 0);
  // Without a log the page keeps its cards: honk's counters take the places they can, the others say why they are empty.
  if (enabled === false || missing)
    return (
      <DnsAnalysis
        records={noRecords}
        pending={<Empty>{missing?.text ?? t('dns.logUnavailable')}</Empty>}
        notice={missing ? <MissingNotice notice="dns" missing={missing} /> : <Note>{t('dns.logUnavailable')}</Note>}
        unlogged
        cacheListed={cacheListed}
        counters={counters}
        links={{...links, config: configHref}}
      />
    );
  // Not known yet, or capabilities failed: the page says why above the tabs.
  if (enabled === undefined) return null;
  // A failed log read shows once above the charts it feeds, which only say they have nothing; the cache card reads
  // on its own. A refresh that fails keeps the records read before and says so above them.
  const failed = log.error;
  const pending = log.data ? null : failed ? <Empty>{t('dns.chart.noLog')}</Empty> : true;
  const notice = failed ? (
    <ErrorMessage error={failed} onRetry={log.refetch} />
  ) : shortPage(log.data, log.limit) ? (
    <p className="rp-note">{t('dns.chart.shortPage', {n: log.data!.records.length, limit: log.limit!})}</p>
  ) : null;
  return (
    <DnsAnalysis
      records={log.data?.records ?? noRecords}
      pending={pending}
      notice={notice}
      cacheListed={cacheListed}
      counters={counters}
      links={{...links, config: configHref}}
    />
  );
}
const noRecords: DnsLogRecord[] = [];

function DnsAnalysis({
  records,
  pending,
  notice,
  unlogged = false,
  cacheListed,
  counters,
  links
}: {
  records: DnsLogRecord[];
  // True while the first read is on its way.
  pending: ReactNode | true;
  notice: ReactNode;
  // There is no log, so `pending` says why and honk's counters give the hit rate, failure rate and outcomes.
  unlogged?: boolean;
  cacheListed: boolean;
  // honk's counters, when it offers them.
  counters: ReturnType<typeof useDnsStatsTab>['counters'];
  links: StatsLinks & {config: string | null};
}) {
  const t = useT();
  const p = usePalette();
  const locale = LOCALE[useLang()];
  const a = useMemo(() => dnsAnalysis(records, locale), [records, locale]);
  // Answered takes a category colour, since info and positive are both blue-green in some palettes.
  const colors: Record<DnsOutcome, string> = {cached: p.positive, answered: p.cat[2], nxdomain: p.notice, failed: p.negative};
  const percent = (share: number | null) => t('ui.percent', {n: share === null ? 0 : Math.round(share * 100)});
  // A share is never rounded to 0% or 100% when that would contradict a cell the waffle draws or leaves out.
  const shareText = (count: number, total: number) => {
    const share = total ? count / total : 0;
    return count > 0 && share < 0.005 ? '<' + t('ui.percent', {n: 1}) : count < total && share > 0.995 ? '>' + t('ui.percent', {n: 99}) : percent(share);
  };
  const point = (sample: (typeof a.samples)[number]): SwarmPoint => ({
    id: sample.id,
    value: sample.value,
    color: colors[sample.outcome],
    lines: [sample.name, formatLatency(sample.value, t), t(labels[sample.outcome])]
  });
  // What stands in for each chart the log feeds while it has nothing to draw: its Skeleton while the first read is on
  // its way, or why it is empty. The cache card does not depend on it.
  const loading = pending === true;
  const standIn = (shape: 'block' | 'bars') =>
    loading ? (
      shape === 'bars' ? (
        <SkeletonBody shape="bars" count={7} typical />
      ) : (
        <ChartWait holds="swarm">
          <SkeletonBody shape="block" typical />
        </ChartWait>
      )
    ) : unlogged ? (
      // The reason, centred at the height of the chart it stands for.
      <ChartWait holds={shape === 'bars' ? 'tall' : 'swarm'}>{pending}</ChartWait>
    ) : (
      (pending ?? (a.total < 5 ? <Empty>{t('dns.chart.tooFew')}</Empty> : null))
    );
  const chartStandIn = standIn('block');
  const counted = unlogged && counters?.data ? dnsCounterShares(counters.data) : null;
  const counting = unlogged && !!counters && !counters.data && !counters.error;
  const outcomeColors = [2, 0, 3, 5, 1, 4].map(i => p.cat[i]);
  const known = (value: string) => (unlogged ? '—' : value);
  const facts: ChartFact[] = [
    {label: t('dns.chart.median'), value: known(formatLatency(a.typical, t)), icon: <SpeedFast />, tint: 'c1'},
    {label: t('dns.chart.p95'), value: known(formatLatency(a.slowest, t)), icon: <Clock />, tint: 'c4'},
    {label: t('dns.chart.cacheRate'), value: counted?.hitRate != null ? percent(counted.hitRate) : known(percent(a.cacheRate)), icon: <Data />, tint: 'c2'},
    {
      label: t('dns.chart.failureRate'),
      value: counted?.failureRate != null ? shareText(counted.failed, counted.total) : known(percent(a.failureRate)),
      // The counters cover other queries than the log does, so the figure says which.
      caption: unlogged && counters ? t('dns.chart.failureSinceStart') : undefined,
      icon: <AlertTriangle />,
      tint: 'c5',
      tone: (counted?.failureRate != null ? counted.failed : a.counts.failed) ? 'negative' : undefined
    }
  ];
  return (
    <div className="rp-chart-page">
      {notice}
      {(loading || unlogged || !chartStandIn) && <FactStrip facts={facts} loading={loading || counting} />}
      <div className="rp-g21">
        <Card
          title={unlogged ? t('dns.chart.latency') : t('dns.chart.speed', {n: a.samples.length})}
          note={chartStandIn ? undefined : t('dns.chart.sample', {n: a.total, uncached: a.uncached, upstream: a.samples.length})}
          aside={
            links.config && (
              <Link appearance="link" href={links.config}>
                {t('dns.openConfig')}
              </Link>
            )
          }
        >
          {chartStandIn ?? (
            <>
              <Beeswarm
                label={t('dns.chart.speed', {n: a.samples.length})}
                points={a.samples.map(point)}
                marks={
                  a.typical !== null && a.slowest !== null
                    ? [
                        {value: a.typical, label: t('dns.chart.typical', {value: formatLatency(a.typical, t)})},
                        {value: a.slowest, label: t('dns.chart.slowest', {value: formatLatency(a.slowest, t)})}
                      ]
                    : []
                }
                rows={a.upstreams.map(row => ({
                  id: row.upstream,
                  label: row.upstream,
                  detail: t('dns.chart.upstream', {n: row.samples.length, median: formatLatency(row.median, t)}),
                  points: row.samples.map(point),
                  mark: row.median
                }))}
                fmt={value => formatLatency(value, t)}
              />
              <div className="rp-legend">
                {(['answered', 'nxdomain', 'failed'] as const).map(outcome => (
                  <LegendItem key={outcome} swatch={colors[outcome]} label={t(labels[outcome])} />
                ))}
                <LegendItem swatch={<i className="rp-median-key" aria-hidden="true" />} label={t('dns.chart.medianKey')} />
              </div>
            </>
          )}
        </Card>
        <Card title={t('dns.chart.outcomes')} note={counted ? t('dns.counters.since', {time: localTime(counters!.data!.counter_since, locale)}) : undefined}>
          {counted && counted.total > 0 ? (
            <Waffle
              label={t('dns.chart.outcomes')}
              shares={counted.outcomes.map(({id, label, count}, i) => ({
                id: String(id),
                label: t(label),
                count,
                color: outcomeColors[i],
                text: shareText(count, counted.total)
              }))}
            />
          ) : counting ? (
            <ChartWait holds="swarm">
              <SkeletonBody shape="block" typical />
            </ChartWait>
          ) : (
            (chartStandIn ?? (
              <Waffle
                label={t('dns.chart.outcomes')}
                shares={dnsOutcomes.map(outcome => ({
                  id: outcome,
                  label: t(labels[outcome]),
                  count: a.counts[outcome],
                  color: colors[outcome],
                  text: t('dns.chart.share', {n: a.counts[outcome], share: shareText(a.counts[outcome], a.total)})
                }))}
              />
            ))
          )}
        </Card>
      </div>
      <div className="rp-g21">
        <RankingCard analysis={a} standIn={standIn('bars')} logHref={links.log} />
        <CacheCard listed={cacheListed} href={links.cache} />
      </div>
      {counters && <CountersCard read={counters} />}
    </div>
  );
}

type CountersRead = NonNullable<ReturnType<typeof useDnsStatsTab>['counters']>;

// What honk's DNS engine counted since it started: cache hits and misses, queries it coalesced and how they ended.
function CountersCard({read}: {read: CountersRead}) {
  const t = useT();
  const locale = LOCALE[useLang()];
  const groups = useMemo(() => (read.data ? dnsCounters(read.data, locale, t) : null), [read.data, locale, t]);
  return (
    <Card title={t('dns.counters.title')} note={read.data ? t('dns.counters.since', {time: localTime(read.data.counter_since, locale)}) : undefined}>
      {groups ? (
        <div className="rp-g3">
          {groups.map(group => (
            <div key={group.id} className="rp-list">
              <span className="rp-label">{group.title}</span>
              <Kv items={group.rows} />
            </div>
          ))}
        </div>
      ) : read.error ? (
        <ErrorMessage error={read.error} onRetry={read.refetch} />
      ) : (
        <SkeletonBody shape="rows" typical />
      )}
    </Card>
  );
}

// How full the cache is, from the usage the backend reports, and what kinds of answer it keeps.
function CacheCard({listed, href}: {listed: boolean; href: string | null}) {
  const t = useT();
  const {ref, ...vm} = useDnsCacheCard(listed);
  return (
    <Card
      ref={ref}
      title={t('dns.chart.cache')}
      note={vm.state === 'ready' ? vm.card?.note : undefined}
      aside={
        listed &&
        href && (
          <Link appearance="link" href={href}>
            {t('dns.viewCache')}
          </Link>
        )
      }
    >
      {vm.state === 'unlisted' ? (
        <MissingData id="dns_cache">
          <Empty>{t('dns.cacheUnavailable')}</Empty>
        </MissingData>
      ) : vm.state === 'unavailable' ? (
        <Empty>{t('dns.cacheBusy')}</Empty>
      ) : vm.state === 'error' ? (
        <ErrorMessage error={vm.error} onRetry={vm.retry} />
      ) : !vm.card ? (
        <SkeletonBody shape="rows" typical />
      ) : (
        <>
          <div className="rp-form">
            {vm.card.meter && <Meter label={t('dns.chart.usage')} {...vm.card.meter} />}
            <Kv items={vm.card.facts.map(fact => ({...fact, wide: true}))} />
          </div>
          <Note>{vm.card.kept}</Note>
        </>
      )}
    </Card>
  );
}

// Who asks the most, or what is asked the most, as the activity page ranks traffic.
function RankingCard({analysis, standIn, logHref}: {analysis: Analysis; standIn: ReactNode; logHref: StatsLinks['log']}) {
  const t = useT();
  const p = usePalette();
  const [by, setBy] = useState('device');
  const ranking = by === 'device' ? analysis.devices : analysis.domains;
  const top = ranking.top[0]?.count ?? 1;
  return (
    <Card
      title={t('dns.chart.ranking')}
      aside={
        !standIn && (
          <Segmented
            label={t('dns.chart.ranking')}
            value={by}
            onChange={setBy}
            items={[
              ['device', t('dns.chart.byDevice')],
              ['domain', t('dns.chart.byDomain')]
            ]}
          />
        )
      }
    >
      {standIn ?? (
        <>
          <div className="rp-list">
            {ranking.top.map(item => (
              <Bar
                key={item.key ?? ''}
                // A row opens the log filtered to it; the resolver's own lookups have no device to filter by.
                label={
                  item.key === null ? (
                    t('dns.chart.resolver')
                  ) : (
                    <Link appearance="link" href={logHref(by === 'device' ? 'device' : 'domain', item.key)}>
                      <TextTooltip>{item.key}</TextTooltip>
                    </Link>
                  )
                }
                value={t('dns.chart.count', {n: item.count})}
                pct={(item.count / top) * 100}
                color={by === 'device' ? p.cat[0] : p.cat[3]}
              />
            ))}
          </div>
          {ranking.rest > 0 && <p className="rp-note">{t('dns.chart.rest', {n: ranking.rest})}</p>}
        </>
      )}
    </Card>
  );
}
