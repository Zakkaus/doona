import type {WidgetId} from '../layout';
import type {Body} from '../module';
import {connections, download, history, resources, speed, status, traffic, upload} from './runtime';
import {connectionOutbounds, dnsAnswers, dnsLatency, outbounds, ranking} from './shares';
import {fastest, latency, nodeAvailability, nodeLatency, policyGroups, subscriptions} from './nodes';
import {divider, group, notices} from './controls';
import {exit} from './exit';
import {usageDaily, usageHours, usageToday} from './usage';

// Every module's body, by its registry id: a new module adds its registry entry and its body here, nothing else.
// eslint-disable-next-line @typescript-eslint/no-explicit-any -- each body is typed by its own data; the card only passes it on.
export const modules: Record<WidgetId, Body<any>> = {
  speed,
  traffic,
  connections,
  resources,
  ranking,
  outbounds,
  exit,
  group,
  status,
  notices,
  download,
  upload,
  latency,
  history,
  usageToday,
  usageDaily,
  usageHours,
  fastest,
  nodeLatency,
  subscriptions,
  connectionOutbounds,
  dnsAnswers,
  policyGroups,
  nodeAvailability,
  dnsLatency,
  divider
};
