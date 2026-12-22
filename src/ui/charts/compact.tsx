import {createContext, useContext, type ComponentProps} from 'react';
import {useT} from '../../i18n';
import {AreaChart, Legend, Spark, seriesTipLines} from './Charts';

export const WidgetChartInset = createContext(2);

// A subpixel time interval cannot show two distinct samples in a narrow plot; retain its latest reading.
export function compactSamples(timestamps: number[], minimumInterval = 1000): number[] {
  const indices: number[] = [];
  for (let i = timestamps.length - 1; i >= 0; i--) if (!indices.length || timestamps[indices.at(-1)!] - timestamps[i] >= minimumInterval) indices.push(i);
  return indices.reverse();
}

// A widget's area chart: the full chart at `normal`, otherwise the legend over one sparkline per series. It lives
// apart from the Activity page's charts so the startup bundle carries only the full chart.
// Each sparkline's tip lists every series at the hovered time, as the full chart's does. `scale` multiplies a
// sparkline's height, never the legend's type; the full chart takes its card's height step from dashboard.css. `combine` draws the series in one plot a sparkline high, as the full chart does.
export function WidgetAreaChart({
  size,
  scale = 1,
  combine = false,
  widest,
  peaks,
  ...props
}: ComponentProps<typeof AreaChart> & {size: 'normal' | 'compact' | 'widget'; scale?: number; combine?: boolean; widest?: string; peaks?: boolean}) {
  const t = useT();
  const inset = useContext(WidgetChartInset);
  const legend = <Legend series={props.series} fmt={value => (value == null ? '—' : props.fmt(value))} widest={widest} peaks={peaks} />;
  if (size === 'normal')
    return (
      <>
        {legend}
        <AreaChart {...props} />
      </>
    );
  const height = (size === 'widget' ? 64 : 32) * scale;
  if (combine)
    return (
      <figure className="rp-compact-chart" aria-label={props.label}>
        {legend}
        <AreaChart {...props} height={height} bare inset={inset} />
      </figure>
    );
  const indices = compactSamples(props.timestamps);
  const lines = (at: number) => seriesTipLines(props.series, indices[at], props.fmt, t);
  return (
    <figure className="rp-compact-chart" aria-label={props.label}>
      {legend}
      {props.series.map(series => (
        <Spark
          key={series.label}
          values={indices.map(index => series.values[index])}
          timestamps={indices.map(index => props.timestamps[index])}
          color={series.color}
          inset={inset}
          height={height}
          fmt={props.fmt}
          locale={props.locale}
          lines={lines}
        />
      ))}
    </figure>
  );
}
