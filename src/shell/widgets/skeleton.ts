import type {TileProps} from '../../ui/tile';

// The default preset's cards in their cells, as the startup Skeleton draws them before the dashboard's code is in: each
// card's module, width and hold, then a list's rows and its place on a phone. The table lives here, free of runtime
// imports, because the dashboard's code is not in the startup bundle, and a test compares it with dashboardLayout's
// default preset. A layout the reader changed redraws as DashboardSkeleton once it is.
type Seat = readonly [module: string, width: number, hold: string, more?: Pick<TileProps, 'rows' | 'phone'>];
const seats: readonly Seat[] = [
  ['status', 3, 'control', {phone: -5}],
  ['latency', 3, 'tile', {phone: 'hide'}],
  ['download', 3, 'tile', {phone: -3}],
  ['upload', 3, 'tile', {phone: -2}],
  ['exit', 6, 'exit', {phone: -4}],
  ['ranking', 6, 'ranked', {rows: 5}],
  ['usageToday', 6, 'bars', {phone: -1}],
  ['usageDaily', 6, 'bars'],
  ['history', 6, 'stacked'],
  ['usageHours', 6, 'heatmap'],
  ['outbounds', 5, 'donut'],
  ['notices', 4, 'box'],
  ['connections', 3, 'tile'],
  ['subscriptions', 4, 'rows', {rows: 8}],
  ['resources', 4, 'box'],
  ['fastest', 4, 'box']
];
export const defaultDashboard: readonly TileProps[] = seats.map(([module, width, hold, more]) => ({id: module, module, size: 'medium', width, hold, ...more}));
