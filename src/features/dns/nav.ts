import type {Capabilities, HonkResources} from '../../api/model';
import {offered} from '../../api/capabilities';
import type {Key} from '../../i18n';

// honk's DNS counters, which the statistics show with or without a log.
export const dnsCountersOffered = (capabilities: Capabilities | undefined) =>
  (capabilities?.extensions?.['x-honk'] as HonkResources | undefined)?.dns_stats?.available === true;

// What the log says comes first and is the default, then the two listings, the log and the cache; a query is an
// occasional action and comes last.
export function dnsTabs(resources: Capabilities['resources'] | undefined, counters = false): Array<{id: 'stats' | 'log' | 'query' | 'cache'; titleKey: Key}> {
  return [
    ...(offered(resources, 'dns_log', {whileLoading: true}) || counters ? [{id: 'stats' as const, titleKey: 'dns.tab.stats' as const}] : []),
    ...(offered(resources, 'dns_log', {whileLoading: true}) ? [{id: 'log' as const, titleKey: 'dns.log' as const}] : []),
    ...(offered(resources, 'dns_cache', {whileLoading: true}) ? [{id: 'cache' as const, titleKey: 'ui.cache' as const}] : []),
    ...(offered(resources, 'dns_query', {whileLoading: true}) ? [{id: 'query' as const, titleKey: 'dns.query' as const}] : [])
  ];
}
