import {useMemo} from 'react';
import {useT, useLang, LOCALE, type Translator} from '../../../i18n';
import {formatBytes} from '../../../i18n/format';
import type {HonkUsage} from '../../../api/model';
import type {UsageBucketV2} from '../../../api/embedv2';
import {parseU64} from '../../../api/u64';
import {Bars, Heatmap, usePalette, type BarColumn} from '../../../ui/charts';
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
function columnOf(id: string, label: string, row: Bucket | undefined, t: Translator, locale: string): BarColumn {
  const title = [
    t('widgets.usagePeriod', {period: label, down: formatBytes(row?.down ?? 0, locale), up: formatBytes(row?.up ?? 0, locale)}),
    ...(row?.connections != null ? [t('widgets.usageConnections', {n: row.connections})] : [])
  ];
  return {id, values: [row?.down ?? 0, row?.up ?? 0], title};
}
type Usage = {columns: BarColumn[]; marks: string[]; readings: Array<[string, string]>};
function UsageBars({item, form, data}: ViewProps<Usage>) {
  const t = useT();
  const p = usePalette();
  return (
    <>
      <Kv compact row items={data.readings} />
      {form === 'bars' && <Bars label={t(registry[item.id].label)} columns={data.columns} colors={[p.cat[0], p.cat[3]]} marks={data.marks} />}
    </>
  );
}

export const usageToday = body<Usage>({
  use: () => {
    const t = useT();
    const locale = LOCALE[useLang()];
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
      return {
        columns: Array.from({length: 24}, (_, h) =>
          columnOf(
            String(h),
            hour(h),
            todays.find(row => row.hour === h),
            t,
            locale
          )
        ),
        marks: [hour(0), hour(12), hour(23)],
        readings: [
          [t('widgets.usageTotal'), formatBytes(sum(todays), locale)],
          [
            t('widgets.usageYesterday'),
            byNow.length ? t(change < 0 ? 'widgets.usageLess' : 'widgets.usageMore', {bytes: formatBytes(Math.abs(change), locale)}) : '—'
          ]
        ] as Array<[string, string]>
      };
    }, [read.data, t, locale]);
    return {state: read.state, data};
  },
  views: {bars: UsageBars, kv: UsageBars},
  chart: 120
});

export const usageDaily = body<Usage>({
  use: () => {
    const t = useT();
    const locale = LOCALE[useLang()];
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
      return {
        columns: days.map(date =>
          columnOf(
            date,
            label(date),
            rows.find(row => row.date === date),
            t,
            locale
          )
        ),
        marks: [label(days[0]), label(days[15]), label(days[29])],
        readings: [
          [t('widgets.usageWeek'), formatBytes(sum(rows.filter(row => row.date >= monday)), locale)],
          [t('widgets.usageMonth'), formatBytes(sum(rows.filter(row => row.date.startsWith(month))), locale)]
        ] as Array<[string, string]>
      };
    }, [read.data, t, locale]);
    return {state: read.state, data};
  },
  views: {bars: UsageBars, kv: UsageBars},
  chart: 120
});

// The last seven days, a row each with today last, by local hour, every cell against the busiest hour of the week.
type Hours = {rows: Array<{id: string; label: string; color: string; counts: number[]; titles: string[]}>; columns: string[]};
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
      return {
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
  views: {heatmap: HoursView},
  chart: 160
});
function HoursView({data}: ViewProps<Hours>) {
  const t = useT();
  return <Heatmap label={t('widgets.usageHours')} rows={data.rows} columns={data.columns} shared />;
}
