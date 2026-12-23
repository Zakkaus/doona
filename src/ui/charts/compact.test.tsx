import {expect, it} from 'vitest';
import {renderToStaticMarkup} from 'react-dom/server';
import {compactSamples, WidgetAreaChart} from './compact';
import {ShareDonut, tablePeriods, type SeriesData} from './views';
it('keeps the current reading without a near-vertical terminal segment', () => {
  expect(compactSamples([0, 5000, 10000, 10001])).toEqual([0, 1, 3]);
  expect(compactSamples([0, 5000, 10000])).toEqual([0, 1, 2]);
});

// Every size lists the series with their latest value, so a still chart still says what each colour is.
it.each(['normal', 'compact', 'widget'] as const)('shows the legend at the %s size', size => {
  const markup = renderToStaticMarkup(
    <WidgetAreaChart
      size={size}
      label="Last minute"
      locale="en"
      fmt={value => `${value} B/s`}
      timestamps={[0, 5000]}
      series={[{label: 'Download', color: '#286983', values: [1, 2]}]}
    />
  );
  expect(markup).toContain('rp-legend');
  expect(markup).toContain('Download');
});

// The table's live row is the last sample as read; the history before it folds into the other 29 rows.
const series = (values: Array<number | null>): SeriesData => ({
  label: 'Rate',
  series: [{label: 'Download', color: '#286983', values}],
  timestamps: values.map((_, i) => i * 1000),
  fmt: value => String(value),
  locale: 'en',
  period: 'Time'
});
it('keeps the live sample out of a longer series folded into periods', () => {
  const periods = tablePeriods(series([...Array<number>(57).fill(10), 100, 0]));
  expect(periods).toHaveLength(30);
  expect(periods.at(-1)!.values).toEqual([0]);
  expect(periods.at(-2)!.values).toEqual([55]);
});
it('folds a history the rows divide exactly', () => {
  const periods = tablePeriods(series([...Array.from({length: 58}, (_, i) => i), 7]));
  expect(periods).toHaveLength(30);
  expect(periods[0].values).toEqual([0.5]);
  expect(periods.at(-2)!.values).toEqual([56.5]);
  expect(periods.at(-1)!.values).toEqual([7]);
});
it('reads a missing live sample as missing, not as the sample before it', () => {
  const periods = tablePeriods(series([...Array<number>(40).fill(10), 20, null]));
  expect(periods).toHaveLength(22);
  expect(periods.at(-1)!.values).toEqual([null]);
  expect(periods.at(-2)!.values).toEqual([20]);
});

// The slices take the exact share; only the words round it.
it('rounds a donut’s shares in its legend', () => {
  const row = {id: 'proxy', name: 'proxy', color: '#286983', pct: 33.4, count: 334, text: '334 B'};
  const markup = renderToStaticMarkup(<ShareDonut label="Outbounds" total="1000 B" rows={[row]} />);
  expect(markup).toContain('33%');
  expect(markup).not.toContain('33.4');
});
