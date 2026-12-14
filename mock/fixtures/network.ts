import type {Connection, ConnectionList, FlowDetail, DnsCacheList} from '../../src/api/model';
import {createFlow, flowFields, type ConnectionSeed} from '../flows';
import {ago, ahead, observedAt, instanceId} from './clock';
const AGES: Record<string, number> = {'1': 252, '2': 723, '3': 18, '4': 5, '5': 1, '6': 580, '7': 61, '8': 3};
// Each device's MAC address, from the documentation range. 10.0.0.7 also connects over IPv6 under the same address, and
// honk learns no MAC address for 10.0.0.12.
const deviceMacs: Record<string, string> = {
  '10.0.0.7': '00:00:5e:00:53:07',
  '2001:db8::7': '00:00:5e:00:53:07',
  '10.0.0.20': '00:00:5e:00:53:20',
  '10.0.0.31': '00:00:5e:00:53:31',
  '10.0.0.42': '00:00:5e:00:53:42',
  '10.0.0.53': '00:00:5e:00:53:53',
  '10.0.0.64': '00:00:5e:00:53:64'
};
export const flows: FlowDetail[] = [];
function connection(
  id: string,
  dst: string,
  src: string,
  outbound: string,
  download: string,
  upload: string,
  domain: string | null = null,
  network: 'tcp' | 'udp' = 'tcp',
  pname: string | null = null
): Connection {
  const seed: ConnectionSeed = {
    id,
    flow_id: ['1', '2', '5'].includes(id) ? 'flow-' + id : null,
    // A named process runs as the demo user, curl as root; a flow with no process has no owner.
    owner_uid: pname === 'curl' ? 0 : pname ? 1000 : null,
    pname,
    state: outbound === 'block' ? 'blocked' : 'active',
    src,
    src_mac: deviceMacs[src] ?? null,
    dst,
    domain,
    outbound,
    started_at: ago(AGES[id] ?? 60),
    observed_by: outbound === 'direct' || outbound === 'block' ? 'ebpf' : 'userspace',
    upload_bytes: upload,
    download_bytes: download,
    upload_bytes_per_second: outbound === 'block' ? '0' : String(800 + Number(id) * 173),
    download_bytes_per_second: outbound === 'block' ? '0' : String(8000 + Number(id) * 2279)
  };
  const flow = createFlow(seed, network, observedAt, instanceId);
  flows.push(flow);
  return {...seed, ...flowFields(flow.input, flow.trace.steps)};
}
const demoDomains = [
  'www.netflix.com',
  'rr1---sn-ab5l6n7z.googlevideo.com',
  'www.google.com',
  'raw.githubusercontent.com',
  'gateway.icloud.com',
  'login.live.com',
  'store.steampowered.com',
  'api.spotify.com',
  'pbs.twimg.com',
  'scontent.cdninstagram.com',
  'chatgpt.com',
  'claude.ai',
  'www.reddit.com',
  'en.wikipedia.org',
  'api.cloudflare.com',
  'www.taobao.com',
  'weixin.qq.com',
  'www.zhihu.com',
  'www.douyin.com',
  'www.iqiyi.com',
  'www.jd.com',
  'www.xiaohongshu.com',
  'www.baidu.com',
  'steamcdn-a.akamaihd.net',
  'www.speedtest.net',
  'controlplane.tailscale.com',
  'www.youtube.com',
  'graph.facebook.com',
  'api.github.com',
  'registry.npmjs.org',
  'updates.mozilla.org',
  'www.twitch.tv',
  'music.apple.com',
  'api.weather.com',
  'maps.googleapis.com',
  'cdn.jsdelivr.net',
  'fonts.gstatic.com',
  'www.wikipedia.org',
  'www.amazon.com',
  'www.microsoft.com',
  'www.nytimes.com',
  'www.bbc.com',
  'api.openai.com',
  'www.cloudflare.com',
  'media.discordapp.net',
  'www.bing.com'
] as const;
const devices = ['10.0.0.7', '10.0.0.20', '10.0.0.31', '10.0.0.42', '10.0.0.53', '10.0.0.64'];
const processes = ['firefox', 'chromium', 'steam', 'curl', 'spotify', 'discord'];
export const connections: ConnectionList = {
  observed_at: observedAt,
  instance_id: instanceId,
  visibility: 'full',
  truncated: false,
  total_tcp: 6,
  total_udp: 2,
  tcp: [
    connection('1', '149.154.167.220:443', '10.0.0.12', 'proxy', '1200000', '84000', 'api.telegram.org'),
    connection('2', '120.92.78.14:443', '10.0.0.7', 'direct', '1200000000', '9400000', 'cdn.bilibili.com'),
    connection('3', '52.84.19.3:443', '10.0.0.7', 'proxy', '58000000', '12000'),
    connection('4', '142.250.66.46:443', '10.0.0.31', 'block', '0', '0', 'doubleclick.net'),
    connection('6', '104.16.132.229:443', '10.0.0.31', 'proxy', '3400000', '210000', 'chatgpt.com'),
    connection('7', '203.0.113.9:8443', '10.0.0.20', 'auto', '96000', '40000')
  ],
  udp: [
    connection('5', '1.1.1.1:53', '10.0.0.12', 'direct', '2000', '2000', null, 'udp'),
    connection('8', '10.0.0.1:53', '10.0.0.20', 'gaming', '12000', '1000', null, 'udp')
  ]
};

// Byte totals shaped by what a destination is used for, so the traffic plot spreads out like a real network:
// streams download almost only, backups and calls upload, and pages stay small. Deterministic per index.
const STREAMS = /netflix|googlevideo|youtube|twitch|iqiyi|douyin|steamcdn|speedtest|music\.apple|spotify/;
const UPLOADS = /icloud|github\.com|npmjs|speedtest/;
const CALLS = /weixin|discordapp|tailscale/;
function traffic(domain: string, i: number): [download: string, upload: string] {
  const spread = (salt: number) => (((i + 1) * 2654435761 + salt * 40503) >>> 0) / 2 ** 32;
  const scale = (low: number, high: number, salt: number) => Math.round(low * (high / low) ** spread(salt));
  if (STREAMS.test(domain)) {
    const down = scale(40e6, 900e6, 1);
    return [String(down), String(Math.round(down * (0.002 + 0.02 * spread(2))))];
  }
  if (UPLOADS.test(domain)) {
    const up = scale(8e6, 160e6, 3);
    return [String(Math.round(up * (0.05 + 0.3 * spread(4)))), String(up)];
  }
  if (CALLS.test(domain)) {
    const down = scale(2e6, 40e6, 5);
    return [String(down), String(Math.round(down * (0.4 + 0.8 * spread(6))))];
  }
  const down = scale(60e3, 12e6, 7);
  return [String(down), String(Math.round(down * (0.03 + 0.4 * spread(8))))];
}
const extra = demoDomains.map((domain, i) => {
  const id = String(i + 9);
  const outbound = i >= 15 && i <= 22 ? 'direct' : [6, 23, 31].includes(i) ? 'gaming' : i % 9 === 0 ? 'auto' : i % 4 === 0 ? 'direct' : 'proxy';
  const network = i % 6 === 0 ? 'udp' : 'tcp';
  // One of 10.0.0.7's connections leaves over IPv6.
  const src = i === 6 ? '2001:db8::7' : devices[i % devices.length];
  const dst = `203.0.113.${10 + i}:443`;
  return {
    network,
    row: connection(id, dst, src, outbound, ...traffic(domain, i), domain, network, processes[i % processes.length])
  };
});
connections.tcp.push(...extra.filter(item => item.network === 'tcp').map(item => item.row));
connections.udp.push(...extra.filter(item => item.network === 'udp').map(item => item.row));
connections.total_tcp = connections.tcp.length;
connections.total_udp = connections.udp.length;

export const flowDroppedRecords = '3';
export const flowSummaryOmitsInput: Record<string, true> = {'flow-unobserved': true};
const unobservedFlow: FlowDetail = {
  ...flows[0],
  id: 'flow-unobserved',
  connection_id: null,
  state: 'observed',
  outbound: null,
  chain: [],
  chain_source: 'unknown',
  rule_id: null,
  rule_expression: null,
  rule_source: 'unknown',
  trace_status: 'partial',
  trace: {status: 'partial', missing: ['not_instrumented'], steps: []}
};
flows.push(unobservedFlow, {
  ...unobservedFlow,
  id: 'flow-ipv6',
  input: {...unobservedFlow.input, src: '[2001:db8::12]:5000'}
});
// The faults scenario's dial failure: a proxied connection whose outbound never connected, so nothing moved.
export const failedConnection: Connection = {
  ...connections.tcp.find(row => row.id === '3')!,
  id: 'failed-1',
  dst: '198.51.100.23:443',
  state: 'failed',
  started_at: ago(12),
  upload_bytes: '0',
  download_bytes: '0',
  upload_bytes_per_second: '0',
  download_bytes_per_second: '0'
};
// Retained terminal flows without a live connection: the routing view shows a config with many rules.
function retained(id: string, domain: string, outbound: string, network: 'tcp' | 'udp' = 'tcp') {
  const seed: ConnectionSeed = {
    id,
    flow_id: 'flow-' + id,
    owner_uid: null,
    pname: null,
    state: outbound === 'block' ? 'blocked' : 'closed',
    src: '10.0.0.' + (10 + (Number(id.replace(/\D/g, '')) % 40)) + ':' + (40000 + Number(id.replace(/\D/g, ''))),
    src_mac: null,
    dst: '203.0.113.' + (Number(id.replace(/\D/g, '')) % 250) + ':443',
    domain,
    outbound,
    started_at: ago(15 + ((Number(id.replace(/\D/g, '')) * 13) % 270)),
    observed_by: outbound === 'direct' || outbound === 'block' ? 'ebpf' : 'userspace',
    upload_bytes: '4096',
    download_bytes: '65536',
    upload_bytes_per_second: '0',
    download_bytes_per_second: '0'
  };
  flows.push(createFlow(seed, network, observedAt, instanceId));
}
for (const [id, domain, outbound] of [
  ['r01', 'www.netflix.com', 'proxy'],
  ['r02', 'rr1---sn-ab5l6n7z.googlevideo.com', 'proxy'],
  ['r03', 'www.google.com', 'proxy'],
  ['r04', 'raw.githubusercontent.com', 'proxy'],
  ['r05', 'gateway.icloud.com', 'direct'],
  ['r06', 'login.live.com', 'proxy'],
  ['r07', 'store.steampowered.com', 'proxy'],
  ['r08', 'api.spotify.com', 'proxy'],
  ['r09', 'pbs.twimg.com', 'proxy'],
  ['r10', 'scontent.cdninstagram.com', 'proxy'],
  ['r11', 'chatgpt.com', 'proxy'],
  ['r12', 'claude.ai', 'proxy'],
  ['r13', 'www.reddit.com', 'proxy'],
  ['r14', 'en.wikipedia.org', 'proxy'],
  ['r15', 'api.cloudflare.com', 'proxy'],
  ['r16', 'www.taobao.com', 'direct'],
  ['r17', 'weixin.qq.com', 'direct'],
  ['r18', 'www.zhihu.com', 'direct'],
  ['r19', 'www.douyin.com', 'direct'],
  ['r20', 'www.iqiyi.com', 'direct'],
  ['r21', 'www.jd.com', 'direct'],
  ['r22', 'www.xiaohongshu.com', 'direct'],
  ['r23', 'www.baidu.com', 'direct'],
  ['r24', 'steamcdn-a.akamaihd.net', 'proxy'],
  ['r25', 'www.speedtest.net', 'direct'],
  ['r26', 'ad.doubleclick.net', 'block'],
  ['r27', 'pagead2.googlesyndication.com', 'block'],
  ['r28', 'controlplane.tailscale.com', 'direct'],
  ['r29', 'www.youtube.com', 'proxy'],
  ['r30', 'graph.facebook.com', 'proxy']
] as const)
  retained(id, domain, outbound);
for (let i = 31; i <= 150; i++) {
  const domain = i % 19 === 0 ? 'ad.doubleclick.net' : demoDomains[(i * 7) % demoDomains.length];
  const outbound = domain.includes('doubleclick.net') ? 'block' : i % 5 === 0 ? 'direct' : 'proxy';
  retained('r' + String(i).padStart(2, '0'), domain, outbound, i % 7 === 0 ? 'udp' : 'tcp');
}

export function connectionFixtures() {
  const templates = [
    ...connections.tcp.map(connection => ({connection, network: 'tcp' as const})),
    ...connections.udp.map(connection => ({connection, network: 'udp' as const}))
  ]
    .filter(({connection}) => Number(connection.id) <= 8)
    .sort((a, b) => Number(a.connection.id) - Number(b.connection.id));
  const snapshot: ConnectionList = {...connections, tcp: [], udp: [], total_tcp: 0, total_udp: 0};
  const recorded: FlowDetail[] = [];
  for (let i = 0; i < 1200; i++) {
    const {connection, network} = templates[i % templates.length];
    const suffix = String(i + 1).padStart(4, '0');
    const row: Connection = {
      ...connection,
      id: 'c-' + suffix,
      started_at: ago((i * 3600) / 1200),
      flow_id: (i + 1) % 3 === 0 ? 'flow-c-' + suffix : null
    };
    snapshot[network].push(row);
    if (row.flow_id) {
      const flow = createFlow(row, network, observedAt, instanceId);
      recorded.push({...flow, id: row.flow_id, connection_id: row.id});
    }
  }
  snapshot.total_tcp = snapshot.tcp.length;
  snapshot.total_udp = snapshot.udp.length;
  return {connections: snapshot, flows: recorded};
}
// The cache keeps each answer as the resolver gave it, without the address-family preference of the winning view.
const winning_view = {prefer: 'off' as const, project: false};
export const dnsCache: DnsCacheList = {
  observed_at: observedAt,
  coverage: {positive: true, negative: true, persistent: false},
  total: 5,
  next_cursor: null,
  entries: [
    {
      entry_id: 'c1',
      resolver: 'cloudflare',
      winning_view,
      domain: 'api.telegram.org.',
      type: 'A',
      class: 'IN',
      status: 'NOERROR',
      answers: [{name: 'api.telegram.org.', type: 'A', class: 'IN', ttl: 240, data: '149.154.167.220'}],
      expires_at: ahead(240),
      stale_until: null
    },
    {
      entry_id: 'c2',
      resolver: 'alidns',
      winning_view,
      domain: 'cdn.bilibili.com.',
      type: 'A',
      class: 'IN',
      status: 'NOERROR',
      answers: [{name: 'cdn.bilibili.com.', type: 'A', class: 'IN', ttl: 60, data: '120.92.78.14'}],
      expires_at: ahead(60),
      stale_until: ahead(120)
    },
    {
      entry_id: 'c3',
      resolver: 'alidns',
      winning_view,
      domain: 'cdn.bilibili.com.',
      type: 'AAAA',
      class: 'IN',
      status: 'NXDOMAIN',
      expires_at: ahead(60),
      stale_until: null
    },
    {
      entry_id: 'c4',
      resolver: 'cloudflare',
      winning_view,
      domain: 'doubleclick.net.',
      type: 'A',
      class: 'IN',
      status: 'NOERROR',
      answers: [{name: 'doubleclick.net.', type: 'A', class: 'IN', ttl: 3600, data: '0.0.0.0'}],
      expires_at: ahead(3600),
      stale_until: null
    },
    {
      entry_id: 'c5',
      resolver: 'cloudflare',
      winning_view,
      domain: 'discord.com.',
      type: 'HTTPS',
      class: 'IN',
      status: 'NXDOMAIN',
      expires_at: ahead(540),
      stale_until: null
    },
    {
      entry_id: 'c6',
      resolver: 'cloudflare',
      winning_view,
      domain: 'github.com.',
      type: 'A',
      class: 'IN',
      status: 'NOERROR',
      answers: [{name: 'github.com.', type: 'A', class: 'IN', ttl: 60, data: '140.82.112.3'}],
      expires_at: ago(300),
      stale_until: null
    }
  ]
};
for (const [index, domain] of demoDomains.entries()) {
  for (const type of ['A', 'AAAA'] as const) {
    const name = domain + '.';
    if (dnsCache.entries.some(entry => entry.domain === name && entry.type === type)) continue;
    const negative = type === 'AAAA' && index % 9 === 0;
    dnsCache.entries.push({
      entry_id: `demo-${index}-${type}`,
      resolver: 'cloudflare',
      winning_view,
      domain: name,
      type,
      class: 'IN',
      status: negative ? 'NXDOMAIN' : 'NOERROR',
      ...(negative
        ? {}
        : {
            answers: [
              {
                name,
                type,
                class: 'IN' as const,
                ttl: 600,
                data: type === 'A' ? `192.0.2.${index + 20}` : `2001:db8::${(index + 20).toString(16)}`
              }
            ]
          }),
      expires_at: ahead(600 + (index % 6) * 300),
      stale_until: null
    });
  }
}
dnsCache.total = dnsCache.entries.length;
