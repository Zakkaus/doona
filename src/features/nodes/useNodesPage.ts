import {useCallback, useLayoutEffect, useMemo, useRef, useState} from 'react';
import {useT, useLang, formatList} from '../../i18n';
import {getApi} from '../../api/index';
import {
  readConfigFresh,
  useCapabilities,
  useNodeManage,
  useNodes,
  useOutboundNames,
  useSteadyNodes,
  useProviderRefresh,
  useProviders,
  useVersion
} from '../../store';
import {useCompleteness, useConfig} from '../../store/config';
import type {ConfigSource, Node, Provider} from '../../api/model';
import {toast, toastFailure, type Problem} from '../../ui/ui';
import {useMainSourceEdit} from '../../store/mainSource';
import {editProblem, editToast} from '../shared/pending';
import {isWritableName, groupsNamingTag, readGroupEntries} from '../../dae/groups';
import {isQuotable, quote} from '../../dae/text';
import {agentProblem} from '../../dae/subscriptions';
import {engineOf} from '../../api/engines';
import {
  appendChainEntry,
  nodeReferrers,
  readChainEntries,
  readNodeEntries,
  removeChainEntry,
  writeChainEntry,
  writeNodeEntry,
  type ChainEntry,
  type NodeEntry
} from '../../dae/nodes';
import {duplicateXhttpHeaders, readXhttp, writeXhttp, type XhttpChange, type XhttpFields} from '../../dae/xhttp';
import type {PageProps} from '../../shell/routes';
import {replaceRoute} from '../../shell/route';
import {
  editableSource,
  chainEditState,
  chainHopChoices,
  customGroup,
  joinableOwners,
  joinNodesToGroups,
  subscriptionPlace,
  subscriptionActionKind,
  nodeEditState,
  declaredInInclude,
  subscriptionRemoval,
  nodeFormReason,
  nodeLinkError,
  nodeSource,
  ownedNodes,
  providerCreate,
  providerChanges,
  providerRows,
  selectedProvider,
  subscriptionNameError,
  subscriptionUrlError,
  type ProviderForm,
  type ProviderRow
} from './view';
import {useProviderTable} from './useProviderTable';
import {draftInterval, intervalProblem} from './subscription';
import {useRefreshAll} from '../shared/useRefreshAll';
import {declaredSubscriptions, uniqueEntries} from '../shared/subscriptionEntries';
import {useNodeTable} from './useNodeTable';
import {useSubscriptionEditor, type SubscriptionEdit} from './useSubscriptionEditor';
import {useDialogSession, useDraftGuard} from '../../shell/draft';
import {ApiError, errorText, noticeText, requestIdOf, type Notice} from '../../api/error';
import {href, pickTab, tabQuery, within} from '../../shell/route';
import {noNodeSources} from '../../api/selectors';
import {honkResources, offered} from '../../api/capabilities';
import {diagnosticMessage, oneLine} from '../../i18n/backend';
import {nodesTabs} from './tabs';
import type {SubscriptionDraft, SubscriptionFieldSet} from './SubscriptionFields';
import {parseNodeLinks} from './batch';
import {useLinkPreview} from './useLinkPreview';
import {emptyNode, isProtocol, manualLink, settle, type NodeFields} from '../../dae/nodeForm';

const blank: ProviderForm = {name: '', value: '', interval: '', agent: '', cache: null, route: ''};

type NodeDialog =
  | {kind: 'provider'}
  | {kind: 'node'}
  | {kind: 'editNode'; source: ConfigSource; entry: NodeEntry}
  | {kind: 'editChain'; source: ConfigSource; entry: ChainEntry}
  | {kind: 'removeProvider'; item: Provider}
  | {kind: 'removeNode'; item: Node}
  | {kind: 'removeNodes'; items: Node[]; onRemoved: (id: string) => void}
  | SubscriptionEdit;

export function runSubscriptionAction(query: string, action: {run: () => void} | null) {
  if (!action) return;
  replaceRoute('nodes', within(query, {editSubscription: null, editSubscriptionTag: null, focus: null}));
  action.run();
}

export function useNodesPage({go, query}: PageProps) {
  const t = useT();
  const [dialog, setDialog] = useState<NodeDialog | null>(null);
  const [form, setForm] = useState<ProviderForm>(blank);
  // The add dialog takes a pasted link, the fields of a node or a proxy chain's hops; each tab keeps its input.
  const [addMode, setAddMode] = useState<'link' | 'manual' | 'chain'>('link');
  const [draft, setDraft] = useState<NodeFields>(emptyNode);
  const [hops, setHops] = useState<string[]>(['', '']);
  const byFields = dialog?.kind === 'node' && addMode === 'manual';
  const byChain = dialog?.kind === 'editChain' || (dialog?.kind === 'node' && addMode === 'chain');
  const nodeValue = byFields ? manualLink(draft) : form.value;
  const [headers, setHeaders] = useState<XhttpFields['headers'] | null>(null);
  const xhttp = useMemo(() => readXhttp(nodeValue), [nodeValue]);
  const headerRows = headers ?? xhttp?.headers ?? [];
  const headerDuplicates = duplicateXhttpHeaders(headerRows);
  const headerError = !byFields && headerDuplicates.size ? t('nodes.xhttp.headerDuplicate') : null;
  const downloadPort = xhttp?.download?.port;
  const portError =
    !byFields && downloadPort !== undefined && !(/^\d+$/.test(downloadPort) && Number(downloadPort) >= 1 && Number(downloadPort) <= 65535)
      ? t('nodes.manual.portInvalid')
      : null;
  const xhttpError = headerError ?? portError;
  const headerEdited = headers !== null && JSON.stringify(headers) !== JSON.stringify(xhttp?.headers ?? []);
  const session = useDialogSession();
  const [batchProgress, setBatchProgress] = useState<string | null>(null);
  const [batchErrors, setBatchErrors] = useState<string[]>([]);
  const [joinPick, setJoinPick] = useState<string[]>([]);
  const submitting = useRef<NodeDialog | null>(null);
  const [pendingDialog, setPendingDialog] = useState<NodeDialog | null>(null);
  // Why the last submit did not land; `id` changes with each refusal so the alert takes focus again.
  const [problem, setProblem] = useState<Problem | null>(null);
  const [refusedName, setRefusedName] = useState<string | null>(null);
  const [refusedLink, setRefusedLink] = useState<string | null>(null);
  const intervalSeconds = draftInterval(form.interval);
  const capabilities = useCapabilities().data;
  const resources = capabilities?.resources;
  const createOptions = resources?.providers.create_options;
  const changes = dialog?.kind === 'editProvider' ? providerChanges(form, dialog.entry, createOptions?.cache) : null;
  const edited = changes
    ? Object.values(changes).some(Boolean)
    : dialog?.kind === 'editNode'
      ? form.name !== dialog.entry.name || form.value !== dialog.entry.link
      : dialog?.kind === 'editChain'
        ? form.name !== dialog.entry.name || hops.join('\n') !== dialog.entry.hops.map(hop => hop.name).join('\n')
        : !!(form.name || form.value) || hops.some(Boolean) || JSON.stringify(draft) !== JSON.stringify(emptyNode(draft.protocol));
  const guard = useDraftGuard(
    !!dialog && (edited || headerEdited),
    () => {
      session.next();
      setDialog(null);
    },
    'config.draftNode'
  );
  const open = useCallback(
    (next: NodeDialog) => {
      session.next();
      setForm(blank);
      setBatchErrors([]);
      setJoinPick([]);
      setAddMode('link');
      setDraft(emptyNode());
      setHops(next.kind === 'editChain' ? next.entry.hops.map(hop => hop.name) : ['', '']);
      setBatchProgress(null);
      setRefusedName(null);
      setRefusedLink(null);
      setHeaders(null);
      setProblem(null);
      if (next.kind === 'editProvider')
        setForm({...blank, name: next.entry.tag, value: next.entry.url, agent: next.entry.ua ?? '', route: next.entry.route ?? ''});
      if (next.kind === 'editNode') setForm({...blank, name: next.entry.name, value: next.entry.link});
      if (next.kind === 'editChain') setForm({...blank, name: next.entry.name});
      setDialog(next);
    },
    [session]
  );
  const lang = useLang();
  const providers = useProviders(offered(resources, 'providers', {whileLoading: true}));
  const nodes = useNodes(offered(resources, 'nodes', {whileLoading: true}));
  const nodeList = useSteadyNodes(nodes.data);
  const names = useOutboundNames();
  const config = useConfig(offered(resources, 'config', {whileLoading: false}));
  const {refetch: refetchConfig} = config;
  const {refetch: refetchProviders} = providers;
  const {refetch: refetchNodes} = nodes;
  const reload = useCallback(() => {
    refetchProviders();
    refetchNodes();
    refetchConfig();
  }, [refetchProviders, refetchNodes, refetchConfig]);
  const removingBatch = useRef(false);
  const manageReload = useCallback(() => {
    if (!removingBatch.current) reload();
  }, [reload]);
  const manage = useNodeManage(manageReload);
  const refreshing = useProviderRefresh(reload);
  const refreshAll = useRefreshAll(providers, refreshing);
  const source = useMainSourceEdit();
  // A subscription is edited in whichever source declares it, and only in dae text this page knows how to write.
  const version = useVersion().data;
  const {daeText, nodeModule} = engineOf(version);
  const parsed =
    dialog?.kind === 'node' &&
    !byChain &&
    parseNodeLinks(
      nodeValue,
      (nodeList ?? []).map(node => node.name),
      t,
      engineOf(version).nodeLinkSchemes
    );
  const batch = parsed && parsed.multiple ? parsed : null;
  // honk's reading of the pasted links, where it offers one: asked of the link tab only.
  const previewOffer = honkResources(capabilities)?.node_link_preview;
  const preview = useLinkPreview(form.value, dialog?.kind === 'node' && addMode === 'link' && previewOffer?.available ? previewOffer : null);
  // A single link is named like a batch row: its #fragment, else its host.
  const newName = byFields ? draft.name.trim() : parsed && !batch ? (parsed.rows[0]?.name ?? '') : '';
  const sources = useMemo(() => config.data?.sources ?? [], [config.data]);
  const isComplete = useCompleteness(sources);
  const declared = useMemo(() => declaredSubscriptions(sources), [sources]);
  const groupsEverywhere = useMemo(() => [...new Set(sources.flatMap(item => readGroupEntries(item.content ?? '').map(entry => entry.name)))], [sources]);
  const subscriptionEdit = useSubscriptionEditor({
    dialog: dialog?.kind === 'editProvider' ? dialog : null,
    form,
    sources,
    declared,
    groups: groupsEverywhere,
    createOptions,
    lang,
    t
  });
  const editAction = useCallback(
    (item: ProviderRow, focus?: 'interval') => {
      if (!version || !resources) return null;
      const tag = item.configTag ?? item.sourceTag;
      const place = subscriptionPlace(tag ? (declared.get(tag) ?? []) : [], item, providers.data?.providers ?? []);
      if (!place) return null;
      const {source: origin, entry, unique} = place;
      const kind = subscriptionActionKind(unique, daeText, source.writable, origin, isComplete(origin));
      if (kind === null) return null;
      if (kind === 'edit') return {kind: 'edit' as const, run: () => open({kind: 'editProvider', item, source: origin, entry, focus})};
      return {kind: 'open' as const, run: () => go('config', within('', {tab: 'source', source: origin.id, line: String(entry.line)}))};
    },
    [version, resources, declared, providers.data, daeText, source.writable, isComplete, open, go]
  );
  const authored = useMemo(
    () =>
      sources
        .filter(item => item.kind === 'main' || item.kind === 'include')
        .flatMap(source => readNodeEntries(source.content).map(entry => ({source, entry}))),
    [sources]
  );
  const authoredChains = useMemo(
    () =>
      sources
        .filter(item => item.kind === 'main' || item.kind === 'include')
        .flatMap(source => readChainEntries(source.content).map(entry => ({source, entry}))),
    [sources]
  );
  // A proxy chain is written as text: created in the main source, edited in the one source that declares it.
  const mainSource = sources.find(item => item.kind === 'main');
  const chainCreate = !!mainSource && editableSource(daeText, source.writable, mainSource, isComplete(mainSource));
  const nodeEdit = useCallback(
    (node: Node) => {
      if (node.protocol === 'chain') {
        const own = authoredChains.filter(item => item.entry.name === node.name);
        if (own.length !== 1 || !editableSource(daeText, source.writable, own[0].source, isComplete(own[0].source))) return null;
        return () => open({kind: 'editChain', ...own[0]});
      }
      const own = authored.filter(item => item.entry.name === node.name);
      const inline = providers.data?.providers.some(provider => provider.id === node.provider_id && provider.kind === 'inline');
      if (!inline || own.length !== 1 || !editableSource(daeText, source.writable, own[0].source, isComplete(own[0].source))) return null;
      return () => open({kind: 'editNode', ...own[0]});
    },
    [authored, authoredChains, providers.data, daeText, source.writable, isComplete, open]
  );
  const chainHops = useCallback(
    (node: Node) => {
      const own = authoredChains.filter(item => item.entry.name === node.name);
      return own.length === 1 ? own[0].entry.hops.map(hop => hop.name) : null;
    },
    [authoredChains]
  );
  // Every source on this page is written through the one shared editor, so its busy flag covers each declaring source.
  const joinOwners = useMemo(() => joinableOwners(sources, isComplete, () => source.busy), [sources, isComplete, source.busy]);
  const joinable = useMemo(() => joinOwners.map(owner => owner.entry), [joinOwners]);
  // The add dialog offers custom groups only: a subscription, region or rule group takes its nodes from its own filters.
  const joinChoices = useMemo(() => joinable.filter(customGroup).map(entry => ({id: entry.name, label: entry.name})), [joinable]);
  const joinPicked = joinPick.filter(name => joinChoices.some(choice => choice.id === name));
  const nodeInInclude = useCallback(
    (node: Node) => !nodeModule && declaredInInclude([...authored, ...authoredChains].filter(item => item.entry.name === node.name)),
    [nodeModule, authored, authoredChains]
  );
  const providerInInclude = useCallback((item: ProviderRow) => declaredInInclude(item.sourceTag ? (declared.get(item.sourceTag) ?? []) : []), [declared]);
  const removableNodes = useMemo(() => {
    const inline = new Set((providers.data?.providers ?? []).filter(item => item.kind === 'inline').map(item => item.id));
    const managed = new Set<string>();
    if (nodeModule) {
      const elsewhere = new Set<string>();
      for (const places of [authored, authoredChains]) {
        for (const {source, entry} of places) (source.path === nodeModule ? managed : elsewhere).add(entry.name);
      }
      for (const name of elsewhere) managed.delete(name);
    }
    return new Map(
      (resources?.nodes.can_manage ? (nodeList ?? []) : [])
        .filter(
          node =>
            typeof node.provider_id === 'string' &&
            inline.has(node.provider_id) &&
            (nodeModule ? managed.has(node.name) : node.protocol !== 'chain' && !nodeInInclude(node))
        )
        .map(node => [node.id, node])
    );
  }, [providers.data, resources?.nodes.can_manage, nodeList, nodeInInclude, nodeModule, authored, authoredChains]);
  // honk's DELETE refuses a proxy chain, so a chain declared once in an editable main source is deleted as text.
  const removableChains = useMemo(
    () =>
      new Map(
        (resources?.nodes.can_manage ? (nodeList ?? []) : []).flatMap(node => {
          const own = authoredChains.filter(item => item.entry.name === node.name);
          return node.protocol === 'chain' &&
            own.length === 1 &&
            own[0].source.kind === 'main' &&
            editableSource(daeText, source.writable, own[0].source, isComplete(own[0].source))
            ? [[node.id, own[0]] as const]
            : [];
        })
      ),
    [resources?.nodes.can_manage, nodeList, authoredChains, daeText, source.writable, isComplete]
  );
  const currentRemovable = useRef(removableNodes);
  useLayoutEffect(() => {
    currentRemovable.current = removableNodes;
  }, [removableNodes]);
  // A node or chain that a group, chain or DNS upstream still names would leave that reference dangling.
  const referrersOf = useCallback(
    (name: string) => {
      if (nodeModule) return null;
      const labels = sources
        .flatMap(item => nodeReferrers(item.content, name))
        .map(by => (by.kind === 'dns' ? t('nodes.referrerDns', {name: by.name}) : by.name));
      return labels.length ? formatList(lang, [...new Set(labels)]) : null;
    },
    [nodeModule, sources, t, lang]
  );
  const removeBatch = useMemo(() => {
    const nodes: Node[] = [];
    const skipped: Array<{item: Node; line: string}> = [];
    for (const item of dialog?.kind === 'removeNodes' ? dialog.items : []) {
      const node = removableNodes.get(item.id);
      const names = node && referrersOf(node.name);
      if (names) skipped.push({item, line: t('nodes.referencedBy', {name: item.name, names})});
      else if (node) nodes.push(node);
    }
    return {nodes, skipped};
  }, [dialog, removableNodes, referrersOf, t]);
  const removeNodes = removeBatch.nodes;
  const entries = useMemo(() => uniqueEntries(declared), [declared]);
  const {list} = useMemo(() => providerRows(providers.data?.providers ?? [], nodeList ?? [], entries, t), [providers.data, nodeList, entries, t]);
  const params = useMemo(() => new URLSearchParams(query), [query]);
  const canAddProvider = resources?.providers.can_manage === true;
  useLayoutEffect(() => {
    if (params.get('add') !== 'subscription' || !resources) return;
    const frame = requestAnimationFrame(() => {
      const remaining = new URLSearchParams(params);
      remaining.delete('add');
      replaceRoute('nodes', remaining.toString());
      if (canAddProvider) open({kind: 'provider'});
    });
    return () => cancelAnimationFrame(frame);
  }, [params, resources, canAddProvider, open]);
  useLayoutEffect(() => {
    const id = params.get('editSubscription');
    const tag = params.get('editSubscriptionTag');
    if ((!id && !tag) || !providers.data || !config.data) return;
    const matches = tag ? list.filter(item => (item.configTag ?? item.sourceTag) === tag) : list.filter(item => item.id === id);
    const item = matches.length === 1 ? matches[0] : null;
    const action = item ? editAction(item, params.get('focus') === 'interval' ? 'interval' : undefined) : null;
    if (!action) return;
    const frame = requestAnimationFrame(() => {
      runSubscriptionAction(query, action);
    });
    return () => cancelAnimationFrame(frame);
  }, [params, providers.data, config.data, list, editAction, query]);
  const selectedId = selectedProvider(list, params.get('provider'));
  const provider = list.find(item => item.id === selectedId) ?? null;
  const owned = useMemo(() => {
    const owner = list.find(item => item.id === selectedId);
    return ownedNodes(nodeList ?? [], owner?.kind === 'builtin' || owner?.kind === 'unattributed' ? null : owner?.id, owner?.kind);
  }, [nodeList, list, selectedId]);
  // Keyed on the owners' names, so the rows survive a poll that moves only what the sources table counts.
  const owners = JSON.stringify([list.map(item => [item.id, item.displayName ?? item.name]), (providers.data?.providers ?? []).map(item => item.id)]);
  const sourceOf = useMemo(() => {
    const [names, ids] = JSON.parse(owners) as [Array<[string, string]>, string[]];
    return nodeSource(
      new Map(names),
      ids.map(id => ({id}))
    );
  }, [owners]);
  const {apply} = source;
  // A written group and an added subscription each offer the next place to look.
  const viewNodes = (id: string) => ({label: t('nodes.viewNodes'), onAction: () => go('nodes', within('', {provider: id})), closeOnAction: true});
  const joinExistingGroup = useCallback(
    (node: Node, group: string) => {
      if (!isWritableName(node.name)) {
        toast('negative', t('config.unquotable'));
        return;
      }
      go('policies', within('', {group, edit: '1', node: node.name}));
    },
    [go, t]
  );
  const addNode = useCallback(() => open({kind: 'node'}), [open]);
  // Joins the added nodes to the picked groups, one write per declaring source; the nodes stay added when it fails.
  const joinPickedGroups = async (names: string[]): Promise<'none' | 'ok' | 'failed'> => {
    if (!joinPicked.length || !names.length) return 'none';
    // Adding the nodes changed the configuration, so the groups are looked up in what the backend holds now.
    const fresh = await readConfigFresh(getApi(), new AbortController().signal).catch(() => null);
    refetchConfig();
    const byOrigin = new Map<string, {origin: ConfigSource; groups: string[]}>();
    for (const {entry, origin} of fresh
      ? joinableOwners(
          fresh.sources,
          () => true,
          () => false
        )
      : []) {
      if (joinPicked.includes(entry.name)) byOrigin.set(origin.id, {origin, groups: [...(byOrigin.get(origin.id)?.groups ?? []), entry.name]});
    }
    let failed = [...byOrigin.values()].reduce((n, item) => n + item.groups.length, 0) !== joinPicked.length;
    let detail: string | undefined;
    for (const {origin, groups} of byOrigin.values()) {
      const result = await apply(text => joinNodesToGroups(text, groups, names), origin);
      if (result.kind === 'ok') continue;
      failed = true;
      const problem = editProblem(result, sources, t);
      detail ??= problem?.lines?.length ? problem.lines.join('\n') : problem?.text;
    }
    if (!failed) return 'ok';
    toast('negative', t('nodes.joinFailed'), {detail});
    return 'failed';
  };
  const newGroup = useCallback(
    (node: Node) => {
      if (!isWritableName(node.name)) {
        toast('negative', t('config.unquotable'));
        return;
      }
      go('policies', within('', {new: '1', node: node.name}));
    },
    [go, t]
  );
  const removeNode = useCallback((item: Node) => open({kind: 'removeNode', item}), [open]);
  const removeSelectedNodes = useCallback((items: Node[], onRemoved: (id: string) => void) => open({kind: 'removeNodes', items, onRemoved}), [open]);
  // The query while this page is shown, null once it is left, so a late result can tell whether the person moved on.
  const shown = useRef<string | null>(query);
  useLayoutEffect(() => {
    shown.current = query;
    return () => {
      shown.current = null;
    };
  }, [query]);
  const submit = async (close: () => void) => {
    if (!dialog || submitting.current || !formValid) return;
    submitting.current = dialog;
    setPendingDialog(dialog);
    const isCurrent = session.start();
    const at = shown.current;
    // A list narrowed to the old name follows the rename.
    const follow = (from: string, to: string) => {
      if (isCurrent() && at !== null && shown.current === at && (params.has('node') || params.has('nodes') || params.get('q') === from)) {
        guard.clear();
        go('nodes', within(at, {q: to, node: null, nodes: null}), {replace: true});
      }
    };
    // A refusal after the dialog closed has nowhere inline to go.
    const refuse = (text: string, toastText = text, error?: unknown, kind: Notice['kind'] = 'negative', refused?: Pick<Notice, 'lines' | 'backend'>) => {
      if (isCurrent()) setProblem(prev => ({id: (prev?.id ?? 0) + 1, text, kind, lines: refused?.lines, backend: refused?.backend}));
      else toast(...editToast({kind, text: toastText, lines: refused?.lines, requestId: error === undefined ? undefined : requestIdOf(error), error}));
    };
    const refuseNotice = (problem: Notice) => refuse(noticeText(problem, t), noticeText(problem, t, false), problem.error, problem.kind, problem);
    try {
      if (dialog.kind === 'provider') {
        // The backend's label for a subscription may be opaque; the toast names it as the user did.
        const created = await manage.addProvider(providerCreate(form, createOptions));
        if (!created) return;
        const name = form.name.trim();
        if (isCurrent()) {
          guard.clear();
          close();
        }
        // The new row is selected once it exists, whatever its first refresh does, unless the person has since
        // chosen another row or page.
        if (at !== null && shown.current === at) go('nodes', within(at, {provider: created.id}), {replace: true});
        // The contract creates the provider unfetched; a refresh is what turns it into nodes.
        if (resources?.providers.can_refresh) {
          // The person never pressed this refresh, so a failure offers it again from the toast.
          const fetchAdded = () =>
            void refreshing.refresh(created.id).then(
              result => {
                if (!result) return;
                if ('degraded' in result) toast('warning', t('nodes.refreshedDegraded', {name}), {action: viewNodes(created.id)});
                else toast('positive', t('nodes.addedRefreshed', {name, n: result.node_count}), {action: viewNodes(created.id)});
              },
              error => toastFailure(error, t, t('nodes.addedRefreshFailed', {name}), {label: t('ui.retry'), onAction: fetchAdded, closeOnAction: true})
            );
          fetchAdded();
          return;
        }
        toast('positive', t('nodes.added', {name}), {action: viewNodes(created.id)});
        return;
      } else if (byChain) {
        const current = sources.find(item => item.id === (dialog.kind === 'editChain' ? dialog.source.id : mainSource?.id));
        if (!current || !current.writable || isComplete(current) !== true) {
          refuse(t('nodes.editNodeMissing'));
          return;
        }
        const next = {name: form.name.trim(), hops};
        const result = await apply(text => (dialog.kind === 'editChain' ? writeChainEntry(text, dialog.entry, next) : appendChainEntry(text, next)), current);
        const problem = editProblem(result, sources, t);
        if (problem) refuseNotice(problem);
        if (result.kind !== 'ok') return;
        reload();
        if (dialog.kind === 'editChain') follow(dialog.entry.name, next.name);
        const joined = dialog.kind === 'node' ? await joinPickedGroups([next.name]) : 'none';
        if (joined !== 'failed')
          toast(
            'positive',
            t(dialog.kind === 'editChain' ? 'nodes.edited' : joined === 'ok' ? 'nodes.addedJoined' : 'nodes.added', {
              name: next.name,
              groups: formatList(lang, joinPicked)
            })
          );
      } else if (dialog.kind === 'node' && batch) {
        const remaining = new Map(batch.rows.map(row => [row.id, row.link]));
        const valid = batch.rows.filter(row => !row.error);
        const errors: string[] = [];
        const addedNames: string[] = [];
        for (const [index, row] of valid.entries()) {
          if (!isCurrent()) break;
          setBatchProgress(t('nodes.addingBatch', {n: index + 1, total: valid.length}));
          try {
            if (!(await manage.addNode({name: row.name, link: row.link}))) break;
            addedNames.push(row.name);
            remaining.delete(row.id);
          } catch (error) {
            errors.push(`${row.name}: ${errorText(error, t)}`);
          }
        }
        const failed = errors.length + batch.rows.filter(row => row.error).length;
        toast(failed ? 'warning' : 'positive', t('nodes.batchAdded', {n: addedNames.length, failed}));
        await joinPickedGroups(addedNames);
        if (isCurrent()) {
          setForm(previous => ({
            ...previous,
            name: remaining.size === 1 ? batch.rows.find(row => remaining.has(row.id))!.name : previous.name,
            value: [...remaining.values()].join('\n')
          }));
          setBatchErrors(errors);
          if (!remaining.size) {
            guard.clear();
            close();
          }
        }
        return;
      } else if (dialog.kind === 'node') {
        const created = await manage.addNode({name: newName, link: nodeValue.trim()});
        if (!created) return;
        const joined = await joinPickedGroups([created.name]);
        if (joined === 'ok') toast('positive', t('nodes.addedJoined', {name: created.name, groups: formatList(lang, joinPicked)}));
        else if (joined === 'none') toast('positive', t('nodes.added', {name: created.name}));
      } else if (dialog.kind === 'editNode') {
        const current = sources.find(item => item.id === dialog.source.id);
        if (!current || !current.writable || isComplete(current) !== true) {
          refuse(t('nodes.editNodeMissing'));
          return;
        }
        const link = form.value.trim();
        const result = await apply(async (text, validate) => {
          // The link check and source write share one save reservation, even after this dialog closes.
          if (
            link !== dialog.entry.link &&
            offered(resources, 'config_validate', {whileLoading: false}) &&
            resources?.config_validate.modes?.includes('syntax')
          ) {
            const {diagnostics} = await validate({
              mode: 'syntax',
              sources: [{id: 'node', content: `node {\n  ${quote(form.name.trim())}: ${quote(link)}\n}\n`}]
            });
            // honk skips unreadable links with a warning; accepted declarations only warn with legacy-* codes.
            const rejected = diagnostics.find(row => row.level === 'error' || (row.level === 'warning' && !row.code.startsWith('legacy-')));
            if (rejected) throw new Error(t('nodes.linkRejected', {reason: oneLine(diagnosticMessage(rejected, t), t)}));
          }
          return writeNodeEntry(text, dialog.entry, {name: form.name.trim(), link});
        }, current);
        const problem = editProblem(result, sources, t);
        if (problem) refuseNotice(problem);
        if (result.kind !== 'ok') return;
        reload();
        follow(dialog.entry.name, form.name.trim());
        toast('positive', t('nodes.edited', {name: form.name.trim()}));
      } else if (dialog.kind === 'editProvider') {
        const tag = form.name.trim();
        if (!subscriptionEdit.source) {
          refuse(t(declared.get(dialog.entry.tag)?.length ? 'nodes.tagTaken' : 'nodes.editMissing'));
          return;
        }
        const result = await apply(subscriptionEdit.write, subscriptionEdit.source);
        const problem = editProblem(result, sources, t);
        if (problem) refuseNotice(problem);
        if (result.kind !== 'ok') return;
        refetchProviders();
        toast('positive', t('nodes.edited', {name: tag}));
      } else if (dialog.kind === 'removeNodes') {
        const remaining = new Map(removeNodes.map(node => [node.id, node]));
        const errors: string[] = [];
        const removed: string[] = [];
        removingBatch.current = true;
        try {
          for (const [index, item] of removeNodes.entries()) {
            if (!isCurrent() || shown.current === null) break;
            const node = currentRemovable.current.get(item.id);
            if (!node) {
              remaining.delete(item.id);
              dialog.onRemoved(item.id);
              continue;
            }
            setBatchProgress(t('nodes.deleteSelected', {n: `${index + 1}/${removeNodes.length}`}));
            try {
              if (!(await manage.removeNode(node.id))) break;
              removed.push(node.name);
              remaining.delete(node.id);
              dialog.onRemoved(node.id);
            } catch (error) {
              errors.push(`${node.name}: ${errorText(error, t)}`);
            }
          }
        } finally {
          removingBatch.current = false;
          reload();
        }
        // The dialog lists failures and referenced nodes while it is open; a toast carries them once it was closed.
        const closing = !isCurrent() || !remaining.size;
        const skipped = closing ? removeBatch.skipped.map(({line}) => line) : [];
        const lines = [...(removed.length ? [t('nodes.removed', {name: formatList(lang, removed)})] : []), ...skipped, ...(isCurrent() ? [] : errors)];
        if (lines.length) toast(errors.length || skipped.length ? 'warning' : 'positive', lines.join('\n'));
        if (isCurrent()) {
          setBatchErrors(errors);
          if (!remaining.size) {
            guard.clear();
            close();
          } else setDialog({...dialog, items: [...remaining.values(), ...removeBatch.skipped.map(({item}) => item)]});
        }
        return;
      } else if (dialog.kind === 'removeProvider') {
        if (blockers.length || checkingRemoval) return;
        if (!(await manage.removeProvider(dialog.item.id))) return;
        toast('positive', t('nodes.removed', {name: dialog.item.name}));
      } else {
        if (referrers) return;
        if (!nodeModule && dialog.item.protocol === 'chain') {
          const chain = removableChains.get(dialog.item.id);
          if (!chain) {
            refuse(t(nodeInInclude(dialog.item) ? 'nodes.removeInclude' : 'nodes.editNodeMissing'));
            return;
          }
          const result = await apply(text => removeChainEntry(text, chain.entry), chain.source);
          const problem = editProblem(result, sources, t);
          if (problem) refuseNotice(problem);
          if (result.kind !== 'ok') return;
          reload();
        } else if (!(await manage.removeNode(dialog.item.id))) return;
        toast('positive', t('nodes.removed', {name: dialog.item.name}));
      }
      if (isCurrent()) {
        guard.clear();
        close();
      }
    } catch (error) {
      if (isCurrent() && dialog.kind === 'node' && error instanceof ApiError && error.code === 'state_conflict') setRefusedName(newName);
      else if (isCurrent() && dialog.kind === 'node' && error instanceof ApiError && error.code === 'unsupported_value') setRefusedLink(nodeValue.trim());
      else refuse(errorText(error, t), errorText(error, t, false), error);
    } finally {
      submitting.current = null;
      setPendingDialog(null);
      setBatchProgress(null);
    }
  };
  const removing = dialog?.kind === 'removeProvider' || dialog?.kind === 'removeNode' || dialog?.kind === 'removeNodes';
  const dialogTitle =
    dialog === null
      ? ''
      : dialog.kind === 'provider'
        ? t('nodes.addProvider')
        : dialog.kind === 'node'
          ? t('nodes.addNode')
          : dialog.kind === 'editNode' || dialog.kind === 'editChain'
            ? t(dialog.kind === 'editNode' ? 'nodes.editNodeTitle' : 'nodes.proxyChain.editTitle', {name: dialog.entry.name})
            : dialog.kind === 'editProvider'
              ? t('nodes.editProviderTitle', {name: dialog.entry.tag})
              : dialog.kind === 'removeNodes'
                ? t('nodes.deleteSelected', {n: removeNodes.length})
                : t(dialog.kind === 'removeProvider' ? 'nodes.removeProviderTitle' : 'nodes.removeNodeTitle', {name: dialog.item.name});
  const agentKey = agentProblem(form.agent, false);
  const agentError = agentKey && t(agentKey);
  const intervalKey = intervalProblem(form.interval);
  const intervalError = intervalKey && t(intervalKey);
  // Removing a subscription, or renaming it where the write cannot carry every filter along, would leave the groups
  // whose filters name it matching nothing, or everything once a last filter goes, so both wait until those groups
  // are changed on the Policies page.
  const removal = subscriptionRemoval(config.data?.sources, config.loading, dialog?.kind === 'removeProvider' ? dialog.item : null);
  const blockedTag = dialog?.kind === 'removeProvider' && dialog.item.kind === 'subscription' ? dialog.item.name : subscriptionEdit.blockedTag;
  const blockers =
    dialog?.kind === 'editProvider' && blockedTag !== null
      ? [...new Set(sources.flatMap(item => groupsNamingTag(item.content, blockedTag)))]
      : removal.blockers;
  const checkingRemoval = removal.checking;
  const referrers = dialog?.kind === 'removeNode' ? referrersOf(dialog.item.name) : null;
  const nodeState = dialog?.kind === 'editNode' ? nodeEditState(sources, dialog.source, dialog.entry, nodeList ?? [], form, t) : null;
  const chainState = byChain ? chainEditState(sources, dialog?.kind === 'editChain' ? dialog : null, nodeList ?? [], {name: form.name, hops}, t) : null;
  const hopChoices = useMemo(() => chainHopChoices(nodeList ?? [], t), [nodeList, t]);
  const nodeNameError =
    nodeState?.nameError ??
    (dialog?.kind === 'node' && newName && (refusedName === newName || nodeList?.some(node => node.name === newName)) ? t('nodes.nameTaken') : null) ??
    (byFields && !isQuotable(newName) ? t('config.unquotable') : null);
  const linkRefused = dialog?.kind === 'node' && refusedLink === nodeValue.trim();
  const linkError = batch
    ? batch.error
    : dialog?.kind === 'node'
      ? linkRefused
        ? t('nodes.linkRefused')
        : nodeLinkError(nodeValue, t, engineOf(version).nodeLinkSchemes)
      : (nodeState?.linkError ?? null);
  const nodeFormValid = batch
    ? !batch.error && batch.rows.some(row => !row.error)
    : dialog?.kind === 'editNode'
      ? nodeState!.valid && !xhttpError
      : dialog?.kind === 'editProvider'
        ? subscriptionEdit.valid
        : dialog?.kind === 'provider'
          ? nodeFormReason('provider', form.name, form.value, t) === null && !agentError && intervalSeconds !== null
          : dialog?.kind === 'node'
            ? newName !== '' && !!nodeValue.trim() && nodeFormReason('node', newName, nodeValue, t) === null && !nodeNameError && !linkError && !xhttpError
            : dialog?.kind === 'removeNodes'
              ? removeNodes.length > 0
              : dialog?.kind !== 'removeNode' || !nodeModule || removableNodes.has(dialog.item.id);
  const formValid = chainState ? chainState.valid : nodeFormValid;
  const subscription: SubscriptionDraft = {name: form.name, url: form.value, interval: form.interval, agent: form.agent, cache: form.cache, route: form.route};
  // A new subscription shows each option the backend lists, with its default preselected or as the placeholder; an
  // edit writes the options in the declaring source.
  const subscriptionFields: SubscriptionFieldSet = subscriptionEdit.fields ?? {
    interval: createOptions?.update_interval,
    agent: createOptions?.user_agent === undefined ? undefined : {fallback: createOptions.user_agent},
    cache: createOptions?.cache
  };
  const providerTable = useProviderTable({
    rows: list,
    names,
    loading: providers.loading && !providers.data,
    selected: selectedId,
    onSelect: id => {
      if (!id) return;
      const next = new URLSearchParams(query);
      next.set('provider', id);
      if (next.has('node') || next.has('nodes')) {
        next.delete('node');
        next.delete('nodes');
        next.delete('q');
      }
      // A source is always selected, so switching it rewrites the entry rather than stacking one per row.
      go('nodes', next.toString(), {replace: true});
    },
    canManage: !!resources?.providers.can_manage,
    canRefresh: !!resources?.providers.can_refresh,
    busy: !!manage.busy,
    source,
    entries,
    refresh: refreshing,
    refreshAll,
    onAdd: () => open({kind: 'provider'}),
    onRemove: item => open({kind: 'removeProvider', item}),
    inInclude: providerInInclude,
    editAction
  });
  const nodeTable = useNodeTable({
    nodes: owned,
    all: nodeList ?? [],
    sourceOf,
    providers: providers.data?.providers ?? [],
    names,
    loading: nodes.loading && !nodes.data,
    label: provider ? t('nodes.of', {name: provider.displayName ?? provider.name}) : t('nav.nodes'),
    scope: provider && list.length > 1 ? t('nodes.scope', {name: provider.displayName ?? provider.name}) : null,
    scopeKey: selectedId ?? '',
    scopePending: providers.loading && !providers.data,
    multiple: list.length > 1,
    query: params.get('q'),
    groupQuery: params.get('group'),
    clearNodes: () => go('nodes', within(query, {node: null, nodes: null, q: null}), {replace: true}),
    nodeIds: (() => {
      try {
        const ids: unknown = JSON.parse(params.get('nodes') ?? '[]');
        return params.get('node') ? [params.get('node')!] : Array.isArray(ids) && ids.every(id => typeof id === 'string') ? ids : [];
      } catch {
        return [];
      }
    })(),
    source,
    joinable,
    canManage: !!resources?.nodes.can_manage,
    batchNodes: removableNodes,
    shareLinks: honkResources(capabilities)?.node_share_link?.available === true,
    busy: !!manage.busy || pendingDialog?.kind === 'removeNodes',
    reload: refetchNodes,
    joinGroup: joinExistingGroup,
    onAdd: addNode,
    onNewGroup: newGroup,
    onRemove: removeNode,
    onRemoveSelected: removeSelectedNodes,
    inInclude: nodeInInclude,
    edit: nodeEdit,
    chainHops
  });
  const tabs = nodesTabs(resources);
  return {
    tabs: tabs.map(tab => ({id: tab.id, label: t(tab.titleKey)})),
    tab: pickTab(
      query,
      tabs.map(tab => tab.id),
      'list'
    ),
    setTab: (next: string) => go('nodes', tabQuery(query, next, 'list')),
    providerTable,
    nodeTable,
    // No subscription and no node yet: the list gives way to a line saying so and Add subscription.
    noSources: noNodeSources(providers.data?.providers, nodes.data),
    addProvider: resources?.providers.can_manage ? () => open({kind: 'provider'}) : null,
    addNode: resources?.nodes.can_manage ? addNode : null,
    error: providers.error ?? nodes.error,
    reload,
    dialog,
    setDialog: (next: NodeDialog | null) => {
      session.next();
      setProblem(null);
      setDialog(next);
    },
    problem,
    form,
    batch,
    preview,
    batchErrors: dialog?.kind === 'removeNodes' ? [...removeBatch.skipped.map(({line}) => line), ...batchErrors] : batchErrors,
    joinChoices,
    joinPicked,
    setJoinPicked: (next: string[]) => {
      if (submitting.current !== dialog) setJoinPick(next);
    },
    removeNodes,
    setForm: (next: typeof form) => {
      if (submitting.current !== dialog) setForm(next);
    },
    setNodeLink: (value: string) => {
      if (submitting.current === dialog) return;
      setHeaders(null);
      setBatchErrors([]);
      setForm(previous => ({...previous, value}));
    },
    addMode,
    setAddMode: (next: typeof addMode) => {
      if (submitting.current !== dialog) setAddMode(next);
    },
    chainCreate,
    chain: chainState && {
      name: form.name,
      // A new chain's empty name waits for the footer's reason, as a pasted link's does.
      nameError: (form.name || dialog?.kind === 'editChain' ? chainState.nameError : null) ?? undefined,
      hops,
      hopErrors: chainState.hopErrors,
      reason: chainState.reason,
      choices: hopChoices,
      onName: (name: string) => {
        if (submitting.current !== dialog) setForm({...form, name});
      },
      onHops: (next: string[]) => {
        if (submitting.current !== dialog) setHops(next);
      }
    },
    draft,
    nodeValue,
    linkSchemes: engineOf(version).nodeLinkSchemes,
    setDraftField: (key: string, value: string) => {
      // Another protocol keeps the name and address; its credentials and options start from its own defaults.
      if (submitting.current === dialog) return;
      setDraft(previous => {
        if (key !== 'protocol') return settle({...previous, [key]: value});
        const next = emptyNode(isProtocol(value) ? value : undefined);
        // A port left at the old protocol's default follows to the new one's.
        const port = previous.port === emptyNode(previous.protocol).port ? next.port : previous.port;
        return {...next, name: previous.name, host: previous.host, port};
      });
    },
    xhttp: !batch && xhttp && {...xhttp, headers: headerRows},
    headerDuplicates,
    xhttpPortError: portError ?? undefined,
    setXhttp: (change: XhttpChange) => {
      if (submitting.current === dialog) return;
      if (change.headers !== undefined) setHeaders(change.headers);
      setForm(previous => ({...previous, value: writeXhttp(previous.value, change)}));
    },
    removing,
    dialogTitle,
    formValid,
    newName,
    nodeNameError,
    nodeLinkError: linkError,
    linkRefused,
    formReason: batch
      ? batch.error
      : dialog?.kind === 'editNode'
        ? (nodeState!.reason ?? xhttpError)
        : dialog?.kind === 'editProvider'
          ? // A name error is shown on its field alone.
            subscriptionEdit.reason
          : (nodeNameError ??
            linkError ??
            (dialog?.kind === 'node' && !nodeValue.trim()
              ? t(byFields ? 'nodes.manual.incomplete' : 'nodes.linkInvalid')
              : nodeFormReason(dialog?.kind, dialog?.kind === 'node' ? newName : form.name, dialog?.kind === 'node' ? nodeValue : form.value, t)) ??
            xhttpError ??
            agentError ??
            intervalError),
    submit,
    pending: dialog !== null && pendingDialog === dialog,
    // A write abandoned by Cancel still holds the node actions until it settles, so no dialog can submit meanwhile.
    submitting: pendingDialog !== null,
    submitLabel:
      batchProgress ??
      (removing
        ? dialog.kind === 'removeNodes'
          ? t('nodes.deleteSelected', {n: removeNodes.length})
          : t('nodes.remove', {name: dialog.item.name})
        : dialog?.kind === 'editProvider' || dialog?.kind === 'editNode' || dialog?.kind === 'editChain'
          ? t('policy.save')
          : t('nodes.add')),
    editOptions: subscriptionEdit.options,
    renameGroups: subscriptionEdit.renameGroups,
    referenced:
      blockers.length && blockedTag !== null
        ? {text: t('nodes.referenced', {groups: formatList(lang, blockers), name: blockedTag}), href: href('policies')}
        : referrers && dialog?.kind === 'removeNode'
          ? {text: t('nodes.referencedBy', {name: dialog.item.name, names: referrers}), href: null}
          : null,
    checkingRemoval,
    renameFrom: dialog?.kind === 'editProvider' ? dialog.entry.tag : '',
    updateGroups: subscriptionEdit.updateGroups,
    setUpdateGroups: (next: boolean) => {
      if (submitting.current !== dialog) subscriptionEdit.setUpdateGroups(next);
    },
    subscription,
    setSubscription: (next: SubscriptionDraft) => {
      if (submitting.current !== dialog) setForm({...form, ...next, value: next.url});
    },
    subscriptionFields,
    subscriptionErrors: {
      ...(dialog?.kind === 'editProvider'
        ? subscriptionEdit.errors
        : {name: subscriptionNameError(form.name.trim(), t), agent: agentError, url: subscriptionUrlError(form.value, t)}),
      interval: intervalError
    }
  };
}
