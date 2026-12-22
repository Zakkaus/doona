import {expect, it} from 'vitest';
import type {ApiEvent, Connection, ConnectionList, GroupSummary, Provider, RuntimeOutbounds} from './model';
import {
  addressPort,
  connectionRows,
  eventKindLabels,
  eventKinds,
  eventSummary,
  logLevelLabels,
  logLevels,
  macLiteral,
  memoryTone,
  outboundTraffic,
  noNodeSources,
  nodeOwner,
  preferredObservation,
  resolveSelectedLeaf,
  routineGap,
  shortId,
  subscriptionReasons
} from './selectors';
import {formatNumber, LOCALE, readLang, translate} from '../i18n';
import {createMockApi} from '../../mock';

const gap = (reason: string, resource_id: string | null): ApiEvent =>
  ({
    id: 'x',
    event: 'flow.gap',
    data: {instance_id: 'i', observed_at: '2026-09-19T00:00:00Z', resource_id, reason, dropped_records: '1'}
  }) as ApiEvent;

it('treats the ring making room as housekeeping and a record losing its history as a gap', () => {
  expect(routineGap(gap('evicted', null))).toBe(true);
  expect(routineGap(gap('sampled', null))).toBe(true);
  expect(routineGap(gap('buffer_overflow', null))).toBe(true);
  expect(routineGap(gap('buffer_overflow', 'flow-1'))).toBe(true);
  expect(routineGap(gap('recording_changed', null))).toBe(false);
  expect(routineGap({id: 'y', event: 'stream.ready', data: {instance_id: 'i', observed_at: ''}} as ApiEvent)).toBe(false);
});

it('shortens a UUID to its first block and leaves other ids alone', () => {
  expect(shortId('e5af7786-442b-4f06-8ba5-ffa47f7dec70')).toBe('e5af7786');
  expect(shortId('gen-41')).toBe('gen-41');
  expect(shortId('—')).toBe('—');
});

it('resolves deep group chains and stops at an actual cycle', async () => {
  const api = createMockApi();
  const node = (await api.nodes()).nodes[0];
  const template = (await api.groups())[0];
  const groups: GroupSummary[] = Array.from({length: 12}, (_, index) => ({
    ...template,
    id: `g${index}`,
    name: `g${index}`,
    selection: {tcp_member_id: index === 11 ? node.id : `g${index + 1}`, udp_member_id: null}
  }));
  const byId = new Map(groups.map(group => [group.id, group]));
  const nodes = new Map([[node.id, node]]);
  expect(resolveSelectedLeaf('g0', 'tcp', byId, byId, nodes)).toEqual({groups, member: node.id, node});
  groups[11].selection.tcp_member_id = 'g0';
  expect(resolveSelectedLeaf('g0', 'tcp', byId, byId, nodes)).toEqual({groups, member: null, node: null});
});

it('groups dropped counts in gap summaries without rounding a large UInt64', () => {
  const dropped = (dropped_records: string | null) => {
    const event = gap('buffer_overflow', null) as Extract<ApiEvent, {event: 'flow.gap'}>;
    return eventSummary({...event, data: {...event.data, dropped_records}} as ApiEvent);
  };
  expect(translate('en', 'event.gap', dropped('12345').params)).toContain('12,345');
  expect(dropped('18446744073709551615').params?.n).toBe(formatNumber(18446744073709551615n, LOCALE[readLang()]));
  expect(dropped(null).params?.n).toBe('—');
});

it('starts a gap summary at its reason when the gap names no record', () => {
  const unscoped = eventSummary(gap('recording_changed', null));
  expect(translate('en', unscoped.key, unscoped.params)).toBe('reason: recording_changed, records dropped since recording started: 1');
  const scoped = eventSummary(gap('buffer_overflow', 'flow-r03'));
  expect(translate('en', scoped.key, scoped.params)).toMatch(/^flow-r03, reason: /);
});

it('leaves the count out of a gap that dropped no records, but keeps an unknown one', () => {
  const summary = (resource_id: string | null, dropped_records: string | null) => {
    const event = gap('recording_changed', resource_id) as Extract<ApiEvent, {event: 'flow.gap'}>;
    const {key, params} = eventSummary({...event, data: {...event.data, dropped_records}} as ApiEvent);
    return translate('en', key, params);
  };
  expect(summary(null, '0')).toBe('reason: recording_changed');
  expect(summary('flow-r03', '0')).toBe('flow-r03, reason: recording_changed');
  expect(summary(null, null)).toBe('reason: recording_changed, records dropped since recording started: —');
});

it('files a node under its provider, or under the built-in or unattributed owner the nodes page lists', () => {
  expect(nodeOwner({provider_id: 'sub', protocol: 'vmess'}, [])).toBe('sub');
  expect(nodeOwner({provider_id: null, protocol: 'direct'}, [])).toBe('builtin');
  expect(nodeOwner({provider_id: null, protocol: 'vmess'}, [])).toBe('unattributed');
  // A real provider that happens to use the pseudo owner's id keeps it; the pseudo owner moves aside.
  expect(nodeOwner({provider_id: null, protocol: 'block'}, [{id: 'builtin'}, {id: 'builtin-'}])).toBe('builtin--');
});

it('tones memory use by its share of the limit', () => {
  expect([0, 75, 75.5, 90, 90.5].map(memoryTone)).toEqual(['ok', 'ok', 'warn', 'warn', 'err']);
});

it('reads the port of an address, including a bracketed IPv6 one', () => {
  expect(addressPort('149.154.167.220:443')).toBe('443');
  expect(addressPort('[2001:db8::1]:8443')).toBe('8443');
  expect(addressPort('2001:db8::1')).toBeUndefined();
  expect(addressPort('10.0.0.2')).toBeUndefined();
  expect(addressPort(undefined)).toBeUndefined();
});
it('reads a MAC address in each form the backend accepts and writes it in lower case with colons', () => {
  for (const text of ['00:00:5E:00:53:07', '00-00-5e-00-53-07', '0000.5e00.5307', '00005E005307']) expect(macLiteral(text)).toBe('00:00:5e:00:53:07');
  for (const text of ['', '00:00:5e-00:53:07', '00:00:5e:00:53', '0000.5e00.530g', '10.0.0.7']) expect(macLiteral(text)).toBeUndefined();
});

it('names every operation status, queued included, and shows an unknown one as sent', () => {
  const t = (key: Parameters<typeof translate>[1], params?: Parameters<typeof translate>[2]) => translate('en', key, params);
  const summary = (status: string) => eventSummary({event: 'operation.updated', data: {resource_id: 'op-1', status}} as unknown as ApiEvent, t).params?.status;
  expect(summary('queued')).toBe('Queued');
  expect(summary('running')).toBe('Running');
  expect(summary('paused')).toBe('paused');
});

it('lists every log level once, least severe first as the contract orders them', () => {
  expect(logLevels).toEqual(['trace', 'debug', 'info', 'warn', 'error']);
  expect([...logLevels].sort()).toEqual(Object.keys(logLevelLabels).sort());
});

it('lists every labelled event kind', () => {
  expect(eventKinds).toEqual(Object.keys(eventKindLabels));
  expect(eventKinds).toEqual(['stream.ready', 'runtime.updated', 'flow.updated', 'flow.gap', 'operation.updated', 'generation.changed']);
});

it.each([
  [undefined, [], false],
  [[], undefined, false],
  [[], [{protocol: 'direct'}], true],
  [[{kind: 'inline'}], [{protocol: 'direct'}], true],
  [[{kind: 'subscription'}], [], false],
  [[{kind: 'file'}], [{protocol: 'direct'}, {protocol: 'block'}], false],
  [[], [{protocol: 'direct'}, {protocol: 'vless'}], false]
] as const)('detects node sources after both inventories load: %j, %j', (providers, nodes, expected) => {
  expect(noNodeSources(providers, nodes)).toBe(expected);
});

it("keeps a connection row's identity across snapshots that re-read it unchanged", () => {
  const tcp = {id: 'a'} as Connection;
  const udp = {id: 'b'} as Connection;
  const first = connectionRows({tcp: [tcp], udp: [udp]} as ConnectionList);
  const next = connectionRows({tcp: [tcp, {id: 'c'} as Connection], udp: [udp]} as ConnectionList);
  expect(first.map(row => row.network)).toEqual(['tcp', 'udp']);
  expect(next[0]).toBe(first[0]);
  expect(next[2]).toBe(first[1]);
  expect(next[1]).not.toBe(first[1]);
});

it('takes the latest result per family of the preferred measurement, whatever its warmth', async () => {
  const [node] = (await createMockApi().nodes({limit: 1})).nodes;
  const base = {...node.health[0], transport: 'tcp' as const, purpose: 'data' as const, ip_version: 'ipv4' as const};
  const at = (minute: number) => `2026-12-04T10:0${minute}:00Z`;
  const failed = {
    ...base,
    measurement: 'http_headers' as const,
    warmth: 'unknown' as const,
    state: 'unavailable' as const,
    latency_ms: null,
    observed_at: at(1)
  };
  const probed = {...failed, warmth: 'cold' as const, state: 'healthy' as const, latency_ms: 198, observed_at: at(2)};
  const warm = {...probed, warmth: 'warm' as const, observed_at: at(0)};
  // A background check's failure does not hide a later cold probe, and a later cold failure replaces an earlier warm success.
  expect(preferredObservation([failed, probed])).toBe(probed);
  expect(preferredObservation([warm, {...failed, warmth: 'cold', observed_at: at(3)}])?.state).toBe('unavailable');
  // Each family keeps its own latest result: an older IPv6 failure does not outweigh a later IPv4 success.
  expect(preferredObservation([warm, probed, {...failed, ip_version: 'ipv6'}])).toBe(probed);
  // A later bare connect to the server endpoint does not replace a measurement through the node.
  expect(preferredObservation([failed, {...probed, measurement: 'tcp_connect', observed_at: at(4)}])).toBe(failed);
});

it('reads an outbound counters by kind and name, and none for a name listed twice', () => {
  const row = (name: string, kind: 'group' | 'node' | 'builtin', download: string) => ({
    name,
    kind,
    active_connections: 1,
    total_connections: '3',
    upload_bytes: '10',
    download_bytes: download,
    errors: '0'
  });
  const snapshot: RuntimeOutbounds = {
    observed_at: '2026-01-01T00:00:00Z',
    counter_since: '2026-01-01T00:00:00Z',
    outbounds: [row('proxy', 'group', '100'), row('proxy', 'node', '200'), row('hk', 'node', '1'), row('hk', 'node', '2')]
  };
  expect(outboundTraffic(snapshot, 'group', 'proxy')?.download_bytes).toBe('100');
  expect(outboundTraffic(snapshot, 'node', 'proxy')?.download_bytes).toBe('200');
  expect(outboundTraffic(snapshot, 'node', 'hk')).toBeNull();
  expect(outboundTraffic(snapshot, 'group', 'gone')).toBeNull();
  expect(outboundTraffic(undefined, 'group', 'proxy')).toBeNull();
});

const now = Date.parse('2026-03-01T00:00:00Z');
const after = (ms: number) => new Date(now + ms).toISOString();
const traffic = (used: string) => ({upload_bytes: '0', download_bytes: used, total_bytes: '1000'});
it.each([
  {name: 'expires in exactly 72 hours', expires_at: after(72 * 3600_000), traffic: null, reasons: ['expiring']},
  {name: 'expires just past 72 hours', expires_at: after(72 * 3600_000 + 1), traffic: null, reasons: []},
  {name: 'has expired', expires_at: after(-1), traffic: null, reasons: ['expired']},
  {name: 'has used 90%', expires_at: null, traffic: traffic('900'), reasons: ['usage']},
  {name: 'has used 89.9%', expires_at: null, traffic: traffic('899'), reasons: []},
  {name: 'is out of time and traffic', expires_at: after(-1), traffic: traffic('1200'), reasons: ['expired', 'usage']},
  {name: 'reports neither', expires_at: null, traffic: null, reasons: []},
  {name: 'reports no allowance', expires_at: null, traffic: {...traffic('900'), total_bytes: null}, reasons: []}
])('names why a subscription that $name is due', ({expires_at, traffic, reasons}) => {
  const provider = {id: 'a', kind: 'subscription', expires_at, traffic} as Provider;
  expect(subscriptionReasons([provider], now)).toEqual(reasons.map(reason => `a ${reason} ${expires_at}`));
});
