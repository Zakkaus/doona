import {createContext} from 'react';
import type {Key} from '../../i18n';
import type {WidgetSize} from '../../ui/WidgetGrid';
import {clampPanelOffset, clampPanelSize, type PanelOffset, type PanelSize} from '../../ui/panelSize';
import type {Capabilities} from '../../api/model';

// `tile` is a value tile: a figure with its trend line beside or under it, as the dashboard's metrics row draws it.
// A time series draws as an area, a line, bars or a table; shares as a donut, a waffle, horizontal bars (`ranked`) or a
// ranked list; nodes as a list or a marker plot (`dots`). `kv` is a card's readings alone.
export type ModuleForm =
  'tile' | 'area' | 'sparkline' | 'line' | 'donut' | 'waffle' | 'dots' | 'ranked' | 'list' | 'kv' | 'facts' | 'bars' | 'heatmap' | 'table';
export type ModuleSize = WidgetSize | 'wide';
export const contentLimit = (size: ModuleSize, limits: readonly [number, number, number] = [1, 3, 8]) =>
  limits[size === 'small' ? 0 : size === 'medium' ? 1 : 2];
export type Surface = 'panel' | 'dashboard';
// Where a widget renders: the dashboard's cards provide it, anything else is the panel.
export const WidgetSurface = createContext<Surface>('panel');
type Definition = {
  label: Key;
  resource: keyof Capabilities['resources'] | null;
  forms: ModuleForm[];
  compact: ModuleForm[];
  sizes: WidgetSize[];
  // The panel's sizes for the key-value form when they are fewer than `sizes`, as a metric's large one draws no more
  // than its medium one.
  kvSizes?: WidgetSize[];
  // Offers the value tile form: a quarter of a row wide at the narrowest, as four share a row.
  tile?: true;
  // The dashboard width a new card takes, when it is not its narrowest.
  width?: DashboardWidth;
  // The height the card holds before it loads in its first dashboard form, when its form does not tell it: a value
  // tile with a note in its sparkline's place, two stacked charts, the outbound card's rows or a week's heatmap (see
  // holdOf).
  hold?: 'noted' | 'stacked' | 'exit' | 'heatmap';
  // The narrowest dashboard width other than a value tile's, when it is not a third, as half for a table of nodes.
  narrowest?: DashboardWidth;
  // The widest dashboard width its content fills, when full width would leave it blank on the right.
  widest?: DashboardWidth;
  // A list, whose dashboard height is its row count unless drawn as a donut or a waffle.
  rows?: true;
  // Charts a traffic rate, whose live value the chart's legend carries.
  rate?: true;
  // The panel hides its title, as its content names what it shows.
  untitled?: true;
  // Follows one policy group chosen in its settings; the key names the Automatic choice.
  groupChoice?: Key;
  // Offered by the panel only, such as the divider between its groups of widgets.
  panelOnly?: true;
};
const metric = (label: Key, resource: Definition['resource']): Definition => ({
  label,
  resource,
  forms: ['area', 'sparkline', 'line', 'bars', 'table', 'kv'],
  compact: ['sparkline', 'line', 'bars', 'kv'],
  sizes: ['small', 'medium', 'large'],
  kvSizes: ['small', 'medium']
});
const list = (label: Key, resource: Definition['resource']): Definition => ({
  label,
  resource,
  forms: ['kv'],
  compact: ['kv'],
  sizes: ['small', 'medium', 'large']
});
// A split of a total; one of a fixed few categories, as answers by outcome, has no row count and needs at most half a row.
const split = (label: Key, resource: Definition['resource']): Definition => ({
  ...list(label, resource),
  forms: ['donut', 'waffle', 'ranked', 'list'],
  compact: ['donut', 'ranked', 'list']
});
const share = (label: Key, resource: Definition['resource']): Definition => ({...split(label, resource), rows: true});
// A value tile first on the dashboard; the panel keeps its compact forms.
const tile = (definition: Definition, extra: Partial<Definition>): Definition => ({...definition, ...extra, forms: ['tile', ...definition.forms], tile: true});
export const maxInstances = 3;
// The traffic chart's windows, the ones the backend's history serves (see trafficRanges).
export const historyRanges = ['live', 'm10', 'h1'] as const;
export type HistoryRange = (typeof historyRanges)[number];
const definitions = {
  speed: {...metric('widgets.speed', 'runtime'), rate: true},
  traffic: {...list('widgets.traffic', 'runtime'), sizes: ['medium'], widest: 6},
  // The live count, split by TCP and UDP beside it.
  connections: tile(metric('act.active', 'runtime'), {untitled: true}),
  // The engine's CPU and memory, the cgroup's limit and its OOM kills. Resident memory lies within the cgroup's use, so
  // the two never stack as bars.
  resources: {
    ...metric('widgets.resources', 'runtime_memory'),
    forms: ['kv', 'sparkline', 'area', 'line', 'table'],
    compact: ['kv', 'sparkline'],
    width: 4
  },
  ranking: {...share('widgets.ranking', 'connections'), forms: ['ranked', 'donut', 'list'], compact: ['ranked', 'list']},
  // Each outbound's bytes and failures, and the proxied share against direct.
  outbounds: share('widgets.outbounds', 'runtime_outbounds'),
  // Where traffic leaves: the mode and its Global target, the current node, the exit IP and the two busiest rule groups.
  exit: {...list('widgets.exit', 'runtime'), sizes: ['medium'], hold: 'exit', width: 5},
  group: {...list('widgets.group', 'groups'), sizes: ['medium'], widest: 8},
  status: {...list('widgets.status', 'runtime'), sizes: ['medium'], forms: ['facts', 'kv'], compact: ['kv'], hold: 'noted', narrowest: 3},
  notices: list('widgets.notices', 'events'),
  download: tile(metric('ui.download', 'runtime'), {rate: true}),
  upload: tile(metric('ui.upload', 'runtime'), {rate: true}),
  // The current node: its latency, ten-probe average, stability and recent samples.
  latency: tile({...list('act.currentNode', 'nodes'), forms: ['area', 'line', 'bars', 'table', 'kv']}, {sizes: ['medium'], groupChoice: 'act.groupFollow'}),
  history: {...metric('act.traffic', 'runtime'), rate: true, hold: 'stacked'},
  usageToday: {...list('widgets.usageToday', 'runtime'), forms: ['bars', 'area', 'line', 'table'], compact: ['bars', 'line'], sizes: ['medium'], width: 6},
  usageDaily: {...list('widgets.usageDaily', 'runtime'), forms: ['bars', 'area', 'line', 'table'], compact: ['bars', 'line'], sizes: ['medium'], width: 6},
  usageHours: {
    ...list('widgets.usageHours', 'runtime'),
    forms: ['heatmap', 'bars', 'area', 'line', 'table'],
    compact: ['heatmap', 'bars'],
    sizes: ['medium'],
    hold: 'heatmap',
    narrowest: 6,
    width: 6
  },
  fastest: {...list('widgets.fastest', 'nodes'), forms: ['list', 'dots'], compact: ['list'], sizes: ['medium'], widest: 6},
  nodeLatency: {
    ...list('ui.nodeLatency', 'nodes'),
    forms: ['dots', 'list'],
    compact: ['dots', 'list'],
    rows: true,
    narrowest: 6,
    groupChoice: 'dashboard.allGroups'
  },
  // Every source with its status, a subscription's quota and expiry, and the data left on all of them.
  subscriptions: {...list('widgets.subscriptions', 'providers'), sizes: ['medium'], rows: true},
  connectionOutbounds: share('dashboard.connectionOutbounds', 'connections'),
  dnsAnswers: {...split('dashboard.dnsAnswers', 'dns_log'), widest: 6},
  policyGroups: {...list('dashboard.policyGroups', 'groups'), forms: ['list', 'dots'], compact: ['list'], rows: true, groupChoice: 'dashboard.allGroups'},
  nodeAvailability: {...list('widgets.nodeAvailability', 'nodes'), sizes: ['small', 'medium'], narrowest: 3, widest: 4},
  // Upstream rows from the panel's large size or the dashboard's tall height; key-value is the median and p95 alone.
  dnsLatency: {...list('widgets.dnsLatency', 'dns_log'), forms: ['dots', 'kv'], compact: ['dots', 'kv'], kvSizes: ['small', 'medium'], widest: 8},
  divider: {...list('widgets.divider', null), sizes: ['medium'], panelOnly: true}
} satisfies Record<string, Definition>;
export type WidgetId = keyof typeof definitions;
export const registry: Record<WidgetId, Definition> = definitions;
export type Widget = {
  id: WidgetId;
  instance?: string;
  form: ModuleForm | 'chart' | 'text';
  size: ModuleSize;
  group?: string;
  by?: 'dev' | 'domain';
  // The rates widget draws download and upload as two sparklines instead of one chart; absent while combined.
  split?: true;
  // The traffic chart's window; absent for live.
  range?: HistoryRange;
  // Dashboard only, see dashboardSizing.ts: a width in twelfths, always set there; absent height and rows are the
  // standard height and the list's own row count.
  width?: DashboardWidth;
  height?: DashboardHeight;
  rows?: number;
};
// A dashboard card's size (see dashboardSizing.ts): a width in twelfths of the grid, and a height a chart's step or a
// list's row count.
export const widths = [3, 4, 5, 6, 8, 12] as const;
export type DashboardWidth = (typeof widths)[number];
export const heights = ['short', 'standard', 'tall'] as const;
export type DashboardHeight = (typeof heights)[number];
export const rowChoices = [3, 5, 8] as const;
// From the narrowest width a card's content still reads at, a value tile a quarter, a card with its own narrowest that one,
// any other a third, to its widest, full width unless it has its own.
const span = ({tile, narrowest, widest}: Definition) => [widths.indexOf(tile ? 3 : (narrowest ?? 4)), widths.indexOf(widest ?? 12)];
export const widthsFor = (id: WidgetId): readonly DashboardWidth[] => {
  const [from, to] = span(registry[id]);
  return widths.slice(from, to + 1);
};
// The offered width nearest a stored one, as a width the card no longer offers or one from a newer or edited layout.
const nearestWidth = (id: WidgetId, width: DashboardWidth) => {
  const [from, to] = span(registry[id]);
  return widths[Math.min(Math.max(widths.indexOf(width), from), to)];
};

export const instanceId = (item: Widget) => item.instance ?? item.id;
// Replaces the item with the same instance as `item`, for `items.map` and `mapWidgets` alike.
export const replaceWidget = (item: Widget) => (old: Widget) => (instanceId(old) === instanceId(item) ? item : old);
export const formsFor = (id: WidgetId, surface: Surface): ModuleForm[] => registry[id][surface === 'panel' ? 'compact' : 'forms'];
export const onlyPanel = (id: WidgetId) => registry[id].panelOnly === true;
// The line and bar charts draw at one height whatever the panel's size, so a large one would change nothing.
export const sizesFor = (id: WidgetId, form: ModuleForm, surface: Surface): readonly WidgetSize[] =>
  (surface === 'panel' && form === 'kv' && registry[id].kvSizes) ||
  (surface === 'panel' && (form === 'line' || form === 'bars') && registry[id].sizes.filter(size => size !== 'large')) ||
  registry[id].sizes;
// A small panel widget shows its value alone, so a module with a key-value form takes that form at small and offers
// no other there. The gallery and the inspector both shape a panel widget through this.
export const fixesForm = (id: WidgetId, size: ModuleSize | undefined) => size === 'small' && formsFor(id, 'panel').includes('kv');
export const panelForm = (id: WidgetId, form: ModuleForm, size: ModuleSize | undefined): ModuleForm => (fixesForm(id, size) ? 'kv' : form);
const allowsSmall = (id: WidgetId) => registry[id].sizes.includes('small');
export function canonicalForm(item: Widget, surface: Surface): ModuleForm {
  const forms = formsFor(item.id, surface);
  if (item.form === 'text') return forms.includes('kv') ? 'kv' : forms.at(-1)!;
  if (item.form === 'chart') return forms[0];
  return forms.includes(item.form) ? item.form : forms[0];
}
export const defaultWidget = (id: WidgetId): Widget => ({id, form: formsFor(id, 'panel')[0], size: 'medium'});
export type Layout = {
  version: 4;
  items: Widget[];
  // The panel's own size, set by its resize handle; absent until the reader resizes it.
  size?: PanelSize;
  // How far the reader moved the panel from its corner; absent until moved.
  offset?: PanelOffset;
  collapsed: boolean;
  // A pinned panel stays as the reader left it on every page and can be neither moved nor resized; otherwise it
  // collapses when the page changes.
  pinned: boolean;
  // The panel shows each widget's title above it; absent while hidden, when the title stays the widget's accessible name.
  titles?: true;
  // Docked as the sidebar's last section instead of floating over the content; absent while floating.
  docked?: boolean;
  // The docked section's height, set by its top edge; absent until the reader drags it.
  dockHeight?: number;
  // The floating, unpinned panel hides at the screen edge nearest to it until hovered; absent while off.
  edge?: boolean;
  visible: boolean;
};
export const defaults = (): Layout => ({
  version: 4,
  items: [defaultWidget('speed'), defaultWidget('resources'), defaultWidget('exit')],
  // A fresh panel starts as its header, so it covers no content until the reader opens it.
  collapsed: true,
  pinned: false,
  visible: true
});
// Restore defaults puts the panel where a fresh profile has it: floating at its corner, at its own size.
export const restoredPanel = {size: undefined, offset: undefined, docked: undefined, dockHeight: undefined} satisfies Partial<Layout>;
// Whether restoring the panel would change this layout: any of its placement fields is set.
export const changesPanel = (layout: Partial<Layout>) =>
  (Object.keys(restoredPanel) as Array<keyof typeof restoredPanel>).some(key => layout[key] !== undefined);
export const object = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value);
const widgetId = (value: string): value is WidgetId => Object.hasOwn(registry, value);
export function parseItems(values: unknown[], surface: Surface, legacy = false): Widget[] {
  const seen = new Set<string>();
  const counts = new Map<string, number>();
  const items: Widget[] = [];
  for (const value of values) {
    if (!object(value) || typeof value.id !== 'string' || !widgetId(value.id)) continue;
    const id = value.id;
    if (surface === 'dashboard' && onlyPanel(id)) continue;
    if (value.instance !== undefined && (typeof value.instance !== 'string' || !value.instance.length || value.instance.length > 128)) continue;
    const key = value.instance ?? id;
    if (seen.has(key) || (counts.get(id) ?? 0) >= maxInstances) continue;
    if (value.form !== undefined && value.form !== 'chart' && value.form !== 'text' && !formsFor(id, surface).includes(value.form as ModuleForm)) continue;
    if (value.group !== undefined && typeof value.group !== 'string') continue;
    if (value.by !== undefined && value.by !== 'dev' && value.by !== 'domain') continue;
    const size: ModuleSize =
      registry[id].sizes.length === 1
        ? 'medium'
        : value.size === 'wide' && surface === 'dashboard'
          ? 'wide'
          : value.size === 'large'
            ? 'large'
            : value.size === 'small' && allowsSmall(id)
              ? 'small'
              : 'medium';
    const item: Widget = {id, ...(key !== id ? {instance: key} : {}), size, form: (value.form as Widget['form']) ?? formsFor(id, surface)[0]};
    if (legacy && surface === 'panel') item.form = size === 'small' ? 'text' : size === 'large' ? 'chart' : item.form;
    item.form = canonicalForm(item, surface);
    // A size the form no longer offers, as a stored large key-value metric, reads as medium.
    if (surface === 'panel' && item.size === 'large' && !sizesFor(id, item.form as ModuleForm, surface).includes('large')) item.size = 'medium';
    if (value.group !== undefined) item.group = value.group as string;
    if (id === 'ranking') item.by = value.by === 'domain' ? 'domain' : 'dev';
    if (id === 'speed' && value.split === true) item.split = true;
    if (id === 'history' && value.range !== 'live' && historyRanges.includes(value.range as HistoryRange)) item.range = value.range as HistoryRange;
    if (surface === 'dashboard') {
      item.width = nearestWidth(
        id,
        widths.includes(value.width as DashboardWidth) ? (value.width as DashboardWidth) : (registry[id].width ?? widthsFor(id)[0])
      );
      if (heights.includes(value.height as DashboardHeight)) item.height = value.height as DashboardHeight;
      // A row count on a card that has none, as a split of fixed categories, reads as its natural height.
      if (registry[id].rows && (rowChoices as readonly unknown[]).includes(value.rows)) item.rows = value.rows as number;
    }
    seen.add(key);
    counts.set(id, (counts.get(id) ?? 0) + 1);
    items.push(item);
  }
  return items;
}
const finite = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value);
export function parseLayout(value: unknown): Layout {
  if (!object(value) || ![1, 2, 3, 4].includes(value.version as number) || !Array.isArray(value.items)) return defaults();
  // The panel's former split of the rates, one choice for all of them, reads as every rates widget's own.
  const items = parseItems(
    value.items.map(item => (object(item) ? {...item, ...(value.version === 1 && {size: 'medium'}), ...(value.splitRates === true && {split: true})} : item)),
    'panel',
    (value.version as number) < 3
  );
  // Earlier versions' placement fields are dropped; a dock (`docked`, `dockHeight`) is kept as written.
  return {
    version: 4,
    items,
    ...(object(value.size) && finite(value.size.width) && finite(value.size.height)
      ? {size: clampPanelSize({width: value.size.width, height: value.size.height})}
      : {}),
    ...(object(value.offset) && finite(value.offset.x) && finite(value.offset.y)
      ? {offset: clampPanelOffset({x: value.offset.x, y: value.offset.y, ...(value.offset.top === true && {top: true as const})})}
      : {}),
    collapsed: value.collapsed === true,
    pinned: value.pinned === true,
    ...(value.titles === true ? {titles: true} : {}),
    ...(value.docked === true ? {docked: true} : {}),
    ...(finite(value.dockHeight) && value.dockHeight > 0 ? {dockHeight: Math.round(value.dockHeight)} : {}),
    ...(value.edge === true ? {edge: true} : {}),
    visible: value.visible !== false
  };
}
export function available(id: WidgetId, capabilities: Capabilities | undefined) {
  const resource = registry[id].resource;
  return !resource || capabilities?.resources[resource]?.available === true;
}
