import {useContext} from 'react';
import {
  poll,
  useCapabilities,
  useConnections,
  useDnsLog,
  useGroups,
  useNodes,
  useProviders,
  useRuntime,
  useRuntimeMemory,
  useRuntimeOutbounds
} from '../../store';
import {useResource} from '../../store/resource';
import {getApi} from '../../api';
import {ResourceSamples} from '../../store/preview';
import {offered} from '../../api/capabilities';
import type {Capabilities, HonkResources} from '../../api/model';
import {exitIpOffered} from '../../api/embedv2';
import {useMemorySeries, useTrafficSeries} from '../../features/shared/useSeries';
import {readState} from '../../ui/ModuleState';

// One read per resource, shared by every module that draws it: the store polls each resource once for all its readers,
// and a module derives its figures from the read it is given, never from a read of its own form or kind.
type Key = keyof Capabilities['resources'];
function useOffer(key: Key) {
  const resources = useCapabilities().data?.resources;
  return {on: offered(resources, key, {whileLoading: false}), off: resources?.[key].available === false};
}
function shared<T extends {data: unknown; loading: boolean; error: Error | null; refetch: () => unknown}>(read: T, off: boolean, empty?: string | null) {
  return {...read, state: readState(read, {missing: off ? 'unsupported' : null, empty})};
}
export function useRuntimeRead() {
  const {on, off} = useOffer('runtime');
  return shared(useRuntime(on), off);
}
export function useMemoryRead() {
  const {on, off} = useOffer('runtime_memory');
  const memory = useRuntimeMemory(on);
  const anchored = !!useContext(ResourceSamples);
  const series = useMemorySeries(useCapabilities().data, memory.data, {anchored});
  return {...shared(memory, off), series};
}
// The runtime's rates and connections over `seconds`, from the backend's history and the session's own polls.
export function useTrafficRead(seconds: number, {history = true}: {history?: boolean} = {}) {
  const runtime = useRuntimeRead();
  const anchored = !!useContext(ResourceSamples);
  const traffic = useTrafficSeries(useCapabilities().data, runtime.data, seconds, {anchored, history});
  return {runtime, ...traffic};
}
export function useOutboundsRead() {
  const {on, off} = useOffer('runtime_outbounds');
  return shared(useRuntimeOutbounds(on), off);
}
// The connection list at the summary cadence, which every card that counts connections shares.
export function useConnectionsRead() {
  const {on, off} = useOffer('connections');
  return shared(useConnections(undefined, on, false, poll.summary), off);
}
export function useNodesRead() {
  const {on, off} = useOffer('nodes');
  return shared(useNodes(on), off);
}
export function useGroupsRead() {
  const {on, off} = useOffer('groups');
  return shared(useGroups(on), off);
}
export function useProvidersRead() {
  const {on, off} = useOffer('providers');
  return shared(useProviders(on), off);
}
export function useDnsRead() {
  const {on, off} = useOffer('dns_log');
  return shared(useDnsLog({}, on), off);
}
// honk's usage by local hour or by day; a backend without it, as dae, has none to read.
export function useUsageRead(granularity: 'hour' | 'day') {
  const capabilities = useCapabilities().data;
  const on = (capabilities?.extensions?.['x-honk'] as HonkResources | undefined)?.runtime_usage?.available === true;
  // Usage changes by the hour: read at the history's cadence, not on every event.
  const read = useResource(
    {
      key: [granularity === 'hour' ? 'usageHours' : 'usageDays'],
      every: poll.background,
      followEvents: false,
      fetch: signal => getApi().usage({granularity, tz_offset_minutes: -new Date().getTimezoneOffset()}, signal)
    },
    {enabled: on}
  );
  return shared(read, !!capabilities && !on);
}
// The node detail's recent samples, for one node only: the one a card follows.
export function useNodeDetailRead(id: string) {
  const {on} = useOffer('nodes');
  return useResource({key: ['node', {id}], every: poll.inventory, fetch: signal => getApi().node(id, signal)}, {enabled: on && !!id});
}
// Whether the backend answers an exit IP query (embed-v2).
export function useExitIpOffered() {
  return exitIpOffered(useCapabilities().data?.extensions?.['x-honk']);
}
