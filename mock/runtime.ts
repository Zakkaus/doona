import type {Api} from '../src/api/api';
import type {Capabilities, Group, HonkResources, HonkRuntimeMode, Node, RecorderState, RuntimeOutbounds} from '../src/api/model';
import {ApiError} from '../src/api/error';
import * as fixtures from './fixtures/runtime';
import {exitIp, usage} from './usage';
import {exitIpOffered} from '../src/api/embedv2';
import {now as loaded} from './fixtures/clock';

type RuntimeApi = Pick<
  Api,
  | 'discovery'
  | 'version'
  | 'capabilities'
  | 'runtime'
  | 'runtimeOutbounds'
  | 'runtimeMode'
  | 'setRuntimeMode'
  | 'trafficHistory'
  | 'memoryHistory'
  | 'usage'
  | 'exitIp'
  | 'datapath'
  | 'runtimeMemory'
>;
function memoryValues(at: number) {
  const drift = 1 + 0.04 * Math.sin(at / 60000) + 0.03 * Math.sin(at / 3600000) + 0.01 * Math.sin(at / 21600000);
  return {
    rss_bytes: String(Math.round(Number(fixtures.runtimeMemory.process!.rss_bytes) * drift)),
    cgroup_current_bytes: String(Math.round(Number(fixtures.runtimeMemory.cgroup!.current_bytes) * drift))
  };
}
// A member's weight in its group's remainder, from one to nine, picked by its id so a reload keeps it.
function weight(id: string) {
  let hash = 0;
  for (const char of id) hash = (hash * 31 + char.charCodeAt(0)) >>> 0;
  return BigInt(1 + (hash % 9));
}
// Each node's counters, drawn from the groups' rows and held by the node's name, as honk counts: what a group carries
// since the last read goes four fifths to its current leaf, and the members that answer probes share the rest unevenly.
// A switch moves only what comes after it, nodes that share a name share one row, and a name no node carries any more
// keeps its row. A node no group sends anything through reads zero, as honk lists it.
type Sums = {up: bigint; down: bigint; total: bigint; errors: bigint};
function nodeCounters() {
  const held = new Map<string, Sums>();
  const seen = new Map<string, Sums>();
  return (rows: RuntimeOutbounds['outbounds'], nodes: Node[], groups: Group[]): RuntimeOutbounds['outbounds'] => {
    const byId = new Map(nodes.map(node => [node.id, node]));
    for (const node of nodes) if (!held.has(node.name)) held.set(node.name, {up: 0n, down: 0n, total: 0n, errors: 0n});
    const active = new Map<string, number>();
    for (const row of rows) {
      const group = groups.find(group => group.name === row.name);
      const leaf = byId.get(group?.runtime.selection.tcp?.resolved_leaf_node_id ?? '');
      if (!group || !leaf) continue;
      const now = {up: BigInt(row.upload_bytes), down: BigInt(row.download_bytes), total: BigInt(row.total_connections), errors: BigInt(row.errors)};
      const last = seen.get(row.name) ?? {up: 0n, down: 0n, total: 0n, errors: 0n};
      seen.set(row.name, now);
      const delta = (key: keyof Sums) => (now[key] > last[key] ? now[key] - last[key] : 0n);
      const others = group.members.map(m => byId.get(m.id)).filter((n): n is Node => !!n && n.id !== leaf.id && n.health.some(h => h.state === 'healthy'));
      const weights = others.reduce((sum, n) => sum + weight(n.id), 0n);
      const part = (value: bigint, node: Node) => (node === leaf ? (value * 4n) / 5n : (value * weight(node.id)) / 5n / weights);
      for (const node of [leaf, ...others]) {
        const sum = held.get(node.name)!;
        sum.up += part(delta('up'), node);
        sum.down += part(delta('down'), node);
        sum.total += part(delta('total'), node);
      }
      held.get(leaf.name)!.errors += delta('errors');
      active.set(leaf.name, (active.get(leaf.name) ?? 0) + row.active_connections);
    }
    // honk lists every group it loaded, an idle one with zeros.
    const idle = groups
      .filter(group => !rows.some(row => row.name === group.name))
      .map(group => ({
        name: group.name,
        kind: 'group' as const,
        active_connections: 0,
        total_connections: '0',
        upload_bytes: '0',
        download_bytes: '0',
        errors: '0'
      }));
    return [
      ...idle,
      ...[...held].map(([name, sum]) => ({
        name,
        kind: 'node' as const,
        active_connections: active.get(name) ?? 0,
        total_connections: String(sum.total),
        upload_bytes: String(sum.up),
        download_bytes: String(sum.down),
        errors: String(sum.errors)
      }))
    ];
  };
}
export function createRuntime(
  capabilities: Capabilities,
  big: boolean,
  flowRecorder: () => RecorderState | undefined,
  faults = false,
  inventory?: () => {nodes: Node[]; groups: Group[]}
) {
  const runtime = structuredClone(fixtures.runtime);
  const datapath = structuredClone(fixtures.datapath);
  if (faults) {
    for (const view of [runtime.datapath, datapath]) {
      view.state = 'degraded';
      Object.assign(view.ebpf!, {health: 'degraded', last_error: fixtures.datapathFault.message});
    }
    datapath.errors = [structuredClone(fixtures.datapathFault)];
    runtime.last_reload = structuredClone(fixtures.reloadFault);
  }
  const memoryFixture = structuredClone(fixtures.runtimeMemory);
  if (faults) memoryFixture.cgroup!.limit_bytes = fixtures.faultMemoryLimit;
  const outbounds = structuredClone(fixtures.runtimeOutbounds);
  const counters = nodeCounters();
  // honk's published mode, which a write changes in the runtime's reading too.
  const owner = (capabilities.extensions?.['x-honk'] as HonkResources | undefined)?.runtime_mode;
  const published: HonkRuntimeMode = {
    mode: runtime.mode ?? 'rule',
    source: 'config',
    revision: 1,
    writable: owner?.writable === true,
    target: null
  };
  const modeOwner = () => {
    if (!owner?.available) throw new ApiError(404, 'capability_not_supported', 'Runtime mode unavailable');
  };
  // A large deployment lists dozens of outbounds, most of them idle.
  if (big)
    outbounds.outbounds.push(
      ...Array.from({length: 24}, (_, i) => ({
        name: `kad.${['hk', 'jp', 'us'][i % 3]}.${String(i + 1).padStart(2, '0')}`,
        kind: 'group' as const,
        active_connections: 0,
        total_connections: '1',
        upload_bytes: '0',
        download_bytes: String(Math.max(0, 900_000 - i * 60_000)),
        errors: '0'
      }))
    );
  const api: RuntimeApi = {
    discovery: async signal => {
      signal?.throwIfAborted();
      // The generated links type intersects an x-<engine> index signature that no literal of shared links satisfies.
      return {
        name: 'daeuniverse/native',
        status: 'draft',
        api_major: 1,
        base_path: '/api/v1',
        links: {
          version: '/api/v1/version',
          capabilities: '/api/v1/capabilities',
          runtime: '/api/v1/runtime',
          runtime_outbounds: '/api/v1/runtime/outbounds',
          config: '/api/v1/config',
          config_validate: '/api/v1/config/validate',
          traffic_history: '/api/v1/runtime/traffic/history',
          memory_history: '/api/v1/runtime/memory/history',
          logs: '/api/v1/logs',
          providers: '/api/v1/providers',
          geodata: '/api/v1/geodata',
          rules: '/api/v1/rules',
          operations: '/api/v1/operations/{operation_id}'
        },
        auth: {mode: 'token', setup_required: false, anonymous_loopback: false}
      } as Awaited<ReturnType<Api['discovery']>>;
    },
    version: async signal => {
      signal?.throwIfAborted();
      return structuredClone(fixtures.version);
    },
    capabilities: async signal => {
      signal?.throwIfAborted();
      const value = structuredClone(capabilities);
      const recorder = flowRecorder();
      if (recorder && value.resources.flows.available) value.resources.flows.recording = recorder.allowed ? recorder.mode : 'off';
      return value;
    },
    runtime: async signal => {
      signal?.throwIfAborted();
      if (!capabilities.resources.runtime.available) throw new ApiError(404, 'capability_not_supported', 'Runtime is unavailable');
      const now = Date.now();
      if (runtime.lifecycle.started_at)
        runtime.lifecycle.uptime_seconds = String(Math.max(0, Math.floor((now - Date.parse(runtime.lifecycle.started_at)) / 1000)));
      const snapshot = structuredClone(runtime);
      // Each poll is a fresh sample with a little swell, so the live curve keeps moving; upload swells on its own
      // period and phase, so its curve differs from download's.
      const swell = 1 + 0.15 * Math.sin(now / 20000);
      const upSwell = 1 + 0.15 * Math.sin(now / 7000 + 2);
      snapshot.observed_at = new Date(now).toISOString();
      snapshot.traffic.sampled_at = snapshot.observed_at;
      if (snapshot.process.cpu_percent !== null)
        snapshot.process.cpu_percent = Math.round(snapshot.process.cpu_percent * (1 + 0.6 * Math.sin(now / 15000)) * 10) / 10;
      if (snapshot.traffic.rates) {
        snapshot.traffic.rates.upload_bytes_per_second = String(Math.round(Number(runtime.traffic.rates!.upload_bytes_per_second) * upSwell));
        snapshot.traffic.rates.download_bytes_per_second = String(Math.round(Number(runtime.traffic.rates!.download_bytes_per_second) * swell));
      }
      return snapshot;
    },
    runtimeMode: async signal => {
      signal?.throwIfAborted();
      modeOwner();
      return structuredClone(published);
    },
    setRuntimeMode: async (body, signal) => {
      signal?.throwIfAborted();
      modeOwner();
      if (!published.writable) throw new ApiError(409, 'not_writable', 'The running engine cannot accept a mode write');
      Object.assign(published, {mode: body.mode, source: 'runtime', revision: published.revision + 1});
      if (body.target) published.target = {...body.target, name: body.target.id, available: true};
      runtime.mode = body.mode;
      return structuredClone(published);
    },
    runtimeOutbounds: async signal => {
      signal?.throwIfAborted();
      if (!capabilities.resources.runtime_outbounds.available) throw new ApiError(404, 'capability_not_supported', 'Outbound counters unavailable');
      const leaves = inventory?.();
      return structuredClone(
        leaves ? {...outbounds, outbounds: [...outbounds.outbounds, ...counters(outbounds.outbounds, leaves.nodes, leaves.groups)]} : outbounds
      );
    },
    trafficHistory: async (query, signal) => {
      signal?.throwIfAborted();
      const limits = capabilities.resources.traffic_history;
      if (!limits.available) throw new ApiError(404, 'capability_not_supported', 'Traffic history unavailable');
      const window_seconds = query?.window_seconds ?? limits.max_window_seconds!;
      const max_points = query?.max_points ?? limits.max_points!;
      if (
        !Number.isSafeInteger(window_seconds) ||
        window_seconds < 1 ||
        window_seconds > limits.max_window_seconds! ||
        !Number.isSafeInteger(max_points) ||
        max_points < 1 ||
        max_points > limits.max_points!
      )
        throw new ApiError(400, 'invalid_request', 'History query exceeds the advertised limits');
      const elapsed = Math.floor((Date.now() - loaded) / 10000) * 10;
      const history = fixtures.trafficHistoryAt(elapsed);
      if (window_seconds > 3600) {
        const step = Math.ceil(window_seconds / Math.max(1, max_points - 1) / 10) * 10;
        const count = Math.min(max_points, Math.floor(window_seconds / step) + 1);
        return {
          ...history,
          window_seconds,
          sampled_every_seconds: step,
          samples: Array.from({length: count}, (_, i) => fixtures.trafficSample((count - 1 - i) * step - elapsed))
        };
      }
      const samples = history.samples.filter(s => Date.parse(s.sampled_at) > Date.parse(history.observed_at) - window_seconds * 1000);
      const stride = Math.max(1, Math.ceil(samples.length / max_points));
      return {
        ...history,
        window_seconds,
        sampled_every_seconds: history.sampled_every_seconds * stride,
        samples: structuredClone(samples.filter((_, i) => (samples.length - 1 - i) % stride === 0))
      };
    },
    memoryHistory: async (query, signal) => {
      signal?.throwIfAborted();
      const limits = capabilities.resources.memory_history;
      if (!limits.available) throw new ApiError(404, 'capability_not_supported', 'Memory history unavailable');
      const window_seconds = query?.window_seconds ?? limits.max_window_seconds!;
      const max_points = query?.max_points ?? limits.max_points!;
      if (
        !Number.isSafeInteger(window_seconds) ||
        window_seconds < 1 ||
        window_seconds > limits.max_window_seconds! ||
        !Number.isSafeInteger(max_points) ||
        max_points < 1 ||
        max_points > limits.max_points!
      )
        throw new ApiError(400, 'invalid_request', 'History query exceeds the advertised limits');
      const now = Date.now();
      const every = Math.ceil(window_seconds / Math.max(1, max_points - 1) / 5) * 5;
      const count = Math.min(max_points, Math.floor(window_seconds / every) + 1);
      const samples = Array.from({length: count}, (_, i) => {
        const age = (count - 1 - i) * every;
        const at = now - age * 1000;
        return {
          sampled_at: new Date(at).toISOString(),
          ...memoryValues(at),
          kernel_ebpf_bytes: fixtures.runtimeMemory.kernel?.ebpf_bytes ?? null
        };
      });
      return {observed_at: new Date(now).toISOString(), window_seconds, sampled_every_seconds: every, samples};
    },
    usage: async (query, signal) => {
      signal?.throwIfAborted();
      if (!(capabilities.extensions?.['x-honk'] as HonkResources | undefined)?.runtime_usage.available)
        throw new ApiError(404, 'capability_not_supported', 'Usage unavailable');
      return usage(query);
    },
    exitIp: async (request, signal) => {
      signal?.throwIfAborted();
      if (!exitIpOffered(capabilities.extensions?.['x-honk'])) throw new ApiError(404, 'capability_not_supported', 'Exit IP unavailable');
      await new Promise(resolve => setTimeout(resolve, 600));
      return exitIp(request);
    },
    datapath: async (detail, signal) => {
      signal?.throwIfAborted();
      if (!capabilities.resources.datapath.available) throw new ApiError(404, 'capability_not_supported', 'Datapath unavailable');
      const snapshot = structuredClone(datapath);
      if (detail !== 'full' && snapshot.ebpf) {
        delete snapshot.ebpf.attachments;
        delete snapshot.ebpf.maps;
      }
      return snapshot;
    },
    runtimeMemory: async signal => {
      signal?.throwIfAborted();
      if (!capabilities.resources.runtime_memory.available) throw new ApiError(404, 'capability_not_supported', 'Runtime memory unavailable');
      const memory = structuredClone(memoryFixture);
      const now = Date.now();
      const values = memoryValues(now);
      memory.observed_at = new Date(now).toISOString();
      memory.process = {rss_bytes: values.rss_bytes};
      memory.cgroup = {...memory.cgroup!, current_bytes: values.cgroup_current_bytes};
      return memory;
    }
  };
  return {api, runtime, outbounds};
}
