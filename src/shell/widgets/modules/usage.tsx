import {useMemo} from 'react';
import {useT, useLang, LOCALE, type Translator} from '../../../i18n';
import {formatBytes} from '../../../i18n/format';
import type {HonkUsage} from '../../../api/model';
import type {UsageBucketV2} from '../../../api/embedv2';
import {parseU64} from '../../../api/u64';
import {AreaChart, Bars, Heatmap, Legend, NumberTable, usePalette, type BarColumn, type NumberRow, type Series} from '../../../ui/charts';
import {Kv} from '../../../ui/ui';
import {registry} from '../layout';
import {body, type ViewProps} from '../module';
import {useUsageRead} from '../reads';

// honk's usage by local hour or day (#483 `/x-honk/runtime/usage`): today by the hour, its ended hours against the same
// hours yesterday, the last 30 days by day with this week's and this month's totals, and the last 7 days hour by hour. A
// backend without usage, as dae, draws a dash. The connections opened in each period (embed-v2) join its title
// where the backend reports them.
type Bucket = {at: number; date: string; hour: number; down: number; up: number; connections: number | null};
const HOUR = 3600_000;
const dateOf = (at: number) => {
  const day = new Date(at);
  return `${day.getFullYear()}-${String(day.getMonth() + 1).padStart(2, '0')}-${String(day.getDate()).padStart(2, '0')}`;
};
function buckets(usage: HonkUsage | undefined): Bucket[] {
  return (usage?.buckets ?? []).map(bucket => {
    const at = Date.parse(bucket.bucket_start);
    const connections = (bucket as UsageBucketV2).connections;
    return {
      at,
      date: bucket.date ?? dateOf(at),
      hour: new Date(at).getHours(),
      down: Number(parseU64(bucket.download_bytes) ?? 0n),
      up: Number(parseU64(bucket.upload_bytes) ?? 0n),
      connections: connections === undefined ? null : Number(connections)
    };
  });
}
const sum = (rows: Bucket[]) => rows.reduce((total, row) => total + row.down + row.up, 0);
function columnOf(id: string, label: string, row: Pick<Bucket, 'down' | 'up' | 'connections'> | undefined, t: Translator, locale: string): BarColumn {
  const title = [
    t('widgets.usagePeriod', {period: label, down: formatBytes(row?.down ?? 0, locale), up: formatBytes(row?.up ?? 0, locale)}),
    ...(row?.connections != null ? [t('widgets.usageConnections', {n: row.connections})] : [])
  ];
  return {id, values: [row?.down ?? 0, row?.up ?? 0], title};
}
// One period of a usage card: when it starts, its label, its bucket, and whether it has begun, as a later hour of today
// has not.
type Period = {id: string; label: string; at: number; row: Bucket | undefined; begun: boolean};
// What every view of a usage card draws from the same periods: bars, the area chart's two series, and the table, whose
// rows run from the latest period that has begun back to the first.
type Usage = {
  columns: BarColumn[];
  marks: string[];
  readings: Array<[string, string]>;
  lines: Series[];
  timestamps: number[];
  window: {since: number; until: number};
  period: string;
  table: NumberRow[];
};
function usageOf(
  periods: Period[],
  marks: string[],
  readings: Array<[string, string]>,
  period: string,
  t: Translator,
  locale: string,
  colors: string[]
): Usage {
  const value = (pick: (row: Bucket) => number) => periods.map(({row, begun}) => (begun ? (row ? pick(row) : 0) : null));
  const bytes = (value: number) => formatBytes(value, locale);
  return {
    columns: periods.map(({id, label, row}) => columnOf(id, label, row, t, locale)),
    marks,
    readings,
    lines: [
      {label: t('ui.download'), color: colors[0], values: value(row => row.down)},
      {label: t('ui.upload'), color: colors[1], values: value(row => row.up)}
    ],
    timestamps: periods.map(({at}) => at),
    window: {since: periods[0].at, until: periods[periods.length - 1].at},
    period,
    table: periods
      .filter(({begun}) => begun)
      .reverse()
      .map(({id, label, row}) => ({
        id,
        cells: [label, bytes(row?.up ?? 0), bytes(row?.down ?? 0), bytes((row?.up ?? 0) + (row?.down ?? 0))]
      }))
  };
}
function UsageBars({item, data}: ViewProps<Usage>) {
  const t = useT();
  return (
    <>
      <Kv compact row items={data.readings} />
      <Bars label={t(registry[item.id].label)} columns={data.columns} colors={data.lines.map(line => line.color)} marks={data.marks} />
    </>
  );
}
// Download and upload as the traffic card draws them, each series' legend entry carrying its total over the card's periods.
function UsageArea({item, data}: ViewProps<Usage>) {
  const t = useT();
  const locale = LOCALE[useLang()];
  const fmt = (value: number | null | undefined) => formatBytes(value ?? null, locale);
  const total = (line: Series) => line.values.reduce<number>((sum, value) => sum + (value ?? 0), 0);
  return (
    <AreaChart
      legend={<Legend series={data.lines} fmt={fmt} value={total} />}
      label={t(registry[item.id].label)}
      series={data.lines}
      timestamps={data.timestamps}
      fmt={fmt}
      locale={locale}
      fill
      window={data.window}
    />
  );
}
function UsageTable({item, data}: ViewProps<Usage>) {
  const t = useT();
  return <NumberTable label={t(registry[item.id].label)} columns={[data.period, t('ui.upload'), t('ui.download'), t('widgets.usageSum')]} rows={data.table} />;
}
const usageViews = {bars: UsageBars, area: UsageArea, table: UsageTable};

export const usageToday = body<Usage>({
  use: () => {
    const t = useT();
    const locale = LOCALE[useLang()];
    const p = usePalette();
    const read = useUsageRead('hour');
    const data = useMemo(() => {
      const rows = buckets(read.data);
      const now = Date.now();
      const today = dateOf(now);
      const yesterday = dateOf(now - 24 * HOUR);
      const todays = rows.filter(row => row.date === today);
      // Today's ended hours against the same hours yesterday, so the hour under way weighs on neither side.
      const ended = (row: Bucket, end: number) => row.at + HOUR <= end;
      const sofar = todays.filter(row => ended(row, now));
      const byNow = rows.filter(row => row.date === yesterday && ended(row, now - 24 * HOUR));
      const change = sum(sofar) - sum(byNow);
      const hour = (h: number) => `${String(h).padStart(2, '0')}:00`;
      const midnight = new Date(now);
      const at = (h: number) => new Date(midnight.getFullYear(), midnight.getMonth(), midnight.getDate(), h).getTime();
      return usageOf(
        Array.from({length: 24}, (_, h) => ({id: String(h), label: hour(h), at: at(h), row: todays.find(row => row.hour === h), begun: at(h) <= now})),
        [hour(0), hour(12), hour(23)],
        [
          [t('widgets.usageTotal'), formatBytes(sum(todays), locale)],
          [
            t('widgets.usageYesterday'),
            byNow.length ? t(change < 0 ? 'widgets.usageLess' : 'widgets.usageMore', {bytes: formatBytes(Math.abs(change), locale)}) : '—'
          ]
        ],
        t('widgets.usageHour'),
        t,
        locale,
        [p.cat[0], p.cat[3]]
      );
    }, [read.data, t, locale, p]);
    return {state: read.state, data};
  },
  views: usageViews,
  chart: 120
});

export const usageDaily = body<Usage>({
  use: () => {
    const t = useT();
    const locale = LOCALE[useLang()];
    const p = usePalette();
    const read = useUsageRead('day');
    const data = useMemo(() => {
      const rows = buckets(read.data);
      const now = new Date();
      const days = Array.from({length: 30}, (_, i) => dateOf(now.getTime() - (29 - i) * 24 * HOUR));
      const short = new Intl.DateTimeFormat(locale, {month: 'numeric', day: 'numeric'});
      const label = (date: string) => short.format(new Date(`${date}T12:00:00`));
      // The week starts on Monday, as ISO 8601 has it.
      const monday = dateOf(now.getTime() - ((now.getDay() + 6) % 7) * 24 * HOUR);
      const month = days[29].slice(0, 7);
      return usageOf(
        days.map(date => ({id: date, label: label(date), at: new Date(`${date}T00:00:00`).getTime(), row: rows.find(row => row.date === date), begun: true})),
        [label(days[0]), label(days[15]), label(days[29])],
        [
          [t('widgets.usageWeek'), formatBytes(sum(rows.filter(row => row.date >= monday)), locale)],
          [t('widgets.usageMonth'), formatBytes(sum(rows.filter(row => row.date.startsWith(month))), locale)]
        ],
        t('widgets.usageDay'),
        t,
        locale,
        [p.cat[0], p.cat[3]]
      );
    }, [read.data, t, locale, p]);
    return {state: read.state, data};
  },
  views: usageViews,
  chart: 120
});

// The last seven days, a row each with today last, by local hour, every cell against the busiest hour of the week.
// Its bars view draws each hour of the day averaged over the seven days, under the busiest hour and the daily average.
type Hours = {
  rows: Array<{id: string; label: string; color: string; counts: number[]; titles: string[]}>;
  columns: string[];
  average: BarColumn[];
  colors: string[];
  readings: Array<[string, string]>;
};
export const usageHours = body<Hours>({
  use: () => {
    const t = useT();
    const locale = LOCALE[useLang()];
    const p = usePalette();
    const read = useUsageRead('hour');
    const data = useMemo(() => {
      const rows = buckets(read.data);
      const now = Date.now();
      const weekday = new Intl.DateTimeFormat(locale, {weekday: 'short', day: 'numeric'});
      const hours = Array.from({length: 24}, (_, h) => `${String(h).padStart(2, '0')}:00`);
      const week = Array.from({length: 7}, (_, i) => dateOf(now - (6 - i) * 24 * HOUR));
      const recorded = rows.filter(row => week.includes(row.date));
      const mean = (h: number, pick: (row: Bucket) => number) =>
        recorded.filter(row => row.hour === h).reduce((total, row) => total + pick(row), 0) / week.length;
      const average = hours.map((label, h) =>
        columnOf(
          String(h),
          t('widgets.usageHourAverage', {hour: label}),
          {down: mean(h, row => row.down), up: mean(h, row => row.up), connections: null},
          t,
          locale
        )
      );
      const totals = average.map(column => column.values[0] + column.values[1]);
      const busiest = totals.indexOf(Math.max(...totals));
      return {
        average,
        colors: [p.cat[0], p.cat[3]],
        readings: [
          [t('widgets.usagePeak'), recorded.length ? hours[busiest] : '—'],
          [t('widgets.usageDailyAverage'), formatBytes(sum(recorded) / week.length, locale)]
        ] as Array<[string, string]>,
        columns: hours,
        rows: Array.from({length: 7}, (_, i) => {
          const date = dateOf(now - (6 - i) * 24 * HOUR);
          const label = weekday.format(new Date(`${date}T12:00:00`));
          const day = rows.filter(row => row.date === date);
          const cells = hours.map((_, h) => day.filter(row => row.hour === h));
          const counts = cells.map(sum);
          return {
            id: date,
            label,
            color: p.cat[0],
            counts,
            titles: cells.map((cell, h) => {
              const value = formatBytes(counts[h], locale);
              const opened = cell.some(row => row.connections !== null) ? cell.reduce((total, row) => total + (row.connections ?? 0), 0) : null;
              return t('ui.valuePair', {
                label: `${label} ${hours[h]}`,
                value: opened === null ? value : t('ui.aside', {text: value, note: t('widgets.usageConnections', {n: opened})})
              });
            })
          };
        })
      };
    }, [read.data, t, locale, p]);
    return {state: read.state, data};
  },
  views: {heatmap: HoursView, bars: HourBars},
  chart: 160
});
function HourBars({data}: ViewProps<Hours>) {
  const t = useT();
  return (
    <>
      <Kv compact row items={data.readings} />
      <Bars label={t('widgets.usageHours')} columns={data.average} colors={data.colors} marks={[data.columns[0], data.columns[12], data.columns[23]]} />
    </>
  );
}
function HoursView({data}: ViewProps<Hours>) {
  const t = useT();
  return <Heatmap label={t('widgets.usageHours')} rows={data.rows} columns={data.columns} shared />;
}
