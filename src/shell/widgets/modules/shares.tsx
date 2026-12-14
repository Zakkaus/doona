import {useMemo} from 'react';
import {useT, useLang, LOCALE, formatNumber, type Translator} from '../../../i18n';
import {formatBytes, formatLatency, localTime} from '../../../i18n/format';
import {useCapabilities, useDeviceAliases, useRuntimeOutbounds} from '../../../store';
import {connectionRows, outboundLabel, outboundUsage} from '../../../api/selectors';
import {addU64} from '../../../api/u64';
import {connectionRanking} from '../../../features/shared/ranking';
import {outboundColor} from '../../../features/activity/widgets';
import {dnsAnalysis, dnsOutcomes, type LatencySample} from '../../../features/dns/widgets';
import {ranked} from '../../../features/shared/ranked';
import {href} from '../../route';
import {Beeswarm, ShareBars, ShareDonut, ShareList, ShareWaffle, usePalette, type ShareData} from '../../../ui/charts';
import {Badge, Kv, Segmented} from '../../../ui/ui';
import {readState} from '../../../ui/ModuleState';
import {contentLimit, registry, type Widget} from '../layout';
import {body, view, type ViewProps} from '../module';
import {useConnectionsRead, useDnsRead, useOutboundsRead} from '../reads';

// One share chart for every module that splits a total: donut, waffle, ranked bars or key-value rows, by form. A share
// whose name can repeat, such as a device's, brings an id that does not; one with `link` opens where it is listed.
// A null count is one the backend did not report: the row stays, its value a dash, outside the total. `note` is a fact
// every form shows beside the value, as an outbound's failures.
type Share = {id?: string; name: string; count: number | null; percent?: number; color?: string; link?: string; share?: string; note?: string};
// The shares with a value, an unknown one or a note, each with its percentage of the known total unless it brings its
// own, and a colour; a share of nothing to tell is left out.
export function shareRows(rows: Share[], colors: readonly string[]) {
  rows = rows.filter(row => row.count !== 0 || row.note);
  const total = rows.reduce((sum, row) => sum + (row.count ?? 0), 0);
  return {
    total,
    rows: rows.map((row, i) => ({...row, pct: row.percent ?? (total ? ((row.count ?? 0) / total) * 100 : 0), color: row.color ?? colors[i % colors.length]}))
  };
}
type Shares = {rows: Array<Share & {id: string; pct: number; color: string; value: string; text: string}>; total: string; note?: string | null};
// The rows a list shows: its row count, or its size's limit.
const rowLimit = (item: Widget) => item.rows ?? contentLimit(item.size);
function useShares(rows: Share[], bytes: boolean): Pick<Shares, 'rows' | 'total'> {
  const locale = LOCALE[useLang()];
  const p = usePalette();
  const format = (value: number) => (bytes ? formatBytes(value, locale) : formatNumber(value, locale));
  const {total, rows: shown} = shareRows(rows, p.cat);
  const t = useT();
  return {
    total: format(total),
    rows: shown.map(row => {
      const value = row.count === null ? '—' : format(row.count);
      return {...row, id: row.id ?? row.name, value, text: row.note ? t('ui.aside', {text: value, note: row.note}) : value};
    })
  };
}
// The rows a list shows; a split of fixed categories has no row count on the dashboard and lists every one.
function shareData({item, surface, data}: ViewProps<Shares>, t: Translator): ShareData {
  return {
    label: t(registry[item.id].label),
    rows: data.rows,
    total: data.total,
    limit: surface === 'dashboard' && !registry[item.id].rows ? undefined : rowLimit(item),
    note: data.note,
    small: item.size === 'small'
  };
}
const shareViews = {
  donut: view(ShareDonut, shareData),
  waffle: view(ShareWaffle, shareData),
  ranked: view(ShareBars, shareData),
  list: view(ShareList, shareData)
};

// Devices or domains by the bytes they downloaded over the connections listed now.
export const ranking = body<Shares & {truncated: boolean}>({
  use: item => {
    const t = useT();
    const list = useConnectionsRead();
    const aliases = useDeviceAliases();
    const by = item.by ?? 'dev';
    const limit = rowLimit(item);
    const rows = useMemo(() => {
      // The ranking and its percentages are over every device or host; what the card does not list folds into Other, so
      // the slices, the percentages and the total share one whole.
      const all = connectionRanking(list.data, by, Infinity, aliases);
      const keep = Math.max(1, limit - 1);
      const [top, rest] = all.length > limit ? [all.slice(0, keep), all.slice(keep)] : [all, []];
      const restBytes = addU64(...rest.map(row => row.download));
      const restPercent = rest.reduce<number | null>((sum, row) => (sum === null || row.percent === null ? null : sum + row.percent), 0);
      return [
        ...top.map(row => ({
          id: row.name,
          name: row.label,
          count: row.download === null ? null : Number(row.download),
          percent: row.percent ?? undefined,
          share: row.percent === null ? undefined : t('ui.percent', {n: row.percent}),
          link: href('connections', by !== 'dev' ? {q: row.name} : row.mac ? {mac: row.name} : {src: row.name})
        })),
        ...(rest.length
          ? [
              {
                id: '\0other',
                name: t('dashboard.other'),
                count: restBytes === null ? null : Number(restBytes),
                percent: restPercent === null ? undefined : Math.round(restPercent * 100) / 100,
                share: restPercent === null ? undefined : t('ui.percent', {n: Math.round(restPercent * 100) / 100})
              }
            ]
          : [])
      ];
    }, [list.data, by, limit, aliases, t]);
    const shares = useShares(rows, true);
    return {
      state: {...list.state, empty: list.data && !shares.rows.length ? t('act.rankingEmpty') : null},
      data: {...shares, truncated: !!list.data?.truncated}
    };
  },
  views: {ranked: shareViews.ranked, donut: shareViews.donut, list: shareViews.list},
  head: ({item, data, surface, change, t}) =>
    surface === 'dashboard'
      ? {
          aside: (
            <span className="rp-cluster">
              {data.truncated && (
                <Badge tone="warn" tip={t('act.rankingTruncated')}>
                  {t('act.truncated')}
                </Badge>
              )}
              <Segmented
                label={t('widgets.rankBy')}
                value={item.by ?? 'dev'}
                onChange={by => change({...item, by: by === 'domain' ? 'domain' : 'dev'})}
                items={[
                  ['dev', t('act.devices')],
                  ['domain', t('act.domains')]
                ]}
              />
            </span>
          ),
          menu: {actions: [{label: t('act.viewDetails'), href: href('connections', {tab: 'list'})}]}
        }
      : {},
  lines: 4
});
// Each outbound's downloaded bytes since the counters started, its failures beside them, and the share that went through
// a proxy against direct.
export const outbounds = body<Shares>({
  use: () => {
    const t = useT();
    const locale = LOCALE[useLang()];
    const p = usePalette();
    const resource = useOutboundsRead();
    const usage = useMemo(() => outboundUsage(resource.data), [resource.data]);
    const rows = useMemo(
      () =>
        usage.rows.map((row, i) => ({
          name: outboundLabel(row.name, t),
          count: row.bytes === null ? null : Number(row.bytes),
          color: outboundColor(row, i, p),
          note: row.errors ? t('widgets.failures', {n: Number(row.errors)}) : undefined,
          // The connections through this outbound now; the usage counts since the counters started.
          link: href('connections', {out: row.name})
        })),
      [usage, t, p]
    );
    const shares = useShares(rows, true);
    const direct = usage.rows.filter(row => row.kind === 'builtin').reduce((sum, row) => sum + (row.name === 'direct' ? (row.bytes ?? 0n) : 0n), 0n);
    const total = usage.total ?? 0n;
    const proxied = total ? Math.round((Number(total - direct) / Number(total)) * 100) : null;
    return {
      state: {...resource.state, empty: resource.data && !shares.rows.length ? t('ui.empty') : null},
      data: {
        ...shares,
        note:
          resource.data &&
          [
            proxied === null ? null : t('widgets.proxiedShare', {proxy: proxied, direct: 100 - proxied}),
            t('act.since', {time: localTime(resource.data.counter_since, locale)})
          ]
            .filter(Boolean)
            .join(t('ui.listSeparator'))
      }
    };
  },
  views: shareViews,
  chart: 136
});
// Connections listed now, by outbound or by network; the rest of the list folds into Other past the card's rows.
const connectionModule = (by: 'outbound' | 'network') =>
  body<Shares>({
    use: item => {
      const t = useT();
      const resource = useConnectionsRead();
      // Connection statistics work without outbound traffic; the colours come only from a backend that has it.
      const outboundsAvailable = useCapabilities().data?.resources.runtime_outbounds.available === true;
      const usage = useRuntimeOutbounds(by === 'outbound' && outboundsAvailable);
      const palette = usePalette();
      const limit = by === 'network' ? Infinity : rowLimit(item);
      const rows = useMemo(() => {
        const colors = new Map(outboundUsage(usage.data).rows.map((row, i) => [row.name, outboundColor(row, i, palette)]));
        const summary = ranked(
          connectionRows(resource.data).map(row => (by === 'outbound' ? row.outbound : row.network)),
          limit
        );
        return [
          ...summary.top.map(row => ({
            name: by === 'outbound' ? outboundLabel(row.key, t) : (row.key ?? '—'),
            count: row.count,
            color: by === 'outbound' ? colors.get(row.key ?? '') : undefined
          })),
          ...(summary.rest ? [{name: t('dashboard.other'), count: summary.rest}] : [])
        ];
      }, [resource.data, usage.data, palette, t, limit]);
      const shares = useShares(rows, false);
      return {
        state: {...resource.state, empty: resource.data && !shares.rows.length ? t('dashboard.noConnections') : null},
        data: {...shares, note: resource.data?.truncated ? t('widgets.sampled') : null}
      };
    },
    views: shareViews
  });
export const connectionOutbounds = connectionModule('outbound');
// DNS answers by outcome, over the lookups the log keeps.
export const dnsAnswers = body<Shares>({
  use: () => {
    const t = useT();
    const locale = LOCALE[useLang()];
    const resource = useDnsRead();
    const analysis = useMemo(() => dnsAnalysis(resource.data?.records ?? [], locale), [resource.data, locale]);
    const shares = useShares(
      dnsOutcomes.map(outcome => ({name: t(`dns.outcome.${outcome}`), count: analysis.counts[outcome]})),
      false
    );
    return {
      state: {...resource.state, empty: resource.data && !shares.rows.length ? t('dashboard.noQueries') : null},
      data: {...shares, note: analysis.total > 0 ? t('dashboard.dnsSample', {n: analysis.total}) : null}
    };
  },
  views: shareViews
});
// Lookups that reached an upstream: their median and p95, a swarm of them and, tall, one strip per upstream.
type DnsLatency = ReturnType<typeof dnsAnalysis>;
export const dnsLatency = body<DnsLatency>({
  use: () => {
    const t = useT();
    const locale = LOCALE[useLang()];
    const resource = useDnsRead();
    const analysis = useMemo(() => dnsAnalysis(resource.data?.records ?? [], locale), [resource.data, locale]);
    return {
      state: readState(resource, {
        missing: resource.state.missing === 'unsupported' ? 'unsupported' : null,
        empty: resource.data && analysis.samples.length < 5 ? t('dashboard.dnsSample', {n: analysis.total}) : null
      }),
      data: analysis
    };
  },
  views: {dots: DnsSwarm, kv: DnsReadings}
});
// The median and p95 alone.
function DnsReadings({item, data: analysis}: ViewProps<DnsLatency>) {
  const t = useT();
  const facts: Array<[string, string]> = [
    [t('dns.chart.median'), formatLatency(analysis.typical, t)],
    [t('dns.chart.p95'), formatLatency(analysis.slowest, t)]
  ];
  return <Kv compact row={item.size !== 'small'} items={facts.slice(0, item.size === 'small' ? 1 : 2)} />;
}
// The readings over a swarm of the lookups and, tall, a strip per upstream.
function DnsSwarm(props: ViewProps<DnsLatency>) {
  const {item, surface, data: analysis} = props;
  const t = useT();
  const p = usePalette();
  const point = (sample: LatencySample) => ({id: sample.id, value: sample.value, color: p.cat[2], lines: [sample.name, formatLatency(sample.value, t)]});
  const tall = surface === 'panel' ? item.size === 'large' : item.height === 'tall';
  return (
    <>
      <DnsReadings {...props} />
      {item.size !== 'small' && (
        <Beeswarm
          label={t('widgets.dnsLatency')}
          points={analysis.samples.map(point)}
          rows={
            tall
              ? analysis.upstreams.map(row => ({
                  id: row.upstream,
                  label: row.upstream,
                  detail: t('dns.chart.upstream', {n: row.samples.length, median: formatLatency(row.median, t)}),
                  points: row.samples.map(point),
                  mark: row.median
                }))
              : []
          }
          fmt={value => formatLatency(value, t)}
          maxHeight={surface === 'panel' ? 96 : item.height === 'short' ? 120 : undefined}
        />
      )}
    </>
  );
}
