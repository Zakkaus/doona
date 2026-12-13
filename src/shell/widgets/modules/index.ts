import type {WidgetId} from '../layout';
import type {Body} from '../module';
import {connections, cpu, download, history, memory, speed, status, traffic, upload} from './runtime';
import {connectionNetworks, connectionOutbounds, dnsAnswers, dnsLatency, outboundErrors, outbounds, ranking} from './shares';
import {latency, nodeAvailability, nodeLatency, policyGroups, providerBudget, sourceHealth} from './nodes';
import {divider, global, group, mode, notices} from './controls';

// Every module's body, by its registry id: a new module adds its registry entry and its body here, nothing else.
// eslint-disable-next-line @typescript-eslint/no-explicit-any -- each body is typed by its own data; the card only passes it on.
export const modules: Record<WidgetId, Body<any>> = {
  speed,
  traffic,
  connections,
  memory,
  cpu,
  ranking,
  outbounds,
  mode,
  global,
  group,
  status,
  notices,
  download,
  upload,
  latency,
  history,
  nodeLatency,
  sourceHealth,
  providerBudget,
  connectionOutbounds,
  connectionNetworks,
  dnsAnswers,
  policyGroups,
  outboundErrors,
  nodeAvailability,
  dnsLatency,
  divider
};
