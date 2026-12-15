import type {ApiEvent, EventKind} from './model';

export type ResourceName =
  | 'capabilities'
  | 'version'
  | 'runtime'
  | 'runtimeOutbounds'
  | 'runtimeMode'
  | 'trafficHistory'
  | 'memoryHistory'
  | 'usageHours'
  | 'usageDays'
  | 'connections'
  | 'nodes'
  | 'node'
  | 'groups'
  | 'group'
  // The leaf IDs under a group's nested groups, refreshed with the group resources.
  | 'groupProbeMembers'
  | 'flows'
  | 'flow'
  | 'datapath'
  | 'runtimeMemory'
  | 'dnsCache'
  | 'dnsLog'
  | 'dnsStats'
  | 'dnsUpstreams'
  | 'runtimeSettings'
  | 'configRevisions'
  | 'configRevision'
  | 'config'
  | 'providers'
  | 'geodata'
  | 'rules'
  | 'dnsRules';

// The contract's Invalidates column (events.md). An operation's own changes arrive as the `runtime.updated` or
// `generation.changed` they produce, and its waiter refetches the operation, so `operation.updated` refreshes nothing here.
// The capabilities change with a published generation, not with the runtime counters `runtime.updated` coalesces, so
// a heartbeat does not read them again; a reconnect's `stream.ready` still does.
export const invalidations: Record<EventKind, {now: ResourceName[] | 'all'}> = {
  'stream.ready': {now: 'all'},
  'runtime.updated': {
    now: [
      'runtime',
      'runtimeOutbounds',
      'runtimeMode',
      'trafficHistory',
      'memoryHistory',
      'runtimeMemory',
      'runtimeSettings',
      'groups',
      'group',
      'groupProbeMembers',
      'nodes',
      'connections'
    ]
  },
  'flow.updated': {now: ['flows', 'flow']},
  'flow.gap': {now: ['flows', 'flow']},
  'operation.updated': {now: []},
  'generation.changed': {
    now: [
      'capabilities',
      'runtime',
      'runtimeMode',
      'runtimeSettings',
      'config',
      'configRevisions',
      'groups',
      'group',
      'groupProbeMembers',
      'nodes',
      'providers',
      'geodata',
      'rules',
      'dnsRules',
      'dnsUpstreams',
      'datapath',
      'flows',
      'flow'
    ]
  }
};

// `reconnected` is true after a ready that may follow a gap, or lists the kinds a filter change may have held back.
export type Reconnected = boolean | readonly EventKind[];
export function shouldRefetch(resource: ResourceName, event: Pick<ApiEvent, 'event'>, reconnected: Reconnected = false): boolean {
  if (event.event === 'stream.ready' && Array.isArray(reconnected)) return reconnected.some(kind => shouldRefetch(resource, {event: kind}));
  if (!Object.hasOwn(invalidations, event.event) || (event.event === 'stream.ready' && !reconnected)) return false;
  const {now} = invalidations[event.event];
  return now === 'all' || now.includes(resource);
}
