import {useCapabilities, useFlowDemand} from '../../store';
import {useT} from '../../i18n';
import type {PageProps} from '../../shell/routes';
import {flowsTabQuery, flowsView} from './view';

export function useFlowsPage({go, query}: PageProps) {
  const t = useT();
  const capabilities = useCapabilities();
  const view = flowsView(capabilities.data?.resources, query, t);
  // Flow records exist only while a client asks for them, and the tabs' `/flows` polls pause in a hidden browser tab.
  useFlowDemand(capabilities.data?.resources);
  return {
    ...view,
    loading: capabilities.loading && !capabilities.data,
    // Once the capabilities are known the page keeps what it holds, and the shell alone reports a read that fails later.
    error: capabilities.data ? null : capabilities.error,
    retry: capabilities.refetch,
    changeTab: (tab: string) => go('flows', flowsTabQuery(query, tab, view.fallback))
  };
}
