import type {TileProps} from '../../ui/tileLayout';

// The default preset's cards in their cells, as the startup Skeleton draws them before the dashboard's code is in: each
// card's module, width and hold, then a list's rows. The table lives here, free of runtime
// imports, because the dashboard's code is not in the startup bundle, and a test compares it with dashboardLayout's
// default preset. A layout the reader changed redraws as DashboardSkeleton once it is.
type Seat = readonly [module: string, width: number, hold: string, more?: Pick<TileProps, 'rows'>];
const seats: readonly Seat[] = [
  ['status', 3, 'noted'],
  ['latency', 3, 'tile'],
  ['download', 3, 'tile'],
  ['upload', 3, 'tile'],
  ['exit', 6, 'exit'],
  ['outbounds', 6, 'donut'],
  ['history', 6, 'stacked'],
  ['usageToday', 6, 'bars'],
  ['usageDaily', 6, 'bars'],
  ['usageHours', 6, 'heatmap'],
  ['ranking', 6, 'ranked', {rows: 5}],
  ['connections', 6, 'chart'],
  ['fastest', 6, 'box'],
  ['subscriptions', 6, 'rows', {rows: 8}],
  ['notices', 6, 'box'],
  ['resources', 6, 'box']
];
export const defaultDashboard: readonly TileProps[] = seats.map(([module, width, hold, more]) => ({id: module, module, size: 'medium', width, hold, ...more}));
