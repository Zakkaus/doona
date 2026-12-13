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
import {ResourceSamples} from '../../store/preview';
import {offered} from '../../api/capabilities';
import type {Capabilities} from '../../api/model';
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
  return {...read, state: readState(read, {unavailable: off, empty})};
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
export function useTrafficRead(seconds: number) {
  const runtime = useRuntimeRead();
  const anchored = !!useContext(ResourceSamples);
  const traffic = useTrafficSeries(useCapabilities().data, runtime.data, seconds, {anchored});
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
