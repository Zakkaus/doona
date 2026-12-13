import {useContext, useMemo} from 'react';
import {useT, useLang, LOCALE, formatNumber, type Translator} from '../../../i18n';
import {formatBytes, formatBytesFraction, formatCpu, formatDuration, formatRate, localTime} from '../../../i18n/format';
import {useCapabilities, useDatapath, useVersion} from '../../../store';
import {ResourceSamples} from '../../../store/preview';
import type {RuntimeMemory} from '../../../api/model';
import {offered} from '../../../api/capabilities';
import {memoryTone} from '../../../api/selectors';
import {parseU64, pctU64} from '../../../api/u64';
import {window as ringWindow} from '../../../api/rings';
import {kernelTrafficUncounted, trafficRanges, trafficWindow} from '../../../features/shared/traffic';
import {foldCpu, seriesFacts, sparkPoints, sparkWindow, useCpuRing} from '../../../features/shared/widgetSeries';
import {engineStatus} from '../../../features/shared/engineStatus';
import {limitCount} from '../../../features/shared/limitCauses';
import {SettingsContext} from '../../preferences';
import {href} from '../../route';
import {AreaChart, FactStrip, Legend, Spark, usePalette} from '../../../ui/charts';
import {WidgetAreaChart} from '../../../ui/charts/compact';
import {Badge, ContextualHelp, Empty, Kv, Light, Link, Meter, Segmented, TextTooltip, ValueTile} from '../../../ui/ui';
import {readState} from '../../../ui/ModuleState';
import Cpu from '../../../ui/icons/Cpu';
import Download from '../../../ui/icons/Download';
import Home from '../../../ui/icons/Home';
import LinkIcon from '../../../ui/icons/Link';
import MemoryIcon from '../../../ui/icons/Memory';
import Upload from '../../../ui/icons/Upload';
import {historyRanges, registry, type ModuleForm, type Widget} from '../layout';
import {scaleOf} from '../dashboardSizing';
import {sampleCpu} from '../samples';
import {body, type ViewProps} from '../module';
import {useMemoryRead, useRuntimeRead, useTrafficRead} from '../reads';

type Line = {label: string; color: string; values: Array<number | null>};
type Format = (value: number | null | undefined) => string;
// A runtime figure as every form draws it: the tile's value and where it leads, the key-value form's readings, the
// chart forms' lines over the module's window, and the tile's thinned line. Each module reads the live window, so its
// forms differ in drawing only.
type Figures = {
  value: string;
  link: string;
  readings: Array<[string, string]>;
  timestamps: number[];
  lines: Line[];
  fmt: Format;
  widest?: string;
  spark: {timestamps: number[]; values: Array<number | null>; color: string; floor?: number};
  // Cumulative bytes carry when their counter started instead of a chart.
  since?: string;
};
const live = trafficRanges.live.seconds;
const rateText =
  (locale: string): Format =>
  value =>
    formatRate(value == null ? null : value * 1000, locale);

// A chart's legend carries the live value beside its colour, so a charted widget lists the rates once, there.
export const chartedRates = (item: Pick<Widget, 'id' | 'size'>, form: ModuleForm) => registry[item.id].rate === true && form !== 'kv' && item.size !== 'small';
const large = (item: Widget) => item.size === 'large' || item.size === 'wide';

// The traffic modules' read: the live window's rates or connections, by `pick`.
function useTraffic(
  pick: (t: Translator, locale: string, colors: string[]) => {lines: (series: ReturnType<typeof useTrafficRead>['series']) => Line[]; count?: true}
) {
  const t = useT();
  const locale = LOCALE[useLang()];
  const p = usePalette();
  const read = useTrafficRead(live);
  const {lines, count} = pick(t, locale, p.cat);
  // The tile's line is thinned from the same rings as the chart.
  const thinned = useMemo(() => trafficWindow(read.rings, read.samples, live, undefined, sparkPoints), [read.rings, read.samples]);
  const fmt: Format = count ? value => (value == null ? '—' : formatNumber(value, locale)) : rateText(locale);
  return {read, lines: lines(read.series), spark: {timestamps: thinned.timestamps, lines: lines(thinned)}, fmt, locale};
}
const rateModule = (direction: 'download' | 'upload') =>
  body<Figures>({
    use: () => {
      const {read, lines, spark, fmt, locale} = useTraffic((t, _locale, colors) => ({
        lines: series => [
          direction === 'download'
            ? {label: t('ui.download'), color: colors[0], values: series.down}
            : {label: t('ui.upload'), color: colors[3], values: series.up}
        ]
      }));
      const rates = read.runtime.data?.traffic.rates;
      const value = formatRate((direction === 'download' ? rates?.download_bytes_per_second : rates?.upload_bytes_per_second) ?? null, locale);
      return {
        state: read.runtime.state,
        data: {
          value,
          link: href('connections', {tab: 'traffic'}),
          readings: [[lines[0].label, value]],
          timestamps: read.series.timestamps,
          lines,
          fmt,
          widest: formatRate(888e6, locale),
          spark: {timestamps: spark.timestamps, values: spark.lines[0].values, color: lines[0].color, floor: 100}
        }
      };
    },
    views: figureViews(),
    head: ({form}) =>
      form === 'tile' ? {tile: {icon: direction === 'download' ? <Download /> : <Upload />, tint: direction === 'download' ? 1 : 4, kind: 'metric'}} : {},
    chart: 48
  });
export const download = rateModule('download');
export const upload = rateModule('upload');
export const connections = body<Figures>({
  use: () => {
    const {read, lines, spark, fmt} = useTraffic((t, _locale, colors) => ({
      lines: series => [{label: t('act.active'), color: colors[2], values: series.connections}],
      count: true
    }));
    const value = fmt(read.runtime.data?.traffic.connections.total);
    return {
      state: read.runtime.state,
      data: {
        value,
        link: href('connections', {tab: 'list'}),
        readings: [[lines[0].label, value]],
        timestamps: read.series.timestamps,
        lines,
        fmt,
        spark: {timestamps: spark.timestamps, values: spark.lines[0].values, color: lines[0].color}
      }
    };
  },
  views: figureViews(),
  head: ({form}) => (form === 'tile' ? {tile: {icon: <LinkIcon />, tint: 3, kind: 'metric'}} : {}),
  chart: 48
});
export const speed = body<Figures>({
  use: () => {
    const {read, lines, spark, fmt, locale} = useTraffic((t, _locale, colors) => ({
      lines: series => [
        {label: t('ui.download'), color: colors[0], values: series.down},
        {label: t('ui.upload'), color: colors[3], values: series.up}
      ]
    }));
    const rates = read.runtime.data?.traffic.rates;
    const readings: Array<[string, string]> = [
      [lines[0].label, formatRate(rates?.download_bytes_per_second ?? null, locale)],
      [lines[1].label, formatRate(rates?.upload_bytes_per_second ?? null, locale)]
    ];
    return {
      state: read.runtime.state,
      data: {
        value: readings[0][1],
        link: href('connections', {tab: 'traffic'}),
        readings,
        timestamps: read.series.timestamps,
        lines,
        fmt,
        widest: formatRate(888e6, locale),
        spark: {timestamps: spark.timestamps, values: spark.lines[0].values, color: lines[0].color}
      }
    };
  },
  views: figureViews(),
  chart: 48
});
// Cumulative bytes since the counters started; a key-value list only.
export const traffic = body<Figures>({
  use: () => {
    const t = useT();
    const locale = LOCALE[useLang()];
    const runtime = useRuntimeRead();
    const bytes = runtime.data?.traffic.bytes;
    return {
      state: runtime.state,
      data: {
        value: formatBytes(bytes?.download ?? null, locale),
        link: href('connections', {tab: 'traffic'}),
        readings: [
          [t('ui.download'), formatBytes(bytes?.download ?? null, locale)],
          [t('ui.upload'), formatBytes(bytes?.upload ?? null, locale)]
        ],
        timestamps: [],
        lines: [],
        fmt: value => formatBytes(value ?? null, locale),
        spark: {timestamps: [], values: [], color: ''},
        since: t('act.since', {time: localTime(runtime.data?.traffic.counter_since ?? null, locale)})
      }
    };
  },
  views: figureViews()
});
// The backend keeps no CPU history, so CPU draws the session's own polls; a preview with none draws sample ones.
export const cpu = body<Figures>({
  use: () => {
    const t = useT();
    const p = usePalette();
    const runtime = useRuntimeRead();
    const preview = useContext(ResourceSamples);
    const ring = useCpuRing(runtime.data);
    const fallback = !!preview && !ring.fine.length && !ring.coarse.length;
    const series = useMemo(
      () => ringWindow(ring, fallback ? sampleCpu : [], live, foldCpu, preview ? (fallback ? sampleCpu.at(-1)?.time : ring.fine.at(-1)?.time) : undefined),
      [ring, preview, fallback]
    );
    const spark = useMemo(() => sparkWindow(ring, live, foldCpu), [ring]);
    const fmt: Format = value => formatCpu(value ?? null, t);
    const value = fmt(runtime.data?.process.cpu_percent);
    return {
      state: runtime.state,
      data: {
        value,
        link: href('overview'),
        readings: [[t('act.cpu'), value]],
        timestamps: series.samples.map(sample => sample.time),
        lines: [{label: t('act.cpu'), color: p.cat[1], values: series.samples.map(sample => sample.value)}],
        fmt,
        // Percent of one core: the line keeps a 0 to 100 scale and grows only past one busy core.
        spark: {...spark, color: p.cat[1], floor: 100}
      }
    };
  },
  views: figureViews(),
  head: ({form, t}) =>
    form === 'tile' ? {tile: {icon: <Cpu />, tint: 2, kind: 'metric'}, aside: <ContextualHelp title={t('act.cpu')} text={t('act.cpuHelp')} />} : {},
  chart: 48
});

function figureViews() {
  return {tile: FigureTile, area: FigureChart, sparkline: FigureChart, kv: FigureList};
}
// A value tile: the figure, which opens where it is detailed, and its line, with the line's peak and average on a wide
// card. With the lines switched off in the settings the tile shows its figure alone.
function FigureTile({item, data, wide}: ViewProps<Figures>) {
  const t = useT();
  const locale = LOCALE[useLang()];
  const sparklines = useContext(SettingsContext)?.ap.sparklines ?? true;
  const label = t(registry[item.id].label);
  return (
    <ValueTile
      value={
        <Link appearance="link" href={data.link} label={t('ui.valuePair', {label, value: data.value})}>
          <span className="rp-big">{data.value}</span>
        </Link>
      }
      spark={sparklines && <Spark {...data.spark} fmt={data.fmt} locale={locale} />}
      facts={wide && <FactStrip facts={seriesFacts([{label, values: data.spark.values}], data.fmt, t)} />}
    />
  );
}
// The chart forms: a full area chart, or a compact one per series; a rate's chart leaves its readings to the legend.
function FigureChart({item, form, data, wide}: ViewProps<Figures>) {
  const t = useT();
  const locale = LOCALE[useLang()];
  const small = item.size === 'small';
  return (
    <>
      {!chartedRates(item, form) && <Kv compact row={!small} items={small ? data.readings.slice(0, 1) : data.readings} />}
      {!small && (
        <div className="rp-chart-stats">
          <WidgetAreaChart
            size={form === 'sparkline' ? (large(item) ? 'widget' : 'compact') : 'normal'}
            scale={scaleOf(item)}
            label={t(registry[item.id].label)}
            locale={locale}
            timestamps={data.timestamps}
            series={data.lines}
            fmt={value => data.fmt(value)}
            widest={data.widest}
            // Download and upload take a plot each in the full chart.
            split={data.lines.length > 1}
            combine={item.id === 'speed' && !item.split}
          />
          {wide && form === 'sparkline' && <FactStrip facts={seriesFacts(data.lines, value => data.fmt(value), t)} />}
        </div>
      )}
    </>
  );
}
// The key-value form, which a wide card lists the chart's statistics beside.
function FigureList({item, data, wide}: ViewProps<Figures>) {
  const t = useT();
  const small = item.size === 'small';
  const readings = <Kv compact row={!small} items={small ? data.readings.slice(0, 1) : data.readings} />;
  return (
    <>
      {wide && data.lines.length ? (
        <div className="rp-chart-stats">
          {readings}
          <FactStrip facts={seriesFacts(data.lines, value => data.fmt(value), t)} />
        </div>
      ) : (
        readings
      )}
      {data.since && !small && <span className="rp-label rp-counter-since">{data.since}</span>}
    </>
  );
}

// Download and upload over the card's range: live, ten minutes or an hour, the windows the backend's history serves.
type History = {
  lines: Line[];
  timestamps: number[];
  window: {since: number; until: number};
  fmt: Format;
  readings: Array<[string, string]>;
  uncounted: boolean;
};
export const history = body<History>({
  use: item => {
    const t = useT();
    const locale = LOCALE[useLang()];
    const p = usePalette();
    const resources = useCapabilities().data?.resources;
    const read = useTrafficRead(trafficRanges[item.range ?? 'live'].seconds);
    const {series} = read;
    const lines = useMemo(
      () => [
        {label: t('ui.download'), color: p.cat[0], values: series.down},
        {label: t('ui.upload'), color: p.cat[3], values: series.up}
      ],
      [t, p, series]
    );
    const fmt = rateText(locale);
    const rates = read.runtime.data?.traffic.rates;
    const recorded = series.down.some(value => value !== null) || series.up.some(value => value !== null);
    const kept = offered(resources, 'traffic_history', {whileLoading: false});
    return {
      state: readState(kept ? [read.runtime, read.history] : read.runtime, {
        unavailable: read.runtime.state.unavailable,
        empty: recorded ? null : t(kept || resources?.runtime.available ? 'act.emptyHistory' : 'act.noHistory')
      }),
      data: {
        lines,
        timestamps: series.timestamps,
        window: {since: series.since, until: series.until},
        fmt,
        readings: [
          [lines[0].label, formatRate(rates?.download_bytes_per_second ?? null, locale)],
          [lines[1].label, formatRate(rates?.upload_bytes_per_second ?? null, locale)]
        ],
        uncounted: kernelTrafficUncounted(read.runtime.data)
      }
    };
  },
  views: {area: HistoryArea, sparkline: HistoryChart, kv: HistoryList},
  head: ({item, data, surface, change, t}) => ({
    help: data.uncounted ? {title: t('act.traffic'), text: t('ui.trafficUncounted')} : undefined,
    aside: surface === 'dashboard' && (
      <Segmented
        label={t('act.historyRange')}
        value={item.range ?? 'live'}
        onChange={range => change({...item, range: historyRanges.find(id => id === range) ?? 'live'})}
        items={historyRanges.map((id): [string, string] => [id, t(trafficRanges[id].label)])}
      />
    )
  }),
  lines: 1,
  chart: 160
});
function HistoryArea({data}: ViewProps<History>) {
  const t = useT();
  const locale = LOCALE[useLang()];
  return (
    <AreaChart
      legend={<Legend series={data.lines} fmt={data.fmt} />}
      label={t('act.traffic')}
      series={data.lines}
      timestamps={data.timestamps}
      fmt={data.fmt}
      locale={locale}
      fill
      split
      window={data.window}
    />
  );
}
function HistoryChart({item, data, wide}: ViewProps<History>) {
  const t = useT();
  const locale = LOCALE[useLang()];
  return (
    <div className="rp-chart-stats">
      <WidgetAreaChart
        size={large(item) ? 'widget' : 'compact'}
        scale={scaleOf(item)}
        label={t('act.traffic')}
        locale={locale}
        timestamps={data.timestamps}
        series={data.lines}
        fmt={value => data.fmt(value)}
        split
      />
      {wide && <FactStrip facts={seriesFacts(data.lines, value => data.fmt(value), t)} />}
    </div>
  );
}
function HistoryList({item, data, wide}: ViewProps<History>) {
  const t = useT();
  const readings = <Kv compact row={item.size !== 'small'} items={item.size === 'small' ? data.readings.slice(0, 1) : data.readings} />;
  return wide ? (
    <div className="rp-chart-stats">
      {readings}
      <FactStrip facts={seriesFacts(data.lines, value => data.fmt(value), t)} />
    </div>
  ) : (
    readings
  );
}

// Resident memory and the cgroup's use, over the backend's memory history merged with the session's polls. Past the
// narrowest size the readings add the cgroup's use against its limit: a meter in the key-value form, text in a
// chart's, and the limit's absence named where there is no positive limit to measure against. Any form names the OOM
// kills when there were some.
type Memory = {
  memory: RuntimeMemory | undefined;
  rss: boolean;
  cgroup: boolean;
  unlimited: boolean;
  lines: Line[];
  timestamps: number[];
  window: {since: number; until: number};
  sampled: boolean;
  // The tile follows resident memory, or the cgroup's use where the backend reports no resident figure.
  resident: Line;
  value: string;
  fmt: Format;
};
export const memory = body<Memory>({
  use: () => {
    const t = useT();
    const locale = LOCALE[useLang()];
    const p = usePalette();
    const read = useMemoryRead();
    const metrics = useCapabilities().data?.resources.runtime_memory?.metrics ?? [];
    const rss = metrics.includes('process.rss_bytes');
    const cgroup = metrics.includes('cgroup.current_bytes');
    const {series} = read;
    const lines = useMemo(
      () => [
        ...(rss || !cgroup ? [{label: t('act.rss'), color: p.cat[0], values: series.rss}] : []),
        ...(cgroup ? [{label: t('act.cgroup'), color: p.cat[3], values: series.cgroup}] : [])
      ],
      [t, p, series.rss, series.cgroup, rss, cgroup]
    );
    const resident = rss || !cgroup;
    return {
      // The history's failure is the chart's, over the polls it still draws.
      state: readState([read, {data: read.data, loading: false, error: series.error ?? null, refetch: series.retry}], {unavailable: read.state.unavailable}),
      data: {
        memory: read.data,
        rss,
        cgroup,
        // A listed limit that reads null means none is set, as on the overview; an absent one is not reported.
        unlimited: metrics.includes('cgroup.limit_bytes') && read.data?.cgroup?.limit_bytes === null,
        lines,
        timestamps: series.timestamps,
        window: {since: series.since, until: series.until},
        sampled: series.samples.length > 1,
        resident: lines[0],
        value: formatBytes((resident ? read.data?.process?.rss_bytes : read.data?.cgroup?.current_bytes) ?? null, locale),
        fmt: value => formatBytes(value ?? null, locale)
      }
    };
  },
  views: {area: MemoryArea, tile: MemoryTile, sparkline: MemoryReadings, kv: MemoryReadings},
  head: ({form, surface, t}) =>
    form === 'tile'
      ? {tile: {icon: <MemoryIcon />, tint: 5, kind: 'metric'}}
      : form === 'area' && surface === 'dashboard'
        ? {
            aside: (
              <Link appearance="button" quiet small href={href('overview')}>
                {t('act.viewDetails')}
              </Link>
            )
          }
        : {},
  chart: 120
});
function MemoryArea({data}: ViewProps<Memory>) {
  const t = useT();
  const locale = LOCALE[useLang()];
  if (!data.sampled) return <Empty>{t('act.sampling')}</Empty>;
  return (
    <AreaChart
      legend={<Legend series={data.lines} fmt={data.fmt} />}
      label={t('act.memory')}
      series={data.lines}
      timestamps={data.timestamps}
      fmt={data.fmt}
      locale={locale}
      fill
      baseline="auto"
      window={data.window}
    />
  );
}
function MemoryTile({data, wide}: ViewProps<Memory>) {
  const t = useT();
  const locale = LOCALE[useLang()];
  const sparklines = useContext(SettingsContext)?.ap.sparklines ?? true;
  return (
    <ValueTile
      // The value opens the overview, where the cgroup's limit and events sit.
      value={
        <Link appearance="link" href={href('overview')} label={t('ui.valuePair', {label: t('act.memory'), value: data.value})}>
          <span className="rp-big">{data.value}</span>
        </Link>
      }
      spark={sparklines && <Spark values={data.resident.values} timestamps={data.timestamps} color={data.resident.color} fmt={data.fmt} locale={locale} />}
      facts={wide && <FactStrip facts={seriesFacts([data.resident], value => data.fmt(value), t)} />}
    />
  );
}
function MemoryReadings({item, form, surface, data, wide}: ViewProps<Memory>) {
  const t = useT();
  const locale = LOCALE[useLang()];
  const narrow = item.size === 'small';
  const used = data.memory?.cgroup?.current_bytes ?? null;
  const limit = data.memory?.cgroup?.limit_bytes ?? null;
  const limited = (parseU64(limit) ?? 0n) > 0n;
  const share = form === 'kv' && !narrow && limited ? pctU64(used, limit) : null;
  const kills = narrow ? null : parseU64(data.memory?.cgroup?.events?.oom_kill ?? null);
  // The panel's medium size keeps to these readings, and its chart starts at large.
  const charted = form !== 'kv' && !narrow && (surface === 'dashboard' || large(item));
  const bytes = (value: string | null) => formatBytes(value, locale);
  const readings = (
    <>
      <Kv
        compact
        row={!narrow}
        items={[
          ...(data.rss ? [[t('act.rss'), bytes(data.memory?.process?.rss_bytes ?? null)] as [string, string]] : []),
          ...(data.cgroup && share === null && (!narrow || !data.rss)
            ? [[t('act.cgroup'), !narrow && limited ? formatBytesFraction(used, limit, locale, t) : bytes(used)] as [string, string]]
            : []),
          ...(data.cgroup && !narrow && !limited ? [[t('ov.f.cgroupLimit'), t(data.unlimited ? 'ov.noLimit' : 'widgets.notReported')] as [string, string]] : [])
        ]}
      />
      {share !== null && <Meter label={t('act.cgroup')} value={share} valueLabel={formatBytesFraction(used, limit, locale, t)} tone={memoryTone(share)} />}
      {!!kills && <Badge tone="negative">{t('ui.valuePair', {label: t('ov.f.oomKill'), value: formatNumber(kills, locale)})}</Badge>}
      {!data.rss && !data.cgroup && <span className="rp-label">{t('widgets.unavailable')}</span>}
    </>
  );
  const stats = <FactStrip facts={seriesFacts(data.lines, value => data.fmt(value), t)} />;
  return (
    <>
      {form === 'kv' && wide ? (
        <div className="rp-chart-stats">
          <div className="rp-col">{readings}</div>
          {stats}
        </div>
      ) : (
        readings
      )}
      {charted && (
        <div className="rp-chart-stats">
          <WidgetAreaChart
            size={large(item) ? 'widget' : 'compact'}
            scale={scaleOf(item)}
            label={t('act.memory')}
            locale={locale}
            timestamps={data.timestamps}
            series={data.lines}
            fmt={value => data.fmt(value)}
          />
          {wide && stats}
        </div>
      )}
    </>
  );
}

// The engine's state, as System status shows it, its uptime, and how many features run limited, which the status
// line's one link counts and leads to.
type Status = {tone: Parameters<typeof Light>[0]['tone']; text: string; uptime: string; limited: string | null};
export const status = body<Status>({
  use: () => {
    const t = useT();
    const locale = LOCALE[useLang()];
    const capabilities = useCapabilities().data;
    const runtime = useRuntimeRead();
    const datapath = useDatapath(offered(capabilities?.resources, 'datapath', {whileLoading: false}));
    const version = useVersion();
    const limitNotice = useContext(SettingsContext)?.ap.limitNotice ?? true;
    const {tone, text} = engineStatus(runtime.data?.lifecycle.state, datapath.data?.state, '—', t);
    const limited = capabilities && limitNotice ? limitCount(capabilities, version.data) : 0;
    return {
      state: runtime.state,
      data: {
        tone,
        text,
        uptime: formatDuration(runtime.data?.lifecycle.uptime_seconds ?? null, locale),
        limited: limited ? t('act.limited', {n: limited}) : null
      }
    };
  },
  views: {facts: () => null, kv: StatusList},
  head: ({form, surface, data, t}) =>
    form === 'facts' && surface === 'dashboard' ? {tile: {icon: <Home />, tint: 1, kind: 'control'}, aside: <StatusLine status={data} t={t} />} : {},
  lines: 1
});
// The state and one link to System status: to its limits card when features run limited, counting them.
export function StatusLine({status, t}: {status: Status; t: Translator}) {
  return (
    <span className="rp-control-tail">
      <Light tone={status.tone}>{status.text}</Light>
      <Link appearance="button" quiet href={href('overview', status.limited ? {card: 'limits'} : {})}>
        <TextTooltip>{status.limited ?? t('act.viewDetails')}</TextTooltip>
      </Link>
    </span>
  );
}
function StatusList({item, data}: ViewProps<Status>) {
  const t = useT();
  return (
    <>
      <Light tone={data.tone}>{data.text}</Light>
      <Kv compact row={item.size !== 'small'} items={[[t('ov.uptime'), data.uptime]]} />
    </>
  );
}
