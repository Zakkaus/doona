import type {ReactNode} from 'react';
import {useT} from '../../i18n';
import {localClockFormat} from '../../i18n/format';
import {columns as rowColumns} from '../cx';
import {Kv} from '../Kv';
import {Bar} from '../Meter';
import {Link} from '../Link';
import {AreaChart, Donut, Legend, type Series} from './Charts';
import {Bars, type BarColumn} from './Bars';
import {changeText} from './interaction';
import {MarkerPlot, type MarkerLegend} from './MarkerPlot';
import {NumberTable} from './NumberTable';
import {Waffle} from './Waffle';

// The chart views every dashboard card draws from, one per chart type, each from one typed data shape: a time series,
// shares of a total, or a list of nodes. A card maps its read onto the shape once, and each view it offers is one line.

// Series over time. `periods` names each sample, the table's first column and the bars' marks, the sample's clock time
// unless given; `period` heads that column. The legend carries each series' latest value unless `legendValue` picks
// another, as a period's total. The bars draw `readings` in the legend's place where given, and a bar's tip is its
// period and values unless `titles` brings its own. `total` heads the table's sum of each period's values. `begun` marks
// the samples whose period has started, as a later hour of today has not; the table lists those, missing values as dashes.
export type SeriesData = {
  label: string;
  series: Series[];
  timestamps: number[];
  fmt: (value: number | null | undefined) => string;
  locale: string;
  period: string;
  periods?: string[];
  window?: {since: number; until: number};
  begun?: boolean[];
  widest?: string;
  legendValue?: (series: Series) => number | null | undefined;
  // The area chart draws a plot per series, for series whose scales lie apart, as download and upload.
  split?: boolean;
  // The legend names each series' peak too.
  peaks?: boolean;
  readings?: Array<[string, string]>;
  titles?: string[][];
  total?: string;
};
// Bars and table rows a card shows at most: a longer series folds into this many periods, each its samples' mean.
const maxPeriods = 30;
type Period = {label: string; values: Array<number | null>; title?: string[]; begun: boolean};
function periodsOf({series, timestamps, periods, titles, begun, locale}: SeriesData, max = maxPeriods): Period[] {
  const length = timestamps.length;
  const per = Math.max(1, Math.ceil(length / max));
  const clock = localClockFormat(locale, true);
  const out: Period[] = [];
  for (let start = 0; start < length; start += per) {
    const end = Math.min(length, start + per);
    out.push({
      label: periods?.[start] ?? clock.format(timestamps[start]),
      values: series.map(s => {
        const known = s.values.slice(start, end).filter((value): value is number => value != null);
        return known.length ? known.reduce((sum, value) => sum + value, 0) / known.length : null;
      }),
      title: per === 1 ? titles?.[start] : undefined,
      begun: begun?.slice(start, end).some(Boolean) ?? true
    });
  }
  return out;
}
function SeriesLegend({data}: {data: SeriesData}) {
  return <Legend series={data.series} fmt={data.fmt} widest={data.widest} value={data.legendValue} peaks={data.peaks} />;
}
export function SeriesArea(data: SeriesData) {
  return (
    <AreaChart
      legend={<SeriesLegend data={data} />}
      label={data.label}
      series={data.series}
      timestamps={data.timestamps}
      fmt={value => data.fmt(value)}
      locale={data.locale}
      fill
      split={data.split}
      window={data.window}
    />
  );
}
// Every series on one plot, as lines without a fill.
export function SeriesLine(data: SeriesData) {
  return (
    <AreaChart
      legend={<SeriesLegend data={data} />}
      label={data.label}
      series={data.series}
      timestamps={data.timestamps}
      fmt={value => data.fmt(value)}
      locale={data.locale}
      fill
      line
      window={data.window}
    />
  );
}
export function SeriesBars(data: SeriesData) {
  const t = useT();
  const periods = periodsOf(data);
  const columns: BarColumn[] = periods.map((period, i) => ({
    id: String(i),
    values: period.values.map(value => value ?? 0),
    title: period.title ?? [period.label, ...data.series.map((s, k) => t('ui.valuePair', {label: s.label, value: data.fmt(period.values[k])}))]
  }));
  const marks = periods.length ? [periods[0].label, periods[Math.floor(periods.length / 2)].label, periods[periods.length - 1].label] : [];
  return (
    <>
      {data.readings ? <Kv compact row items={data.readings} /> : <SeriesLegend data={data} />}
      <Bars
        label={data.label}
        columns={columns}
        colors={data.series.map(s => s.color)}
        marks={marks}
        compare={(pinned, other) => [
          t('ui.compareHead', {from: periods[pinned].label, to: periods[other].label}),
          ...data.series.map((s, k) => {
            const [from, to] = [periods[pinned].values[k], periods[other].values[k]];
            return t('ui.valuePair', {
              label: s.label,
              value: t('ui.compareValue', {from: data.fmt(from), to: data.fmt(to), change: changeText(from, to, data.fmt)})
            });
          })
        ]}
      />
    </>
  );
}
// A series by clock time ends in the live sample, read seconds after the history's last step; live samples between
// the two would list that step again under a second time. They are left out, so the rows keep the history's step.
function foldLive(data: SeriesData): SeriesData {
  const {timestamps} = data;
  if (data.periods || timestamps.length < 3) return data;
  const gaps = timestamps.slice(1).map((time, i) => time - timestamps[i]);
  const step = [...gaps].sort((a, b) => a - b)[Math.floor(gaps.length / 2)];
  let last = timestamps.length - 2;
  while (last > 0 && gaps[last - 1] < step * 0.75) last--;
  if (last >= timestamps.length - 2) return data;
  return samples(data, (_, i) => i <= last || i === timestamps.length - 1);
}
function samples(data: SeriesData, keep: (_: unknown, i: number) => boolean): SeriesData {
  return {
    ...data,
    timestamps: data.timestamps.filter(keep),
    series: data.series.map(s => ({...s, values: s.values.filter(keep)})),
    begun: data.begun?.filter(keep),
    titles: data.titles?.filter(keep)
  };
}
// The table's periods, the oldest first. A series by clock time ends in its live sample, a row of its own with its
// values as read, missing ones as dashes; the history before it folds into the rows left, so no mean stands for now.
export function tablePeriods(data: SeriesData): Period[] {
  if (data.periods) return periodsOf(data);
  const folded = foldLive(data);
  const live = folded.timestamps.length - 1;
  if (live < 0) return [];
  return [
    ...periodsOf(
      samples(folded, (_, i) => i < live),
      maxPeriods - 1
    ),
    ...periodsOf(samples(folded, (_, i) => i === live))
  ];
}
// The periods that have begun, the latest first; one with no value yet lists its dashes. In a series by clock time the
// latest row is the live sample and reads as now.
export function SeriesTable(data: SeriesData) {
  const t = useT();
  const rows = tablePeriods(data)
    .map((period, i) => ({period, id: String(i)}))
    .filter(({period}) => period.begun)
    .reverse()
    .map(({period, id}, i) => ({
      id,
      cells: [
        i === 0 && !data.periods ? t('ui.now') : period.label,
        ...period.values.map(value => data.fmt(value)),
        ...(data.total ? [data.fmt(period.values.reduce<number>((sum, value) => sum + (value ?? 0), 0))] : [])
      ]
    }));
  return rows.length ? (
    <NumberTable label={data.label} columns={[data.period, ...data.series.map(s => s.label), ...(data.total ? [data.total] : [])]} rows={rows} />
  ) : (
    <span className="rp-label">{t('ui.empty')}</span>
  );
}

// Shares of a total, each with its percentage of the known total and its colour. A null count is one the backend did
// not report. A share with `link` opens where it is listed; `share` is a percentage the share brings as text. `limit`
// is the rows a list shows, every one without it; `note` a fact under any view, as the time the counters started.
export type ShareRow = {
  id: string;
  name: string;
  count: number | null;
  pct: number;
  color: string;
  text: string;
  link?: string;
  share?: string;
  value?: string;
  note?: string;
};
export type ShareData = {label: string; rows: ShareRow[]; total: string; limit?: number; note?: string | null; small?: boolean};
const shareName = (row: ShareRow) =>
  row.link ? (
    <Link appearance="link" href={row.link}>
      {row.name}
    </Link>
  ) : (
    row.name
  );
function ShareNote({data}: {data: ShareData}) {
  return data.note && !data.small ? <span className="rp-label rp-counter-since">{data.note}</span> : null;
}
export function ShareDonut(data: ShareData) {
  return (
    <>
      <Donut
        label={data.label}
        legendLimit={data.limit}
        total={data.rows.some(row => row.count !== null) ? data.total : '—'}
        rows={data.rows.map(row => ({...row, text: row.value ?? row.text, value: row.count === null ? null : Math.round(row.pct), href: row.link}))}
      />
      <ShareNote data={data} />
    </>
  );
}
export function ShareWaffle(data: ShareData) {
  return (
    <>
      <Waffle label={data.label} legendLimit={data.limit} shares={data.rows.map(row => ({...row, count: row.count ?? 0, label: row.name}))} />
      <ShareNote data={data} />
    </>
  );
}
// A bar a share, each against the total.
export function ShareBars(data: ShareData) {
  const listed = data.rows.slice(0, data.limit);
  return (
    <>
      <div className="rp-list rp-columns" style={rowColumns(listed.length)}>
        {listed.map(row => (
          <Bar key={row.id} label={shareName(row)} value={row.text} share={row.share} pct={row.pct} color={row.color} />
        ))}
      </div>
      <ShareNote data={data} />
    </>
  );
}
// The shares from the largest down, each with its value and its percentage.
export function ShareList(data: ShareData) {
  const t = useT();
  const listed = [...data.rows].sort((a, b) => (b.count ?? -1) - (a.count ?? -1)).slice(0, data.limit);
  return (
    <>
      <div className="rp-list rp-columns" style={rowColumns(listed.length)}>
        {listed.map(row => (
          <Kv
            key={row.id}
            compact
            row={!data.small}
            items={[
              [
                row.name,
                row.count === null ? (
                  row.text
                ) : (
                  <span className="rp-cluster nowrap">
                    {row.text}
                    <span className="rp-label">{row.share ?? t('ui.percent', {n: Math.round(row.pct)})}</span>
                  </span>
                )
              ]
            ]}
          />
        ))}
      </div>
      <ShareNote data={data} />
    </>
  );
}

// Nodes, or what stands for one such as a policy group, by latency. `text` is the value as the plot prints it, and `full`
// what the list says where it says more, as the change from the average. A point without a value lists its state as
// `text` and joins the plot's notes; `average` and `range` are the plot's ring and line where known. `max` ends the plot's
// axis, past the largest value unless given. `limit` is the rows shown.
export type NodePoint = {
  id: string;
  name: string;
  value: number | null;
  text: string;
  full?: string;
  average?: number | null;
  range?: [number, number] | null;
  details?: () => string[];
  tone?: 'notice';
  href?: string;
};
export type NodeData = {
  label: string;
  group: string;
  points: NodePoint[];
  limit: number;
  fmt: (value: number) => string;
  showAll: (n: number) => string;
  max?: number;
  legend?: MarkerLegend[];
  summary?: ReactNode;
  small?: boolean;
};
const axisEnd = (points: NodePoint[]) => {
  const top = Math.max(10, ...points.flatMap(point => [point.value ?? 0, point.average ?? 0, point.range?.[1] ?? 0])) * 1.1;
  const step = top <= 100 ? 20 : top <= 500 ? 100 : top <= 2000 ? 500 : 1000;
  return Math.ceil(top / step) * step;
};
export function NodeList(data: NodeData) {
  const points = data.points.slice(0, data.limit);
  return (
    <div className="rp-list rp-columns" style={rowColumns(points.length)}>
      {points.map(point => (
        <Kv key={point.id} compact row={!data.small} items={[[point.name, point.full ?? point.text]]} />
      ))}
    </div>
  );
}
export function NodeMarkers(data: NodeData) {
  const t = useT();
  const measured = data.points.filter((point): point is NodePoint & {value: number} => point.value !== null);
  return (
    <MarkerPlot
      label={data.label}
      summary={data.summary}
      max={data.max ?? axisEnd(measured)}
      fmt={data.fmt}
      limit={data.limit}
      showAll={data.showAll}
      legend={data.legend ?? []}
      groups={[
        {
          id: 'nodes',
          label: data.group,
          rows: measured.map(point => ({
            id: point.id,
            label: point.name,
            nodeName: true,
            href: point.href,
            value: point.value,
            average: point.average ?? null,
            range: point.range ?? null,
            text: point.text,
            tone: point.tone,
            details: point.details ?? (() => [point.full ?? point.text])
          })),
          notes: data.points.filter(point => point.value === null).map(point => t('ui.valuePair', {label: point.name, value: point.full ?? point.text}))
        }
      ]}
    />
  );
}
