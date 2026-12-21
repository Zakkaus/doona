import {useCapabilities, useFlowDemand} from '../../store';
import {useT} from '../../i18n';
import type {PageProps} from '../../shell/routes';
import {href, tabQuery} from '../../shell/route';
import {dnsCountersOffered, dnsTabs} from '../shared/dnsNav';
import {rulesView} from './view';

export function useRulesPage({go, query}: PageProps) {
  const t = useT();
  const capabilities = useCapabilities();
  const view = rulesView(capabilities.data?.resources, query, t);
  // Flow records exist only while a client asks for them, and the rule list counts its hits in them.
  useFlowDemand(capabilities.data?.resources);
  return {
    ...view,
    // What the DNS rules lead to: the statistics of the queries they answer.
    dnsStatsHref: dnsTabs(capabilities.data?.resources, dnsCountersOffered(capabilities.data)).some(tab => tab.id === 'stats')
      ? href('dns', {tab: 'stats'})
      : null,
    loading: capabilities.loading && !capabilities.data,
    error: capabilities.error,
    retry: capabilities.refetch,
    changeTab: (tab: string) => go('rules', tabQuery(query, tab, view.fallback))
  };
}
