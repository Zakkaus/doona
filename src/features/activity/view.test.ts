import {expect, it} from 'vitest';
import {eventKey} from '../../api/eventKey';
import {capabilities, connections, nodeFixtures, runtime, runtimeOutbounds, version} from '../../../mock/fixtures';
import {engineOf} from '../../api/engines';
import {limitHint, reasonHint} from '../shared/limitHint';
import {interestingNotice} from '../../api/selectors';
import {groupTargets, modeReasons, modeView} from '../shared/modeView';
import type {ApiEvent, GroupSummary, RuntimeOutbounds} from '../../api/model';
import {translate, type Translator} from '../../i18n';
import {pickMenuKey} from '../../ui/ui';
import {activityOutbounds, activityRanking, activityView, activityGroupView, nodeView, noticeRows, outboundColor, setupNotices, trafficState} from './view';
const t: Translator = (key, params, pluralParam, precision) => translate('en', key, params, pluralParam, precision);
const colors = {cat: ['blue', 'green'], love: 'red'};

it.each([
  {kind: 'builtin', name: 'block', index: 0, color: 'red'},
  {kind: 'node', name: 'block', index: 1, color: 'green'},
  {kind: 'node', name: 'proxy', index: 3, color: 'green'},
  {kind: 'builtin', name: 'direct', index: 0, color: 'blue'}
])('colors $kind $name at index $index', ({kind, name, index, color}) => {
  expect(outboundColor({kind, name}, index, colors)).toBe(color);
});

it('distinguishes missing metrics from zero and keeps block traffic separate from named groups', () => {
  const missing = activityView(undefined, t);
  expect(missing.connections).toBe('—');
  expect(missing.cpu).toBe('—');
  const model = activityView({...runtime, traffic: {...runtime.traffic, connections: {tcp: 0, udp: 0, total: 0}}}, t);
  expect(model.connections).toBe('0');
  expect(activityOutbounds(runtimeOutbounds, 'en-US', colors, t).rows.find(row => row.name === t('ui.block'))?.color).toBe('red');
  const ranking = activityRanking(connections, 'dev', colors, 'en', t);
  expect(ranking[0].pct).toBeGreaterThan(ranking[1].pct);
  // The busiest device is known by its MAC address and links to its connections by it.
  expect(ranking[0].href).toBe(`#/connections?mac=${encodeURIComponent(ranking[0].id)}`);
  const domains = activityRanking(connections, 'host', colors, 'en', t);
  expect(domains[0].href).toBe(`#/connections?q=${encodeURIComponent(domains[0].name)}`);
  const only = activityRanking({...connections, tcp: connections.tcp.slice(0, 1), udp: []}, 'host', colors, 'en', t);
  expect(only[0].share).toBe('100%');
  const usage = activityOutbounds(runtimeOutbounds, 'en-US', colors, t).rows;
  expect(usage.find(row => row.name === t('ui.block'))?.href).toBe('#/connections?out=block');
});

it('chooses measured nodes and preserves an explicitly selected unavailable node', () => {
  const {nodes} = nodeFixtures(0, true);
  expect(nodeView(nodes, '', t).name).toBe('hk-01');
  const unavailable = nodeView(nodes, 'jp-01', t);
  expect(unavailable.tone).toBe('err');
  expect(unavailable.latency).toBe('—');
  expect(unavailable.status).toBe(t('ui.unavailable'));
  // honk's failure code reads as words in the page language.
  expect(nodes.find(node => node.id === 'jp-01')?.health[0].error).toBe('probe_failed');
  expect(unavailable.healthError).toBe(t('ui.backend.probeFailed'));
  expect(nodeView([], '', t).tone).toBe('muted');
});

const groupFixtures = () => {
  const {nodes, groups} = nodeFixtures(0, true);
  const summaries: GroupSummary[] = groups.map(group => ({
    id: group.id,
    name: group.name,
    icon: group.icon,
    config_revision: group.config_revision,
    policy: group.policy,
    exit: group.config.exit,
    member_count: group.members.length,
    selection: {tcp_member_id: group.runtime.selection.tcp?.member_id ?? null, udp_member_id: group.runtime.selection.udp?.member_id ?? null}
  }));
  return {nodes, groups: summaries};
};
// The runtime's outbound counters with one active connection per name, a node's under `kind`.
const busy = (names: string[], kind: 'group' | 'node' = 'group'): RuntimeOutbounds => ({
  ...runtimeOutbounds,
  outbounds: [...new Set(names)].map(name => ({...runtimeOutbounds.outbounds[0], name, kind, active_connections: names.filter(other => other === name).length}))
});

it("follows the group with the most active connections by the runtime's counters and keeps group list order on ties", () => {
  const {nodes, groups} = groupFixtures();
  const snapshot = busy(['auto', 'proxy', 'auto']);
  expect(activityGroupView(groups, nodes, '', t, snapshot)).toMatchObject({id: 'sg-01', name: 'sg-01', latency: '63 ms'});
  // A node's counter of the same name, and a name no group has, count for no group.
  const others = busy(['auto', 'auto', 'auto'], 'node').outbounds.concat(busy(['missing']).outbounds);
  expect(activityGroupView(groups, nodes, '', t, {...snapshot, outbounds: [...busy(['auto', 'proxy']).outbounds, ...others]})).toMatchObject({
    id: 'hk-01',
    name: 'hk-01',
    latency: '84 ms'
  });
  const renamed = groups.map(group => ({...group, id: `id-${group.id}`}));
  expect(activityGroupView(renamed, nodes, '', t, snapshot)).toMatchObject({id: 'sg-01', name: 'sg-01', latency: '63 ms'});
});

it('resolves nested groups by member ID, keeps one transport and handles missing or cyclic selections', () => {
  const {nodes, groups} = groupFixtures();
  groups[0].selection.tcp_member_id = groups[1].id;
  expect(activityGroupView(groups, nodes, groups[0].id, t)).toMatchObject({id: 'sg-01', name: 'sg-01', latency: '63 ms'});
  groups[1].selection.tcp_member_id = null;
  expect(activityGroupView(groups, nodes, groups[0].id, t)).toMatchObject({id: '', name: '', latency: '—'});
  groups[0].selection.tcp_member_id = null;
  groups[0].selection.udp_member_id = groups[1].id;
  expect(activityGroupView(groups, nodes, groups[0].id, t).id).toBe('sg-01');
  groups[0].selection.tcp_member_id = groups[1].id;
  groups[1].selection.tcp_member_id = groups[0].id;
  expect(activityGroupView(groups, nodes, groups[0].id, t).latency).toBe('—');
  groups[0].selection.tcp_member_id = 'missing';
  expect(activityGroupView(groups, nodes, groups[0].id, t).id).toBe('');
});

it('uses the first measured active group without connections and the node fallback without groups', () => {
  const {nodes, groups} = groupFixtures();
  groups[0].selection.tcp_member_id = 'jp-01';
  for (const snapshot of [undefined, busy([]), busy(['missing'])]) {
    expect(activityGroupView(groups, nodes, '', t, snapshot)).toMatchObject({id: 'sg-01', name: 'sg-01', latency: '63 ms'});
  }
  expect(activityGroupView([], nodes, '', t)).toMatchObject({id: 'hk-01', name: 'hk-01', chosen: '', options: []});
  expect(activityGroupView([], [], '', t).latency).toBe('—');
});

it('shows an em dash for an unmeasured active node even when its group is busiest', () => {
  const {nodes, groups} = groupFixtures();
  nodes[0].health = [];
  const snapshot = busy(['proxy']);
  expect(activityGroupView(groups, nodes, '', t, snapshot)).toMatchObject({id: 'hk-01', latency: '—', status: t('ui.unknown')});
  expect(activityGroupView(groups, nodes, 'proxy', t).latency).toBe('—');
  nodes[0].health = nodeFixtures(0).nodes[0].health.map(h => ({...h, latency_ms: 0}));
  expect(activityGroupView(groups, nodes, 'proxy', t).latency).toBe('0 ms');
});

it('remembers a group, follows its current member and defaults when a stored group disappears or follow is chosen', () => {
  const {nodes, groups} = groupFixtures();
  const snapshot = busy(['auto']);
  expect(activityGroupView(groups, nodes, 'proxy', t, snapshot)).toMatchObject({id: 'hk-01', chosen: 'proxy'});
  groups[0].selection.tcp_member_id = 'jp-01';
  expect(activityGroupView(groups, nodes, 'proxy', t, snapshot)).toMatchObject({id: 'jp-01', chosen: 'proxy', latency: '—'});
  expect(activityGroupView(groups.slice(1), nodes, 'proxy', t, snapshot)).toMatchObject({id: 'sg-01', chosen: ''});
  let chosen = 'proxy';
  pickMenuKey(id => (chosen = id))(new Set(['']));
  expect(activityGroupView(groups, nodes, chosen, t, snapshot)).toMatchObject({id: 'sg-01', chosen: ''});
});

it('tones the latency tile like the nodes table, by speed', () => {
  const {nodes} = nodeFixtures(0, true);
  const hk = nodes.find(node => node.id === 'hk-01')!;
  const at = (latency_ms: number) => nodeView([{...hk, health: hk.health.map(h => (h.transport === 'tcp' ? {...h, latency_ms} : h))}], 'hk-01', t).latencyClass;
  expect(at(99)).toBe('rp-big ms ok');
  expect(at(100)).toBe('rp-big ms warn');
  expect(at(299)).toBe('rp-big ms warn');
  expect(at(300)).toBe('rp-big ms err');
  expect(nodeView(nodes, 'jp-01', t).latencyClass).toBe('rp-big');
});

it('stages global targets without changing the current mode and detects an unchanged selection', () => {
  const {groups} = nodeFixtures(0);
  const staged = modeView({mode: 'rule'}, {mode: 'global', target: 'auto'}, groupTargets(groups), true, true, t);
  expect(staged).toMatchObject({mode: 'global', target: 'auto', dirty: true});
  expect(modeView({mode: 'global', target: 'proxy'}, {mode: 'global', target: 'proxy'}, groupTargets(groups), true, true, t).dirty).toBe(false);
  expect(modeView({mode: 'rule'}, null, [], false, false, t).targetText).toBe('—');
  expect(modeView({mode: 'global', target: 'proxy'}, {mode: 'direct'}, groupTargets(groups), false, true, t)).toMatchObject({
    mode: 'global',
    target: 'proxy',
    dirty: false
  });
  const targetless = modeView({mode: 'rule'}, {mode: 'global', target: ''}, [], true, true, t);
  expect(targetless).toMatchObject({dirty: true, incomplete: true});
  expect(staged.incomplete).toBe(false);
});

it("goes back to honk's pinned target, a node included, when switching to Global", () => {
  const targets = [
    {id: 'group:a', label: 'A'},
    {id: 'node:n1', label: 'N1'}
  ];
  const kept = {id: 'node:n1', label: 'N1'};
  expect(modeView({mode: 'rule'}, null, targets, true, true, t, true, undefined, undefined, kept)).toMatchObject({target: 'node:n1', targetText: 'N1'});
  const gone = {id: 'group:gone', label: 'Gone'};
  expect(modeView({mode: 'global', target: gone.id}, null, targets, true, true, t, true, undefined, undefined, gone).targetText).toBe('Gone');
});

it('excludes must_ groups from dae targets and its default choice only', () => {
  const groups = [{name: 'must_work'}, {name: 'work'}];
  const view = (name: string) =>
    modeView({mode: 'rule'}, null, groupTargets(groups), true, true, t, true, undefined, engineOf({engine: {...version.engine, name}}).routing?.acceptsTarget);
  expect(view('dae')).toMatchObject({target: 'work', targets: [{id: 'work', label: 'work'}]});
  expect(view('honk')).toMatchObject({target: 'must_work', targets: groups.map(({name}) => ({id: name, label: name}))});
});

it('explains a read-only mode with the overview text when configuration writes are off', () => {
  const off = {...capabilities, resources: {...capabilities.resources, config: {...capabilities.resources.config, writable: false}}};
  const hint = limitHint('mode', off, version, t, 'en');
  // The same reason and text as the configuration's own, with the mode's requirements link.
  expect(hint).toMatchObject({text: limitHint('config', off, version, t, 'en')?.text, setting: 'experimental.native_api.config_write'});
  expect(hint?.link.text).toBe(t('ov.lim.docsFor', {feature: t('ov.lim.mode')}));
  // The card carries the engine's reason, and the popover words it with the same hint.
  const reason = engineOf(version).reason('mode', off);
  expect(reasonHint('mode', reason, t, 'en')).toEqual(hint);
  expect(modeView({mode: 'rule'}, null, [], false, true, t, true, reason)).toMatchObject({readOnly: true, reason});
  // Writes on: the engine gives no reason, and a writable mode carries none.
  expect(limitHint('mode', capabilities, version, t, 'en')).toBeUndefined();
  expect(modeView({mode: 'rule'}, null, [], true, true, t, true, reason).reason).toBeUndefined();
});

const at = {instance_id: 'i', observed_at: '2026-01-01T00:00:00Z'};
const operation = (id: string, status: 'failed' | 'succeeded', resource_id = 'op-1'): ApiEvent => ({
  id,
  event: 'operation.updated',
  data: {...at, resource_id, status, href: `/api/v1/operations/${resource_id}`}
});
const gap = (id: string, dropped_records: string | null = '0', resource_id: string | null = null): ApiEvent => ({
  id,
  event: 'flow.gap',
  data: {...at, resource_id, reason: 'recording_changed', dropped_records}
});
const ready = (id: string): ApiEvent => ({id, event: 'stream.ready', data: at});

it('localizes notice kinds and shortens UUIDs without changing event identity', () => {
  const event = operation('op', 'succeeded', '8936fe2c-bbbd-4c16-8336-7a5eb3119589');
  const [row] = noticeRows([event], t).rows;
  expect(row.id).toBe(eventKey(event));
  expect(row.summaryText).toContain(t('event.k.operationUpdated'));
  expect(row.summaryText).toContain('8936fe2c');
  expect(row.summaryText).not.toContain('8936fe2c-bbbd');
});

it.each([
  {event: ready('ready'), shown: false},
  {event: {id: 'runtime', event: 'runtime.updated', data: {...at, href: '/api/v1/runtime'}} as ApiEvent, shown: false},
  {event: gap('gap'), shown: true},
  {event: operation('op', 'succeeded'), shown: true}
])('keeps $event.event on the notices card: $shown', ({event, shown}) => {
  expect(interestingNotice(event)).toBe(shown);
});

it.each([
  ['failed', 'err', 'Error'],
  ['succeeded', 'info', 'Notice']
] as const)('projects an operation that %s as a %s notice', (status, tone, kind) => {
  const [row] = noticeRows([operation(status, status)], t).rows;
  expect(row.tone).toBe(tone);
  expect(row.kindText).toBe(kind);
});

it.each([
  {
    name: 'interleaved repeats',
    events: [gap('g3'), operation('o2', 'succeeded'), gap('g2'), operation('o1', 'succeeded'), gap('g1')],
    ids: ['g3', 'o2'],
    counts: [3, 2]
  },
  {
    name: 'a failure beside a success',
    events: [operation('f', 'failed'), operation('s', 'succeeded'), operation('f0', 'failed')],
    ids: ['f', 's'],
    counts: [2, 1]
  },
  {name: 'gaps on different records', events: [gap('a', '0', 'flow-a'), gap('b', '0', 'flow-b'), gap('a0', '0', 'flow-a')], ids: ['a', 'b'], counts: [2, 1]}
])('folds identical notices into one row at the latest position: $name', ({events, ids, counts}) => {
  const {rows, total} = noticeRows(events, t);
  expect(rows.map(row => row.id)).toEqual(ids.map(id => eventKey(events.find(event => event.id === id)!)));
  expect(total).toBe(ids.length);
  rows.forEach((row, i) => expect(row.summaryText.endsWith(t('ui.aside', {text: '', note: t('act.noticeRepeat', {n: counts[i]})}))).toBe(counts[i] > 1));
});

it('caps the rows but counts every distinct notice', () => {
  const {rows, total} = noticeRows(
    Array.from({length: 10}, (_, i) => operation(`o${i}`, 'succeeded', `op-${i}`)),
    t
  );
  expect(rows).toHaveLength(8);
  expect(total).toBe(10);
});

it.each([
  {lang: 'en', dropped: '0', text: 'Flow records lost: recording changed'},
  {lang: 'zh-CN', dropped: '0', text: '流程记录丢失：记录设置变更'},
  {lang: 'zh-TW', dropped: '0', text: '流程記錄遺失：記錄設定變更'},
  {lang: 'en', dropped: '5', text: 'Flow records lost: recording changed, records dropped since recording started: 5'},
  {lang: 'zh-CN', dropped: '5', text: '流程记录丢失：记录设置变更，本次记录期间累计丢弃：5'},
  {lang: 'zh-TW', dropped: '5', text: '流程記錄遺失：記錄設定變更，本次記錄期間累計捨棄：5'}
] as const)('opens a $lang stream-wide gap ($dropped dropped) at its reason', ({lang, dropped, text}) => {
  const tl: Translator = (key, params, pluralParam, precision) => translate(lang, key, params, pluralParam, precision);
  expect(noticeRows([gap('g', dropped)], tl).rows[0].summaryText).toBe(text);
});

it('selects duplicate node labels by ID and preserves independent health', () => {
  const {nodes} = nodeFixtures(0, true);
  const first = {...nodes.find(node => node.name === 'hk-01')!, id: 'provider-a/hk', name: 'HK', provider_id: 'provider-a'};
  const second = {...nodes.find(node => node.name === 'jp-01')!, id: 'provider-b/hk', name: 'HK', provider_id: 'provider-b'};
  const view = nodeView([first, second], second.id, t);
  expect(view.id).toBe(second.id);
  expect(view.tone).toBe('err');
  expect(nodeView([first, second], first.id, t).tone).toBe('ok');
  // A healthy node shows no status light; its latency already says so.
  expect(nodeView([first, second], first.id, t).status).toBeNull();
});

it('renders measured local traffic even without backend history', () => {
  expect(trafficState({down: [0], up: [null]}, false, false)).toBe('ready');
  expect(trafficState({down: [12], up: [1]}, true, true)).toBe('ready');
  expect(trafficState({down: [null], up: [null]}, false, false)).toBe('unavailable');
  expect(trafficState({down: [], up: []}, true, true)).toBe('empty');
});

it('distinguishes unsupported runtime from loading', () => {
  expect(activityView(undefined, t, false).status.text).toBe(t('act.modeUnavailable'));
  expect(activityView(undefined, t).status.text).toBe(t('ui.loading'));
});

it('reports a degraded or failed datapath in the status as Overview does, without its link', () => {
  expect(activityView(runtime, t, true, 'en', 'degraded').status).toEqual({
    tone: 'warn',
    text: t('ov.status.datapathDegraded', {status: t('lifecycle.running')})
  });
  expect(activityView(runtime, t, true, 'en', 'active').status).toEqual({tone: 'ok', text: t('lifecycle.running')});
});

it('says why Apply or the global target is disabled, and nothing when there is only nothing to apply or a change is being applied', () => {
  const view = {writable: true, incomplete: false, status: t('act.modeReadOnly')};
  expect(modeReasons(view, false, t)).toEqual({mode: null, global: null});
  expect(modeReasons({...view, incomplete: true}, false, t)).toEqual({mode: 'Global mode needs an outbound', global: null});
  // The mode card shows a read-only backend's status beside its switch; the global target repeats it.
  expect(modeReasons({...view, writable: false}, false, t)).toEqual({mode: null, global: 'Read-only'});
  expect(modeReasons(view, true, t)).toEqual({mode: null, global: null});
});

it('shows the CPU card as a percent of one core, dashed until the backend has two samples', () => {
  const cpu = (cpu_percent: number | null, locale = 'en') => activityView({...runtime, process: {...runtime.process, cpu_percent}}, t, true, locale).cpu;
  expect(cpu(null)).toBe('—');
  expect(cpu(0)).toBe('0.0%');
  expect(cpu(42.5)).toBe('42.5%');
  expect(cpu(180)).toBe('180.0%');
  expect(activityView(runtime, t).cpuHelp).toEqual({title: t('act.cpu'), text: t('act.cpuHelp')});
});

it('lists what the backend lacks to route through a proxy, each with the page that adds it, and nothing once it is there', () => {
  expect(setupNotices({noNodeSources: false, noRouting: false}, t)).toEqual([]);
  expect(setupNotices({noNodeSources: true, noRouting: true}, t)).toEqual([
    {id: 'setup:nodes', tone: 'info', kindText: 'Notice', summaryText: 'No subscriptions yet', action: {label: 'Add subscription', href: '#/nodes'}},
    {
      id: 'setup:routing',
      tone: 'info',
      kindText: 'Notice',
      summaryText: 'No routing rules configured',
      action: {label: 'Choose a routing mode', href: '#/rules?tab=list&view=simple'}
    }
  ]);
});
