import {useCallback, useDeferredValue, useEffect, useMemo, useRef, useState} from 'react';
import {readTag} from '../shared/taggedId';
import {
  useCapabilities,
  useConnectionClose,
  useConnections,
  useDeviceAliases,
  saveDeviceAlias,
  useFlowDemand,
  useGroups,
  useNodes,
  useOutboundNames,
  useRuntime
} from '../../store';
import {kernelTrafficUncounted} from '../shared/traffic';
import {outboundTag} from '../shared/link';
import {ApiError, errorText} from '../../api/error';
import {chainNames, closedAllTone, connectionRows, ipLiteral, macLiteral, nodeSubscription, outboundLabel, type OutboundNames} from '../../api/selectors';
import {downloadFile, exportName, panelQuery, phoneQuery, toast, toastErrorDetail, useLinked, useMediaQuery, useWhileShown} from '../../ui/ui';
import {pickTab, tabQuery, within} from '../../shell/route';
import {useT, useLang, LOCALE} from '../../i18n';
import {compareNames} from '../../i18n/format';
import type {PageProps} from '../../shell/routes';
import {columns, readView, viewKey, collapseAll, expandGroup, revealTarget, toggleGroup, type ConnectionView, type GroupCollapse} from './viewState';
import {closableState, closeSelection, connectionsExport, connectionDetail, connectionTrace, filterMenu, type CloseSelection} from './view';
import {copyAndToast} from '../shared/copyAndToast';
import {connectionsView, connectionTableView} from './tableRows';
import {offered} from '../../api/capabilities';
import {pathLatency} from './latency';
import {deviceNames} from '../shared/ranking';
import {useConnectionRule} from './useConnectionRule';
import {connectionsTabs} from './nav';

const connectionTabs = connectionsTabs().map(tab => tab.id);
// The traffic chart comes first; a link into the table (a connection, a source, a filter) opens the table.
const connectionsFallback = (query: string) => {
  const params = new URLSearchParams(query);
  return ['id', 'src', 'mac', 'network', 'out', 'rule', 'q'].some(key => params.has(key)) ? 'list' : 'traffic';
};
// While the link decides the tab, a change within the page writes it, so clearing the filter or selection that opened
// the table keeps the table.
const stay = (query: string, patch: Record<string, string | null>) =>
  within(query, connectionsFallback(query) === 'list' ? {tab: pickTab(query, connectionTabs, 'list'), ...patch} : patch);

export function useConnectionsPage({go, query}: PageProps) {
  const t = useT();
  const locale = LOCALE[useLang()];
  const [view, setView] = useState(() => {
    try {
      return readView(localStorage.getItem(viewKey));
    } catch {
      return readView(null);
    }
  });
  const wide = useMediaQuery(panelQuery);
  // Below 600px the secondary filters fold into one menu beside the filter field.
  const compact = useMediaQuery(phoneQuery);
  // Folded groups last the page session and start over when the grouping changes, since the group keys do.
  const [collapse, setCollapse] = useState<GroupCollapse>(() => collapseAll(false));
  const toggleCollapse = useCallback((group: string) => setCollapse(state => toggleGroup(state, group)), []);
  const updateView = (patch: Partial<ConnectionView>) => {
    const next = {...view, ...patch};
    if (next.group !== view.group) setCollapse(collapseAll(false));
    setView(next);
    try {
      localStorage.setItem(viewKey, JSON.stringify(next));
    } catch {
      /* Storage can be unavailable. */
    }
  };
  const q = useMemo(() => new URLSearchParams(query), [query]);
  const [text, setText] = useState(q.get('q') ?? '');
  const network = q.get('network') ?? 'all';
  const out = q.get('out') ?? 'all';
  const rule = q.get('rule') ?? 'all';
  const setFilter = (key: 'network' | 'out' | 'rule', value: string) => go('connections', stay(query, {[key]: value === 'all' ? null : value}));
  const sel = q.get('id');
  const [confirmed, setConfirmed] = useState<(CloseSelection & {count?: number}) | null>(null);
  useLinked(q.get('q'), value => setText(value ?? ''));
  // A close resolves after the person may have changed the filters; navigating from the query captured when it
  // started would put the old ones back.
  const latest = useRef(query);
  useEffect(() => {
    latest.current = query;
  });
  // Opening a connection adds a history entry; moving between connections or closing replaces it, so Back skips the rows.
  const select = (id: string | null) => go('connections', stay(latest.current, {id}), {replace: new URLSearchParams(latest.current).has('id')});
  // Filtering follows typing at React's pace, not a fixed delay, so an export or close right after typing sees it.
  const settledText = useDeferredValue(text);
  // A MAC address in any form the backend reads, written as it reports them. One it cannot read is still sent, so its
  // refusal shows instead of every device. A MAC address names the whole device, so it replaces any source address.
  const macQuery = q.get('mac') || undefined;
  const mac = macQuery && (macLiteral(macQuery) ?? macQuery);
  const src = mac ? undefined : ipLiteral(q.get('src') ?? '');
  // The list asks the backend for the chosen protocol so its totals and its row cap follow it; the traffic tab keeps
  // both protocols. With both chosen the two share one list.
  const type = network === 'tcp' || network === 'udp' ? network : undefined;
  const resource = useConnections({type, src, mac});
  const aliases = useDeviceAliases();
  const capabilities = useCapabilities();
  const canClose = capabilities.data?.resources.connections.can_close === true;
  const rulesListed = offered(capabilities.data?.resources, 'rules', {whileLoading: false});
  const canViewFlow = offered(capabilities.data?.resources, 'flows', {whileLoading: false});
  // Rows take their chain and rule from flow records, which the backend keeps only while a client asks for them.
  useFlowDemand(capabilities.data?.resources);
  const names = useOutboundNames();
  const closing = useConnectionClose(resource.refetch);
  // Both tabs stay mounted, so each tab's projections follow the snapshot only while its tab is open; the other
  // holds the snapshot it last showed and is recomputed when it comes back.
  const fallback = connectionsFallback(query);
  const tab = pickTab(query, connectionTabs, fallback);
  const listData = useWhileShown(resource.data, tab === 'list');
  const traffic = useConnections({src, mac}, tab === 'traffic');
  const trafficData = useWhileShown(traffic.data, tab === 'traffic');
  const rows = useMemo(() => connectionRows(listData), [listData]);
  const trafficRows = useMemo(() => connectionRows(trafficData), [trafficData]);
  // The node list the names above already read; a backend without it gets no latency card.
  const nodesListed = offered(capabilities.data?.resources, 'nodes', {whileLoading: false});
  const nodes = useNodes(nodesListed);
  const trafficNodes = useWhileShown(nodes.data, tab === 'traffic');
  // Which subscription each node came from, keyed on the tags alone like the names, so the rows keep their projection.
  const subscriptionKey = JSON.stringify((nodes.data ?? []).flatMap(n => (n.subscription_tag ? [[n.id, n.subscription_tag]] : [])));
  const subscriptions = useMemo<OutboundNames>(() => new Map(JSON.parse(subscriptionKey) as Array<[string, string]>), [subscriptionKey]);
  const latency = useMemo(
    () => (nodesListed && trafficNodes ? pathLatency(trafficRows, trafficNodes, locale) : null),
    [nodesListed, trafficNodes, trafficRows, locale]
  );
  const runtime = useRuntime(tab === 'traffic' && offered(capabilities.data?.resources, 'runtime', {whileLoading: false}));
  // A failed read keeps the card, with the reason, so it does not pass for a backend without health samples.
  const latencyError = nodesListed && !nodes.data ? nodes.error : null;
  const outboundKeys = useMemo(
    () => [...new Set(trafficRows.map(row => row.outbound))].sort((a, b) => compareNames(locale)(a ?? '', b ?? '')),
    [trafficRows, locale]
  );
  const devices = useMemo(() => deviceNames(rows, aliases), [rows, aliases]);
  const needle = settledText.trim().toLowerCase();
  const shown = useMemo(
    () =>
      rows.filter(
        c =>
          (network === 'all' || c.network === network) &&
          (out === 'all' || c.outbound === out) &&
          (rule === 'all' || c.rule_expression === rule) &&
          (!needle ||
            [
              c.dst,
              c.domain,
              c.src,
              c.src_mac,
              c.src_mac && aliases[c.src_mac],
              c.pname,
              outboundLabel(c.outbound, t),
              chainNames(c.chain, names).join(' '),
              nodeSubscription(c, subscriptions),
              c.rule_expression
            ]
              .join(' ')
              .toLowerCase()
              .includes(needle))
      ),
    [rows, network, out, rule, needle, names, subscriptions, t, aliases]
  );
  const cur = sel ? rows.find(c => c.id === sel) : undefined;
  // A connection opened by its id shows its row: its group unfolds once, when the id arrives or the connection moves
  // to another group, so folding that group again holds.
  const [revealed, setRevealed] = useState<string | null>(null);
  if (!sel && revealed !== null) setRevealed(null);
  const target = revealTarget(cur, view.group);
  if (target && revealed !== target.token) {
    setRevealed(target.token);
    setCollapse(expandGroup(collapse, target.group));
  }
  const ruleAction = useConnectionRule(cur, go);
  const lists = useMemo(
    () => connectionsView(rows, listData, src, rule, out, locale, t, mac, devices),
    [rows, listData, src, rule, out, locale, t, mac, devices]
  );
  const groups = useGroups(offered(capabilities.data?.resources, 'groups', {whileLoading: false})).data;
  const detail = useMemo(() => {
    const base = connectionDetail(cur, locale, t, names, rulesListed, subscriptions);
    if (!base) return base;
    const {mac} = base;
    const alias = (mac && aliases[mac]) || null;
    // The MAC row reads the name the reader gave the device, with the address beside it.
    return {...base, outboundTag: outboundTag(base.outbound, groups, t), alias, macText: mac && alias ? t('ui.aside', {text: alias, note: mac}) : mac};
  }, [cur, locale, t, names, rulesListed, subscriptions, groups, aliases]);
  const model = {...lists, detail};
  const collection = useMemo(
    () => connectionTableView(shown, view, locale, names, rulesListed, t, devices),
    [shown, view, locale, names, rulesListed, t, devices]
  );
  // The device the detail panel is naming, by its MAC address, and the name being typed.
  const [naming, setNaming] = useState<{mac: string; name: string} | null>(null);
  // Closes the connection by its id, from the detail or from its row's menu.
  const close = async (id: string) => {
    const row = rows.find(c => c.id === id);
    if (!row) return;
    try {
      if (!(await closing.close(id))) return;
      // Another connection opened while the close was pending stays open.
      if (new URLSearchParams(latest.current).get('id') === id) select(null);
      toast('positive', t('conn.closed', {name: row.domain || row.dst || row.id}));
    } catch (error) {
      if (error instanceof ApiError && error.code === 'state_conflict') toast('negative', t('conn.notClosable'), {error});
      else toast('negative', t('conn.closeFailed'), toastErrorDetail(error, t));
    }
  };
  const closeAll = async () => {
    if (!confirmed) return;
    try {
      const tally = await closing.closeAll(confirmed);
      if (!tally) return;
      select(null);
      toast(closedAllTone(tally), t('conn.closedAll', {closed: tally.closed, skipped: tally.skipped}));
    } catch (error) {
      return t('ui.valuePair', {label: t('conn.closeFailed'), value: errorText(error, t)});
    }
  };
  // Picking the chosen device or rule again lifts it, as does an empty value (the menu's "all" entry). A device is
  // picked by its address or by its MAC address, never both.
  const pick = (key: string | number) => {
    const picked = readTag(String(key), ['src', 'mac', 'rule'] as const);
    if (picked?.kind === 'src' || picked?.kind === 'mac') {
      const chosen = picked.kind === 'src' ? src : mac;
      setText('');
      go('connections', stay(query, {src: null, mac: null, [picked.kind]: !picked.value || chosen === picked.value ? null : picked.value, q: null}));
    } else if (picked?.kind === 'rule') setFilter('rule', rule === picked.value ? 'all' : picked.value);
  };
  const menu = filterMenu(lists, {network, out, src, mac, rule}, t);
  const pickFor = {network: (value: string) => setFilter('network', value), out: (value: string) => setFilter('out', value), src: pick, rule: pick};
  const compactMenu = {
    active: menu.active,
    submenus: menu.submenus.map(({filter, ...submenu}) => ({
      ...submenu,
      sections: submenu.sections.map(section => ({...section, onChange: pickFor[filter]}))
    }))
  };
  const openInList = useCallback((id: string) => go('connections', within(query, {tab: 'list', id})), [go, query]);
  return {
    ...model,
    tab,
    setTab: (next: string) => go('connections', tabQuery(query, next, fallback === 'traffic' ? fallback : null)),
    openInList,
    trafficUncounted: kernelTrafficUncounted(runtime.data),
    view,
    updateView,
    collapse,
    toggleCollapse,
    toggleCollapseAll: () => setCollapse(collapseAll(!collapse.allCollapsed)),
    wide,
    text,
    setText,
    network,
    out,
    sel,
    select,
    collection,
    // Every connection in the snapshot for the traffic chart, which has no filters of its own, and every outbound for
    // its colours.
    rows: trafficRows,
    outboundKeys,
    latency,
    latencyError,
    retryLatency: nodes.refetch,
    setNetwork: (value: string) => setFilter('network', value),
    setOut: (value: string) => setFilter('out', value),
    pick,
    compact,
    filterMenu: compactMenu,
    columns: columns.map(column => ({id: column.id, label: t(column.label)})),
    visibleColumns: columns.filter(column => !view.hidden.includes(column.id)).map(column => column.id),
    toggleColumn: (key: string | number) => {
      const id = String(key);
      const hidden = view.hidden.includes(id) ? view.hidden.filter(value => value !== id) : [...view.hidden, id];
      if (hidden.length < columns.length) updateView({hidden});
    },
    filtered: network !== 'all' || out !== 'all' || rule !== 'all' || !!src || !!mac || text.trim() !== '',
    clear: () => {
      setText('');
      go('connections', stay(query, {network: null, out: null, rule: null, q: null, src: null, mac: null}));
    },
    // The banner and the chart report the read behind the open tab: with a protocol chosen, the two differ.
    error: tab === 'traffic' ? traffic.error : resource.error,
    retry: tab === 'traffic' ? traffic.refetch : resource.refetch,
    loading: resource.loading && !resource.data,
    truncated: !!resource.data?.truncated,
    trafficLoading: traffic.loading && !traffic.data,
    trafficTruncated: !!traffic.data?.truncated,
    canClose,
    canViewFlow,
    closeAll: {
      confirmationText: confirmed?.query
        ? t(confirmed.query.type === 'all' ? 'conn.closeAllLive' : confirmed.query.type === 'tcp' ? 'conn.closeAllLiveTcp' : 'conn.closeAllLiveUdp', {
            n: confirmed.count ?? confirmed.ids.length,
            source: (mac && (aliases[mac] || mac)) || src || t('conn.anySource')
          })
        : t('conn.closeAllHelp', {n: confirmed?.ids.length ?? 0}),
      open: !!confirmed,
      setOpen: (open: boolean) =>
        setConfirmed(
          open
            ? q.get('scope') === 'all' && network === 'all' && !src && !mac && out === 'all' && rule === 'all' && !needle
              ? {ids: [], query: {type: 'all', all: true}, count: (resource.data?.total_tcp ?? 0) + (resource.data?.total_udp ?? 0)}
              : closeSelection(shown, {
                  network,
                  src,
                  mac,
                  narrowed: out !== 'all' || rule !== 'all' || !!needle,
                  truncated: !!resource.data?.truncated,
                  bulkLimit: capabilities.data?.resources.connections.max_bulk_close
                })
            : null
        ),
      isDisabled: !shown.length || !!closing.busy || text !== settledText,
      isPending: closing.busy === 'all',
      onConfirm: closeAll,
      onAbort: closing.cancel
    },
    close: {pending: closing.busy === cur?.id, disabled: !!closing.busy, run: () => cur && void close(cur.id)},
    ruleAction,
    // Editing opens the rule list's dialog for the matched rule, beside the rule itself.
    showRule: (edit = false) => {
      if (cur?.rule_id) go('rules', within('', {tab: 'list', rule: cur.rule_id, edit: edit ? cur.rule_id : null}));
    },
    canTrace: offered(capabilities.data?.resources, 'routing_trace', {whileLoading: false}) && !!model.detail?.traceQuery,
    traceConnection: () => {
      if (model.detail?.traceQuery) go('rules', model.detail.traceQuery);
    },
    // A row's menu: its own close, target and trace, whichever connection is open in the detail.
    rowMenu: {
      label: t('ui.actions'),
      button: true,
      actions: (id: string) => {
        const row = rows.find(c => c.id === id);
        if (!row) return [];
        const target = row.domain || row.dst;
        const trace = offered(capabilities.data?.resources, 'routing_trace', {whileLoading: false}) && connectionTrace(row);
        return [
          ...(target ? [{label: t('conn.copyTarget'), onAction: () => void copyAndToast(target, t, 'ui.copied')}] : []),
          ...(trace ? [{label: t('conn.trace'), onAction: () => go('rules', trace)}] : []),
          ...(canClose && !closing.busy && closableState(row.state) && row.observed_by !== 'ebpf'
            ? [{label: t('conn.close'), onAction: () => void close(id)}]
            : [])
        ];
      }
    },
    showFlow: () => {
      if (model.detail && canViewFlow) go('flows', model.detail.flowQuery);
    },
    // A device known by its MAC address is followed by it, so its IPv4 and IPv6 connections stay together.
    onlyClient: () => {
      if (model.detail?.mac || model.detail?.source) {
        setText('');
        go('connections', stay(query, model.detail.mac ? {src: null, mac: model.detail.mac, q: null} : {src: model.detail.source, mac: null, q: null}));
      }
    },
    naming: {
      open: () => model.detail?.mac && setNaming({mac: model.detail.mac, name: model.detail.alias ?? ''}),
      mac: naming?.mac ?? '',
      name: naming?.name ?? '',
      setName: (name: string) => setNaming(current => current && {...current, name}),
      isOpen: !!naming,
      cancel: () => setNaming(null),
      save: () => {
        if (naming) saveDeviceAlias(naming.mac, naming.name);
        setNaming(null);
      }
    },
    canExport: shown.length > 0,
    export: () => downloadFile(exportName('connections', 'csv'), connectionsExport(shown, names), 'text/csv;charset=utf-8'),
    detailTitle: model.detail?.title ?? '',
    notInSnapshot: !!sel && !cur && !!resource.data
  };
}
