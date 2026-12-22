import {useContext, useMemo, useState, type ComponentType, type ReactNode} from 'react';
import {useT, useLang, LOCALE, formatNumber, type Translator} from '../../../i18n';
import {formatBytes, formatBytesFraction, formatCpu, formatDuration, formatRate, localTime} from '../../../i18n/format';
import {useCapabilities, useVersion} from '../../../store';
import type {RuntimeMemory} from '../../../api/model';
import {offered} from '../../../api/capabilities';
import {memoryTone} from '../../../api/selectors';
import {parseU64, pctU64} from '../../../api/u64';
import {kernelTrafficUncounted, trafficRanges, trafficWindow} from '../../../features/shared/traffic';
import {seriesFacts, sparkPoints} from '../../../features/shared/widgetSeries';
import {engineStatus} from '../../../features/shared/engineStatus';
import {limitCount} from '../../../features/shared/limitCauses';
import {SettingsContext} from '../../preferences';
import {useNotices} from '../../../features/activity/widgets';
import {href} from '../../route';
import {FactStrip, SeriesArea, SeriesBars, SeriesLine, SeriesTable, Spark, usePalette, type SeriesData} from '../../../ui/charts';
import {WidgetAreaChart} from '../../../ui/charts/compact';
import {Badge, ContextualHelp, Kv, Light, Link, Meter, Segmented, TileNote, TileNoteParts, ValueTile} from '../../../ui/ui';
import {MissingDash, missingFrom, readState, type MissingReason} from '../../../ui/ModuleState';
import Download from '../../../ui/icons/Download';
import Home from '../../../ui/icons/Home';
import LinkIcon from '../../../ui/icons/Link';
import Upload from '../../../ui/icons/Upload';
import {canonicalForm, historyRanges, registry, type ModuleForm, type Surface, type Widget} from '../layout';
import {scaleOf} from '../dashboardSizing';
import {body, view, type ViewProps} from '../module';
import {useMemoryRead, useRuntimeRead, useTrafficRead} from '../reads';

type Line = {label: string; color: string; values: Array<number | null>; peak?: number | null};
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
  locale: string;
  widest?: string;
  spark: {timestamps: number[]; values: Array<number | null>; color: string; floor?: number};
  // Cumulative bytes carry when their counter started instead of a chart.
  since?: string;
  // The tile lists the readings after its value, as the connections' TCP and UDP counts.
  split?: true;
  // Why the value reads a dash, when the backend answered without it.
  missing?: MissingReason;
};
// The readings with the value's dash saying why it is missing.
function shownReadings({readings, missing}: Figures): Array<[string, ReactNode]> {
  return missing ? readings.map(([label, value], i): [string, ReactNode] => [label, i ? value : <MissingDash reason={missing} />]) : readings;
}
const live = trafficRanges.live.seconds;
const rateText =
  (locale: string): Format =>
  value =>
    formatRate(value == null ? null : value * 1000, locale);

// A chart's legend carries the live value beside its colour, so a charted widget lists the rates once, there.
export const chartedRates = (item: Pick<Widget, 'id' | 'size'>, form: ModuleForm) => registry[item.id].rate === true && form !== 'kv' && item.size !== 'small';
// Whether a form draws a chart, so whether it needs the backend's history: the key-value list and a small sparkline draw readings only.
const drawsChart = (size: Widget['size'], form: ModuleForm) => form !== 'kv' && !(form === 'sparkline' && size === 'small');
const large = (item: Widget) => item.size === 'large' || item.size === 'wide';

// The traffic modules' read: the live window's rates or connections, by `pick`.
function useTraffic(
  item: Widget,
  surface: Surface,
  pick: (t: Translator, locale: string, colors: string[]) => {lines: (series: ReturnType<typeof useTrafficRead>['series']) => Line[]; count?: true}
) {
  const t = useT();
  const locale = LOCALE[useLang()];
  const p = usePalette();
  // Only a form that draws a line reads the backend's history; the key-value list keeps the session's samples for its statistics.
  const read = useTrafficRead(live, {history: drawsChart(item.size, canonicalForm(item, surface))});
  const {lines, count} = pick(t, locale, p.cat);
  // The tile's line is thinned from the same rings as the chart.
  const thinned = useMemo(() => trafficWindow(read.rings, read.samples, live, undefined, sparkPoints), [read.rings, read.samples]);
  const fmt: Format = count ? value => (value == null ? '—' : formatNumber(value, locale)) : rateText(locale);
  return {read, lines: lines(read.series), spark: {timestamps: thinned.timestamps, lines: lines(thinned)}, fmt, locale};
}
const rateModule = (direction: 'download' | 'upload') =>
  body<Figures>({
    use: (item, _change, surface) => {
      const {read, lines, spark, fmt, locale} = useTraffic(item, surface, (t, _locale, colors) => ({
        lines: series => [
          direction === 'download'
            ? {label: t('ui.download'), color: colors[0], values: series.down}
            : {label: t('ui.upload'), color: colors[3], values: series.up}
        ]
      }));
      const rates = read.runtime.data?.traffic.rates;
      const rate = (direction === 'download' ? rates?.download_bytes_per_second : rates?.upload_bytes_per_second) ?? null;
      const value = formatRate(rate, locale);
      return {
        state: read.runtime.state,
        data: {
          value,
          link: href('connections', {tab: 'traffic'}),
          readings: [[lines[0].label, value]],
          timestamps: read.series.timestamps,
          lines,
          fmt,
          locale,
          widest: formatRate(888e6, locale),
          spark: {timestamps: spark.timestamps, values: spark.lines[0].values, color: lines[0].color, floor: 100},
          // A runtime read that answered without the rate (`rates: null`) lacks it; a zero rate is a value.
          ...(read.runtime.data && rate === null && {missing: 'unsupported' as const})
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
  use: (item, _change, surface) => {
    const {read, lines, spark, fmt, locale} = useTraffic(item, surface, (t, _locale, colors) => ({
      lines: series => [{label: t('act.active'), color: colors[2], values: series.connections}],
      count: true
    }));
    const counts = read.runtime.data?.traffic.connections;
    const value = fmt(counts?.total);
    return {
      state: read.runtime.state,
      data: {
        value,
        link: href('connections', {tab: 'list'}),
        readings: [
          [lines[0].label, value],
          ['TCP', fmt(counts?.tcp)],
          ['UDP', fmt(counts?.udp)]
        ],
        timestamps: read.series.timestamps,
        lines,
        fmt,
        locale,
        spark: {timestamps: spark.timestamps, values: spark.lines[0].values, color: lines[0].color},
        split: true
      }
    };
  },
  views: figureViews(),
  head: ({form}) => (form === 'tile' ? {tile: {icon: <LinkIcon />, tint: 3, kind: 'metric'}} : {}),
  chart: 48
});
export const speed = body<Figures>({
  use: (item, _change, surface) => {
    const {read, lines, spark, fmt, locale} = useTraffic(item, surface, (t, _locale, colors) => ({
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
        locale,
        widest: formatRate(888e6, locale),
        spark: {timestamps: spark.timestamps, values: spark.lines[0].values, color: lines[0].color}
      }
    };
  },
  views: chartViews(),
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
        locale,
        spark: {timestamps: [], values: [], color: ''},
        since: t('act.since', {time: localTime(runtime.data?.traffic.counter_since ?? null, locale)})
      }
    };
  },
  views: {kv: FigureList}
});
// The forms a figure's registry entry lists, the value tile first for those that offer it.
function figureViews() {
  return {tile: FigureTile, ...chartViews()};
}
function chartViews() {
  return {
    area: FigureArea,
    sparkline: FigureChart,
    line: view(SeriesLine, figureSeries),
    bars: view(SeriesBars, figureSeries),
    table: view(SeriesTable, figureSeries),
    kv: FigureList
  };
}
// The figure's lines as a time series; the legend carries each line's live value.
function figureSeries({item, data}: ViewProps<Figures>, t: Translator): SeriesData {
  return {
    label: t(registry[item.id].label),
    series: data.lines,
    timestamps: data.timestamps,
    fmt: data.fmt,
    locale: data.locale,
    period: t('ui.time'),
    widest: data.widest,
    // Download and upload take a plot each in the area chart.
    split: data.lines.length > 1
  };
}
// A value tile: the figure, which opens where it is detailed, and its line, with the line's peak and average on a wide
// card. With the lines switched off in the settings the tile shows its figure alone.
function FigureTile({item, data, wide}: ViewProps<Figures>) {
  const t = useT();
  const locale = LOCALE[useLang()];
  const sparklines = useContext(SettingsContext)?.ap.sparklines ?? true;
  const label = t(registry[item.id].label);
  // The sample under the pointer on the line, which the figure reads out, until the pointer leaves. A poll that drops the sample, or lines switched off, reads the live value again.
  const [picked, setRead] = useState<number | null>(null);
  const {timestamps, values} = data.spark;
  const read = sparklines && picked !== null && values[picked] != null && Number.isFinite(timestamps[picked]) ? picked : null;
  const shown = read === null ? data.value : data.fmt(values[read]);
  return (
    <ValueTile
      value={
        // A missing value is its dash, whose tooltip says why, not a link to a figure there is not.
        data.missing && read === null ? (
          <span className="rp-big">
            <MissingDash reason={data.missing} />
          </span>
        ) : (
          <Link appearance="link" href={data.link} label={t('ui.valuePair', {label, value: data.value})}>
            <span className="rp-big">{shown}</span>
          </Link>
        )
      }
      spark={sparklines && <Spark {...data.spark} fmt={data.fmt} locale={locale} onRead={setRead} />}
      facts={
        data.split ? (
          <FactStrip facts={data.readings.slice(1).map(([label, value]) => ({label, value}))} />
        ) : (
          wide && <FactStrip facts={seriesFacts([{label, values: data.spark.values}], data.fmt, t)} />
        )
      }
    />
  );
}
// The area chart, filling the card, under the readings a rate's legend does not carry.
function FigureArea(props: ViewProps<Figures>) {
  const t = useT();
  const {item, form, data} = props;
  return (
    <>
      {!chartedRates(item, form) && <Kv compact row items={shownReadings(data)} />}
      <SeriesArea {...figureSeries(props, t)} />
    </>
  );
}
// The sparkline form: a compact chart per series; a rate's chart leaves its readings to the legend.
function FigureChart({item, form, data, wide}: ViewProps<Figures>) {
  const t = useT();
  const locale = LOCALE[useLang()];
  const small = item.size === 'small';
  return (
    <>
      {!chartedRates(item, form) && <Kv compact row={!small} items={small ? shownReadings(data).slice(0, 1) : shownReadings(data)} />}
      {drawsChart(item.size, form) && (
        <div className="rp-chart-stats">
          <WidgetAreaChart
            size={large(item) ? 'widget' : 'compact'}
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
  const readings = <Kv compact row={!small} items={small ? shownReadings(data).slice(0, 1) : shownReadings(data)} />;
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
  locale: string;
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
        {label: t('ui.download'), color: p.cat[0], values: series.down, peak: series.peak.down},
        {label: t('ui.upload'), color: p.cat[3], values: series.up, peak: series.peak.up}
      ],
      [t, p, series]
    );
    const fmt = rateText(locale);
    const rates = read.runtime.data?.traffic.rates;
    const recorded = series.down.some(value => value !== null) || series.up.some(value => value !== null);
    const kept = offered(resources, 'traffic_history', {whileLoading: false});
    return {
      state: readState(kept ? [read.runtime, read.history] : read.runtime, {
        missing: read.runtime.state.missing === 'unsupported' ? 'unsupported' : null,
        empty: recorded ? null : t(kept || resources?.runtime.available ? 'act.emptyHistory' : 'act.noHistory')
      }),
      data: {
        lines,
        timestamps: series.timestamps,
        window: {since: series.since, until: series.until},
        fmt,
        locale,
        readings: [
          [lines[0].label, formatRate(rates?.download_bytes_per_second ?? null, locale)],
          [lines[1].label, formatRate(rates?.upload_bytes_per_second ?? null, locale)]
        ],
        uncounted: kernelTrafficUncounted(read.runtime.data)
      }
    };
  },
  views: {
    area: view(SeriesArea, historySeries),
    sparkline: HistoryChart,
    line: view(SeriesLine, historySeries),
    bars: view(SeriesBars, historySeries),
    table: view(SeriesTable, historySeries),
    kv: HistoryList
  },
  head: ({item, data, surface, change, t}) => ({
    help: data.uncounted ? {title: t('act.traffic'), text: t('ui.trafficUncounted')} : undefined,
    aside: surface === 'dashboard' && (
      <Segmented
        label={t('act.historyRange')}
        value={item.range ?? 'live'}
        onChange={range => change({...item, range: historyRanges.find(id => id === range) ?? 'live'})}
        items={historyRanges.map((id): [string, string] => [id, t(trafficRanges[id].label)])}
      />
    ),
    menu: surface === 'dashboard' ? {actions: [{label: t('act.viewDetails'), href: href('connections', {tab: 'traffic'})}]} : undefined
  }),
  lines: 1,
  chart: 160
});
// Download and upload take a plot each in the area chart.
function historySeries({item, data}: ViewProps<History>, t: Translator): SeriesData {
  return {
    label: t('act.traffic'),
    series: data.lines,
    timestamps: data.timestamps,
    fmt: data.fmt,
    locale: data.locale,
    period: t('ui.time'),
    window: data.window,
    split: true,
    peaks: item.size !== 'small'
  };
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
        // A wide card's statistics name the peaks.
        peaks={!wide && item.size !== 'small'}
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

// The engine's resources: CPU, from the runtime's poll, then resident memory and the cgroup's use, over the backend's
// memory history merged with the session's polls, where the chart also draws eBPF memory if the backend reports it. Past the narrowest size the readings add the cgroup's use against its limit: a meter in the key-value form, text in a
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
  fmt: Format;
  locale: string;
  cpu: string;
  // Why CPU reads a dash, when its runtime read is not offered, has failed or was refused.
  cpuMissing: MissingReason | null;
};
export const resources = body<Memory>({
  use: () => {
    const t = useT();
    const locale = LOCALE[useLang()];
    const p = usePalette();
    const read = useMemoryRead();
    const runtime = useRuntimeRead();
    const metrics = useCapabilities().data?.resources.runtime_memory?.metrics ?? [];
    const rss = metrics.includes('process.rss_bytes');
    const cgroup = metrics.includes('cgroup.current_bytes');
    const {series} = read;
    const ebpf = metrics.includes('kernel.ebpf_bytes') && series.ebpf.some(value => value !== null);
    const lines = useMemo(
      () => [
        ...(rss || !cgroup ? [{label: t('act.rss'), color: p.cat[0], values: series.rss}] : []),
        ...(cgroup ? [{label: t('act.cgroup'), color: p.cat[3], values: series.cgroup}] : []),
        ...(ebpf ? [{label: t('ov.f.ebpfBytes'), color: p.cat[1], values: series.ebpf}] : [])
      ],
      [t, p, series.rss, series.cgroup, series.ebpf, rss, cgroup, ebpf]
    );
    return {
      // The history's failure is the chart's, over the polls it still draws. Without the runtime read, CPU is the only
      // figure lost, so it is not waited for, and a runtime read that fails or is refused dashes CPU alone.
      state: readState(
        [
          read,
          ...(runtime.state.missing === 'unsupported' ? [] : [{...runtime, optional: true}]),
          {data: read.data, loading: false, error: series.error ?? null, refetch: series.retry}
        ],
        {
          missing: read.state.missing === 'unsupported' ? 'unsupported' : null
        }
      ),
      data: {
        memory: read.data,
        rss,
        cgroup,
        // A listed limit that reads null means none is set, as on the overview; an absent one is not reported.
        unlimited: metrics.includes('cgroup.limit_bytes') && read.data?.cgroup?.limit_bytes === null,
        lines,
        timestamps: series.timestamps,
        window: {since: series.since, until: series.until},
        fmt: value => formatBytes(value ?? null, locale),
        locale,
        cpu: formatCpu(runtime.data?.process.cpu_percent, t),
        cpuMissing: runtime.data === undefined ? (runtime.state.missing ?? missingFrom(runtime.error)) : null
      }
    };
  },
  views: {
    kv: MemoryReadings,
    sparkline: MemoryChart,
    area: memoryView(SeriesArea),
    line: memoryView(SeriesLine),
    table: memoryView(SeriesTable)
  },
  head: ({surface, t}) =>
    surface === 'dashboard'
      ? {
          aside: (
            <span className="rp-cluster nowrap">
              <ContextualHelp title={t('act.cpu')} text={t('act.cpuHelp')} />
              <Link appearance="button" quiet small href={href('overview')}>
                {t('act.viewDetails')}
              </Link>
            </span>
          )
        }
      : {},
  chart: 120
});
// The readings: CPU, resident memory and the cgroup's use, which `meter` draws against its limit where there is one. With
// `legend`, a chart's legend carries the memory figures, so only CPU, the limit and the OOM kills are left.
function MemoryFigures({item, data, meter, legend = false}: {item: Widget; data: Memory; meter: boolean; legend?: boolean}) {
  const t = useT();
  const locale = LOCALE[useLang()];
  const narrow = item.size === 'small';
  const used = data.memory?.cgroup?.current_bytes ?? null;
  const limit = data.memory?.cgroup?.limit_bytes ?? null;
  const limited = (parseU64(limit) ?? 0n) > 0n;
  const share = meter && !narrow && limited ? pctU64(used, limit) : null;
  const kills = narrow ? null : parseU64(data.memory?.cgroup?.events?.oom_kill ?? null);
  const bytes = (value: string | null) => formatBytes(value, locale);
  return (
    <>
      <Kv
        compact
        row={!narrow}
        items={[
          [t('act.cpu'), data.cpuMissing ? <MissingDash reason={data.cpuMissing} /> : data.cpu] as [string, ReactNode],
          ...(data.rss && !legend ? [[t('act.rss'), bytes(data.memory?.process?.rss_bytes ?? null)] as [string, string]] : []),
          ...(data.cgroup && !legend && share === null && (!narrow || !data.rss)
            ? [[t('act.cgroup'), !narrow && limited ? formatBytesFraction(used, limit, locale, t) : bytes(used)] as [string, string]]
            : []),
          ...(data.cgroup && !narrow && (legend || !limited)
            ? [[t('ov.f.cgroupLimit'), limited ? bytes(limit) : t(data.unlimited ? 'ov.noLimit' : 'widgets.notReported')] as [string, string]]
            : [])
        ]}
      />
      {share !== null && <Meter label={t('act.cgroup')} value={share} valueLabel={formatBytesFraction(used, limit, locale, t)} tone={memoryTone(share)} />}
      {!!kills && <Badge tone="negative">{t('ui.valuePair', {label: t('ov.f.oomKill'), value: formatNumber(kills, locale)})}</Badge>}
      {!data.rss && !data.cgroup && <span className="rp-label">{t('widgets.unavailable')}</span>}
    </>
  );
}
// The key-value form: the readings, which a wide card lists the chart's statistics beside.
function MemoryReadings({item, data, wide}: ViewProps<Memory>) {
  const t = useT();
  const readings = <MemoryFigures item={item} data={data} meter />;
  return wide ? (
    <div className="rp-chart-stats">
      <div className="rp-col">{readings}</div>
      <FactStrip facts={seriesFacts(data.lines, value => data.fmt(value), t)} />
    </div>
  ) : (
    readings
  );
}
// The readings over a sparkline per memory figure; the panel's medium size keeps to the readings, and its chart starts
// at large.
function MemoryChart({item, surface, data, wide}: ViewProps<Memory>) {
  const t = useT();
  const locale = LOCALE[useLang()];
  const charted = item.size !== 'small' && (surface === 'dashboard' || large(item));
  return (
    <>
      <MemoryFigures item={item} data={data} meter={false} />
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
          {wide && <FactStrip facts={seriesFacts(data.lines, value => data.fmt(value), t)} />}
        </div>
      )}
    </>
  );
}
// A shared chart view under the readings its legend lacks.
function memoryView(Shared: ComponentType<SeriesData>) {
  const Chart = view(Shared, memorySeries);
  return function MemoryView(props: ViewProps<Memory>) {
    return (
      <>
        <MemoryFigures item={props.item} data={props.data} meter={false} legend />
        <Chart {...props} />
      </>
    );
  };
}
// The memory figures share one scale, so the area chart draws them on one plot, none stacked on another.
function memorySeries({data}: ViewProps<Memory>, t: Translator): SeriesData {
  return {
    label: t('act.memory'),
    series: data.lines,
    timestamps: data.timestamps,
    fmt: data.fmt,
    locale: data.locale,
    period: t('ui.time'),
    window: data.window
  };
}

// The engine's state, as System status shows it, its uptime and version, how many features run limited and how many
// notices need attention, the notices card's own count. The tile's one link leads to the first of these that is set.
type Status = {
  tone: Parameters<typeof Light>[0]['tone'];
  text: string;
  uptime: string;
  version: string;
  limited: string | null;
  notices: string | null;
};
export const status = body<Status>({
  use: () => {
    const t = useT();
    const locale = LOCALE[useLang()];
    const capabilities = useCapabilities().data;
    const runtime = useRuntimeRead();
    const version = useVersion();
    const notices = useNotices();
    const limitNotice = useContext(SettingsContext)?.ap.limitNotice ?? true;
    const {tone, text} = engineStatus(runtime.data?.lifecycle.state, runtime.data?.datapath.state, '—', t);
    const limited = capabilities && limitNotice ? limitCount(capabilities, version.data) : 0;
    return {
      state: runtime.state,
      data: {
        tone,
        text,
        uptime: formatDuration(runtime.data?.lifecycle.uptime_seconds ?? null, locale),
        version: version.data?.engine.version ?? '—',
        limited: limited ? t('act.limited', {n: limited}) : null,
        notices: notices.total ? t('act.noticeTotal', {n: notices.total}) : null
      }
    };
  },
  views: {facts: StatusTile, kv: StatusList},
  head: ({form, surface}) => (form === 'facts' && surface === 'dashboard' ? {tile: {icon: <Home />, tint: 1, kind: 'metric'}} : {}),
  lines: 1
});
// A value tile: the state as its value, and where the others draw their sparkline, its note, two lines as high as one.
function StatusTile({data}: ViewProps<Status>) {
  const t = useT();
  return (
    <ValueTile
      value={
        <Light tone={data.tone}>
          <span className="rp-big">{data.text}</span>
        </Light>
      }
      status={<StatusNote status={data} t={t} />}
    />
  );
}
// The uptime and version, the version dropping whole where the line does not fit, and one link: to System status's limits
// card when features run limited, to the events with notices.
export function StatusNote({status, t}: {status: Status; t: Translator}) {
  const target = status.limited ? href('overview', {card: 'limits'}) : status.notices ? href('events') : href('overview');
  return (
    <TileNote>
      <TileNoteParts parts={[status.uptime, status.version]} />
      <Link appearance="link" href={target}>
        {status.limited ?? status.notices ?? t('act.viewDetails')}
      </Link>
    </TileNote>
  );
}
function StatusList({item, data}: ViewProps<Status>) {
  const t = useT();
  return (
    <>
      <Light tone={data.tone}>{data.text}</Light>
      <Kv
        compact
        row={item.size !== 'small'}
        items={[[t('ov.uptime'), data.uptime], ...(data.notices ? [[t('widgets.notices'), data.notices] as [string, string]] : [])]}
      />
    </>
  );
}
