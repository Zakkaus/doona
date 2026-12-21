import {expect, it} from 'vitest';
import {createMockApi} from '../../../mock';
import {translate, type Translator} from '../../i18n';
import {flowDetailView, flowRecordsView, flowsTabQuery, flowsView, routingMapView, tileViews, treeGeometry, treeWindow} from './view';
import {routingTree, treeIndex, treeReach} from './map';

const t: Translator = (key, params) => translate('en', key, params);

it('distinguishes map readiness and supplies the pinned flow count', () => {
  const empty = routingTree([], [], [], undefined);
  expect(routingMapView(empty, false, false, null, 0, t).state).toBe('loading');
  expect(routingMapView(empty, false, true, null, 0, t).state).toBe('error');
  expect(routingMapView(empty, true, false, null, 0, t).state).toBe('empty');
  expect(routingMapView(empty, true, false, 'outbound:direct', 4, t).pinLabel).toBe(t('flow.viewPinned', {n: 4}));
});

it('prepares flow targets, sorted trace steps and rule seeds without losing IPv6', async () => {
  const api = createMockApi();
  const list = await api.flows();
  const detail = await api.flow(list.flows[0].id);
  detail.input = {...detail.input, domain: null, dst: '[2001:db8::5]:443'};
  detail.trace.steps.reverse();
  const view = {...flowRecordsView([{...list.flows[0], input: undefined}], list, undefined, new Map(), t, 'en'), detail: flowDetailView(detail, t, 'en')};
  expect(view.rows[0].target).toBe(list.flows[0].id);
  expect(view.rows[0].seed).toMatchObject({domain: null, dip: null, sip: null});
  // Only a flow routed by the listed generation links to the listed rule; the others keep the recorded text alone.
  const routed = list.flows.find(flow => flow.rule_id && flow.rule_expression)!;
  const links = (rule_generation_id: string | null) =>
    flowRecordsView([{...routed, rule_generation_id}], list, routed.rule_generation_id!, new Map(), t, 'en').rows[0];
  expect(links(routed.rule_generation_id)).toMatchObject({ruleId: routed.rule_id, expression: routed.rule_expression});
  expect(links('older')).toMatchObject({ruleId: null, expression: routed.rule_expression});
  expect(links(null)).toMatchObject({ruleId: null, expression: routed.rule_expression});
  const ipv6 = flowRecordsView([{...detail, input: {...detail.input, src: '[2001:db8::12]:51234'}}], list, undefined, new Map(), t, 'en').rows[0];
  expect(ipv6.seed).toMatchObject({
    domain: null,
    dip: '2001:db8::5',
    sip: '2001:db8::12',
    outbound: detail.outbound,
    matched: detail.rule_id ? {id: detail.rule_id, expression: detail.rule_expression, generation: detail.rule_generation_id} : null
  });
  const inputStep = detail.trace.steps.find(step => step.stage === 'input')!;
  expect(view.detail!.steps.map(step => step.id)).toEqual(detail.trace.steps.map(step => step.seq).sort((a, b) => a - b));
  expect(view.detail!.steps.find(step => step.stage === t('flow.stage.input'))?.fields).toContainEqual([t('conn.f.dst'), inputStep.data.values.dst]);
  // The drawer repeats the node path and the rule that the list cuts short.
  const fields = flowDetailView(detail, t, 'en', {node: 'hk-01', path: 'Proxy → hk-01', expression: 'domain(geosite:cn)'})!.fields;
  expect(fields).toContainEqual([t('nodes.node'), 'Proxy → hk-01']);
  expect(fields).toContainEqual([t('ui.rule'), 'domain(geosite:cn)']);
  expect(flowDetailView(undefined, t, 'en')).toBeNull();
  // A match the backend did not record is not vouched for.
  expect(flowRecordsView([{...detail, rule_id: 'r5', rule_source: 'unknown'}], list, undefined, new Map(), t, 'en').rows[0].seed.matched).toBeNull();
});

it('prepares tile labels with configured destinations, nested policies and unknown nodes', async () => {
  const api = createMockApi();
  const [rules, groups, nodes] = await Promise.all([api.rules(), api.groups(), api.nodes({limit: 1000})]);
  const tree = routingTree([], groups, nodes.nodes, rules);
  const tiles = tileViews(tree, t, 'en');
  const rule = rules.rules.find(rule => rule.outbound === 'block')!;
  const tile = tiles.find(tile => tile.id === 'rule:' + rule.rule_id)!;
  expect(tile.label).toContain('→ ' + t('ui.block'));
  expect(tile.name).toBe(rule.expression);
  tree.leaves[0].count = 12345;
  expect(tileViews(tree, t, 'en')[0].countText).toBe('12,345');
  const map = routingMapView(tree, true, false, null, 0, t);
  expect(map.state).toBe('ready');
});

it('preserves input identifiers that collide with translated enum values in every language', async () => {
  const api = createMockApi();
  const list = await api.flows();
  const detail = await api.flow(list.flows[0].id);
  const input = detail.trace.steps.find(step => step.stage === 'input')!;
  input.data.values = {...input.data.values, domain: 'cache', pname: 'drop', ingress: 'lan', domain_source: 'tls_sni'};
  for (const lang of ['en', 'zh-TW', 'zh-CN'] as const) {
    const t: Translator = (key, params) => translate(lang, key, params);
    const fields = flowDetailView(detail, t, lang)!.steps.find(step => step.id === input.seq)!.fields;
    expect(fields).toContainEqual([t('ui.domain'), 'cache']);
    expect(fields).toContainEqual([t('ui.process'), 'drop']);
    expect(fields).toContainEqual([t('conn.f.ingress'), t('flow.v.lan')]);
    expect(fields).toContainEqual([t('conn.f.domainSource'), t('flow.v.tlsSni')]);
  }
});

it('names a policy by what it does, whatever the native spelling', async () => {
  const api = createMockApi();
  const groups = await api.groups();
  const group = {...groups[0], policy: {...groups[0].policy, kind: 'urltest' as const, native: 'min_avg10'}};
  const notes = (native: string) => tileViews(routingTree([], [{...group, policy: {...group.policy, native}}], [], undefined), t, 'en')[0].notes;
  expect(notes('min_avg10')).toContainEqual({text: t('policy.kind.urltest')});
  expect(notes('min_last_delay')).toContainEqual({text: t('policy.kind.urltest')});
  expect(notes('min_moving_avg')).toContainEqual({text: t('policy.kind.urltest')});
  expect(notes('')).toContainEqual({text: t('policy.kind.urltest')});
});

it('labels a dae random group on the routing map without changing the honk spelling', async () => {
  const [group] = await createMockApi().groups();
  const tree = routingTree([], [{...group, policy: {kind: 'random', native: 'random'}}], [], undefined);
  expect(treeGeometry(tree, 720, t, 'en', 'dae').placed[0].view.notes).toContainEqual({text: t('policy.kind.random')});
  expect(treeGeometry(tree, 720, t, 'en', 'honk').placed[0].view.notes).toContainEqual({text: t('policy.kind.selector')});
});

it('bounds each tree reveal while keeping layout, connector endpoints and branch reachability', async () => {
  const rules = await createMockApi().rules();
  const tree = routingTree([], [], [], {...rules, rules: Array.from({length: 4096}, (_, i) => ({...rules.rules[0], rule_id: String(i), outbound: 'direct'}))});
  const shown = treeWindow(tree, 30);
  const view = treeGeometry(shown, 720, t, 'en');
  expect(view.placed.filter(tile => tile.view.stage === 'rule')).toHaveLength(30);
  expect(treeWindow(tree, 60).leaves.at(-1)?.id).toBe('rule:59');
  expect(view.placed.find(tile => tile.view.id === 'rule:0')?.style.top).toBe(0);
  expect(view.placed.find(tile => tile.view.id === 'rule:1')?.style.top).toBe(44);
  expect(view.placed.find(tile => tile.view.id === 'outbound:direct')?.style.top).toBe(638);
  expect(view.height).toBe(1312);
  expect(view.geometry).toHaveLength(30);
  const edge = view.geometry[0];
  expect(edge.path).toBe('M253.33333333333331,18 C281.3333333333333,18 281.3333333333333,656 309.3333333333333,656');
  expect(treeGeometry(shown, 390, t, 'en').width).toBe(720);
  const reached = treeReach(treeIndex(tree), 'rule:0');
  expect([...reached.items]).toEqual(['rule:0', 'outbound:direct']);
  expect([...reached.edges]).toEqual([tree.links[0]]);
});

it('names the groups leading to a node tile and leaves an unmeasured step without a unit', async () => {
  const api = createMockApi();
  const [rules, groups, nodes, list] = await Promise.all([api.rules(), api.groups(), api.nodes({limit: 1000}), api.flows()]);
  const tree = routingTree(list.flows, groups, nodes.nodes, rules);
  const tiles = tileViews(tree, t, 'en');
  const link = tree.links.find(link => link.target.startsWith('node:'))!;
  const source = tiles.find(tile => tile.id === link.source)!;
  expect(tiles.find(tile => tile.id === link.target)!.label).toContain('← ' + source.name);
  const detail = await api.flow(list.flows[0].id);
  detail.trace.steps = detail.trace.steps.map(step => ({...step, elapsed_us: null}));
  expect(flowDetailView(detail, t, 'en')!.steps.every(step => step.elapsed === '—')).toBe(true);
});

it('shows a connection state from a newer backend as sent', async () => {
  const api = createMockApi();
  const detail = await api.flow((await api.flows()).flows[0].id);
  const step = detail.trace.steps.find(step => step.stage === 'connection')!;
  step.data = {...step.data, state: 'closing' as typeof step.data.state};
  const view = flowDetailView(detail, t, 'en')!;
  expect(view.steps.find(row => row.id === step.seq)!.fields).toContainEqual([t('ui.state'), 'closing']);
});

it('shows the DNS answer status and query type, and a step error only when one is reported', async () => {
  const api = createMockApi();
  const detail = await api.flow((await api.flows()).flows[0].id);
  const dns = detail.trace.steps.find(step => step.stage === 'dns')!;
  const connection = detail.trace.steps.find(step => step.stage === 'connection')!;
  const outbound = detail.trace.steps.find(step => step.stage === 'outbound')!;
  const datapath = detail.trace.steps.find(step => step.stage === 'datapath')!;
  const dnsFields = () => flowDetailView(detail, t, 'en')!.steps.find(row => row.id === dns.seq)!.fields!;
  expect(dnsFields()).toContainEqual([t('rule.dns.kind.qtype'), 'A']);
  expect(dnsFields()).toContainEqual([t('ui.state'), 'NOERROR']);
  expect(dnsFields().map(([label]) => label)).not.toContain(t('ui.error'));
  dns.data = {...dns.data, status: 'SERVFAIL', error: 'upstream timed out'};
  connection.data = {...connection.data, error: 'connection reset'};
  outbound.data = {...outbound.data, error: 'dial refused'};
  datapath.data = {...datapath.data, error: 'map full'};
  const view = flowDetailView(detail, t, 'en')!;
  const fields = (step: {seq: number}) => view.steps.find(row => row.id === step.seq)!.fields;
  expect(dnsFields()).toContainEqual([t('ui.state'), 'SERVFAIL']);
  expect(dnsFields()).toContainEqual([t('ui.error'), 'upstream timed out']);
  expect(fields(connection)).toContainEqual([t('ui.error'), 'connection reset']);
  expect(fields(outbound)).toContainEqual([t('ui.error'), 'dial refused']);
  expect(fields(datapath)).toContainEqual([t('ui.error'), 'map full']);
});

it('shows where an outbound dialled and how a DNS lookup travelled, with protocol names as they are', async () => {
  const api = createMockApi();
  const detail = await api.flow((await api.flows()).flows[0].id);
  const dns = detail.trace.steps.find(step => step.stage === 'dns')!;
  const outbound = detail.trace.steps.find(step => step.stage === 'outbound')!;
  dns.data = {...dns.data, upstream_transport: 'doh3', carrier_transport: 'udp'};
  outbound.data = {...outbound.data, dial_ip: '203.0.113.53', server_addr: '198.51.100.11:443', resolution_location: 'local_dns', routing_source: 'forced'};
  const fields = (step: {seq: number}) => flowDetailView(detail, t, 'en')!.steps.find(row => row.id === step.seq)!.fields!;
  expect(fields(dns)).toEqual(
    expect.arrayContaining([
      [t('flow.f.upstreamTransport'), 'DoH3'],
      [t('flow.f.carrierTransport'), 'UDP']
    ])
  );
  expect(fields(outbound)).toEqual(
    expect.arrayContaining([
      [t('flow.f.dialIp'), '203.0.113.53'],
      [t('nodes.manual.host'), '198.51.100.11:443'],
      [t('flow.f.resolution'), t('flow.v.localDns')],
      [t('dns.routeSource'), t('dns.route.forced')]
    ])
  );
  dns.data = {...dns.data, upstream_transport: null, carrier_transport: null};
  outbound.data = {...outbound.data, dial_ip: null, server_addr: null};
  expect(fields(dns)).toContainEqual([t('flow.f.upstreamTransport'), '—']);
  expect(fields(outbound)).toContainEqual([t('flow.f.dialIp'), '—']);
});

it('says why each group chose its member, with what it compared', async () => {
  const api = createMockApi();
  const list = await api.flows();
  const path = async (outbound: string) => {
    const detail = await api.flow(list.flows.find(flow => flow.outbound === outbound)!.id);
    const step = detail.trace.steps.find(step => step.stage === 'outbound')!;
    const view = () => flowDetailView(detail, t, 'en', undefined, [{id: outbound, name: 'Renamed'}])!.steps.find(row => row.id === step.seq)!;
    return {item: step.data.selection_path[0], view};
  };
  const auto = await path('auto');
  const [selection] = auto.view().selections;
  expect(auto.view().fields!.map(([label]) => label)).not.toContain(t('flow.f.selectionPath'));
  expect(selection.fields).toEqual([
    [t('ui.group'), 'Renamed'],
    [t('flow.f.member'), auto.item.member_name],
    [t('flow.f.reason'), t('flow.why.lowestLatency')],
    [t('flow.f.previousMember'), auto.item.selection!.candidates[1].member_name],
    [t('flow.f.tolerance'), '50 ms']
  ]);
  expect(selection.candidates!.title).toBe(t('flow.candidates', {n: 3}));
  expect(selection.candidates!.items[0]).toEqual([auto.item.member_name, 'Selected, 42 ms, Ranked by latency']);
  // Reasons from a newer backend read as sent, a group that is gone by its ID, and two nodes of one name apart.
  auto.item.group_id = 'gone';
  auto.item.reason = 'new_reason';
  auto.item.selection!.candidates[1].member_name = auto.item.member_name;
  const [changed] = auto.view().selections;
  expect(changed.fields).toContainEqual([t('ui.group'), 'gone']);
  expect(changed.fields).toContainEqual([t('flow.f.reason'), 'new_reason']);
  expect(changed.candidates!.items[1][0]).toBe(auto.item.member_name + ' (2)');
  // A candidate group names the node it led to, and a kept group whose node changed names the earlier node.
  Object.assign(auto.item.selection!.candidates[1], {leaf_node_id: 'leaf-b', leaf_node_name: 'b'});
  Object.assign(auto.item.selection!, {previous_member_id: null, previous_leaf_node_id: 'leaf-b'});
  expect(auto.view().selections[0].candidates!.items[1][0]).toBe(auto.item.member_name + ' → b');
  expect(auto.view().selections[0].fields).toContainEqual([t('flow.f.previousMember'), 'b']);
  auto.item.selection = null;
  expect(auto.view().selections[0]).toMatchObject({candidates: null, fields: {length: 3}});
  // The steps of one dial repeat its path; without a dial the evaluated choices show on the connection step.
  const detail = await api.flow(list.flows.find(flow => flow.outbound === 'auto')!.id);
  const outbound = detail.trace.steps.find(step => step.stage === 'outbound')!;
  const connection = detail.trace.steps.find(step => step.stage === 'connection')!;
  Object.assign(connection.data, {selections: outbound.data.selection_path});
  const shown = () => flowDetailView(detail, t, 'en', undefined, [])!.steps.map(row => row.selections.length);
  detail.trace.steps.push({...outbound, seq: 99});
  expect(shown().reduce((sum, n) => sum + n)).toBe(1);
  detail.trace.steps = detail.trace.steps.filter(step => step.stage !== 'outbound');
  expect(shown().reduce((sum, n) => sum + n)).toBe(1);
  const gaming = await path('gaming');
  expect(gaming.view().selections[0].fields).toContainEqual([t('flow.f.applied'), t('flow.notApplied')]);
});

it('reads how long an ended flow lasted and how complete its trace is', async () => {
  const flow = (await createMockApi().flows()).flows[0];
  const row = (patch: Partial<typeof flow>) => flowRecordsView([{...flow, ...patch}], undefined, undefined, new Map(), t, 'en').rows[0];
  const started_at = '2026-08-15T10:00:00Z';
  expect(row({started_at, ended_at: '2026-08-15T10:02:05Z', trace_status: 'complete'})).toMatchObject({
    duration: t('ui.duration.minute', {n: 2}),
    trace: {label: t('flow.status.complete'), tone: undefined}
  });
  // A flow that ended with its start lasted zero seconds, one within its first second reads in milliseconds; one still open has no duration yet.
  expect(row({started_at, ended_at: '2026-08-15T10:00:00Z'}).duration).toBe(t('ui.duration.second', {n: 0}));
  expect(row({started_at, ended_at: '2026-08-15T10:00:00.400Z'}).duration).toBe('400 ms');
  expect(row({started_at, ended_at: null, trace_status: 'partial'})).toMatchObject({duration: '—', trace: {label: t('flow.status.partial'), tone: 'warn'}});
  expect(row({started_at: null, ended_at: '2026-08-15T10:02:05Z'}).duration).toBe('—');
});

it('opens on the map and offers the records beside it', async () => {
  const {resources} = await createMockApi().capabilities();
  const view = flowsView(resources, '', t);
  expect(view.tabs.map(tab => tab.label)).toEqual(['Map', 'Records']);
  expect(view).toMatchObject({tab: 'map', fallback: 'map'});
  expect(flowsView(resources, 'tab=records', t).tab).toBe('records');
  expect(flowsView(undefined, '', t).fallback).toBeNull();
  resources.flows.available = false;
  expect(flowsView(resources, 'tab=records', t).tabs).toEqual([]);
});

it('carries the pinned path between tabs and leaves the state of the other tab behind', () => {
  expect(flowsTabQuery('by=client&path=a', 'records', 'map')).toBe('path=a&tab=records');
  // The map stays out of the address, so a record selection left behind would read as an old records link.
  expect(flowsTabQuery('tab=records&id=f&connection_id=1&path=a', 'map', 'map')).toBe('path=a');
});
