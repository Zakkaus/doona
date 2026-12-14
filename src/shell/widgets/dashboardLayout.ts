import type {TileProps} from '../../ui/DashboardTile';
import {instanceId, object, parseItems, registry, type Widget, type WidgetId} from './layout';
import {legacyRows} from './dashboardSizing';

// The Activity page's cards, in one list on one grid. The layout starts as one of six named presets; adding,
// removing, moving and resizing cards then changes the list, and the preset it started from stays named.
export const layoutPresets = ['overview', 'status', 'traffic', 'node', 'compact', 'usage'] as const;
export type LayoutPreset = (typeof layoutPresets)[number];
export type DashboardLayout = {version: 4; preset: LayoutPreset; items: Widget[]};
// Each preset as rows of cards, each card's width in twelfths: a row's widths add up to twelve, so no row leaves room
// at its end, and its cards are of like height, as the row is as tall as its tallest: value tiles together, a short
// list beside a tile or other short lists, a chart, a donut or the outbound card beside another. Every preset leads with
// the status. The overview, the default, takes C's node row and puts traffic beside today's usage on the first screen,
// the occasional cards last; A answers the current node, B the traffic, C the nodes; the compact one keeps status,
// traffic and usage in three rows, and the usage one centres on what was used and by whom. The first two rows are each
// preset's first screen at 1440 wide, and a phone keeps the list's order, two value tiles to a row.
type Span = 3 | 4 | 6 | 12;
type Seat = readonly [WidgetId, Span, Partial<Widget>?];
const presets: Record<LayoutPreset, ReadonlyArray<readonly Seat[]>> = {
  overview: [
    [
      ['status', 3],
      ['latency', 3],
      ['download', 3],
      ['upload', 3]
    ],
    [
      ['exit', 6],
      ['outbounds', 6]
    ],
    [
      ['history', 6],
      ['usageToday', 6]
    ],
    [
      ['usageDaily', 6],
      ['usageHours', 6]
    ],
    [
      ['ranking', 6, {rows: 5}],
      ['connections', 6, {form: 'sparkline'}]
    ],
    [
      ['fastest', 6],
      ['subscriptions', 6]
    ],
    [
      ['notices', 6],
      ['resources', 6]
    ]
  ],
  status: [
    [
      ['status', 3],
      ['latency', 3],
      ['download', 3],
      ['upload', 3]
    ],
    [
      ['exit', 6],
      ['ranking', 6, {rows: 5}]
    ],
    [
      ['usageToday', 6],
      ['usageDaily', 6]
    ],
    [
      ['history', 6],
      ['usageHours', 6]
    ],
    [
      ['outbounds', 6],
      ['connections', 6, {form: 'sparkline'}]
    ],
    [
      ['notices', 6],
      ['subscriptions', 6]
    ],
    [
      ['resources', 6],
      ['fastest', 6]
    ]
  ],
  traffic: [
    [
      ['status', 3],
      ['download', 3],
      ['upload', 3],
      ['latency', 3]
    ],
    [
      ['usageToday', 6],
      ['history', 6]
    ],
    [
      ['usageDaily', 6],
      ['usageHours', 6]
    ],
    [
      ['outbounds', 6],
      ['connections', 6, {form: 'sparkline'}]
    ],
    [
      ['ranking', 6, {rows: 5}],
      ['exit', 6]
    ],
    [
      ['notices', 6],
      ['subscriptions', 6]
    ],
    [
      ['resources', 6],
      ['fastest', 6]
    ]
  ],
  node: [
    [
      ['status', 3],
      ['latency', 3],
      ['download', 3],
      ['upload', 3]
    ],
    [
      ['exit', 6],
      ['outbounds', 6]
    ],
    [
      ['fastest', 4],
      ['notices', 4],
      ['resources', 4]
    ],
    [
      ['history', 6],
      ['usageToday', 6]
    ],
    [
      ['connections', 6],
      ['subscriptions', 6]
    ]
  ],
  compact: [
    [
      ['status', 3],
      ['download', 3],
      ['upload', 3],
      ['connections', 3]
    ],
    [
      ['history', 6],
      ['usageToday', 6]
    ],
    [
      ['usageDaily', 6],
      ['outbounds', 6]
    ]
  ],
  usage: [
    [
      ['status', 3],
      ['download', 3],
      ['upload', 3],
      ['connections', 3]
    ],
    [
      ['usageToday', 6],
      ['usageDaily', 6]
    ],
    [
      ['usageHours', 6],
      ['ranking', 6, {rows: 5}]
    ],
    [
      ['outbounds', 6],
      ['history', 6]
    ],
    [
      ['subscriptions', 6],
      ['resources', 6]
    ]
  ]
};
// Each preset's rows as card ids and widths, for the test that every row fills the grid.
export const presetRows = (preset: LayoutPreset) => presets[preset].map(row => row.map(([id, width]) => [id, width] as const));
// A preset's card, which parsing gives its dashboard form: the registry's first, a value tile where it offers one.
const seat = ([id, width, fields]: Seat) => ({id, width, ...fields});
// Parsed like a stored layout, so a reset draft equals the same layout saved and read back.
export const dashboardDefaults = (preset: LayoutPreset = 'overview'): DashboardLayout => ({
  version: 4,
  preset,
  items: parseItems(presets[preset].flat().map(seat), 'dashboard')
});
export const dashboardItems = (layout: DashboardLayout) => layout.items;
// A card as the gallery previews it and adds it: the default preset's, else its definition's on the dashboard.
export const galleryCard = (id: WidgetId, cards = dashboardDefaults().items): Widget =>
  cards.find(item => item.id === id) ?? parseItems([{id}], 'dashboard')[0];
// A stored layout that no longer parses starts again from the default preset.
export function parseDashboard(value: unknown): DashboardLayout {
  if (!object(value) || value.version !== 4 || !Array.isArray(value.items) || !layoutPresets.includes(value.preset as LayoutPreset)) return dashboardDefaults();
  return {version: 4, preset: value.preset as LayoutPreset, items: parseItems(value.items, 'dashboard')};
}
export const mapWidgets = (layout: DashboardLayout, map: (item: Widget) => Widget | null): DashboardLayout => ({
  ...layout,
  items: layout.items.flatMap(item => map(item) ?? [])
});

// The height a card holds before it loads (dashboard.css), from its definition: a value tile with a note, two stacked
// charts, the outbound card's rows, a week's heatmap, a value tile, a chart, bars, a donut, or a list of its row count, of lines or
// of ranked bars; a card none of these is a box.
export type Hold = 'noted' | 'stacked' | 'exit' | 'heatmap' | 'tile' | 'chart' | 'bars' | 'donut' | 'rows' | 'ranked' | 'box';
const listHold = (hold: Hold) => hold === 'rows' || hold === 'ranked';
export function holdOf(item: Widget): Hold {
  const definition = registry[item.id];
  if (definition.hold && item.form === definition.forms[0]) return definition.hold;
  if (item.form === 'tile') return 'tile';
  if (item.form === 'donut' || item.form === 'waffle') return 'donut';
  if (definition.rows) return item.form === 'ranked' ? 'ranked' : 'rows';
  if (item.form === 'bars' || item.form === 'table') return 'bars';
  return item.form === 'area' || item.form === 'sparkline' || item.form === 'line' || item.form === 'dots' ? 'chart' : 'box';
}
// A card's cell attributes, the same on the page, in the editor and in the Skeleton.
export const tileOf = (item: Widget): TileProps => ({
  id: instanceId(item),
  module: item.id,
  size: item.size,
  width: item.width,
  height: item.height,
  hold: holdOf(item),
  rows: listHold(holdOf(item)) ? (item.rows ?? legacyRows(item) ?? 8) : undefined
});
