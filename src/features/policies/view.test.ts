import {expect, it} from 'vitest';
import {nodeFixtures} from '../../../mock/fixtures';
import {patchGroupConfig} from '../../../mock/control';
import {translate, type Translator} from '../../i18n';
import {ApiError, LocalError} from '../../api/error';
import type {ConfigSource, Group, Node, Provider} from '../../api/model';
import {readSubscriptionEntries} from '../../dae/subscriptions';
import {trafficFacts} from '../shared/outboundTraffic';
import {probeSwitch, scoreFacts} from './runtimeFacts';
import {scoreBasis, scoreLimit} from './scoreBasis';
import {scoreColumns} from './scoreColumns';
import {
  actionErrorText,
  checkDraft,
  checkFields,
  checkUnset,
  checkInvalid,
  checkPatch,
  checkRebase,
  groupConfigFields,
  groupActionsReason,
  groupKind,
  kindFilter,
  kindQuery,
  kindView,
  editedCard,
  memberViews,
  nodeGridView,
  policyCardView,
  probeSummary,
  selectionSummary,
  subscriptionSources,
  untestedHelp
} from './view';
import {
  editBlocked,
  finalExcluded,
  finalSections,
  groupOwners,
  memberSections,
  outboundLinks,
  routeChoiceValue,
  routeFields,
  routeWritable
} from '../shared/groupText';
import {memberHealth} from './health';
const t: Translator = (key, params) => translate('en', key, params);
const summarize = (result: Parameters<typeof probeSummary>[0]) => probeSummary(result, t, 'en');
it('writes the kind filter into the URL, clears a deep link and preserves other query state', () => {
  expect(kindQuery('tab=groups&kind=auto&group=a&keep=1', 'manual')).toBe('tab=groups&kind=manual&keep=1');
  expect(kindQuery('kind=manual&group=a&keep=1', 'auto')).toBe('kind=auto&keep=1');
  expect(kindQuery('kind=manual&group=a&keep=1', 'all')).toBe('keep=1');
  expect(kindQuery('kind=manual&group=a&keep=1', 'invalid')).toBe('keep=1');
});
it('projects nested, failed and unmeasured members without inventing latency', () => {
  const {groups} = nodeFixtures(0, true);
  const members = memberViews(memberHealth(groups[0], new Map()), t);
  expect(members.find(member => member.id === 'jp-01')).toMatchObject({unavailable: true, tcp: undefined, status: {text: t('ui.unavailable'), tone: 'err'}});
  expect(members.find(member => member.id === 'auto')).toMatchObject({
    healthy: false,
    description: ' ',
    status: {text: '', badge: t('ui.group')}
  });
  expect(members.find(member => member.id === 'hk-01')?.status).toEqual({text: '84 ms', tone: 'ok'});
});
it("shows a group member's latency beside its badge", () => {
  const {groups} = nodeFixtures(0, true);
  const health = {...groups[0].runtime.health[0], state: 'healthy' as const, latency_ms: 45};
  const members = memberViews(memberHealth(groups[0], new Map([['auto', health]])), t);
  expect(members.find(member => member.id === 'auto')).toMatchObject({healthy: true, tcp: 45, status: {text: '45 ms', tone: 'ok', badge: t('ui.group')}});
});
it('keeps split network selection unset for both and omits mutable interrupt configuration from readonly fields', () => {
  const g = nodeFixtures(0).groups[0];
  const members = memberViews(memberHealth(g, new Map()), t);
  expect(policyCardView(g, members, 'both', t).selected).toBeUndefined();
  expect(policyCardView(g, members, 'both', t).marks).toEqual({'hk-01': 'TCP', 'hk-02': 'UDP'});
  expect(policyCardView(g, members, 'tcp', t).marks).toBeUndefined();
  expect(policyCardView(g, members, 'tcp', t).selected).toBe('hk-01');
  expect(policyCardView(g, members, 'udp', t).selected).toBe('hk-02');
  expect(policyCardView(g, members, 'both', t).fields.some(field => !Array.isArray(field) && field.label === t('policy.cfg.interruptConnections'))).toBe(false);
  expect(groupConfigFields(g, t)).toContainEqual(['policy.cfg.checkInterval', {key: 'ui.seconds', params: {n: 30}}]);
  expect(groupConfigFields(g, t)).toContainEqual(['policy.cfg.interruptConnections', {key: 'ui.no'}]);
  const engine = {...g, config: {...g.config, 'x-dae': {weight: 2, tags: ['a']}, 'x-list': [1, 'b'], 'x-text': 'plain'}} as typeof g;
  expect(groupConfigFields(engine, t)).toEqual(
    expect.arrayContaining([
      [{key: 'flow.f.input', params: {name: 'x-dae'}}, '{"weight":2,"tags":["a"]}'],
      [{key: 'flow.f.input', params: {name: 'x-list'}}, '[1,"b"]'],
      [{key: 'flow.f.input', params: {name: 'x-text'}}, 'plain']
    ])
  );
  // An unset option reads as off, flagged so the card can say the engine default applies.
  const unset = {...g, config: {...g.config, interrupt_connections: null}};
  expect(policyCardView(unset, members, 'both', t)).toMatchObject({interrupt: false, interruptUnset: true});
  expect(policyCardView(g, members, 'both', t).interruptUnset).toBe(false);
  expect(patchGroupConfig(g, [{op: 'replace', path: '/config/interrupt_connections', value: null}]).config.interrupt_connections).toBeNull();
});
it('counts each member once with its address families folded and reports selection changes', () => {
  const sample = {
    ...nodeFixtures(0).groups[0].runtime.health[0],
    resolved_leaf_node_id: null,
    purpose: 'data' as const,
    warmth: 'warm' as const,
    kind: 'tcp_connect' as const,
    health_updated: true
  };
  const result = summarize({
    target: {type: 'group', group_id: 'proxy'},
    selection_before: {tcp: null, udp: null},
    selection_after: {tcp: 'a', udp: null},
    results: [
      {...sample, member_id: 'a', ip_version: 'ipv4', state: 'unavailable'},
      {...sample, member_id: 'a', ip_version: 'ipv6', state: 'healthy'},
      {...sample, member_id: 'b', ip_version: 'ipv4', state: 'unavailable'},
      {...sample, member_id: 'b', ip_version: 'ipv6', state: 'unknown'},
      {...sample, member_id: 'c', state: 'unknown'}
    ],
    selection_changed: {tcp: true, udp: false}
  });
  expect(result).toBe('Available: 1, unavailable: 1, unknown: 1 (1 other), selection: changed');
});

it('names the policy as the picker does and keeps the engine spelling for the tooltip', () => {
  const group = nodeFixtures(0).groups[0];
  const card = (native: string) => policyCardView({...group, policy: {kind: 'urltest', native}}, [], 'both', t).policy;
  expect(card('min_moving_avg')).toEqual({label: t('policy.kind.urltest'), id: 'min_moving_avg'});
  expect(card('min_avg10')).toEqual({label: t('policy.kind.urltest'), id: 'min_avg10'});
  expect(card('')).toEqual({label: t('policy.kind.urltest'), id: 'urltest'});
});

it('labels a dae random group as automatic and keeps its supported override distinct from manual selection', () => {
  const group = nodeFixtures(0).groups[0];
  const g: Group = {...group, policy: {kind: 'random', native: 'random'}, capabilities: {...group.capabilities, can_select: false, can_override: true}};
  const zh: Translator = (key, params) => translate('zh-TW', key, params);
  expect(policyCardView(g, [], 'both', zh, undefined, 'dae')).toMatchObject({
    policy: {label: zh('policy.kind.random'), id: 'random'},
    selectable: false,
    overridable: true,
    automatic: true
  });
});

it('filters large grids by region and observed health without mutating member order', () => {
  const nodes = Array.from({length: 13}, (_, index) => ({
    id: String(index),
    name: `node-${index}`,
    tcp: 20 - index,
    unavailable: index === 0,
    healthy: index > 0,
    nodeName: true,
    status: {text: ''},
    description: '',
    region: index < 3 ? 'HK' : '?'
  }));
  const contains = (value: string, query: string) => value.includes(query);
  const view = nodeGridView(nodes, {q: 'node', region: 'HK', sort: 'latency', aliveOnly: true}, contains, t, 'en-US');
  expect(view.shown.map(node => node.id)).toEqual(['2', '1']);
  expect(nodes[0].id).toBe('0');
  expect(view.regions).toContainEqual({id: 'HK', label: 'HK', desc: '3'});
  expect(view.count).toBe(t('policy.members', {n: 2}));
  // A saved region that this group has no node of lists every region.
  const elsewhere = nodeGridView(nodes, {q: '', region: 'JP', sort: 'latency', aliveOnly: false}, contains, t, 'en-US');
  expect(elsewhere).toMatchObject({region: 'all', regionLabel: t('policy.allRegions')});
  expect(elsewhere.shown).toHaveLength(nodes.length);
  const small = nodeGridView(nodes.slice(0, 2), {q: 'missing', region: '?', sort: 'latency', aliveOnly: true}, contains, t, 'en-US');
  expect(small.shown.map(node => node.id)).toEqual(['0', '1']);
});

it("names a group's members, exit and affinity in its running configuration", () => {
  const g = nodeFixtures(0).groups[0];
  const member = g.members[0];
  const fields = groupConfigFields({...g, config: {...g.config, member_ids: [member.id, 'gone-id'], exit: 'jp 01', tcp_udp_affinity: false}}, t);
  expect(fields).toContainEqual(['policy.cfg.members', [member.name, 'gone-id'].join(t('ui.listSeparator'))]);
  expect(fields).toContainEqual(['groups.exit.label', 'jp 01']);
  expect(fields).toContainEqual(['policy.cfg.tcpUdpAffinity', {key: 'ui.no'}]);
  expect(fields.some(([label]) => typeof label !== 'string')).toBe(false);
});
it('names the default member and describes an observation in words', () => {
  const g = nodeFixtures(0).groups[0];
  const member = g.members[0];
  const fields = groupConfigFields({...g, config: {...g.config, default_member_id: member.id}}, t);
  expect(fields).toContainEqual(['policy.cfg.defaultMember', member.name]);
  const [view] = memberViews([{...member, kind: 'node', health: {...g.runtime.health[0], transport: 'udp', purpose: 'dns'}}], t);
  expect(view.description).toBe(t('policy.observedVia', {transport: 'UDP', purpose: 'DNS'}));
  // The usual observation, over TCP on the data path, goes without saying on every tile.
  const [usual] = memberViews([{...member, kind: 'node', health: {...g.runtime.health[0], transport: 'tcp', purpose: 'data'}}], t);
  expect(usual.description).toBe(' ');
});

it('names each subscription node as the nodes page names its source, and no other node', () => {
  const provider = (id: string, kind: Provider['kind'], url_redacted: string | null = null): Provider => ({
    id,
    name: `opaque-${id}`,
    kind,
    url_redacted,
    format: null,
    user_agent: null,
    node_count: 0,
    updated_at: null,
    expires_at: null,
    traffic: null,
    status: 'ok',
    last_error: null
  });
  const node = (id: string, provider_id: string | null, subscription_tag: string | null = null, protocol: Node['protocol'] = 'vless'): Node => ({
    id,
    name: 'HK',
    protocol,
    server: 'hk.example.net',
    port: 443,
    tls: true,
    hops: null,
    provider_id,
    subscription_tag,
    group_ids: [],
    health: []
  });
  const entries = readSubscriptionEntries(`subscription {\n  primary: 'https://primary.example/sub'\n  secondary: 'https://secondary.example/sub'\n}`);
  const providers = [
    provider('a', 'subscription'),
    provider('b', 'subscription', 'https://secondary.example/x'),
    provider('c', 'subscription', 'https://other.example/x'),
    provider('inline', 'inline')
  ];
  const nodes = [node('a/hk', 'a', 'primary'), node('b/hk', 'b'), node('c/hk', 'c'), node('own', 'inline'), node('direct', null, null, 'direct')];
  expect([...subscriptionSources(providers, nodes, entries)]).toEqual([
    ['a/hk', 'primary'],
    ['b/hk', 'secondary'],
    ['c/hk', 'opaque-c']
  ]);
});
const sourced = new Map([
  ['a/hk', 'alpha'],
  ['auto', 'alpha']
]);
it.each([
  ['a subscription node with its source', {id: 'a/hk', name: 'HK', kind: 'node'}, false, 'alpha'],
  ['a subscription node with its source and the observation', {id: 'a/hk', name: 'HK', kind: 'node'}, true, 'alpha, UDP (DNS)'],
  ['a node from no subscription unchanged', {id: 'hk-01', name: 'hk-01', kind: 'node'}, false, ' '],
  ['a built-in outbound unchanged', {id: 'direct', name: 'direct', kind: 'node'}, false, ' '],
  ['a group unchanged, even one sharing a node id', {id: 'auto', name: 'auto', kind: 'group'}, false, ' ']
] as const)('describes %s', (_, member, observed, description) => {
  const health = {...nodeFixtures(0).groups[0].runtime.health[0], transport: 'udp', purpose: 'dns'} as const;
  const [view] = memberViews([{...member, health: observed ? health : undefined}], t, sourced);
  expect(view.description).toBe(description);
  expect(view.name).toBe(member.name);
});
it('matches the member filter against the source name', () => {
  const nodes = Array.from({length: 13}, (_, index) => ({
    ...memberViews([{id: String(index), name: 'HK', kind: 'node'}], t, new Map([[String(index), index < 2 ? 'alpha' : 'beta']]))[0],
    tcp: index
  }));
  const contains = (value: string, query: string) => value.includes(query);
  expect(nodeGridView(nodes, {q: 'alpha', region: 'all', sort: 'latency', aliveOnly: false}, contains, t, 'en-US').shown.map(node => node.id)).toEqual([
    '0',
    '1'
  ]);
  expect(nodeGridView(nodes, {q: 'HK', region: 'all', sort: 'latency', aliveOnly: false}, contains, t, 'en-US').shown).toHaveLength(13);
});

it('reports a partial probe with translated counts and the stopping error', () => {
  const cause = new LocalError('ui.operationFailed', 'member refused');
  const error = Object.assign(new LocalError('ui.operationFailed'), {cause, partialResult: {}, completed: 1200, total: 1500});
  const text = actionErrorText(error, t);
  expect(text).toContain(t('policy.probePartial', {done: 1200, n: 1500, error: t('ui.valuePair', {label: t('ui.operationFailed'), value: 'member refused'})}));
  expect(text).toContain('1,200');
  expect(text).not.toContain('ui.operationFailed');
  expect(actionErrorText(new ApiError(503, 'unavailable', 'offline'), t)).toBe(t('ui.backendMessage', {message: 'offline'}));
});

it('counts each probed member once, by the row that says most', () => {
  const row = (member_id: string, ip_version: 'ipv4' | 'ipv6', state: 'healthy' | 'unavailable' | 'unknown') => ({
    member_id,
    ip_version,
    state,
    kind: 'tcp_connect',
    transport: 'tcp',
    purpose: 'data',
    warmth: 'cold',
    latency_ms: state === 'healthy' ? 0.2 : null,
    error: state === 'healthy' ? null : state === 'unknown' ? 'address_unavailable' : 'probe_failed',
    health_updated: true,
    observed_at: '2026-09-20T04:12:36.546Z',
    resolved_leaf_node_id: member_id
  });
  const summary = summarize({
    target: {type: 'group', group_id: 'g'},
    selection_changed: {tcp: false, udp: false},
    selection_before: {tcp: null, udp: null},
    selection_after: {tcp: null, udp: null},
    // Every member also gets an ipv6 row with no address; it must not hide the ipv4 answer.
    results: [
      row('a', 'ipv4', 'healthy'),
      row('a', 'ipv6', 'unknown'),
      row('b', 'ipv6', 'unknown'),
      row('b', 'ipv4', 'unavailable'),
      row('c', 'ipv4', 'unknown'),
      // A chain member has no server address for a TCP connect probe; that row measured nothing.
      {...row('d', 'ipv4', 'unavailable'), error: 'no_node_address'}
    ]
  } as unknown as Parameters<typeof probeSummary>[0]);
  expect(summary).toBe('Available: 1, unavailable: 1, unknown: 1 (1 unresolved), selection: unchanged');
});

it('says why probed members are unknown, by the row that decided each member', () => {
  const row = (member_id: string, state: 'healthy' | 'unknown', error: string | null, ip_version: 'ipv4' | 'ipv6' = 'ipv4') => ({
    member_id,
    ip_version,
    state,
    kind: 'tcp_connect',
    transport: 'tcp',
    purpose: 'data',
    warmth: 'cold',
    latency_ms: state === 'healthy' ? 12 : null,
    error,
    health_updated: true,
    observed_at: '2026-09-20T04:12:36.546Z',
    resolved_leaf_node_id: member_id
  });
  const probe = (results: Array<ReturnType<typeof row>>) =>
    ({
      target: {type: 'group', group_id: 'g'},
      selection_changed: {tcp: false, udp: false},
      selection_before: {tcp: null, udp: null},
      selection_after: {tcp: null, udp: null},
      results
    }) as unknown as Parameters<typeof probeSummary>[0];
  const mixed = probe([
    row('a', 'unknown', 'deadline'),
    row('b', 'unknown', 'deadline'),
    row('c', 'unknown', 'address_unavailable'),
    row('d', 'healthy', null),
    // A healthy IPv4 answer decides the member; its IPv6 deadline is no reason.
    row('e', 'healthy', null),
    row('e', 'unknown', 'deadline', 'ipv6'),
    row('f', 'unknown', 'cancelled'),
    row('g', 'unknown', null),
    row('h', 'unknown', 'probe_failed'),
    // Both families unknown: the IPv4 row decides, as on the member's tile.
    row('x', 'unknown', 'address_unavailable', 'ipv6'),
    row('x', 'unknown', 'deadline')
  ]);
  const text = (lang: 'en' | 'zh-CN' | 'zh-TW') => probeSummary(mixed, (key, params) => translate(lang, key, params), lang);
  expect(text('en')).toBe('Available: 2, unavailable: 0, unknown: 7 (3 timed out, 1 unresolved, 1 cancelled, 2 other), selection: unchanged');
  expect(text('zh-CN')).toBe('可用：2，不可用：0，状态未知：7（超时 3、未解析到地址 1、已取消 1、其他 2），选择：未更改');
  expect(text('zh-TW')).toBe('可用：2，無法使用：0，狀態未知：7（逾時 3、未解析到位址 1、已取消 1、其他 2），選擇：未變更');
  const healthy = summarize(probe([row('a', 'healthy', null), row('a', 'unknown', 'deadline', 'ipv6'), row('b', 'healthy', null)]));
  expect(healthy).toBe('Available: 2, unavailable: 0, unknown: 0, selection: unchanged');
});
const withInterval = <G extends ReturnType<typeof nodeFixtures>['groups'][number]>(g: G): G => ({
  ...g,
  capabilities: {...g.capabilities, mutable_config: [...g.capabilities.mutable_config, 'check_interval']}
});
it('offers the check fields a group lists as writable, whatever its policy', () => {
  const [proxy, auto] = nodeFixtures(0).groups;
  // The mock lists no check_url or idle_timeout for a selector group; a backend that probes one lists them and gets them.
  expect(checkFields(proxy)).toEqual(['tolerance']);
  expect(checkFields(withInterval(proxy))).toEqual(['check_interval', 'tolerance']);
  // honk lists no check_interval; a backend that also lists it gets every field, in the dialog's order.
  expect(checkFields(auto)).toEqual(['check_url', 'tolerance', 'idle_timeout']);
  expect(checkFields(withInterval(auto))).toEqual(['check_url', 'check_interval', 'tolerance', 'idle_timeout']);
});
it('captions an unset tolerance as the engine default while its field stays empty', () => {
  const g = nodeFixtures(0).groups[1];
  const unset = {...g, config: {...g.config, tolerance: null}};
  expect(checkUnset(unset, 'tolerance', '')).toBe(true);
  expect(checkUnset(unset, 'tolerance', '50')).toBe(false);
  expect(checkUnset(unset, 'idle_timeout', '')).toBe(false);
  expect(checkUnset({...g, config: {...g.config, tolerance: 50}}, 'tolerance', '')).toBe(false);
});
it('patches only the check fields that changed, testing each against its opening value and sending null for an empty one', () => {
  const g = withInterval(nodeFixtures(0).groups[1]);
  const base = checkDraft(g);
  expect(checkPatch(g, base, {...base, check_url: '', check_interval: '30'})).toEqual([]);
  // An unset field tests against null: honk and the contract hold it as null, not as an absent path.
  expect(checkPatch(g, base, {...base, check_url: ' https://cp.cloudflare.com/ '})).toEqual([
    {op: 'test', path: '/config/check_url', value: null},
    {op: 'replace', path: '/config/check_url', value: 'https://cp.cloudflare.com/'}
  ]);
  expect(checkPatch(g, base, {...base, check_interval: ''})).toEqual([
    {op: 'test', path: '/config/check_interval', value: 30},
    {op: 'replace', path: '/config/check_interval', value: null}
  ]);
  const set = {...g, config: {...g.config, check_url: 'http://a.example/'}};
  expect(checkPatch(set, checkDraft(set), {...base, check_url: '', check_interval: '60'})).toEqual([
    {op: 'test', path: '/config/check_url', value: 'http://a.example/'},
    {op: 'replace', path: '/config/check_url', value: null},
    {op: 'test', path: '/config/check_interval', value: 30},
    {op: 'replace', path: '/config/check_interval', value: 60}
  ]);
  // A field the backend does not list is never sent.
  const urlOnly = {...g, capabilities: {...g.capabilities, mutable_config: ['check_url' as const]}};
  expect(checkPatch(urlOnly, base, {...base, check_interval: '60', tolerance: '50', idle_timeout: ''})).toEqual([]);
});
it('replaces a masked check URL without testing it and refuses a value that still carries the mask', () => {
  const g = withInterval(nodeFixtures(0).groups[1]);
  const masked = {...g, config: {...g.config, check_url: 'https://example.invalid/<redacted>/check'}};
  const base = checkDraft(masked);
  expect(checkPatch(masked, base, {...base, check_url: 'https://cp.cloudflare.com/'})).toEqual([
    {op: 'replace', path: '/config/check_url', value: 'https://cp.cloudflare.com/'}
  ]);
  expect(checkPatch(masked, base, base)).toEqual([]);
  expect(checkInvalid('check_url', 'https://example.invalid/<redacted>/check2')).toBe(true);
  expect(checkInvalid('check_url', 'https://example.invalid/check')).toBe(false);
});
it('patches the tolerance and idle timeout like the interval, in their units, and the mock accepts them', () => {
  const g = nodeFixtures(0).groups[1];
  const base = checkDraft(g);
  expect(base).toMatchObject({tolerance: '10', idle_timeout: '1800'});
  const ops = checkPatch(g, base, {...base, tolerance: ' 0 ', idle_timeout: ''});
  expect(ops).toEqual([
    {op: 'test', path: '/config/tolerance', value: 10},
    {op: 'replace', path: '/config/tolerance', value: 0},
    {op: 'test', path: '/config/idle_timeout', value: 1800},
    {op: 'replace', path: '/config/idle_timeout', value: null}
  ]);
  expect(patchGroupConfig(g, ops).config).toMatchObject({tolerance: 0, idle_timeout: null});
  // The selector group lists the tolerance but not the idle timeout, so only the tolerance is sent.
  const proxy = nodeFixtures(0).groups[0];
  const selector = checkDraft(proxy);
  expect(checkPatch(proxy, selector, {...selector, tolerance: '50', idle_timeout: '60'})).toEqual([
    {op: 'test', path: '/config/tolerance', value: 10},
    {op: 'replace', path: '/config/tolerance', value: 50}
  ]);
});
it('sends only the check fields the user changed, not ones the group changed since the dialog opened', () => {
  const g = withInterval(nodeFixtures(0).groups[1]);
  const base = checkDraft(g);
  // Another client set the interval to 60 while the dialog was open; the user edited the URL only.
  const moved = {...g, config: {...g.config, check_interval: 60}};
  expect(checkPatch(moved, base, {...base, check_url: 'http://a.example/'})).toEqual([
    {op: 'test', path: '/config/check_url', value: null},
    {op: 'replace', path: '/config/check_url', value: 'http://a.example/'}
  ]);
  expect(checkPatch(moved, base, base)).toEqual([]);
});
it('refuses a check change another client made to the same field since the dialog opened, and keeps an unrelated one', () => {
  const g = withInterval(nodeFixtures(0).groups[1]);
  const base = checkDraft(g);
  const draft = {...base, check_url: 'http://mine.example/'};
  const sameField = {...g, config: {...g.config, check_url: 'http://theirs.example/'}};
  expect(() => patchGroupConfig(sameField, checkPatch(sameField, base, draft))).toThrow(expect.objectContaining({status: 409, code: 'state_conflict'}));
  const otherField = {...g, config: {...g.config, check_interval: 60}};
  expect(patchGroupConfig(otherField, checkPatch(otherField, base, draft)).config).toMatchObject({
    check_url: 'http://mine.example/',
    check_interval: 60
  });
});
it('rebases a refused check draft on the group read again, keeping every edit and noting the values the group took', () => {
  const base = {check_url: '', check_interval: '30', tolerance: '10', idle_timeout: '1800'};
  const current = {check_url: 'http://theirs.example/', check_interval: '30', tolerance: '10', idle_timeout: '600'};
  const value = {check_url: 'http://mine.example/', check_interval: '60', tolerance: '50', idle_timeout: '900'};
  // tolerance: the user and the group made the same change; check_interval: only the user changed it.
  expect(checkRebase({base, value, theirs: {}}, {...current, tolerance: '50'})).toEqual({
    base: {...current, tolerance: '50'},
    value,
    theirs: {check_url: 'http://theirs.example/', idle_timeout: '600'}
  });
  // A field only the group changed follows it.
  expect(checkRebase({base, value: {...value, idle_timeout: '1800'}, theirs: {}}, current).value.idle_timeout).toBe('600');
});
it('accepts only a safe http URL, a positive whole interval and a whole tolerance and idle timeout, or an empty field', () => {
  for (const url of ['', 'http://a.example', 'https://a.example:8443/generate_204?x=1', 'http://127.0.0.1:18080/', 'http://[::1]:8080/'])
    expect(checkInvalid('check_url', url)).toBe(false);
  for (const url of [
    'http://127.0.0.1:0/',
    'ftp://a.example/',
    'a.example/',
    'http://user@a.example/',
    'http://a.example/a b',
    'http://a.example/a,b',
    'https://',
    'https://a.example/' + 'x'.repeat(2048)
  ])
    expect(checkInvalid('check_url', url)).toBe(true);
  for (const interval of ['', '1', ' 30 ']) expect(checkInvalid('check_interval', interval)).toBe(false);
  for (const interval of ['0', '-1', '1.5', '1e3', 'x']) expect(checkInvalid('check_interval', interval)).toBe(true);
  for (const field of ['tolerance', 'idle_timeout'] as const) {
    for (const value of ['', '0', ' 50 ']) expect(checkInvalid(field, value)).toBe(false);
    for (const value of ['-1', '1.5', '1e3', 'x', '9007199254740993']) expect(checkInvalid(field, value)).toBe(true);
  }
});

it('offers Test all for untested members only where the group takes a probe', () => {
  expect(untestedHelp('2 untested', true, t)).toEqual({title: '2 untested', text: [t('policy.untestedHelp'), t('policy.untestedProbe')]});
  expect(untestedHelp('2 untested', false, t)?.text).toEqual([t('policy.untestedHelp'), t('policy.untestedNoProbe')]);
  expect(untestedHelp(null, true, t)).toBeNull();
});

it("says why a group's Edit or Test all is disabled, Edit first, and nothing while a change is in flight", () => {
  const edit = {shown: true, busy: false, blocked: null};
  const probe = {busy: false, canProbe: true};
  expect(groupActionsReason(edit, probe, t)).toBeNull();
  expect(groupActionsReason({...edit, blocked: t('policy.editNoEntry')}, {...probe, canProbe: false}, t)).toBe(t('policy.editNoEntry'));
  expect(groupActionsReason(edit, {...probe, canProbe: false}, t)).toBe('Test all is not available for this group');
  // A hidden or busy Edit gives no reason of its own.
  expect(groupActionsReason({...edit, shown: false, blocked: t('policy.editNoEntry')}, probe, t)).toBeNull();
  expect(groupActionsReason({...edit, busy: true, blocked: t('policy.editNoEntry')}, {...probe, canProbe: false}, t)).toBe(t('policy.noProbe'));
  expect(groupActionsReason(edit, {busy: true, canProbe: false}, t)).toBeNull();
});

it('finds the one source that declares each group, and none when two entries do', () => {
  const source = (id: string, content: string, writable = true) =>
    ({id, path: id + '.dae', kind: 'include', content, content_sha256: '', writable, loaded_at: ''}) as ConfigSource;
  const main = source('main', 'group {\n  proxy { policy: fixed(0) }\n  twice { policy: fixed(0) }\n}\n');
  const extra = source('extra', 'group {\n  media { filter: name(hk-01) policy: min }\n  twice { policy: min }\n}\n');
  const owners = groupOwners([main, extra]);
  expect(owners.get('proxy')).toMatchObject({origin: {id: 'main'}, entry: {name: 'proxy', policy: 'fixed(0)'}});
  expect(owners.get('media')).toMatchObject({origin: {id: 'extra'}, entry: {filters: ['name(hk-01)']}});
  expect(owners.get('twice')).toBe('ambiguous');
  expect(owners.has('other')).toBe(false);
});

it('says why a group cannot be edited in the source that declares it', () => {
  const origin = {id: 'extra', path: '/etc/honk/extra.dae', writable: true} as ConfigSource;
  const owner = {
    entry: {name: 'media', written: 'media', filters: [], policy: null, default: null, final: null, exit: null, interrupt: null, from: 1, to: 1},
    origin
  };
  const state = {loaded: true, complete: true, error: null};
  expect(editBlocked(owner, state, t)).toBeNull();
  expect(editBlocked(owner, {...state, error: new LocalError('ui.groupNotLoaded')}, t)).toBe(t('ui.groupNotLoaded'));
  expect(editBlocked(undefined, {...state, loaded: false}, t)).toBe(t('policy.editNoConfig'));
  expect(editBlocked(undefined, state, t)).toBe(t('policy.editNoEntry'));
  expect(editBlocked('ambiguous', state, t)).toBe(t('policy.editAmbiguous'));
  expect(editBlocked({...owner, origin: {...origin, writable: false}}, state, t)).toBe('This group is defined in /etc/honk/extra.dae, which is read-only');
  expect(editBlocked(owner, {...state, complete: undefined}, t)).toBe(t('policy.editNoConfig'));
  expect(editBlocked(owner, {...state, complete: false}, t)).toBe(t('config.incomplete'));
});

it('keeps a final outbound from naming its group or any group that leads back to it', () => {
  const text = [
    'group {',
    "  hk { filter: name(a) final: 'relay' }",
    '  relay { filter: group(proxy) }',
    '  proxy { filter: group(hk|jp) }',
    '  jp { filter: name(b) final: direct }',
    '  solo { filter: name(c) }',
    '}'
  ].join('\n');
  const origin = {id: 'main', path: 'config.dae', kind: 'main', content: text, writable: true} as ConfigSource;
  const links = outboundLinks(groupOwners([origin]));
  expect(links.get('hk')).toEqual(['relay']);
  expect(links.get('proxy')).toEqual(['hk', 'jp']);
  // proxy nests hk; relay nests proxy; jp is nested by proxy but does not contain hk.
  expect([...finalExcluded('hk', links)].sort()).toEqual(['hk', 'proxy', 'relay']);
  expect([...finalExcluded('solo', links)]).toEqual(['solo']);
  const nodes = [
    {id: '1', name: 'a', tcp: 42},
    {id: '2', name: 'b', alive: false},
    {id: '3', name: 'c'},
    {id: '4', name: 'jp'},
    {id: '5', name: 'a'}
  ];
  const subscriptions = new Map([
    ['1', 'Alpha'],
    ['5', 'Beta']
  ]);
  const sections = finalSections('hk', {groups: ['hk', 'relay', 'proxy', 'jp', 'solo'], nodes, links}, ['relay', 'gone'], t, subscriptions);
  expect(sections.map(section => [section.title, section.items.map(item => routeChoiceValue(item.id))])).toEqual([
    [undefined, [null, 'relay', 'gone']],
    ['Built-in', ['direct', 'block']],
    ['Groups', ['jp', 'solo']],
    ['Nodes', ['a', 'b', 'c', null, null]]
  ]);
  expect(sections[3].items.map(item => [item.label, item.desc, item.tone, item.isDisabled])).toEqual([
    ['a', `42 ms${t('ui.separator')}Alpha`, 'ok', false],
    ['b', t('ui.unavailable'), 'err', false],
    ['c', '—', undefined, false],
    ['jp', t('policy.nodeNameTaken'), undefined, true],
    ['a', `Beta${t('ui.separator')}${t('policy.nodeNameRepeated')}`, undefined, true]
  ]);
  expect(new Set(sections[3].items.map(item => item.id)).size).toBe(5);
  expect(sections[3].items[4].keywords).toBe('Beta');
});

it('offers the direct members as default members, and only the fields the group can change', () => {
  const {groups} = nodeFixtures(0, true);
  const members = memberViews(memberHealth(groups[0], new Map()), t);
  const [none, list] = memberSections(members, [null, null], t);
  expect(none.items.map(item => item.label)).toEqual(['None']);
  expect(list.title).toBe('Members');
  expect(list.items.map(item => item.label)).toEqual(members.map(member => member.name));
  expect(list.items.map(item => item.nodeName)).toEqual(members.map(member => member.nodeName));
  expect(list.items.find(item => item.label === 'jp-01')).toMatchObject({desc: t('ui.unavailable'), tone: 'err'});
  const status = {text: '42 ms'};
  const [, repeated] = memberSections(
    [
      {name: 'a', nodeName: true, source: 'Alpha', status},
      {name: 'a', nodeName: true, source: 'Beta', status}
    ],
    [],
    t
  );
  expect(repeated.items.map(item => [routeChoiceValue(item.id), item.desc, item.isDisabled])).toEqual([
    ['a', `42 ms${t('ui.separator')}Alpha`, false],
    [null, `Beta${t('ui.separator')}${t('policy.nodeNameRepeated')}`, true]
  ]);
  // honk takes a node member before a group member of the same name.
  const [, shared] = memberSections(
    [
      {name: 'a', nodeName: false, status},
      {name: 'a', nodeName: true, status}
    ],
    [],
    t
  );
  expect(shared.items.map(item => [routeChoiceValue(item.id), item.nodeName, item.isDisabled])).toEqual([['a', true, false]]);
  expect(routeFields(undefined, null)).toEqual([]);
  expect(routeFields({...groups[0], capabilities: {...groups[0].capabilities, mutable_config: ['final_outbound']}}, null)).toEqual(['final_outbound']);
});

it('offers the default member only while the selected policy picks by hand', () => {
  const {groups} = nodeFixtures(0, true);
  const g: Group = {...groups[0], capabilities: {...groups[0].capabilities, mutable_config: ['default_member_id', 'final_outbound']}};
  for (const policy of [null, 'select', 'selector', 'fixed(0)', 'Fixed(1)', 'random', 'unknown'])
    expect(routeFields(g, policy)).toEqual(['default_member_id', 'final_outbound']);
  for (const policy of ['min_moving_avg', 'urltest', 'fallback', 'roundrobin', 'round_robin', 'balance', 'score'])
    expect(routeFields(g, policy)).toEqual(['final_outbound']);
});

it('writes back a name read from the file and refuses one the file cannot hold', () => {
  expect(routeWritable(null, "'x'")).toBe(true);
  expect(routeWritable("it's", `"it's"`)).toBe(true);
  expect(routeWritable('jp 01', null)).toBe(true);
  expect(routeWritable("it's", null)).toBe(false);
});

it('sorts groups into manual and automatic by the kind the backend reports, and counts each', () => {
  expect(groupKind({kind: 'selector'})).toBe('manual');
  for (const kind of ['urltest', 'score', 'fallback', 'loadbalance', 'random', 'fixed'] as const) expect(groupKind({kind})).toBe('auto');
  expect([kindFilter('manual'), kindFilter('auto'), kindFilter(null), kindFilter('other')]).toEqual(['manual', 'auto', 'all', 'all']);
  const cards = [
    {id: 'a', kind: 'manual' as const},
    {id: 'b', kind: 'auto' as const},
    {id: 'c', kind: 'auto' as const}
  ];
  const all = kindView(cards, 'all', null, t);
  expect(all.items).toEqual([
    ['all', 'All 3'],
    ['manual', 'Manual 1'],
    ['auto', 'Automatic 2']
  ]);
  expect(all.shown.map(card => card.id)).toEqual(['a', 'b', 'c']);
  expect(kindView(cards, 'auto', null, t)).toMatchObject({kind: 'auto', shown: [{id: 'b'}, {id: 'c'}], empty: null});
  expect(kindView(cards, 'manual', 'a', t)).toMatchObject({kind: 'manual', shown: [{id: 'a'}]});
  // A link to a group the filter hides shows every group, so it lands on the group.
  expect(kindView(cards, 'manual', 'b', t)).toMatchObject({kind: 'all', shown: cards});
  // A link to a group that is not listed leaves the filter alone.
  expect(kindView(cards, 'manual', 'gone', t).kind).toBe('manual');
  expect(kindView(cards.slice(1), 'manual', null, t).empty).toBe('No manual groups');
  expect(kindView(cards.slice(0, 1), 'auto', null, t).empty).toBe('No automatic groups');
  // No groups at all is the page's own empty state, not the filter's.
  expect(kindView([], 'auto', null, t).empty).toBeNull();
});
it('sums a folded group up in one line: the member in place, per network when they differ', () => {
  const g = nodeFixtures(0).groups[0];
  const members = memberViews(memberHealth(g, new Map()), t);
  const name = (id: string) => members.find(member => member.id === id)!.name;
  expect(selectionSummary(g, members, t)).toEqual({tcp: name('hk-01'), udp: name('hk-02')});
  const same = {runtime: {...g.runtime, selection: {tcp: g.runtime.selection.tcp, udp: g.runtime.selection.tcp}}};
  expect(selectionSummary(same, members, t)).toEqual({text: `Current: ${name('hk-01')}`});
  expect(selectionSummary({runtime: {...g.runtime, selection: {tcp: null, udp: null}}}, [], t)).toEqual({text: 'Current: no member selected yet'});
  expect(policyCardView(g, members, 'both', t)).toMatchObject({automatic: g.policy.kind !== 'selector'});
});

it('marks node names by member kind even when badge presentation changes', () => {
  const {groups} = nodeFixtures(0, true);
  const members = memberViews(memberHealth(groups[0], new Map()), t);
  for (const member of members) member.status.badge = member.status.badge ? undefined : t('ui.group');
  const sections = memberSections(members, [], t);
  expect(
    sections
      .flatMap(section => section.items)
      .map(item => item.nodeName)
      .filter(value => value !== undefined)
  ).toEqual(groups[0].members.map(member => member.kind === 'node'));
});

it('marks a final outbound from the node catalogue while keeping groups and built-ins plain', () => {
  const g = nodeFixtures(0).groups[0];
  const outbounds = {
    groups: ['resilient'],
    nodes: ['jp-01', 'resilient', 'direct', 'block'].map(name => ({id: name, name})),
    links: new Map<string, string[]>()
  };
  for (const final of ['jp-01', 'resilient', 'direct', 'block']) {
    const fields = policyCardView({...g, config: {...g.config, final_outbound: final}}, [], 'both', t, outbounds).fields;
    expect(fields.find(field => !Array.isArray(field) && field.label === t('policy.cfg.finalOutbound'))).toMatchObject({
      value: final,
      nodeName: final === 'jp-01'
    });
  }
});

it('preserves a masked check URL for display without patching its unchanged value', () => {
  const group = nodeFixtures(0).groups.find(group => group.name === 'auto')!;
  const url = 'https://<redacted>.example/check';
  const masked = {...group, config: {...group.config, check_url: url}};
  const draft = checkDraft(masked);
  expect(draft.check_url).toBe(url);
  expect(checkPatch(masked, draft, draft)).toEqual([]);
});

it('keeps the card being edited after the list drops its group, until the editor closes or the group returns', () => {
  const office = {id: 'office'},
    other = {id: 'other'};
  expect(editedCard([office, other], null, null)).toEqual({kept: null, gone: null});
  const open = editedCard([office, other], 'office', null);
  expect(open).toEqual({kept: office, gone: null});
  // Removed or renamed elsewhere: the next list no longer has it.
  expect(editedCard([other, {id: 'office2'}], 'office', open.kept)).toEqual({kept: office, gone: office});
  const back = {id: 'office'};
  expect(editedCard([other, back], 'office', office)).toEqual({kept: back, gone: null});
  // Closing the editor lets the card go.
  expect(editedCard([other], null, office)).toEqual({kept: null, gone: null});
  expect(editedCard([other], 'other', office)).toEqual({kept: other, gone: null});
});

const locale = 'en-US';

it('reads an outbound counters as facts, and dashes without them', () => {
  const facts = trafficFacts({upload_bytes: '2048', download_bytes: '3145728', active_connections: 3, total_connections: '1200', errors: '4'}, locale, t);
  expect(facts.map(([, value]) => value)).toEqual(['2 KB', '3.1 MB', '3', '1,200', '4']);
  expect(trafficFacts(null, locale, t).every(([, value]) => value === '—')).toBe(true);
  const partial = {upload_bytes: '0', active_connections: 0} as unknown as Parameters<typeof trafficFacts>[0];
  expect(trafficFacts(partial, locale, t).map(([, value]) => value)).toEqual(['0 B', '—', '0', '—', '—']);
});

it('reads a Score group switch, trials and coverage', () => {
  const score: NonNullable<Group['runtime']['score']> = {
    connections_started: '1000',
    trials_succeeded: '80',
    trials_failed: '15',
    trials_cancelled: '5',
    last_switch_reason: 'slow_escape',
    last_switch_at: '2026-12-01T00:00:00Z',
    canary_rollbacks: '2',
    coverage: {candidates: 12, evaluated: 9, unevaluated: 2, pending: 1}
  };
  const facts = scoreFacts(score, locale, t);
  expect(facts).toMatchObject({reason: 'Slow escape', rollbacks: '2', started: '1,000', switchedAt: '2026-12-01T00:00:00Z'});
  expect(facts.trials).toEqual({value: 80, label: 'Succeeded 80.0%, failed 15.0%, cancelled 5.0%', tone: 'ok'});
  expect(facts.coverage).toBe('9 of 12 evaluated, 2 not evaluated, 1 pending');
  const idle = scoreFacts(
    {...score, trials_succeeded: '0', trials_failed: '0', trials_cancelled: '0', last_switch_reason: null, last_switch_at: null},
    locale,
    t
  );
  expect(idle).toMatchObject({trials: null, reason: '—', switchedAt: null});
  expect(scoreFacts({...score, trials_failed: '30'}, locale, t).trials?.tone).toBe('warn');
  expect(scoreFacts({...score, last_switch_reason: 'new_reason' as 'initial'}, locale, t).reason).toBe('new_reason');
  // A missing count leaves the share unknown instead of reading as zero.
  const missing = {...score, trials_failed: null, canary_rollbacks: undefined} as unknown as typeof score;
  expect(scoreFacts(missing, locale, t)).toMatchObject({trials: null, rollbacks: '—'});
});

it('lists what a speed test switched from the selections it captured', () => {
  const name = (id: string) => id.toUpperCase();
  const pair = (before: [string | null, string | null], after: [string | null, string | null]) => ({
    selection_before: {tcp: before[0], udp: before[1]},
    selection_after: {tcp: after[0], udp: after[1]}
  });
  expect(probeSwitch([pair(['a', 'a'], ['a', 'a'])], name, t)).toBeNull();
  expect(probeSwitch([pair(['a', 'a'], ['b', 'b'])], name, t)).toEqual(['Switched from A to B']);
  expect(probeSwitch([pair(['a', 'c'], ['b', 'c'])], name, t)).toEqual(['TCP switched from A to B']);
  expect(probeSwitch([pair([null, 'c'], ['b', 'd'])], name, t)).toEqual(['TCP switched from no member selected yet to B', 'UDP switched from C to D']);
  // A switch between two batches, by a background evaluation, is no batch's own.
  expect(probeSwitch([pair(['a', 'a'], ['a', 'a']), pair(['b', 'b'], ['b', 'b'])], name, t)).toBeNull();
  expect(probeSwitch([pair(['a', 'a'], ['a', 'a']), pair(['b', 'b'], ['c', 'c'])], name, t)).toEqual(['Switched from B to C']);
});

const group = (kind: string, members: Record<string, unknown>, selected: string) =>
  ({
    policy: {kind},
    members: Object.entries(members).map(([id, report]) => ({id, name: id, kind: 'node', ...(report as object)})),
    runtime: {selection: {tcp: {member_id: selected, source: 'policy'}, udp: null}, health: []}
  }) as unknown as Group;
const excluded = {coverage: {state: 'excluded', usable: false, question: 'recovery'}};

it('lists the member in place, then by probe delay, then those without one', () => {
  const basis = scoreBasis(
    group('score', {sub: excluded, dead: {fail_streak: 3}, slow: {probe_rtt_ms: 90}, fast: {probe_rtt_ms: 40}, now: {probe_rtt_ms: 60}}, 'now')
  )!;
  expect(basis.rows.map(r => r.id)).toEqual(['now', 'fast', 'slow', 'dead', 'sub']);
  expect(basis.more).toBe(0);
});

it('keeps the member in place within the limit and counts the rest', () => {
  const ids = Array.from({length: scoreLimit + 3}, (_, i) => 'n' + i);
  const basis = scoreBasis(group('score', Object.fromEntries(ids.map((id, i) => [id, {probe_rtt_ms: 10 + i}])), ids.at(-1)!))!;
  expect(basis.rows.map(r => r.id)).toEqual([ids.at(-1), ...ids.slice(0, scoreLimit - 1)]);
  expect(basis.more).toBe(3);
});

it('gives every measurement a column, and the evaluation one when it explains a listed member', () => {
  const a = {probe_rtt_ms: 40, fail_streak: 0, avoided_targets: 0, sustained_tx_bps: null, sustained_rx_bps: '12000000'};
  const evaluated = {coverage: {state: 'evaluated', usable: true, question: 'none'}};
  const columns = (members: Record<string, unknown>) => {
    const {rows} = scoreBasis(group('score', members, 'a'))!;
    return scoreColumns(rows, 'en', t)
      .slice(1)
      .map(col => [col.id, ...rows.map(r => col.render(r))]);
  };
  const measured = [
    ['probe', '40 ms', '—'],
    ['failures', '0', '3'],
    ['avoided', '0', '—'],
    ['tx', '—', '—'],
    ['rx', '1.5 MB/s', '—']
  ];
  expect(columns({a: {...a, ...evaluated}, b: {fail_streak: 3}})).toEqual(measured);
  expect(columns({a: {...a, coverage: {state: 'pending'}}, b: {fail_streak: 3, ...excluded}})).toEqual([...measured, ['state', 'Being evaluated', 'Excluded']]);
});

it('has a basis from a state alone, and none for other policies or without a report', () => {
  expect(scoreBasis(group('score', {sub: excluded}, 'sub'))!.rows).toHaveLength(1);
  expect(scoreBasis(group('min', {a: {probe_rtt_ms: 10}}, 'a'))).toBeNull();
  expect(scoreBasis(group('score', {a: {coverage: {state: 'unevaluated'}}}, 'a'))).toBeNull();
});
