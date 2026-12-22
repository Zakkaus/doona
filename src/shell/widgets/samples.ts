import type {ApiEvent} from '../../api/model';
const now = Date.now();
const sampleNotices: ApiEvent[] = [{id: 'sample-ready', event: 'stream.ready', data: {instance_id: 'sample-engine', observed_at: new Date(now).toISOString()}}];

async function createSamples() {
  const {createMockApi} = await import('../../../mock');
  const api = createMockApi({isolated: true});
  const [
    capabilities,
    runtime,
    runtimeMemory,
    runtimeOutbounds,
    datapath,
    nodes,
    groups,
    providers,
    connections,
    dnsLog,
    config,
    trafficHistory,
    memoryHistory,
    usageHours,
    usageDays
  ] = await Promise.all([
    api.capabilities(),
    api.runtime(),
    api.runtimeMemory(),
    api.runtimeOutbounds(),
    api.datapath(),
    api.nodes({limit: 8}),
    api.groups(),
    api.providers(),
    api.connections({detail: 'full', limit: 1000}),
    api.dnsLog({limit: 24}),
    api.config(),
    api.trafficHistory({window_seconds: 120}),
    api.memoryHistory({window_seconds: 120}),
    api.usage({granularity: 'hour', tz_offset_minutes: -new Date().getTimezoneOffset()}),
    api.usage({granularity: 'day', tz_offset_minutes: -new Date().getTimezoneOffset()})
  ]);
  const group = await api.group(groups[0].id);
  return {
    capabilities,
    runtime,
    runtimeMemory,
    runtimeOutbounds,
    datapath,
    nodes: nodes.nodes,
    groups,
    providers,
    connections,
    dnsLog,
    config,
    trafficHistory,
    memoryHistory,
    usageHours,
    usageDays,
    group,
    notices: sampleNotices
  };
}
export type PreviewSamples = Awaited<ReturnType<typeof createSamples>>;
let pending: Promise<PreviewSamples> | undefined;
// What the load settled with, so a preview mounted after it draws with its samples at once.
let loaded: PreviewSamples | undefined;
export const loadedSamples = () => loaded;
// A load that fails is tried again by the next gallery.
export const loadSamples = () =>
  (pending ??= createSamples().then(
    value => (loaded = value),
    (error: unknown) => {
      pending = undefined;
      throw error;
    }
  ));
