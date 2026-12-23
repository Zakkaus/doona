import {lazy, memo, Suspense, useMemo} from 'react';
import type {ComponentProps, ReactNode} from 'react';
import {useT} from '../../i18n';
import {LoadBoundary} from '../LoadBoundary';
import {LegendItem} from './LegendItem';
import {Link} from '../Link';
// `peak`: the series' highest value where it is known to lie above the drawn samples, as before thinning.
export type Series = {label: string; color: string; values: Array<number | null>; peak?: number | null};
const LazyAreaChart = lazy(() => import('./AreaChart').then(module => ({default: module.AreaPlot})));
const LazySpark = lazy(() => import('./Sparkline').then(module => ({default: module.SparkPlot})));
const LazyDonut = lazy(() => import('./Donut').then(module => ({default: module.DonutPlot})));
export function seriesTipLines(series: Series[], index: number, fmt: (v: number) => string, t: ReturnType<typeof useT>) {
  return series
    .filter(s => s.values[index] != null)
    .sort((a, b) => (a.label < b.label ? -1 : a.label > b.label ? 1 : 0))
    .map(s => t('ui.valuePair', {label: s.label, value: fmt(s.values[index]!)}));
}
// Each entry's value is its series' latest, unless `value` picks another, as a period's total. `peaks` names each
// series' peak after them.
export function Legend({
  series,
  fmt,
  widest,
  value = s => s.values[s.values.length - 1],
  peaks = false
}: {
  series: Series[];
  fmt: (v: number | null | undefined) => string;
  widest?: string;
  value?: (s: Series) => number | null | undefined;
  peaks?: boolean;
}) {
  const t = useT();
  return (
    <div className="rp-legend">
      {series.map(s => (
        <LegendItem key={s.label} swatch={s.color} label={s.label} value={fmt(value(s))} widest={widest} />
      ))}
      {peaks &&
        series.map(s => <LegendItem key={'peak ' + s.label} swatch={null} label={t('widgets.peak', {series: s.label})} value={fmt(s.peak)} widest={widest} />)}
    </div>
  );
}
// Whether an area chart stacks a plot per series (AreaPlot's `split`), which makes it --rp-chart-stacked-h tall.
export const stackedPlots = ({split, bare, series}: {split?: boolean; bare?: boolean; series: Series[]}) => !!split && !bare && series.length > 1;
// `legend`: the chart's legend above it. The two take one legend line and the chart's height at least, and a legend
// wrapped onto more lines takes its room from the plot, never from the card's row (.rp-area-figure).
export const AreaChart = memo(function AreaChart({legend, ...props}: ComponentProps<typeof LazyAreaChart> & {legend?: ReactNode}) {
  const stacked = stackedPlots(props) || undefined;
  const plot = (
    <LoadBoundary>
      <Suspense
        fallback={
          <div className="rp-area-plot" data-stacked={stacked} data-fill={props.fill || undefined} style={props.bare ? {height: props.height} : undefined} />
        }
      >
        <LazyAreaChart {...props} />
      </Suspense>
    </LoadBoundary>
  );
  if (!legend) return plot;
  return (
    <div className="rp-area-figure" data-stacked={stacked}>
      {legend}
      {plot}
    </div>
  );
});
export const Spark = memo(function Spark(props: ComponentProps<typeof LazySpark>) {
  return (
    <LoadBoundary>
      <Suspense fallback={<div style={{height: props.height ?? 32, width: '100%'}} />}>
        <LazySpark {...props} />
      </Suspense>
    </LoadBoundary>
  );
});
// Scroll long legends so the chart does not stretch adjacent cards. A row with `href` names what it opens, and one
// whose name can repeat brings an `id`.
export const Donut = memo(
  function Donut({
    label,
    rows,
    total,
    legendLimit
  }: {
    label: string;
    rows: Array<{id?: string; name: string; value: number | null; text: string; color: string; href?: string; note?: string}>;
    total: string;
    legendLimit?: number;
  }) {
    const t = useT();
    const legend = useMemo(() => rows.map(row => ({...row, percent: row.value === null ? '—' : t('ui.percent', {n: Math.round(row.value)})})), [rows, t]);
    return (
      <div className="rp-donut">
        <div className="box">
          <LoadBoundary>
            <Suspense fallback={null}>
              <LazyDonut label={label} rows={rows} />
            </Suspense>
          </LoadBoundary>
          <div className="center">{total}</div>
        </div>
        <div className="lst">
          {legend.slice(0, legendLimit).map(r => (
            <div key={r.id ?? r.name} className="r">
              <i className="dot" style={{background: r.color}} />
              <span className="n">
                {r.href ? (
                  <Link appearance="link" href={r.href}>
                    {r.name}
                  </Link>
                ) : (
                  r.name
                )}
                {r.note && <span className="s">{r.note}</span>}
              </span>
              <span className="v">{r.text}</span>
              <span className="p">{r.percent}</span>
            </div>
          ))}
        </div>
      </div>
    );
  },
  (previous, next) =>
    previous.label === next.label &&
    previous.total === next.total &&
    previous.legendLimit === next.legendLimit &&
    (previous.rows === next.rows ||
      (previous.rows.length === next.rows.length &&
        previous.rows.every((row, index) => {
          const other = next.rows[index];
          return (
            row.name === other.name &&
            row.value === other.value &&
            row.text === other.text &&
            row.color === other.color &&
            row.href === other.href &&
            row.note === other.note
          );
        })))
);
