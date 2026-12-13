import type {TileProps} from '../../ui/tile';

// The default preset's cards in their cells, as the startup Skeleton draws them before the dashboard's code is in: each
// card's module, width and hold, then a list's rows and its place on a phone. The table lives here, free of runtime
// imports, because the dashboard's code is not in the startup bundle, and a test compares it with dashboardLayout's
// default preset. A layout the reader changed redraws as DashboardSkeleton once it is.
type Seat = readonly [module: string, width: number, hold: string, more?: Pick<TileProps, 'rows' | 'phone'>];
const seats: readonly Seat[] = [
  ['exit', 5, 'exit', {phone: -4}],
  ['latency', 4, 'tile', {phone: 'hide'}],
  ['status', 3, 'control', {phone: -5}],
  ['download', 3, 'tile', {phone: -3}],
  ['upload', 3, 'tile', {phone: -2}],
  ['usageToday', 6, 'bars', {phone: -1}],
  ['history', 6, 'stacked'],
  ['usageDaily', 6, 'bars'],
  ['outbounds', 6, 'donut'],
  ['ranking', 6, 'ranked', {rows: 5}],
  ['connections', 4, 'tile'],
  ['notices', 4, 'box'],
  ['resources', 4, 'box'],
  ['usageHours', 6, 'heatmap'],
  ['subscriptions', 6, 'rows', {rows: 8}],
  ['fastest', 4, 'box']
];
export const defaultDashboard: readonly TileProps[] = seats.map(([module, width, hold, more]) => ({id: module, module, size: 'medium', width, hold, ...more}));
