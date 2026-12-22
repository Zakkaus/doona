import type {Capabilities} from '../../api/model';
import {honkResources, offered} from '../../api/capabilities';
import type {Key} from '../../i18n';

// honk's DNS counters, which the statistics show with or without a log.
export const dnsCountersOffered = (capabilities: Capabilities | undefined) => honkResources(capabilities)?.dns_stats?.available === true;
// Whether the statistics and the log have their tabs: with a log, and on honk also without one, to say why they are empty.
export const dnsLogTabs = (capabilities: Capabilities | undefined) =>
  offered(capabilities?.resources, 'dns_log', {whileLoading: true}) || honkResources(capabilities) !== undefined;

// What the log says comes first and is the default, then the two listings, the log and the cache; a query and the
// upstream servers in the configuration are occasional and come last.
export function dnsTabs(capabilities: Capabilities | undefined): Array<{id: 'stats' | 'log' | 'query' | 'cache' | 'servers'; titleKey: Key}> {
  const resources = capabilities?.resources;
  return [
    ...(dnsLogTabs(capabilities)
      ? [
          {id: 'stats' as const, titleKey: 'dns.tab.stats' as const},
          {id: 'log' as const, titleKey: 'dns.log' as const}
        ]
      : []),
    ...(offered(resources, 'dns_cache', {whileLoading: true}) ? [{id: 'cache' as const, titleKey: 'ui.cache' as const}] : []),
    ...(offered(resources, 'dns_query', {whileLoading: true}) ? [{id: 'query' as const, titleKey: 'dns.query' as const}] : []),
    ...(offered(resources, 'config', {whileLoading: true}) ? [{id: 'servers' as const, titleKey: 'dns.tab.servers' as const}] : [])
  ];
}
