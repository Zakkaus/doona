import {expect, it} from 'vitest';
import {dashboardDefaults, dashboardItems, holdOf, layoutPresets, parseDashboard, presetRows, tileOf} from './dashboardLayout';
import {defaultDashboard} from './skeleton';
import {placeWidget, removeWidget, stepWidget} from './dashboardEdit';
import {defaultWidget, instanceId, parseItems, registry, formsFor, widthsFor} from './layout';
import {addInstance, moveWidget} from './instances';
import {heightKind, legacyRows, presetsFor, sizeAxes, withPreset, withWidth} from './dashboardSizing';
const ids = (layout: ReturnType<typeof dashboardDefaults>) => layout.items.map(instanceId);
it.each(layoutPresets)('starts the %s preset with every card sized, and round trips it', preset => {
  const defaults = dashboardDefaults(preset);
  expect(defaults.preset).toBe(preset);
  expect(defaults.items.every(item => item.width && widthsFor(item.id).includes(item.width))).toBe(true);
  expect(parseDashboard(JSON.parse(JSON.stringify(defaults)))).toEqual(defaults);
  // Row by row, every row spans all twelve tracks at 1440 wide.
  const rows = defaults.items.reduce(
    (sums, item) => (sums.at(-1)! + item.width! > 12 ? [...sums, item.width!] : [...sums.slice(0, -1), sums.at(-1)! + item.width!]),
    [0]
  );
  expect(rows.every(sum => sum === 12)).toBe(true);
});
it.each(layoutPresets)('lays the %s preset in rows that each fill the twelve tracks at a width it keeps', preset => {
  const rows = presetRows(preset);
  for (const row of rows) expect(row.reduce((sum, [, width]) => sum + width, 0)).toBe(12);
  expect(dashboardDefaults(preset).items.map(item => [item.id, item.width])).toEqual(rows.flat());
});
it('opens on the overview preset, and reads a layout that no longer parses as it', () => {
  expect(ids(dashboardDefaults()).slice(0, 6)).toEqual(['status', 'latency', 'download', 'upload', 'exit', 'outbounds']);
  for (const stored of [null, {version: 3, sections: []}, {version: 4, preset: 'other', items: []}, {version: 4, preset: 'node'}])
    expect(parseDashboard(stored)).toEqual(dashboardDefaults());
});
it.each([
  ['after a target', 'download', {target: 'history', after: true}, ['upload', 'history', 'download']],
  ['before a target', 'history', {target: 'download'}, ['history', 'download', 'upload']],
  ['onto itself as a no-op', 'upload', {target: 'upload'}, ['download', 'upload', 'history']]
] as const)('places a card %s', (_name, id, place, order) => {
  const placed = placeWidget(dashboardDefaults(), id, place);
  expect(ids(placed).filter(id => ['download', 'upload', 'history'].includes(id))).toEqual(order);
  expect(dashboardItems(placed)).toHaveLength(dashboardItems(dashboardDefaults()).length);
});
it('steps a card and stops at the page ends, and resizing one card writes only that card', () => {
  const defaults = dashboardDefaults();
  expect(ids(stepWidget(defaults, 'status', 1)).slice(0, 2)).toEqual(['latency', 'status']);
  expect(stepWidget(defaults, 'status', -1)).toBe(defaults);
  const resized = {...defaults, items: defaults.items.map(item => (item.id === 'download' ? withWidth(item, 6) : item))};
  expect(
    parseDashboard(resized)
      .items.filter((item, i) => item.width !== defaults.items[i].width)
      .map(instanceId)
  ).toEqual(['download']);
});
it('keeps three independent instances and rejects duplicate ids and invalid forms', () => {
  const items = ['a', 'b', 'c', 'd'].map((instance, index) => ({
    ...defaultWidget('nodeLatency'),
    instance,
    group: String(index),
    size: index === 1 ? 'wide' : 'small'
  }));
  const parsed = parseItems([items[0], {...items[0], group: 'duplicate'}, ...items.slice(1), {...defaultWidget('connections'), form: 'donut'}], 'dashboard');
  expect(parsed.map(item => [instanceId(item), item.group])).toEqual([
    ['a', '0'],
    ['b', '1'],
    ['c', '2']
  ]);
  expect(addInstance(parsed, 'nodeLatency')).toBe(null);
  expect(moveWidget(parsed, 'c', -1).map(instanceId)).toEqual(['a', 'c', 'b']);
  expect(parseItems(items, 'panel').every(item => item.size !== 'wide')).toBe(true);
});
it('declares compatible compact forms and sources for every module', () => {
  for (const id of Object.keys(registry) as Array<keyof typeof registry>)
    for (const form of formsFor(id, 'panel')) expect(formsFor(id, 'dashboard')).toContain(form);
  expect(formsFor('nodeLatency', 'dashboard')).toEqual(['dots', 'list']);
});

it.each([
  [{width: 3}, 'history', {width: 4}],
  [{width: 3}, 'connections', {width: 3}],
  [{width: 3}, 'resources', {width: 4}],
  [{width: 4}, 'nodeLatency', {width: 6}],
  [{width: 7}, 'connections', {width: 3}],
  [{}, 'resources', {width: 4}],
  [{}, 'exit', {width: 5}],
  [{height: 'huge'}, 'resources', {height: undefined}],
  [{rows: 12}, 'nodeLatency', {rows: undefined}],
  [{rows: 5}, 'nodeLatency', {rows: 5}]
] as const)('reads %o on %s as %o', (fields, id, expected) => {
  const [item] = parseItems([{...defaultWidget(id), ...fields}], 'dashboard');
  for (const [key, value] of Object.entries(expected)) expect(item[key as keyof typeof item]).toBe(value);
});
it.each([
  ['connections', 'tile', 'chart'],
  ['latency', 'tile', 'chart'],
  ['latency', 'kv', undefined],
  ['resources', 'sparkline', 'chart'],
  ['usageToday', 'bars', 'chart'],
  ['ranking', 'ranked', 'rows'],
  ['notices', 'kv', undefined],
  ['exit', 'kv', undefined],
  ['connections', 'kv', undefined],
  ['speed', 'sparkline', 'chart'],
  ['dnsAnswers', 'donut', undefined],
  ['dnsAnswers', 'ranked', undefined],
  ['outbounds', 'ranked', 'rows'],
  ['nodeLatency', 'dots', 'rows'],
  ['dnsLatency', 'dots', 'chart'],
  ['dnsLatency', 'kv', undefined]
] as const)('%s as %s adjusts its %s', (id, form, kind) => {
  expect(heightKind({...defaultWidget(id), form})).toBe(kind);
});
it.each([
  ['nodeLatency', 'small', 3],
  ['nodeLatency', 'medium', 6],
  ['nodeLatency', 'wide', 12],
  ['policyGroups', 'small', 1],
  ['ranking', 'large', 5],
  ['ranking', 'medium', 3],
  ['subscriptions', 'medium', undefined]
] as const)('%s at %s keeps its earlier %s rows', (id, size, rows) => {
  expect(legacyRows({...defaultWidget(id), size})).toBe(rows);
});
it.each([
  ['exit', 'kv', 'exit'],
  ['status', 'facts', 'noted'],
  ['status', 'kv', 'box'],
  ['history', 'area', 'stacked'],
  ['connections', 'tile', 'tile'],
  ['usageToday', 'bars', 'bars'],
  ['usageHours', 'heatmap', 'heatmap'],
  ['outbounds', 'donut', 'donut'],
  ['ranking', 'ranked', 'ranked'],
  ['subscriptions', 'kv', 'rows']
] as const)('%s as %s holds a %s height before it loads', (id, form, hold) => {
  expect(holdOf({...defaultWidget(id), form})).toBe(hold);
});
it("matches the startup Skeleton's table, which the startup bundle carries without the dashboard's code", () => {
  expect(defaultDashboard).toEqual(dashboardDefaults().items.map(item => tileOf(item)));
});
it("gives a list's held height its row count", () => {
  expect(tileOf({...defaultWidget('ranking'), form: 'ranked', rows: 8})).toMatchObject({hold: 'ranked', rows: 8});
  expect(tileOf({...defaultWidget('connections'), form: 'tile'}).rows).toBeUndefined();
});
const every = ['3', '4', '5', '6', '8', '12'];
const third = every.slice(1);
const chart = ['short', 'standard', 'tall'];
const steps = ['3', '5', '8'];
// Each card's widths, and its heights in its first dashboard form: only those its content fills.
it.each([
  ['speed', third, chart],
  ['traffic', ['4', '5', '6'], []],
  ['connections', every, chart],
  ['resources', third, []],
  ['ranking', third, steps],
  ['outbounds', third, []],
  ['exit', third, []],
  ['group', ['4', '5', '6', '8'], []],
  ['status', every, []],
  ['notices', third, []],
  ['download', every, chart],
  ['upload', every, chart],
  ['latency', every, chart],
  ['history', third, chart],
  ['usageToday', third, chart],
  ['usageDaily', third, chart],
  ['usageHours', ['6', '8', '12'], []],
  ['fastest', ['4', '5', '6'], []],
  ['nodeLatency', ['6', '8', '12'], ['3', '5', 'auto', '8']],
  ['subscriptions', third, [...steps, 'auto']],
  ['connectionOutbounds', third, []],
  ['dnsAnswers', ['4', '5', '6'], []],
  ['policyGroups', third, steps],
  ['nodeAvailability', ['3', '4'], []],
  ['dnsLatency', ['4', '5', '6', '8'], chart]
] as const)('offers %s the widths %j and the heights %j', (id, widths, heights) => {
  const axes = sizeAxes({id, form: formsFor(id, 'dashboard')[0], size: 'medium'}, (key: string) => key);
  expect(axes.width.options.map(option => option.value)).toEqual(widths);
  expect(axes.height?.options.map(option => option.value) ?? []).toEqual(heights);
});
it('reads a stored width or row count a card no longer offers as the nearest one, and keeps the card', () => {
  const parsed = parseItems(
    [
      {id: 'traffic', form: 'kv', size: 'medium', width: 12},
      {id: 'group', form: 'kv', size: 'medium', width: 12},
      {id: 'dnsAnswers', form: 'ranked', size: 'medium', width: 8, rows: 8},
      {id: 'nodeLatency', form: 'list', size: 'medium', width: 3, rows: 8},
      {id: 'notices', form: 'kv', size: 'medium', rows: 5}
    ],
    'dashboard'
  );
  expect(parsed.map(({id, width, rows}) => [id, width, rows])).toEqual([
    ['traffic', 6, undefined],
    ['group', 8, undefined],
    ['dnsAnswers', 6, undefined],
    ['nodeLatency', 6, 8],
    ['notices', 4, undefined]
  ]);
});
it("offers widths from the card's narrowest, and its earlier row count beside the three steps", () => {
  const t = (key: string, params?: Record<string, unknown>) => (params ? `${key}:${JSON.stringify(params)}` : key);
  expect(widthsFor('nodeLatency')).toEqual([6, 8, 12]);
  expect(widthsFor('connections')).toEqual([3, 4, 5, 6, 8, 12]);
  expect(widthsFor('history')).toEqual([4, 5, 6, 8, 12]);
  const axes = sizeAxes({...defaultWidget('nodeLatency'), size: 'wide'}, t as never);
  expect(axes.width.options.map(option => [option.value, option.label])).toEqual([
    ['6', '1/2'],
    ['8', '2/3'],
    ['12', 'dashboard.wide']
  ]);
  expect(axes.height?.options.map(option => [option.value, option.label])).toEqual([
    ['3', 'dashboard.rows:{"n":3}'],
    ['5', 'dashboard.rows:{"n":5}'],
    ['8', 'dashboard.rows:{"n":8}'],
    ['auto', 'dashboard.rows:{"n":12}']
  ]);
  expect(axes.height?.value).toBe('auto');
  // The earlier count stays on offer after another is chosen, and choosing it clears the choice.
  const eight = axes.height!.set('8');
  expect(eight.rows).toBe(8);
  const again = sizeAxes(eight, t as never).height!;
  expect([again.value, again.options.map(option => option.value)]).toEqual(['8', ['3', '5', '8', 'auto']]);
  expect(again.set('auto').rows).toBeUndefined();
  // A list that had no limit offers every row as Auto, and reports it.
  const sources = sizeAxes(defaultWidget('subscriptions'), t as never).height!;
  expect([sources.value, sources.options.at(-1)]).toEqual(['auto', {value: 'auto', label: 'dashboard.allRows'}]);
  // A list whose earlier count is a step has no separate Auto.
  expect(sizeAxes({...defaultWidget('ranking'), size: 'large'}, t as never).height).toMatchObject({
    value: '5',
    options: [{value: '3'}, {value: '5'}, {value: '8'}]
  });
  expect(withWidth({...defaultWidget('connections'), size: 'small'}, 6)).toMatchObject({width: 6, size: 'medium'});
  expect(withWidth({...defaultWidget('connections'), size: 'large'}, 5)).toMatchObject({width: 5, size: 'large'});
});

it('offers gallery presets from the narrowest width, with a tall half where a card has a height', () => {
  const t = defaultWidget;
  expect(presetsFor({...t('connections'), form: 'tile'})).toEqual([{width: 3}, {width: 6}, {width: 12}, {width: 6, height: 'tall'}]);
  expect(presetsFor({...t('connections'), form: 'area'})).toEqual([{width: 4}, {width: 6}, {width: 12}, {width: 6, height: 'tall'}]);
  expect(presetsFor({...t('history'), form: 'area'})).toEqual([{width: 4}, {width: 6}, {width: 12}, {width: 6, height: 'tall'}]);
  expect(presetsFor({...t('nodeLatency'), form: 'list'})).toEqual([{width: 6}, {width: 12}, {width: 6, rows: 8}]);
  expect(withPreset({...t('connections'), size: 'small'}, {width: 6, height: 'tall'})).toMatchObject({width: 6, height: 'tall', size: 'medium'});
});

it('removes a card and puts it back at its place in the layout as it is by then, once', () => {
  const layout = dashboardDefaults();
  const {layout: removed, restore} = removeWidget(layout, 'upload');
  expect(ids(removed)).not.toContain('upload');
  const restored = restore(stepWidget(removed, 'exit', -1));
  expect(ids(restored).slice(2, 5)).toEqual(['exit', 'upload', 'download']);
  expect(restore(restored)).toBe(restored);
});
it('puts a removed card back only while its module is under its instance limit', () => {
  const cpu = (instance?: string) => ({...defaultWidget('connections'), width: 3 as const, ...(instance ? {instance} : {})});
  const layout = {...dashboardDefaults(), items: [cpu('b'), cpu('c')]};
  const {layout: removed, restore, restorable} = removeWidget(layout, 'b');
  expect(restorable(removed)).toBe(true);
  const full = {...removed, items: [...removed.items, addInstance(removed.items, 'connections')!, addInstance([...removed.items, cpu('x')], 'connections')!]};
  expect(restorable(full)).toBe(false);
  expect(restore(full)).toBe(full);
});
