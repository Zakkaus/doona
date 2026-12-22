import {useMemo} from 'react';
import {useT, useLang, LOCALE, type Translator} from '../../../i18n';
import {formatBytes} from '../../../i18n/format';
import type {HonkUsage} from '../../../api/model';
import {parseU64} from '../../../api/u64';
import {Heatmap, SeriesArea, SeriesBars, SeriesLine, SeriesTable, usePalette, type SeriesData} from '../../../ui/charts';
import {body, view, type ViewProps} from '../module';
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
// The same wall-clock time some days earlier: a local day around a clock change is not 24 hours long.
export const daysBefore = (now: number, days: number) => {
  const date = new Date(now);
  return date.setDate(date.getDate() - days);
};
// When an hour of the local day that holds `now` starts.
const hourAt = (now: number, hour: number) => new Date(now).setHours(hour, 0, 0, 0);
function buckets(usage: HonkUsage | undefined): Bucket[] {
  return (usage?.buckets ?? []).map(bucket => {
    const at = Date.parse(bucket.bucket_start);
    return {
      at,
      date: bucket.date ?? dateOf(at),
      hour: new Date(at).getHours(),
      down: Number(parseU64(bucket.download_bytes) ?? 0n),
      up: Number(parseU64(bucket.upload_bytes) ?? 0n),
      connections: bucket.connections === undefined ? null : Number(bucket.connections)
    };
  });
}
const sum = (rows: Bucket[]) => rows.reduce((total, row) => total + row.down + row.up, 0);
// The buckets of one hour as one: a clock set back gives the hour it repeats two.
export function merged(rows: Bucket[]): Figures | undefined {
  if (!rows.length) return undefined;
  const total = (pick: (row: Bucket) => number) => rows.reduce((sum, row) => sum + pick(row), 0);
  return {
    down: total(row => row.down),
    up: total(row => row.up),
    connections: rows.some(row => row.connections !== null) ? total(row => row.connections ?? 0) : null
  };
}
// A period not yet begun has no traffic to name, so its figures are dashes.
function titleOf(label: string, row: Figures | undefined, begun: boolean, t: Translator, locale: string) {
  const bytes = (value: number | undefined) => (begun ? formatBytes(value ?? 0, locale) : '—');
  return [
    t('widgets.usagePeriod', {period: label, down: bytes(row?.down), up: bytes(row?.up)}),
    ...(row?.connections != null ? [t('widgets.usageConnections', {n: row.connections})] : [])
  ];
}
// One period of a usage card: when it starts, its label, its bucket, and whether it has begun, as a later hour of today
// has not.
type Figures = Pick<Bucket, 'down' | 'up' | 'connections'>;
type Period = {label: string; at: number; row: Figures | undefined; begun: boolean};
// Download and upload over the card's periods as every view draws them: the bars under the card's readings, the
// legend carrying each series' total, and the table each period's sum.
type Usage = SeriesData;
function usageOf(periods: Period[], readings: Array<[string, string]>, label: string, period: string, t: Translator, locale: string, colors: string[]): Usage {
  const value = (pick: (row: Figures) => number) => periods.map(({row, begun}) => (begun ? (row ? pick(row) : 0) : null));
  return {
    label,
    series: [
      {label: t('ui.download'), color: colors[0], values: value(row => row.down)},
      {label: t('ui.upload'), color: colors[1], values: value(row => row.up)}
    ],
    timestamps: periods.map(({at}) => at),
    fmt: value => formatBytes(value ?? null, locale),
    locale,
    period,
    periods: periods.map(({label}) => label),
    window: {since: periods[0].at, until: periods[periods.length - 1].at},
    legendValue: line => line.values.reduce<number>((sum, value) => sum + (value ?? 0), 0),
    readings,
    begun: periods.map(({begun}) => begun),
    titles: periods.map(({label, row, begun}) => titleOf(label, row, begun, t, locale)),
    total: t('widgets.usageSum')
  };
}
const usage = ({data}: ViewProps<Usage>) => data;
const usageViews = {bars: view(SeriesBars, usage), area: view(SeriesArea, usage), line: view(SeriesLine, usage), table: view(SeriesTable, usage)};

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
      const yesterday = dateOf(daysBefore(now, 1));
      const todays = rows.filter(row => row.date === today);
      // Today's ended hours against the same hours yesterday, so the hour under way weighs on neither side.
      const ended = (row: Bucket, end: number) => row.at + HOUR <= end;
      const sofar = todays.filter(row => ended(row, now));
      const byNow = rows.filter(row => row.date === yesterday && ended(row, daysBefore(now, 1)));
      const change = sum(sofar) - sum(byNow);
      const hour = (h: number) => `${String(h).padStart(2, '0')}:00`;
      return usageOf(
        Array.from({length: 24}, (_, h) => ({
          label: hour(h),
          at: hourAt(now, h),
          row: merged(todays.filter(row => row.hour === h)),
          begun: hourAt(now, h) <= now
        })),
        [
          [t('widgets.usageTotal'), formatBytes(sum(todays), locale)],
          [
            t('widgets.usageYesterday'),
            byNow.length ? t(change < 0 ? 'widgets.usageLess' : 'widgets.usageMore', {bytes: formatBytes(Math.abs(change), locale)}) : '—'
          ]
        ],
        t('widgets.usageToday'),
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
      const now = Date.now();
      const days = Array.from({length: 30}, (_, i) => dateOf(daysBefore(now, 29 - i)));
      const short = new Intl.DateTimeFormat(locale, {month: 'numeric', day: 'numeric'});
      const label = (date: string) => short.format(new Date(`${date}T12:00:00`));
      // The week starts on Monday, as ISO 8601 has it.
      const monday = dateOf(daysBefore(now, (new Date(now).getDay() + 6) % 7));
      const month = days[29].slice(0, 7);
      return usageOf(
        days.map(date => ({label: label(date), at: new Date(`${date}T00:00:00`).getTime(), row: rows.find(row => row.date === date), begun: true})),
        [
          [t('widgets.usageWeek'), formatBytes(sum(rows.filter(row => row.date >= monday)), locale)],
          [t('widgets.usageMonth'), formatBytes(sum(rows.filter(row => row.date.startsWith(month))), locale)]
        ],
        t('widgets.usageDaily'),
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
// Its other views draw each hour of the day averaged over the seven days, the bars under the busiest hour and the daily
// average.
type Hours = {
  rows: Array<{id: string; label: string; color: string; counts: number[]; titles: string[]}>;
  columns: string[];
  average: SeriesData;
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
      const week = Array.from({length: 7}, (_, i) => dateOf(daysBefore(now, 6 - i)));
      const recorded = rows.filter(row => week.includes(row.date));
      // An hour averages over the days it has come in: today's later hours have not, and weigh on no mean.
      const days = (h: number) => week.length - (hourAt(now, h) > now ? 1 : 0);
      const mean = (h: number, pick: (row: Bucket) => number) => recorded.filter(row => row.hour === h).reduce((total, row) => total + pick(row), 0) / days(h);
      const totals = hours.map((_, h) => mean(h, row => row.down + row.up));
      const busiest = totals.indexOf(Math.max(...totals));
      const average = usageOf(
        hours.map((label, h) => ({
          label: t('widgets.usageHourAverage', {hour: label}),
          at: hourAt(now, h),
          row: {down: mean(h, row => row.down), up: mean(h, row => row.up), connections: null},
          begun: true
        })),
        [
          [t('widgets.usagePeak'), recorded.length ? hours[busiest] : '—'],
          [t('widgets.usageDailyAverage'), formatBytes(sum(recorded) / week.length, locale)]
        ],
        t('widgets.usageHours'),
        t('widgets.usageHour'),
        t,
        locale,
        [p.cat[0], p.cat[3]]
      );
      return {
        average: {...average, periods: hours},
        columns: hours,
        rows: week.map(date => {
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
              const opened = merged(cell)?.connections ?? null;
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
  views: {
    heatmap: HoursView,
    bars: view(SeriesBars, hourly),
    area: view(SeriesArea, hourly),
    line: view(SeriesLine, hourly),
    table: view(SeriesTable, hourly)
  },
  chart: 160
});
function hourly({data}: ViewProps<Hours>) {
  return data.average;
}
function HoursView({data}: ViewProps<Hours>) {
  const t = useT();
  return <Heatmap label={t('widgets.usageHours')} rows={data.rows} columns={data.columns} shared />;
}
