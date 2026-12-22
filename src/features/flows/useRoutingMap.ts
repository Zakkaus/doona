import {useCallback, useLayoutEffect, useMemo, useRef} from 'react';
import {useCapabilities, useDeviceAliases, useFlows, useGroups, useNodes, useRules} from '../../store';
import {useT} from '../../i18n';
import {within} from '../../shell/route';
import type {PageProps} from '../../shell/routes';
import {flowsThrough, routingTree, type TreeBy} from './map';
import {routingMapView} from './view';
import {offered} from '../../api/capabilities';
import {useMissing} from '../shared/MissingData';

export function useRoutingMap({go, query}: PageProps) {
  const t = useT();
  const params = new URLSearchParams(query);
  const resources = useCapabilities().data?.resources;
  const resource = useFlows({}, offered(resources, 'flows', {whileLoading: true}));
  const groups = useGroups(offered(resources, 'groups', {whileLoading: false}));
  const nodes = useNodes(offered(resources, 'nodes', {whileLoading: false}));
  const rules = useRules(offered(resources, 'rules', {whileLoading: false}));
  const by: TreeBy = params.get('by') === 'client' ? 'client' : 'rule';
  const aliases = useDeviceAliases();
  const tree = useMemo(
    () => routingTree(resource.data?.flows ?? [], groups.data ?? [], nodes.data ?? [], rules.data, by, aliases),
    [resource.data, groups.data, nodes.data, rules.data, by, aliases]
  );
  const pinned = params.get('path');
  // Memoised tree tiles keep one `pin` across navigations; the query is read when the tile is pressed.
  const latest = useRef(query);
  useLayoutEffect(() => {
    latest.current = query;
  }, [query]);
  const pin = useCallback((path: string | null) => go('flows', within(latest.current, {path})), [go]);
  const count = useMemo(() => (pinned ? flowsThrough(resource.data?.flows ?? [], pinned, rules.data).length : 0), [resource.data, pinned, rules.data]);
  // The tree waits for every source so it is laid out once rather than growing or renaming tiles as each one lands.
  const settled = [resource, rules, groups, nodes].every(item => item.data !== undefined || item.error || !item.loading);
  // While flows are recorded on demand this page's own reads record them, so an empty map only waits for the first.
  const missing = useMissing('flows', resource.data?.flows.length === 0 && resources?.flows.recording !== 'auto');
  return {
    missing,
    ...routingMapView(tree, settled && !!(resource.data || rules.data || groups.data), !!resource.error, pinned, count, t),
    by,
    pinned,
    error: resource.error ?? groups.error ?? nodes.error ?? rules.error,
    retry: () => {
      resource.refetch();
      groups.refetch();
      nodes.refetch();
      rules.refetch();
    },
    pin,
    changeBy: (next: string) => go('flows', within(query, {by: next === 'client' ? 'client' : null, path: null})),
    viewPinned: () => go('flows', within(query, {tab: 'records'}))
  };
}
