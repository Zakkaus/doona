import {describe, expect, it} from 'vitest';
import type {ConfigSource, Node, Provider} from '../../api/model';
import {readSubscriptionEntries} from '../../dae/subscriptions';
import {
  nodeTraffic,
  chainEditState,
  chainHopChoices,
  chainHopsView,
  nodeFormReason,
  editableSource,
  declaredInInclude,
  subscriptionPlace,
  nodeEditState,
  subscriptionRemoval,
  nodeRows,
  nodeSource,
  ownedNodes,
  providerRows,
  nodeRowView,
  probeKindLines,
  keptOptions,
  providerCreate,
  providerChanges,
  renameReferences,
  selectedProvider,
  joinableOwners,
  joinNodesToGroups,
  customGroup,
  subscriptionNameError
} from './view';
import {providerRowView} from './providerRow';
import {translate, type Translator} from '../../i18n';
import {readChainEntries, readNodeEntries} from '../../dae/nodes';
import {readGroupEntries} from '../../dae/groups';
import {createMockApi} from '../../../mock';
import {nodeFixtures} from '../../../mock/fixtures';
import {formatBytes} from '../../i18n/format';
const contains = (value: string, query: string) => value.toLowerCase().includes(query.toLowerCase());
const t: Translator = (key, params) => translate('en', key, params);

const provider = (id: string, overrides: Partial<Provider> = {}): Provider => ({
  id,
  name: `opaque-${id}`,
  kind: 'subscription',
  url_redacted: null,
  format: null,
  user_agent: null,
  node_count: 0,
  updated_at: null,
  expires_at: null,
  traffic: null,
  status: 'stale',
  last_error: null,
  ...overrides
});
const node = (name: string, overrides: Partial<Node> = {}): Node => ({
  id: name,
  name,
  protocol: 'vless',
  server: `${name}.example.net`,
  port: 443,
  tls: true,
  hops: null,
  subscription_tag: null,
  provider_id: null,
  group_ids: [],
  health: [],
  ...overrides
});

const entries = readSubscriptionEntries(`subscription {
  primary: 'https://primary.example/sub'
  secondary: 'https://secondary.example/sub'
  spare: 'https://spare.example/sub'
}`);

describe('providerRows', () => {
  it('prefers node tags over URL hosts, then matches a unique host and the sole unclaimed entry', () => {
    const providers = [
      provider('a', {url_redacted: 'https://secondary.example/redacted'}),
      provider('b', {url_redacted: 'https://secondary.example/redacted'}),
      provider('c', {url_redacted: 'not a URL'}),
      provider('file', {kind: 'file', url_redacted: 'https://primary.example/redacted'})
    ];
    const nodes = [node('tagged', {provider_id: 'a', subscription_tag: 'primary'})];
    const rows = providerRows(providers, nodes, entries, t).list;
    expect(rows.map(item => item.displayName)).toEqual(['primary', 'secondary', 'spare', 'opaque-file']);
    expect(providers.map(item => item.name)).toEqual(['opaque-a', 'opaque-b', 'opaque-c', 'opaque-file']);
  });

  it('does not guess between duplicate hosts or multiple unclaimed subscriptions', () => {
    const shared = readSubscriptionEntries(`subscription {
      first: 'https://shared.example/one'
      second: 'https://shared.example/two'
    }`);
    expect(providerRows([provider('a', {url_redacted: 'https://shared.example/redacted'})], [], shared, t).list[0].name).toBe('opaque-a');
    expect(providerRows([provider('a'), provider('b')], [], entries.slice(0, 1), t).list.map(item => item.name)).toEqual(['opaque-a', 'opaque-b']);
  });

  it('groups null and omitted provider ids as unattributed provenance', () => {
    const remote = provider('remote');
    const nodes = [node('local'), node('remote', {provider_id: 'remote'}), node('unknown', {provider_id: undefined})];
    const result = providerRows([remote], nodes, [], t);
    expect(result.list.map(item => [item.id, item.name, item.kind, item.node_count])).toEqual([
      ['unattributed', t('nodes.kind.unattributed'), 'unattributed', 2],
      ['remote', 'opaque-remote', 'subscription', 0]
    ]);
    expect(ownedNodes(nodes, null).map(item => item.id)).toEqual(['local', 'unknown']);
  });

  it('does not attribute unknown nodes to a backend inline provider', () => {
    const inline = provider('backend-inline', {kind: 'inline', name: 'config.dae', node_count: 2});
    const nodes = [node('local'), node('owned', {provider_id: inline.id})];
    expect(providerRows([inline], nodes, [], t).list.map(item => item.kind)).toEqual(['unattributed', 'inline']);
    expect(ownedNodes(nodes, inline.id).map(item => item.id)).toEqual(['owned']);
  });
});

describe('node rows', () => {
  it('names the source row each node is listed under', () => {
    const remote = provider('remote');
    const nodes = [node('local'), node('remote', {provider_id: 'remote'}), node('direct', {protocol: 'direct'})];
    const {list} = providerRows([remote], nodes, [], t);
    const sourceOf = nodeSource(new Map(list.map(item => [item.id, item.displayName ?? item.name])), [remote]);
    expect(nodes.map(sourceOf)).toEqual([t('nodes.kind.unattributed'), 'opaque-remote', t('nodes.kind.builtin')]);
    expect(sourceOf(node('gone', {provider_id: 'gone'}))).toBe('—');
  });

  it('distinguishes no filter, unknown provenance, and backend provider ownership', () => {
    const nodes = [node('local'), node('owned', {provider_id: 'backend-inline'}), node('unknown', {provider_id: undefined})];
    expect(ownedNodes(nodes, undefined).map(item => item.id)).toEqual(['local', 'owned', 'unknown']);
    expect(ownedNodes(nodes, null).map(item => item.id)).toEqual(['local', 'unknown']);
    expect(ownedNodes(nodes, 'backend-inline').map(item => item.id)).toEqual(['owned']);
  });

  it('combines trimmed case-insensitive search, group and protocol filters without reordering its input', () => {
    const nodes = [
      node('HK-10', {group_ids: ['gaming'], stream_transport: 'xhttp'}),
      node('hk-2', {group_ids: ['gaming'], stream_transport: 'tcp'}),
      node('hk-1'),
      node('hk-3', {group_ids: ['gaming'], protocol: 'trojan'}),
      node('sg-1', {group_ids: ['gaming']})
    ];
    expect(nodeRows(nodes, ' HK- ', 'gaming', 'vless', {column: 'name', direction: 'ascending'}, contains, 'en-US').map(item => item.id)).toEqual([
      'hk-2',
      'HK-10'
    ]);
    expect(nodes.map(item => item.id)).toEqual(['HK-10', 'hk-2', 'hk-1', 'hk-3', 'sg-1']);
    expect(nodeRows(nodes, '', '', 'xhttp', {column: 'name', direction: 'ascending'}, contains, 'en-US')).toEqual([]);
    expect(nodeRows(nodes, '', '', '', {column: 'protocol', direction: 'ascending'}, contains, 'en-US').map(item => item.id)).toEqual([
      'hk-3',
      'HK-10',
      'hk-2',
      'hk-1',
      'sg-1'
    ]);
  });

  it('sorts measured latency before missing health and breaks ties by name in either direction', () => {
    const sample = {
      transport: 'tcp',
      purpose: 'data',
      ip_version: 'ipv4',
      warmth: 'warm',
      measurement: 'tcp_connect',
      sample_source: 'probe',
      state: 'healthy',
      latency_ms: 20,
      moving_avg_ms: null,
      avg10_ms: null,
      observed_at: '2026-01-01T00:00:00Z',
      error: null
    } satisfies Node['health'][number];
    const nodes = [
      node('slow-10', {health: [sample]}),
      node('missing'),
      node('slow-2', {health: [sample]}),
      node('zero', {health: [{...sample, latency_ms: 0}]}),
      node('unavailable', {health: [{...sample, state: 'unavailable', latency_ms: 1}]})
    ];
    const ascending = ['zero', 'slow-2', 'slow-10', 'missing', 'unavailable'];
    expect(nodeRows(nodes, '', '', '', {column: 'latency', direction: 'ascending'}, contains, 'en-US').map(item => item.id)).toEqual(ascending);
    expect(nodeRows(nodes, '', '', '', {column: 'latency', direction: 'descending'}, contains, 'en-US').map(item => item.id)).toEqual([...ascending].reverse());
  });

  it('sorts stability by share then attempts then name, with nodes without a figure where missing latency goes', () => {
    const probed = (name: string, successes: number, attempts: number) =>
      node(name, {
        health: [{transport: 'tcp', purpose: 'data', stability: {window: 10, attempts, successes, jitter_ms: null}}] as unknown as Node['health']
      });
    const nodes = [
      node('missing'),
      probed('full-10', 10, 10),
      probed('full-2', 2, 2),
      probed('untried', 0, 0),
      probed('lossy-b', 7, 10),
      probed('lossy-a', 7, 10)
    ];
    const ascending = ['lossy-a', 'lossy-b', 'full-2', 'full-10', 'missing', 'untried'];
    expect(nodeRows(nodes, '', '', '', {column: 'stability', direction: 'ascending'}, contains, 'en-US').map(item => item.id)).toEqual(ascending);
    expect(nodeRows(nodes, '', '', '', {column: 'stability', direction: 'descending'}, contains, 'en-US').map(item => item.id)).toEqual(
      [...ascending].reverse()
    );
  });
});

it.each([
  ['tcp', 'TCP'],
  ['ws', 'WS'],
  ['grpc', 'gRPC'],
  ['xhttp', 'XHTTP'],
  ['future<transport>', 'future<transport>'],
  ['__proto__', '__proto__'],
  [undefined, null],
  [null, null],
  ['', null]
])('displays only the reported stream transport (%s)', (stream_transport, label) => {
  const value = node('XHTTP in a name proves nothing', {stream_transport});
  expect(nodeRowView(value, new Map(), 'en', t).protocol).toBe(label ? `vless (${label})` : 'vless');
});

it('uses localized parentheses for the configured transport', () => {
  const t: Translator = (key, params) => translate('zh-TW', key, params);
  expect(nodeRowView(node('a', {stream_transport: 'xhttp'}), new Map(), 'zh-TW', t).protocol).toBe('vless（XHTTP）');
});

it('projects node protocol, membership, measured zero and unavailable health', () => {
  const sample = nodeFixtures(0).nodes[0].health.find(item => item.transport === 'tcp')!;
  const view = nodeRowView(
    node('a', {protocol: null, group_ids: ['group', 'unknown'], health: [{...sample, latency_ms: 0}]}),
    new Map([['group', 'Proxy']]),
    'en',
    t
  );
  expect(view.protocol).toBe('—');
  expect(view.groups).toContain('Proxy');
  expect(view.groups).toContain('unknown');
  expect(view.latency).toBe('0 ms');
  expect(nodeRowView(node('down', {health: [{...sample, state: 'unavailable'}]}), new Map(), 'en', t).latency).toBe(t('ui.unavailable'));
});

const probe = (overrides: Partial<Node['health'][number]>): Node['health'][number] => ({
  transport: 'tcp',
  purpose: 'data',
  ip_version: 'ipv4',
  warmth: 'warm',
  measurement: 'tcp_connect',
  sample_source: 'probe',
  state: 'healthy',
  latency_ms: 40,
  moving_avg_ms: null,
  avg10_ms: null,
  observed_at: '2026-01-01T00:00:00Z',
  error: null,
  ...overrides
});
const down = {state: 'unavailable', latency_ms: null} as const;
it.each([
  ['no results', [], []],
  ...(['dns_round_trip', 'quic_handshake'] as const).map(
    measurement =>
      [
        `a newer ${measurement} failure replaces an older success`,
        [
          probe({transport: 'udp', purpose: measurement === 'dns_round_trip' ? 'dns' : 'data', measurement}),
          probe({transport: 'udp', purpose: measurement === 'dns_round_trip' ? 'dns' : 'data', measurement, observed_at: '2026-01-01T00:01:00Z', ...down})
        ],
        [[measurement === 'dns_round_trip' ? 'DNS' : 'UDP', 'Unavailable']]
      ] as const
  ),
  [
    'HTTP headers preferred over a round trip at equal warmth',
    [probe({measurement: 'http_round_trip'}), probe({measurement: 'http_headers', ...down})],
    [['HTTP', 'Unavailable']]
  ],
  [
    'one line per kind in a fixed order',
    [probe({transport: 'udp', purpose: 'dns', measurement: 'dns_round_trip', latency_ms: 30}), probe({measurement: 'http_headers', latency_ms: 50}), probe({})],
    [
      ['TCP', '40 ms'],
      ['HTTP', '50 ms'],
      ['DNS', '30 ms']
    ]
  ],
  [
    'a failed probe by its reason, unavailable without one, unknown as a dash',
    [
      probe({transport: 'udp', measurement: 'quic_handshake', ...down, error: 'probe_failed'}),
      probe({...down}),
      probe({transport: 'udp', purpose: 'dns', state: 'unknown', latency_ms: null})
    ],
    [
      ['TCP', 'Unavailable'],
      ['UDP', 'The probe failed'],
      ['DNS', '—']
    ]
  ],
  [
    'the IPv4 and IPv6 rows folded, the warmest sample kept',
    [probe({...down}), probe({ip_version: 'ipv6', latency_ms: 70}), probe({warmth: 'cold', latency_ms: 10})],
    [['TCP', '70 ms']]
  ],
  [
    'one kind over both transports named by transport',
    [
      probe({purpose: 'dns', measurement: 'dns_round_trip', latency_ms: 60}),
      probe({transport: 'udp', purpose: 'dns', measurement: 'dns_round_trip', latency_ms: 30})
    ],
    [
      ['DNS (TCP)', '60 ms'],
      ['DNS (UDP)', '30 ms']
    ]
  ]
] as const)('lists probe kinds: %s', (_, health, lines) => {
  for (const rows of [[...health], [...health].reverse()]) expect(probeKindLines({health: rows}, t).map(line => [line.label, line.value])).toEqual(lines);
});

it.each([
  [probe({latency_ms: 0}), '0 ms', 'ms ok'],
  [probe({latency_ms: null}), '—', 'ms'],
  [probe({state: 'unknown'}), '—', 'ms'],
  [probe({...down, error: 'probe_failed'}), 'Unavailable', 'ms err']
] as const)('preserves the latency row for %j', (health, latency, latencyClass) => {
  expect(nodeRowView(node('a', {health: [health]}), new Map(), 'en', t)).toMatchObject({latency, latencyClass});
});

it.each([
  ['no kinds', [], false],
  ['a single kind', [probe({}), probe({ip_version: 'ipv6'})], false],
  ['two kinds', [probe({}), probe({transport: 'udp', measurement: 'quic_handshake'})], true]
] as const)('shows the probe-kinds section for %s', (_, health, visible) => {
  expect(nodeRowView(node('a', {health: [...health]}), new Map(), 'en', t).showProbeKinds).toBe(visible);
});

it.each([
  ['only a UDP probe', [probe({transport: 'udp', measurement: 'quic_handshake', observed_at: '2026-12-02T00:00:00Z'})], '2026-12-02T00:00:00Z'],
  ['only a DNS probe', [probe({purpose: 'dns', measurement: 'dns_round_trip', observed_at: '2026-12-03T00:00:00Z'})], '2026-12-03T00:00:00Z'],
  ['no probe', [], null]
] as const)('dates the test of a node with %s', (_, health, testedAt) => {
  expect(nodeRowView(node('a', {health: [...health]}), new Map(), 'en', t).testedAt).toBe(testedAt);
});

it.each([
  ['an allowance', {upload_bytes: '100', download_bytes: '700', total_bytes: '1000'}, {pct: 80, tone: 'warn'}],
  ['no allowance', {upload_bytes: '1', download_bytes: '1', total_bytes: null}, null],
  ['a zero allowance', {upload_bytes: '1', download_bytes: '1', total_bytes: '0'}, null],
  ['unknown usage', {upload_bytes: null, download_bytes: '1', total_bytes: '1000'}, null],
  ['no traffic', null, null]
] as const)('gives a meter share for %s', (_, traffic, quota) => {
  expect(providerRowView(provider('a', {traffic}), undefined, 'en-US', t).quota).toEqual(quota);
});

it('projects traffic without truncating counters and retains custom refresh intervals', () => {
  const row = providerRowView(provider('a', {traffic: {upload_bytes: '1', download_bytes: '1023', total_bytes: null}}), 90, 'en-US', t);
  expect(row.usage).toBe(formatBytes(1024n, 'en'));
  expect(row.interval).toBe(t('nodes.everyDuration', {duration: '1 min'}));
  expect(providerRowView({...provider('unattributed'), kind: 'unattributed'}, undefined, 'en-US', t)).toMatchObject({
    usage: '—',
    status: null,
    expires: '—',
    expiresShort: '—'
  });
});

it('separates built-in outbounds from unattributed nodes and avoids provider id collisions', () => {
  const nodes = [
    node('direct', {protocol: 'direct'}),
    node('block', {protocol: 'block', provider_id: undefined}),
    node('loose'),
    node('owned-direct', {protocol: 'direct', provider_id: 'builtin'})
  ];
  const rows = providerRows([provider('builtin')], nodes, [], t).list;
  expect(rows.map(row => [row.id, row.kind, row.node_count])).toEqual([
    ['builtin-', 'builtin', 2],
    ['unattributed', 'unattributed', 1],
    ['builtin', 'subscription', 0]
  ]);
  expect(ownedNodes(nodes, null, 'builtin').map(row => row.id)).toEqual(['direct', 'block']);
  expect(ownedNodes(nodes, null, 'unattributed').map(row => row.id)).toEqual(['loose']);
  expect(ownedNodes(nodes, 'builtin').map(row => row.id)).toEqual(['owned-direct']);
  expect(providerRowView(rows[0], undefined, 'en-US', t)).toMatchObject({
    name: t('nodes.kind.builtin'),
    kind: t('nodes.kind.builtin'),
    usage: '—',
    updatedAt: null,
    status: null
  });
});

it('shows an unspecified interval without claiming a default', () => {
  expect(providerRowView(provider('a'), undefined, 'en-US', t).interval).toBe('—');
  expect(providerRowView(provider('a'), null, 'en-US', t).interval).toBe('—');
});

it('lists as written only the options without their own control', () => {
  const options = [
    {name: 'ua', value: "'clash.meta'"},
    {name: 'interval', value: '0s'},
    {name: 'cache', value: 'true'},
    {name: 'download_detour', value: 'proxy'},
    {name: 'retry', value: '3'}
  ];
  expect(keptOptions(options, {cache: true, route: true})).toEqual([{name: 'retry', value: '3'}]);
  expect(keptOptions(options, {cache: false, route: false})).toEqual([
    {name: 'cache', value: 'true'},
    {name: 'download_detour', value: 'proxy'},
    {name: 'retry', value: '3'}
  ]);
});

describe('providerCreate', () => {
  const form = {name: ' sub-a ', value: ' https://example.org/sub ', interval: '', agent: '', cache: null, route: ''};
  const options = {update_interval: 86400, user_agent: 'honk/1.0', cache: true};

  it('adds https:// to an address typed without a scheme', () => {
    expect(providerCreate({...form, value: ' xxx.com/sub?t=1 '}, undefined).url).toBe('https://xxx.com/sub?t=1');
  });

  it('sends only the options that differ from the backend default', () => {
    const base = {name: 'sub-a', kind: 'subscription', url: 'https://example.org/sub'};
    expect(providerCreate(form, options)).toEqual(base);
    expect(providerCreate({...form, interval: '86400', agent: ' honk/1.0 ', cache: true}, options)).toEqual(base);
    expect(providerCreate({...form, interval: '0', agent: ' clash.meta ', cache: false}, options)).toEqual({
      ...base,
      update_interval: 0,
      user_agent: 'clash.meta',
      cache: false
    });
  });

  it('never sends an option the backend does not list', () => {
    const chosen = {...form, interval: '3600', agent: 'clash.meta', cache: false};
    expect(providerCreate(chosen, undefined)).toEqual({name: 'sub-a', kind: 'subscription', url: 'https://example.org/sub'});
    expect(providerCreate(chosen, {user_agent: 'honk/1.0'})).toEqual({
      name: 'sub-a',
      kind: 'subscription',
      url: 'https://example.org/sub',
      user_agent: 'clash.meta'
    });
  });

  it('sends a typed interval in seconds when it differs from the default', () => {
    expect(providerCreate({...form, interval: '90m'}, {update_interval: 86400}).update_interval).toBe(5400);
    expect(providerCreate({...form, interval: '24h'}, {update_interval: 86400}).update_interval).toBeUndefined();
    expect(providerCreate({...form, interval: 'h'}, {update_interval: 86400}).update_interval).toBeUndefined();
  });
});

it('falls back to the first real source when the linked provider is no longer listed', () => {
  const {list} = providerRows([provider('a'), provider('b')], [], [], t);
  expect(selectedProvider(list, 'b')).toBe('b');
  expect(selectedProvider(list, 'gone')).toBe('a');
});

it('says why the add dialog cannot submit, first applicable', () => {
  expect(nodeFormReason('provider', '', '', t)).toBe(t('nodes.nameMissing'));
  expect(nodeFormReason('node', '', '', t)).toBe(t('nodes.nameMissing'));
  expect(nodeFormReason('provider', '', 'https://example.org/sub', t)).toBe('Enter a name');
  expect(nodeFormReason('provider', "sub'a", 'ftp://x', t)).toBe(t('nodes.nameInvalid', {n: 64}));
  expect(nodeFormReason('provider', 'sub-a', 'ftp://x', t)).toBe(t('nodes.urlInvalid'));
  expect(nodeFormReason('provider', 'sub-a', 'https://example.org/sub', t)).toBeNull();
  expect(nodeFormReason('provider', 'sub-a', 'example.org/sub', t)).toBeNull();
  expect(nodeFormReason('provider', 'sub-a', "https://example.org/it's", t)).toBe(t('config.unquotable'));
  expect(nodeFormReason('node', 'hk-03', 'vless:/broken', t)).toBe(
    'The node link must be a protocol://… link, such as ss://, vmess://, vless://, trojan:// or hysteria2://'
  );
  expect(nodeFormReason('node', 'hk 03', 'vless://id@host:443', t)).toBeNull();
  // A group name's problem is shown at its field.
  expect(nodeFormReason('group', 'bad name', '', t)).toBeNull();
});

// Adding checks the name through nodeFormReason and renaming through subscriptionNameError; both quote a name that is
// not bare, so only what a quoted string cannot hold, or more than 64 code points, is refused.
it.each([
  ['a CJK name', '机场', true],
  ['a name with a space', 'two words', true],
  ['64 CJK characters', '机'.repeat(64), true],
  ['64 astral code points', '\u{1F680}'.repeat(64), true],
  ['an apostrophe', "it's", false],
  ['a line break', 'a\nb', false],
  ['a tab', 'a\tb', false],
  ['a trailing backslash', 'ends\\', false],
  ['65 characters', 'x'.repeat(65), false],
  ['65 CJK characters', '机'.repeat(65), false]
])('checks %s when adding or renaming a subscription', (_case, name, valid) => {
  const error = valid ? null : t('nodes.nameInvalid', {n: 64});
  expect(subscriptionNameError(name, t)).toBe(error);
  expect(nodeFormReason('provider', name, 'https://example.org/sub', t)).toBe(error);
});

it('a subscription is matched to its entry by its name, before any node is fetched', () => {
  const {list} = providerRows([provider('a', {name: 'primary'}), provider('file', {kind: 'file'})], [], entries, t);
  expect(list.map(item => item.sourceTag)).toEqual(['primary', undefined]);
});

it('a rename finds the groups naming the tag in the declaring source and every other source', () => {
  const source = (id: string, content: string) => ({id, content}) as ConfigSource;
  const main = source('main', `subscription {\n  harbor: 'https://a.example/sub'\n}\ngroup {\n  here { filter: subtag(harbor)\n policy: min }\n}`);
  const other = source('other', `group {\n  there { filter: subtag(harbor)\n policy: min }\n}`);
  const unrelated = source('unrelated', `group {\n  loose { filter: subtag(sub-d)\n policy: min }\n}`);
  expect(renameReferences([main, unrelated], main, 'harbor')).toEqual({here: ['here'], elsewhere: []});
  expect(renameReferences([main, other, unrelated], main, 'harbor')).toEqual({here: ['here'], elsewhere: [other]});
});

it('a rename is blocked by a filter that names the tag inside an expression, in any source', () => {
  const source = (id: string, content: string) => ({id, content}) as ConfigSource;
  const sub = `subscription {\n  harbor: 'https://a.example/sub'\n}\n`;
  const compound = source('main', sub + `group {\n  hk { filter: subtag(harbor) && name(keyword: HK)\n policy: min }\n}`);
  const negated = source('main', sub + `group {\n  rest { filter: !subtag(harbor)\n policy: min }\n}`);
  const other = source('other', `group {\n  there { filter: subtag(sub-d) && !subtag('harbor')\n policy: min }\n}`);
  const loose = source('loose', `group {\n  near { filter: subtag(harborc) && name(keyword: sub)\n policy: min }\n}`);
  expect(renameReferences([compound], compound, 'harbor').elsewhere).toEqual([compound]);
  expect(renameReferences([negated], negated, 'harbor').elsewhere).toEqual([negated]);
  expect(renameReferences([negated, other, loose], negated, 'harbor').elsewhere).toEqual([negated, other]);
});

it('tells a subscription never fetched apart from one holding older data', () => {
  expect(providerRowView(provider('a'), undefined, 'en-US', t)).toMatchObject({status: 'Not fetched', tone: 'neutral'});
  expect(providerRowView(provider('a', {updated_at: '2026-09-30T00:00:00Z'}), undefined, 'en-US', t)).toMatchObject({
    status: 'Stale',
    tone: 'warn'
  });
  const failed = provider('a', {last_error: {code: 'fetch_failed', message: 'HTTP 502', details: null}});
  expect(providerRowView(failed, undefined, 'en-US', t)).toMatchObject({status: 'Stale', tone: 'warn'});
  expect(providerRowView(provider('a', {status: 'error'}), undefined, 'en-US', t)).toMatchObject({status: 'Failed'});
  expect(providerRowView(provider('f', {kind: 'file'}), undefined, 'en-US', t)).toMatchObject({status: 'Stale'});
});

describe('a failed subscription download', () => {
  const names = new Map([['g1', 'proxy']]);
  const failed = (details: unknown, overrides: Partial<Provider> = {}) =>
    provider('a', {last_error: {code: 'fetch_failed', message: 'HTTP 502', details: details as Record<string, never> | null}, ...overrides});
  const kept = 'The active nodes are kept';

  it('names the stage, the node and the group the download went through', () => {
    const row = providerRowView(failed({stage: 'connection_failed', node: 'hk-01', group_id: 'g1'}), undefined, 'en-US', t, names);
    expect(row.failure).toEqual([t('ui.backend.connectionFailed'), 'The download went through node hk-01 of group proxy', kept]);
    expect(row.error).toBeUndefined();
  });

  it('leaves out the part it lacks', () => {
    const view = (details: unknown) => providerRowView(failed(details), undefined, 'en-US', t, names).failure;
    expect(view({stage: 'tls_failed', node: 'hk-01', group_id: null})?.[1]).toBe('The download went through node hk-01');
    expect(view({stage: 'tls_failed', node: null, group_id: 'g1'})?.[1]).toBe('The download went through group proxy');
    // A group missing from the names is worded by its id, as everywhere else on the page.
    expect(view({stage: 'tls_failed', node: 'gone', group_id: 'g9'})?.[1]).toBe('The download went through node gone of group g9');
  });

  it('says a direct download connected directly, and says nothing about a route that was not reached', () => {
    const details = {stage: 'download_timeout', node: null, group_id: null};
    expect(providerRowView(failed(details, {download: {route: 'direct', group_id: null}}), undefined, 'en-US', t).failure).toEqual([
      t('ui.backend.downloadTimeout'),
      'The download connected directly',
      kept
    ]);
    expect(providerRowView(failed(details), undefined, 'en-US', t).failure).toEqual([t('ui.backend.downloadTimeout'), 'The download connected directly', kept]);
    expect(providerRowView(failed(details, {download: {route: 'routing', group_id: null}}), undefined, 'en-US', t).failure).toEqual([
      t('ui.backend.downloadTimeout'),
      kept
    ]);
  });

  it('says a body that held no nodes downloaded', () => {
    const row = providerRowView(
      failed({stage: 'parse_failed', node: null, group_id: null}, {download: {route: 'routing', group_id: null}}),
      undefined,
      'en-US',
      t
    );
    expect(row.failure).toEqual([t('ui.backend.parseFailed'), kept]);
    expect(row.failure![0]).toContain('downloaded');
  });

  it.each([
    ['unsupported-chain-hop', [t('nodes.proxyChain.refreshRejected')]],
    ['group-exit-route-too-long', [t('nodes.proxyChain.refreshRejected')]],
    ['duplicate-subscription-entry', undefined],
    [undefined, undefined]
  ])('explains a refresh rejected for diagnostic %s', (code, failure) => {
    const rejected = provider('a', {
      last_error: {code: 'publication_rejected', message: 'rejected', details: {diagnostic_code: code} as unknown as Record<string, never>}
    });
    const row = providerRowView(rejected, undefined, 'en-US', t);
    expect(row.failure).toEqual(failure);
    expect(row.error).toBe(failure ? undefined : t('ui.backend.publicationRejected'));
  });

  it('keeps the plain text for an engine that sends no details or no stage', () => {
    for (const details of [null, {}, {node: 'n1'}]) {
      const row = providerRowView(failed(details), undefined, 'en-US', t, names);
      expect(row.failure).toBeUndefined();
      expect(row.error).toBe(t('ui.backend.fetchFailed'));
    }
  });

  it('adds an unknown stage to the code text, which already says the nodes are kept', () => {
    const row = providerRowView(
      failed({stage: 'new_stage', node: null, group_id: null}, {download: {route: 'routing', group_id: null}}),
      undefined,
      'en-US',
      t
    );
    expect(row.failure).toEqual([`${t('ui.backend.fetchFailed')} (new_stage)`]);
  });

  it('leaves other codes alone', () => {
    const row = providerRowView(
      provider('a', {last_error: {code: 'route_unavailable', message: 'No node', details: {stage: 'connection_failed'} as unknown as Record<string, never>}}),
      undefined,
      'en-US',
      t,
      names
    );
    expect(row.failure).toBeUndefined();
    expect(row.error).toBe(t('ui.backend.routeUnavailable'));
  });
});

it('uses a unique verified node tag for the interval without authorizing guesses', () => {
  const entries = readSubscriptionEntries("subscription {\n primary: {\n url: 'https://primary.example/sub'\n interval: 1h\n }\n}\n");
  const tagged = node('tagged', {provider_id: 'a', subscription_tag: 'primary'});
  expect(providerRows([provider('a')], [tagged], [...entries, ...entries], t).list[0].configTag).toBeUndefined();
  for (const tags of [['primary'], ['primary', 'secondary'], []]) {
    const nodes = tags.map((tag, index) => node(String(index), {provider_id: 'a', subscription_tag: tag}));
    const [row] = providerRows([provider('a')], nodes, entries, t).list;
    expect(row.configTag ?? row.sourceTag).toBe(tags.length === 1 ? 'primary' : 'opaque-a');
  }
});

const config = await createMockApi().config();
const main = config.sources.find(source => source.kind === 'main')!;
const [entry] = readNodeEntries(main.content);
const form = {name: entry.name, value: entry.link, interval: '', agent: '', cache: null, route: ''};

it.each(['filter: name(hk-01)', 'default: hk-01', 'final: hk-01', 'exit: hk-01'])(
  'blocks a cross-source rename through %s but allows a link edit',
  reference => {
    const other = {...main, id: 'other', kind: 'include' as const, content: `group {\n other {\n ${reference}\n policy: random\n }\n}\n`};
    expect(nodeEditState([main, other], main, entry, [], {...form, name: 'changed'}, t)).toMatchObject({valid: false, reason: t('nodes.renameElsewhere')});
    expect(nodeEditState([main, other], main, entry, [], {...form, value: 'socks5://127.0.0.1:1080'}, t)).toMatchObject({valid: true, reason: null});
  }
);

it.each(['hk-01', "'hk-01'"])('blocks a cross-source DNS detour rename through %s but allows a link edit', target => {
  const other = {...main, id: 'dns', kind: 'include' as const, content: `dns {\n upstream {\n remote: 'tcp://1.1.1.1:53' -> ${target}\n }\n}\n`};
  expect(nodeEditState([main, other], main, entry, [], {...form, name: 'changed'}, t)).toMatchObject({valid: false, reason: t('nodes.renameElsewhere')});
  expect(nodeEditState([main, other], main, entry, [], {...form, value: 'socks5://127.0.0.1:1080'}, t)).toMatchObject({valid: true, reason: null});
  expect(
    nodeEditState([main, {...other, content: other.content.replace(`-> ${target}`, '-> hk-010')}], main, entry, [], {...form, name: 'changed'}, t).valid
  ).toBe(true);
});

it('takes proxy chain names and blocks a rename that a chain in another source would miss', () => {
  const chains = {...main, id: 'chains', kind: 'include' as const, content: 'node {\n  relay: hk-01 -> hk-02\n}\n'};
  expect(nodeEditState([main, chains], main, entry, [], {...form, name: 'relay'}, t)).toMatchObject({valid: false, nameError: t('nodes.nameTaken')});
  expect(nodeEditState([main, chains], main, entry, [], {...form, name: 'changed'}, t)).toMatchObject({valid: false, reason: t('nodes.renameElsewhere')});
});

it('assigns duplicate names to the name field and validates links and unchanged drafts', () => {
  for (const nodes of [[], [node('hk-02')]]) {
    expect(nodeEditState([main], main, entry, nodes, {...form, name: 'hk-02'}, t)).toMatchObject({valid: false, nameError: t('nodes.nameTaken')});
  }
  for (const patch of [{}, {name: ''}, {name: "can't"}, {value: 'vless:/broken'}, {value: "socks5://host:1080#can't"}])
    expect(nodeEditState([main], main, entry, [], {...form, ...patch}, t).valid).toBe(false);
  expect(nodeEditState([main], main, entry, [], {...form, name: 'edge one'}, t)).toMatchObject({valid: true, nameError: null});
});

it('explains empty edit fields without imposing the node creation limit', () => {
  expect(nodeEditState([main], main, entry, [], {...form, name: '  '}, t)).toMatchObject({
    valid: false,
    nameError: t('nodes.nameMissing'),
    reason: t('nodes.nameMissing')
  });
  expect(nodeEditState([main], main, entry, [], {...form, value: ''}, t)).toMatchObject({
    valid: false,
    linkError: t('nodes.linkInvalid'),
    reason: t('nodes.linkInvalid')
  });
  expect(nodeEditState([main], main, entry, [], {...form, value: `socks5://example.com:1080#${'x'.repeat(8192)}`}, t)).toMatchObject({
    valid: true,
    reason: null
  });
});

it.each([
  [true, true, true, true, true],
  [false, true, true, true, false],
  [true, false, true, true, false],
  [true, true, false, true, false],
  [true, true, true, false, false],
  [true, true, true, null, false],
  [true, true, true, undefined, false]
] as const)('permits editing only complete writable authored text (%s, %s, %s, %s)', (daeText, canWrite, writable, complete, expected) => {
  expect(editableSource(daeText, canWrite, {...main, writable}, complete)).toBe(expected);
});

it.each([
  ['main and a writable include', true, true, true, false, ['hk', 'jp']],
  ['a read-only include', true, false, true, false, ['hk']],
  ['an incomplete include', true, true, false, false, ['hk']],
  ['an include being written', true, true, true, true, ['hk']],
  ['a read-only main', false, true, true, false, ['jp']]
])('offers the groups of every writable, complete, idle source to join: %s', (_, mainWritable, includeWritable, complete, busy, expected) => {
  const at = (id: string, kind: 'main' | 'include', writable: boolean, group: string) => ({
    ...main,
    id,
    kind,
    writable,
    content: `group {\n    ${group} {\n        policy: min\n    }\n}\n`
  });
  // A group declared twice is ambiguous and never offered.
  const sources = [
    at('main', 'main', mainWritable, 'hk'),
    at('inc', 'include', includeWritable, 'jp'),
    at('a', 'include', true, 'tw'),
    at('b', 'include', true, 'tw')
  ];
  const joinable = joinableOwners(
    sources,
    source => source.id !== 'inc' || complete,
    source => source.id === 'inc' && busy
  ).map(owner => owner.entry);
  expect(joinable.map(entry => entry.name)).toEqual(expected);
});

it.each([
  [[], false],
  [['main'], false],
  [['main', 'include'], true],
  [['include'], true],
  [['include', 'include'], true]
] as const)('refuses removal when any non-main source declares it (%j)', (kinds, expected) => {
  expect(declaredInInclude(kinds.map(kind => ({source: {...main, kind}})))).toBe(expected);
});

it('locates the declaring subscription and opens ambiguous names without editing', () => {
  const [entry] = readSubscriptionEntries(main.content);
  const item = {...provider('harbor', {name: entry.tag, url_redacted: entry.url}), sourceTag: entry.tag};
  const place = {source: main, entry};
  expect(subscriptionPlace([], item, [item])).toBeNull();
  expect(subscriptionPlace([place], item, [item])).toEqual({...place, unique: true});
  expect(subscriptionPlace([place], item, [item, {...item, id: 'duplicate'}])?.unique).toBe(false);
  const other = {source: {...main, id: 'other'}, entry: {...entry, url: 'https://other.example/sub'}};
  expect(subscriptionPlace([other, place], item, [item])).toEqual({...place, unique: false});
});

it('blocks subscription removal across sources and waits for the first config read', () => {
  const item = provider('harbor', {name: 'harbor'});
  const other = {...main, id: 'other', content: 'group {\n travel { filter: subtag(harbor) && !name(keyword: HK) policy: min }\n}\n'};
  expect(subscriptionRemoval([main, other], false, item)).toEqual({blockers: ['backup', 'travel'], checking: false});
  expect(subscriptionRemoval(undefined, true, item)).toEqual({blockers: [], checking: true});
  expect(subscriptionRemoval([main], true, item).checking).toBe(false);
  expect(subscriptionRemoval([main], false, {...item, name: 'unused'}).blockers).toEqual([]);
  expect(subscriptionRemoval([main], false, {...item, kind: 'file'}).blockers).toEqual([]);
});

it.each([
  ['', false],
  ['3600', false],
  ['1h', false],
  ['+1h', false],
  ['60m', false],
  ['0', true],
  ['2h', true],
  ['h', true],
  ['-1h', true]
] as const)('guards only changed subscription intervals (%s)', (interval, edited) => {
  const entry = readSubscriptionEntries("subscription {\n  harbor: 'https://example.org/sub' {\n    interval: 1h\n  }\n}")[0];
  expect(providerChanges({name: entry.tag, value: entry.url, interval, agent: '', cache: null, route: ''}, entry, undefined).interval).toBe(edited);
});

it.each([
  ['the cache switched back to the default', 'cache', {cache: true}, true, false],
  ['the cache switched off the default', 'cache', {cache: false}, true, true],
  ['the cache switched with no default', 'cache', {cache: true}, undefined, true],
  ['the route put back to routing', 'route', {route: 'routing'}, undefined, false],
  ['another route', 'route', {route: 'direct'}, undefined, true],
  ['the name with spaces around it', 'name', {name: ' harbor '}, undefined, false],
  ['a blank User-Agent', 'agent', {agent: '  '}, undefined, false]
] as const)('counts only a real change as unsaved: %s', (_, field, change, defaultCache, edited) => {
  const entry = readSubscriptionEntries("subscription {\n  harbor: 'https://example.org/sub'\n}")[0];
  const form = {name: entry.tag, value: entry.url, interval: '', agent: '', cache: null, route: '', ...change};
  expect(providerChanges(form, entry, defaultCache)[field]).toBe(edited);
});

describe('joining added nodes to groups', () => {
  const text = [
    'group {',
    '    hk {',
    '        filter: name(a)',
    '        filter: subtag(sub)',
    '        policy: min',
    '    }',
    '    jp {',
    "        filter: name('b c')",
    '        policy: min',
    '    }',
    '    all {',
    '        policy: min',
    '    }',
    '    empty {',
    "        filter: !name(regex: '.*')",
    '        policy: min',
    '    }',
    '    most {',
    '        filter: !name(direct, block)',
    '        policy: min',
    '    }',
    '}',
    ''
  ].join('\n');
  const filtersAfter = (groups: string[], names: string[]) => {
    const out = joinNodesToGroups(text, groups, names);
    return out && Object.fromEntries(readGroupEntries(out).map(entry => [entry.name, entry.filters]));
  };
  it.each([
    ['one group, one node', ['hk'], ['x'], {hk: ['name(a, x)', 'subtag(sub)']}],
    ['two groups, two nodes', ['hk', 'jp'], ['x', 'y z'], {hk: ["name(a, x, 'y z')", 'subtag(sub)'], jp: ["name('b c', 'x', 'y z')"]}],
    ['a node already listed', ['hk'], ['a'], {hk: ['name(a)', 'subtag(sub)']}],
    ['a group that holds every node', ['all', 'most'], ['x'], {all: [], most: ['!name(direct, block)']}]
  ])('%s', (_, groups, names, expected) => {
    expect(filtersAfter(groups, names)).toMatchObject(expected);
  });
  it('drops the empty placeholder once a node joins', () => {
    expect(filtersAfter(['empty'], ['x'])).toMatchObject({empty: ['name(x)']});
  });
  it('leaves the other groups as written', () => {
    expect(filtersAfter(['hk'], ['x'])).toMatchObject({jp: ["name('b c')"], all: []});
  });
  it.each([
    ['a missing group', ['gone'], ['x']],
    ['a name that cannot be written', ['hk'], ['a\nb']]
  ])('refuses %s', (_, groups, names) => {
    expect(joinNodesToGroups(text, groups, names)).toBeNull();
  });
});

it.each([
  ['exact names', ["name('a', b)"], true],
  ['several exact lines', ['name(a)', "name('b c')"], true],
  ['the empty placeholder', ["!name(regex: '.*')"], true],
  ['names with the placeholder', ['name(a)', "!name(regex: '.*')"], true],
  ['no filter line', [], false],
  ['a subscription', ['name(a)', 'subtag(sub)'], false],
  ['a regex', ["name(regex: '^hk')"], false],
  ['a keyword', ['name(keyword: hk)'], false],
  ['a nested group', ['group(hk)'], false],
  ['every node but direct and block', ['!name(direct, block)'], false],
  ['a combined rule', ['name(a) && !name(b)'], false]
])('offers a group to join only if it is custom: %s', (_, filters, expected) => {
  expect(customGroup({filters})).toBe(expected);
});

describe('proxy chains', () => {
  const {nodes} = nodeFixtures(0);
  const [relay] = readChainEntries(main.content);
  const original = {source: main, entry: relay};
  const draft = {name: 'relay', hops: ['jp-01', 'hk-02']};
  it.each([
    ['an unchanged chain', original, draft, {valid: false, reason: null}],
    ['a new exit', original, {...draft, hops: ['jp-01', 'sg-01']}, {valid: true, reason: null}],
    ['a taken name', original, {...draft, name: 'hk-02'}, {valid: false, nameError: t('nodes.nameTaken')}],
    ['an empty hop', null, {name: 'new', hops: ['hk-01', '']}, {valid: false, hopErrors: [null, null], reason: t('nodes.proxyChain.hopEmpty')}],
    ['a later entry-only hop', null, {name: 'new', hops: ['hk-01', 'us-01']}, {valid: false, hopErrors: [null, t('ui.backend.unsupportedChainHop')]}],
    ['a later XHTTP hop', null, {name: 'new', hops: ['us-01', 'jp-01']}, {valid: false, hopErrors: [null, t('ui.backend.unsupportedChainHop')]}],
    ['a missing hop', original, {...draft, hops: ['gone', 'hk-02']}, {valid: false, hopErrors: [t('ui.backend.invalidChainHopReference'), null]}],
    ['a new chain', null, {name: 'new', hops: ['us-01', 'hk-01', 'sg-01']}, {valid: true, reason: null}]
  ])('checks %s', (_, from, next, state) => {
    expect(chainEditState([main], from, nodes, next, t)).toMatchObject(state);
  });

  it('lists each hop with its protocol and latency, and what decides UDP', () => {
    const twice = [...nodes, node('hk-01', {protocol: 'ss'})];
    expect(chainHopsView(['hk-01', 'sg-01'], nodes, t)).toMatchObject({
      hops: [
        {label: 'hk-01', value: 'vless (TCP) (84 ms)'},
        {label: 'sg-01', value: 'trojan (TCP) (63 ms)'}
      ],
      udp: t('nodes.proxyChain.udpDepends')
    });
    expect(chainHopsView(['us-01', 'sg-01'], nodes, t).udp).toBe('No (us-01 cannot be dialed through another hop)');
    expect(chainHopsView(['sg-01', 'ss-01'], [...nodes, node('ss-01', {protocol: 'ss'})], t).udp).toBe('No (the exit ss-01 is not Trojan or VLESS)');
    expect(chainHopsView(['gone', 'hk-01'], twice, t)).toMatchObject({
      hops: [
        {value: t('ui.backend.invalidChainHopReference'), tone: 'ms err'},
        {value: t('ui.backend.ambiguousChainHopReference'), tone: 'ms err'}
      ],
      udp: '—'
    });
  });

  it('offers every node but chains once by name, disabling shared and unquotable names', () => {
    const choices = chainHopChoices([...nodes, node('hk-01'), node("it's"), node('direct', {protocol: 'direct'})], t);
    expect(choices.map(choice => [choice.id, !!choice.isDisabled])).toEqual([
      ['hk-01', true],
      ['hk-02', false],
      ['sg-01', false],
      ['jp-01', false],
      ['us-01', false],
      ["it's", true]
    ]);
    expect(choices[2].desc).toBe('trojan (TCP)');
  });
});

it('reads each node counters by its name, and none for a name two nodes share', () => {
  const node = (id: string, name: string) => ({id, name}) as Node;
  const row = (name: string, download: string) => ({
    name,
    kind: 'node' as const,
    active_connections: 0,
    total_connections: '1',
    upload_bytes: '0',
    download_bytes: download,
    errors: '0'
  });
  const snapshot = {observed_at: '', counter_since: '', outbounds: [row('HK 01', '5'), row('JP 01', '7')]};
  const traffic = nodeTraffic([node('a', 'HK 01'), node('b', 'HK 01'), node('c', 'JP 01'), node('d', 'SG 01')], snapshot);
  expect([...traffic].map(([id, counters]) => [id, counters?.download_bytes ?? null])).toEqual([
    ['a', null],
    ['b', null],
    ['c', '7'],
    ['d', null]
  ]);
});
