import {useMemo, useRef, useState, useEffect} from 'react';
import {formatList, useLang, useT} from '../../../i18n';
import {offered} from '../../../api/capabilities';
import {useCapabilities, useNodes, useProviders, useVersion} from '../../../store';
import {engineOf} from '../../../api/engines';
import {useConfig} from '../../../store/config';
import {readSubscriptionEntries} from '../../../dae/subscriptions';
import {
  groupFilterDraft,
  groupFilterText,
  groupFilterTexts,
  newGroupCondition,
  newGroupFilter,
  type GroupFilterDraft,
  type GroupConditionRow,
  type GroupConditionKind
} from '../../../dae/groupConditions';
import {describeFilters, isWritableName, writeDaeGroupEntry} from '../../../dae/groups';
import {
  includeChoices,
  includesEveryNode,
  setEveryNode,
  retainedIncludes,
  advancedFilter,
  recogniseInclude,
  noNodes as noMembers,
  editMembership,
  selectedIncludes,
  setIncludes,
  type IncludeKind
} from './groupIncludes';
import {draftMembers} from './draftMembers';
import {subscriptionSources} from '../view';
import {declaredSubscriptions, uniqueEntries} from '../../shared/subscriptionEntries';
import {nameText, readGroupEntries, writeGroupEntry, type GroupEntry, type GroupEntryUpdate} from '../../../dae/groups';
import {href} from '../../../shell/route';
import {unquote} from '../../../dae/text';
import type {EditResult, MainSourceEdit} from '../../../store/mainSource';
import {editProblem, editToast} from '../../shared/pending';
import type {ConfigSource, Group, GroupCreate, Node} from '../../../api/model';
import {toast, type Problem} from '../../../ui/ui';
import {useDialogSession, useDraftGuard} from '../../../shell/draft';
import {LocalError, noticeText} from '../../../api/error';
import {groupEditSafe, groupNameError, manualPolicy, policyChoices, policyLabel} from '../../shared/policyText';
import {daeConditionKind, daePolicyValid, groupGrammar, indexedPolicy, policyKind} from '../../../dae/vocab';
import type {SearchSection} from '../../../ui/SearchSelect';
import type {CheckboxChoice} from '../../../ui/CheckboxSet';
import {
  editBlocked,
  exitSections,
  finalSections,
  finalExcluded,
  groupConfigLabels,
  memberSections,
  routeChoiceId,
  routeChoiceValue,
  routeFields,
  routeValue,
  routeWritable,
  type GroupOwner,
  type OutboundCatalogue,
  type RouteField
} from '../../shared/groupText';
import {addAlternative, changeTerm, conditionTerms, kindChoices, removeAlternative} from './groupTerms';
import {mergeGroupRetry} from './groupMerge';
import {memberIds} from './memberIds';

const conditionLabels = {
  nameKeyword: 'group.filterKind.nameKeyword',
  nameRegex: 'group.filterKind.nameRegex',
  nameExact: 'group.filterKind.nameExact',
  subtag: 'group.filterKind.subtag',
  subtagKeyword: 'group.filterKind.subtagKeyword',
  subtagRegex: 'group.filterKind.subtagRegex'
} as const;

export type GroupDialogView = {
  title: string;
  name: {value: string; error: string | null; change: (value: string) => void} | null;
  submitLabel: string;
  open: boolean;
  dismiss: () => void;
  discard: {isOpen: boolean; onCancel: () => void; onConfirm: () => void};
  // Open on the file's declaration; false while the dialog only shows the group's configuration.
  editing: boolean;
  // Whether the dialog can open on the declaration; when it cannot, it opens read-only (`view`).
  editable: boolean;
  disabled: boolean;
  // Why the declaration cannot be edited.
  tip?: string;
  busy: boolean;
  // Why the last save did not land; `id` changes with each refusal so the alert takes focus again.
  problem: Problem | null;
  // Set once the group being edited is gone from the list, removed or renamed elsewhere: the edits stay to copy, unsaved.
  removed: string | null;
  picker: {selected: string; items: Array<{id: string; label: string; desc?: string}>};
  index: {value: string; change: (value: string) => void} | null;
  // Why the members are read-only when editing, or picked one by one when creating; null when the file's filters are edited.
  memberNote: string | null;
  nestedGroups: boolean;
  membershipFilters: string[] | null;
  invalid: boolean;
  filters: Array<{
    id: number;
    value: string;
    rows: Array<{
      id: number;
      negate: boolean;
      removable: boolean;
      setNegate: (negate: boolean) => void;
      remove: () => void;
      addAlternative: () => void;
      terms: Array<{
        id: number;
        kind: GroupConditionKind;
        value: string;
        first: boolean;
        kinds: Array<{id: GroupConditionKind; label: string}>;
        setKind: (kind: GroupConditionKind) => void;
        setValue: (value: string) => void;
        remove: (() => void) | null;
      }>;
    }> | null;
    error: boolean;
    label: string;
    removeLabel: string;
    change: (value: string) => void;
    remove: () => void;
    addRow: () => void;
  }>;
  includes: {
    choices: Record<IncludeKind, CheckboxChoice[]>;
    nodeSummary: string;
    groupSummary: string;
    selected: Record<IncludeKind, string[]>;
    change: (kind: IncludeKind, value: string[]) => void;
    count: string;
    names: string[];
    everyNode: boolean;
    changeEveryNode: (value: boolean) => void;
    advanced: boolean;
    tags: Array<{id: string; label: string; nodeName: boolean; removeLabel: string; remove: () => void}>;
    stillIn: string;
  };
  // The default member and final outbound pickers under the filters, each only when the group offers it.
  nodesHref?: string;
  undo: () => void;
  canUndo: boolean;
  routes: Array<{
    id: RouteField;
    label: string;
    description: string;
    searchLabel: string;
    value: string;
    sections: SearchSection[];
    change: (id: string) => void;
  }>;
  // The group's exit node picker, offered only on honk.
  exit: {label: string; description: string; searchLabel: string; value: string; sections: SearchSection[]; change: (id: string) => void} | null;
  show: (filters?: string[]) => void;
  // Opens the dialog read-only, on the group's configuration alone.
  view: () => void;
  close: () => void;
  setPolicy: (value: string) => void;
  add: () => void;
  save: (close: () => void) => void;
  interrupt: boolean | null | undefined;
  setInterrupt: (value: boolean) => void;
};
// Where the group is declared, and whether that source's text is complete and the configuration read.
export type PolicyDeclaration = {owner: GroupOwner | undefined; complete: boolean | undefined; loaded: boolean; error: Error | null};
// What the default member and final outbound pickers offer: the live group, its members as their tiles show them,
// and every outbound a final can name.
type RouteContext = {g: Group | undefined; members: Parameters<typeof memberSections>[0]; outbounds: OutboundCatalogue};
const noNodes: Node[] = [];
const noFilters: string[] = [];
const routeHelp = {default_member_id: 'policy.defaultMemberHelp', final_outbound: 'policy.finalOutboundHelp'} as const;
// The file's key for each field, as the draft holds it.
const routeKeys = {default_member_id: 'default', final_outbound: 'final'} as const;
// `origin` is the source the dialog opened on, so a change on disk refuses the first save; once refused, a save goes against the source as it is
// declared then, since the sources are read again after a refusal. `opened` is the entry as the dialog opened on it, null when creating.
// `byApi`: the group is created through `post`, decided when the dialog opens so a poll cannot change what the form offers.
type Draft = {
  name: string;
  byApi?: boolean;
  origin: ConfigSource | null;
  opened: GroupEntry | null;
  refused: boolean;
  policy: string | null;
  filters: GroupFilterDraft[];
  default: string | null;
  final: string | null;
  exit: string | null;
  interrupt: string | null;
};
type Input =
  | {mode: 'edit'; name: string; source: MainSourceEdit; declaration: PolicyDeclaration; context: RouteContext; gone?: boolean}
  | {
      mode: 'create';
      source: Pick<MainSourceEdit, 'main' | 'writable' | 'busy' | 'apply'>;
      taken: ReadonlySet<string>;
      outbounds: OutboundCatalogue;
      nodes: Node[];
      onCreated?: (name: string) => void;
      // Creates the group through the backend, by member ids; `needed` when the main source cannot be written as text.
      post?: {needed: boolean; groups: Array<{id: string; name: string}>; create: (body: GroupCreate) => Promise<EditResult>};
    };
export function useGroupDialog(input: Input): GroupDialogView {
  const t = useT();
  const lang = useLang();
  const {source} = input;
  const creating = input.mode === 'create';
  const name = creating ? '' : input.name;
  const declaration = creating ? null : input.declaration;
  const context = creating ? {g: undefined, members: [], outbounds: input.outbounds} : input.context;
  const owner = declaration?.owner;
  const declared = owner === 'ambiguous' ? undefined : owner;
  const entry = declared?.entry;
  const blocked = declaration ? editBlocked(owner, declaration, t) : null;
  const [draft, setDraft] = useState<Draft | null>(null);
  const post = input.mode === 'create' && (draft ? draft.byApi : input.post?.needed) ? input.post : undefined;
  const removed = draft && input.mode === 'edit' && input.gone ? t('policy.groupRemoved') : null;
  const [history, setHistory] = useState<Draft[]>([]);
  const [viewing, setViewing] = useState(false);
  const busy = source.busy;
  const resources = useCapabilities().data?.resources;
  const engine = engineOf(useVersion().data);
  const {strict: dae, policies} = groupGrammar[engine.id];
  const nestedGroups = !dae && (context.g?.capabilities.supports_nested_groups ?? true);
  const indexed = dae ? indexedPolicy(draft?.policy ?? null) : null;
  const selectedPolicy = indexed?.[1] ?? draft?.policy ?? policies[0];
  const exitShown = engine.daeText && !post;
  const allNodes = useNodes(!!draft && offered(resources, 'nodes', {whileLoading: false}));
  const providers = useProviders(!!draft && offered(resources, 'providers', {whileLoading: false}));
  const config = useConfig(!!draft && offered(resources, 'config', {whileLoading: false}));
  const declaredTags = useMemo(
    () => (config.data?.sources ?? []).flatMap(source => readSubscriptionEntries(source.content).map(entry => entry.tag)),
    [config.data]
  );
  const nodes = draft ? (allNodes.data ?? (creating ? input.nodes : noNodes)) : noNodes;
  const filters = useMemo(() => (draft ? groupFilterTexts(draft.filters) : noFilters), [draft]);
  const quickFilters = draft ? groupFilterTexts(draft.filters.filter(filter => !advancedFilter(filter))) : noFilters;
  const selected = {
    region: selectedIncludes(quickFilters, 'region'),
    subscription: selectedIncludes(quickFilters, 'subscription'),
    node: selectedIncludes(quickFilters, 'node'),
    group: selectedIncludes(quickFilters, 'group')
  };
  let memberCount: number | undefined;
  if (indexed) {
    if (!creating) memberCount = context.g?.members.length;
    else if (!filters.length) memberCount = allNodes.data?.length;
    else if (filters.length === 1 && filters[0] === noMembers) memberCount = 0;
    // An expression or subscription may add members beyond the explicit node choices.
    else if (filters.every(filter => recogniseInclude(filter)?.kind === 'node')) memberCount = selectedIncludes(filters, 'node').length;
  }
  const invalid =
    !!draft &&
    (draft.filters.some(filter => groupFilterText(filter) === null) ||
      (dae && draft.policy !== entry?.policy && !daePolicyValid(draft.policy)) ||
      (!!indexed && memberCount !== undefined && Number(indexed[2]) >= memberCount));
  // Each node's subscription by node id, named as the member tiles name it.
  const nodeSources = useMemo(
    () => subscriptionSources(providers.data?.providers ?? [], nodes, uniqueEntries(declaredSubscriptions(config.data?.sources ?? []))),
    [providers.data, nodes, config.data]
  );
  const choices = useMemo(
    () => includeChoices(filters, nodes, providers.data?.providers ?? [], lang, declaredTags, !dae, nodeSources),
    [filters, nodes, providers.data, lang, declaredTags, dae, nodeSources]
  );
  const routes: RouteField[] =
    dae || post
      ? []
      : creating
        ? manualPolicy(draft?.policy ?? null)
          ? ['default_member_id', 'final_outbound']
          : ['final_outbound']
        : routeFields(context.g, draft?.policy ?? null);
  // The entry's keys the save writes as names.
  const nameKeys = [...routes.map(id => routeKeys[id]), ...(exitShown ? (['exit'] as const) : [])];
  const members = !dae && draft && manualPolicy(draft.policy) ? draftMembers(filters, nodes, t, nodeSources) : creating ? [] : context.members;
  const groupName = creating ? (draft?.name.trim() ?? '') : (draft?.name ?? '');
  const excluded = finalExcluded(groupName, context.outbounds.links);
  const [tried, setTried] = useState(false);
  const saving = useRef(false);
  const nameProblem = creating && draft ? groupNameError(draft.name.trim(), input.taken, t, dae) : null;
  const session = useDialogSession();
  // Leaving the page ends the session, as Cancel does.
  useEffect(() => session.next, [session]);
  const [problem, setProblem] = useState<GroupDialogView['problem']>(null);
  const refuse = (text: string, kind?: Problem['kind'], refused?: Pick<Problem, 'lines' | 'backend'>) =>
    setProblem(prev => ({id: (prev?.id ?? 0) + 1, text, kind, lines: refused?.lines, backend: refused?.backend}));
  const dirty =
    !!draft &&
    ((creating && !!draft.name) ||
      (!creating && draft.interrupt !== entry?.interrupt) ||
      draft.policy !== (creating ? policies[0] : entry?.policy) ||
      invalid ||
      JSON.stringify(filters) !== JSON.stringify(creating ? [] : entry?.filters) ||
      nameKeys.some(key => draft[key] !== routeValue(entry?.[key] ?? null)));
  const [discarding, setDiscarding] = useState(false);
  const guard = useDraftGuard(
    dirty,
    () => {
      session.next();
      setDraft(null);
      setProblem(null);
      setDiscarding(false);
    },
    'config.draftGroup'
  );
  const close = () => {
    session.next();
    setProblem(null);
    guard.clear();
    setDraft(null);
    setViewing(false);
    setDiscarding(false);
  };
  // The request that creates the group by ids, or null once the form says why there is none.
  const postBody = (policy: string, groups: Array<{id: string; name: string}>): GroupCreate | null => {
    const {ids, unclear} = memberIds(selected, nodes, groups);
    if (unclear.length) refuse(t('group.memberUnclear', {names: formatList(lang, unclear)}));
    else if (!ids.length) refuse(t('group.membersRequired'));
    else {
      const kind = policyKind(policy)!;
      return {name: groupName, policy: {kind, native: kind}, member_ids: ids};
    }
    return null;
  };
  const save = (close: () => void) => {
    if (!draft || removed || source.busy || saving.current) return;
    setTried(true);
    if (nameProblem || invalid) return;
    const filters = groupFilterTexts(draft.filters).filter(f => f.trim());
    // A retry merges into the group as read again.
    const mine = {filters, policy: draft.policy, interrupt: draft.interrupt, default: draft.default, final: draft.final, exit: draft.exit};
    const retry = draft.refused && draft.opened ? mergeGroupRetry(mine, draft.opened, entry, nameKeys) : null;
    if (retry?.kind === 'gone') {
      refuse(t('policy.editReopen'));
      return;
    }
    const written = {default: entry?.default ?? null, final: entry?.final ?? null, exit: entry?.exit ?? null};
    if (
      !groupEditSafe(filters, draft.policy, entry) ||
      !nameKeys.every(key => routeWritable(draft[key], written[key])) ||
      (creating && draft.final !== null && excluded.has(draft.final))
    ) {
      refuse(t('policy.editUnsafe'));
      return;
    }
    const group = creating ? draft.name.trim() : draft.name;
    const update: GroupEntryUpdate = {filters, policy: draft.policy, ...(!creating && !dae ? {interrupt: draft.interrupt} : {})};
    for (const key of nameKeys) Object.assign(update, {[key]: nameText(draft[key], written[key])});
    if (retry?.kind === 'conflict') {
      refuse(t('policy.editReopen'));
      return;
    }
    if (retry?.kind === 'merge') Object.assign(update, retry.keep);
    const current = session.start();
    const origin = draft.refused ? (creating ? source.main : declared?.origin) : draft.origin;
    if (dae && (!origin || !engine.routing?.readable?.(origin.content))) {
      refuse(t('policy.editUnsafe'));
      return;
    }
    const body = post ? postBody(selectedPolicy, post.groups) : null;
    if (post && !body) return;
    saving.current = true;
    const sent = body
      ? post!.create(body)
      : source.apply(text => {
          if (creating && readGroupEntries(text).some(entry => entry.name === group)) throw new LocalError('group.takenName');
          return dae ? writeDaeGroupEntry(text, group, update) : writeGroupEntry(text, group, update);
        }, origin ?? undefined);
    void sent
      .then(result => {
        const open = current();
        if (result.kind === 'ok') {
          if (open) {
            guard.clear();
            close();
            if (creating && input.onCreated) input.onCreated(group);
          }
          toast('positive', t('policy.updated', {name: group}));
        }
        const problem = editProblem(result, config.data?.sources ?? [], t);
        // A refusal after the dialog closed has nowhere inline to go.
        if (problem) {
          if (open) {
            refuse(noticeText(problem, t), problem.kind, problem);
            setDraft(prev => (prev ? {...prev, refused: true} : prev));
          } else toast(...editToast(problem));
        }
      })
      .finally(() => {
        saving.current = false;
      });
  };
  // Edits wait while a save is in flight; what was submitted is what the outcome describes.
  const edit = (update: (prev: NonNullable<typeof draft>) => NonNullable<typeof draft>) => {
    if (!source.busy && !saving.current && draft) {
      const next = update(draft);
      if (JSON.stringify(next) === JSON.stringify(draft)) return;
      setHistory(previous => [...previous, draft]);
      setDraft(next);
    }
  };
  return {
    title: creating ? t('group.newGroup') : t(draft ? 'policy.editTitle' : 'policy.viewTitle', {name}),
    name:
      creating && draft
        ? {value: draft.name, error: tried || draft.name.trim() ? nameProblem : null, change: value => edit(prev => ({...prev, name: value}))}
        : null,
    submitLabel: t(creating ? 'group.create' : 'policy.save'),
    open: !!draft || viewing,
    editing: !!draft,
    editable: !!draft || (source.writable && blocked === null),
    disabled: busy,
    tip: blocked ?? (source.writable ? undefined : t('group.readOnly')),
    busy,
    problem,
    removed,
    picker: dae
      ? {selected: selectedPolicy, items: policies.map(id => ({id, label: t('ui.aside', {text: policyLabel(id, t, engine.id), note: id})}))}
      : policyChoices(draft?.policy ?? null, t),
    index:
      dae && (selectedPolicy === 'fixed' || manualPolicy(selectedPolicy, engine.id))
        ? {
            value: indexed?.[2].trim() ?? '',
            change: value => {
              if (/^\d*$/.test(value)) edit(prev => ({...prev, policy: selectedPolicy === 'select' && !value ? 'select' : `${selectedPolicy}(${value})`}));
            }
          }
        : null,
    memberNote: post ? t('group.secretMembers') : null,
    nestedGroups,
    membershipFilters: draft ? filters : (entry?.filters ?? null),
    invalid,
    filters: (draft?.filters ?? []).filter(advancedFilter).map((filter, index, fields) => {
      const update = (change: (filter: GroupFilterDraft) => GroupFilterDraft) =>
        edit(prev => ({...prev, filters: prev.filters.map(item => (item.id === filter.id ? change(item) : item))}));
      const changeRow = (row: GroupConditionRow) => update(item => ({...item, rows: item.rows!.map(value => (value.id === row.id ? row : value))}));
      return {
        id: filter.id,
        value: filter.source,
        rows:
          filter.rows?.map(row => ({
            id: row.id,
            negate: row.negate,
            removable: filter.rows!.length !== 1,
            setNegate: (negate: boolean) => changeRow({...row, negate}),
            remove: () => update(item => ({...item, rows: item.rows!.filter(value => value.id !== row.id)})),
            addAlternative: () => changeRow(addAlternative(row)),
            terms: conditionTerms(row).map((term, index) => ({
              ...term,
              first: index === 0,
              kinds: kindChoices(row)
                .filter(kind => !dae || daeConditionKind(kind))
                .map(kind => ({id: kind, label: t(conditionLabels[kind as keyof typeof conditionLabels])})),
              setKind: (kind: GroupConditionKind) => changeRow(changeTerm(row, term.id, {kind})),
              setValue: (value: string) => changeRow(changeTerm(row, term.id, {value})),
              remove: index === 0 ? null : () => changeRow(removeAlternative(row, term.id))
            }))
          })) ?? null,
        error: groupFilterText(filter) === null,
        label: fields.length === 1 ? t('ui.filter') : t('policy.filterN', {n: index + 1}),
        removeLabel: t('policy.removeFilter', {n: index + 1}),
        change: (value: string) => update(item => ({...groupFilterDraft(value, true), id: item.id})),
        remove: () => edit(prev => ({...prev, filters: prev.filters.filter(item => item.id !== filter.id)})),
        addRow: () => update(item => ({...item, rows: [...item.rows!, newGroupCondition()]}))
      };
    }),
    includes: {
      choices: {
        region: (post ? [] : choices.region).map(item => ({id: item.id, label: t('group.subscriptionCount', {name: item.label, n: item.count})})),
        subscription: (post ? [] : choices.subscription).map(item => ({
          id: item.id,
          label: t('group.subscriptionCount', {name: item.label, n: item.count}),
          isDisabled: item.disabled
        })),
        node: choices.node.map(item => ({
          id: item.id,
          label: item.label,
          nodeName: true,
          description: item.sources.length ? formatList(lang, item.sources) : undefined,
          isDisabled: item.disabled
        })),
        group: (nestedGroups ? [...new Set([...context.outbounds.groups, ...selected.group])] : []).map(name => ({
          id: name,
          label: name,
          isDisabled: excluded.has(name) || !isWritableName(name) || /[|,]/.test(name)
        }))
      },
      groupSummary: selected.group.length ? t('group.selected', {n: selected.group.length}) : t('ui.none'),
      nodeSummary: selected.node.length ? t('group.selected', {n: selected.node.length}) : t('ui.none'),
      selected,
      change: (kind, value) => {
        if ((kind !== 'group' || nestedGroups) && (kind !== 'region' || !dae))
          edit(prev => ({...prev, filters: editMembership(prev.filters, filters => setIncludes(filters, kind, value))}));
      },
      count: post
        ? selected.node.length || selected.group.length || problem
          ? ''
          : t('group.membersRequired')
        : dae
          ? ''
          : t('group.memberCount', {n: choices.matchedNodes.length}),
      names: post ? [] : [...new Set(choices.matchedNodes.map(node => node.name))],
      everyNode:
        includesEveryNode(filters) &&
        !draft?.filters.some(filter => advancedFilter(filter) && describeFilters([groupFilterText(filter) ?? filter.source]).everyNode),
      changeEveryNode: value => edit(prev => ({...prev, filters: editMembership(prev.filters, filters => setEveryNode(filters, value))})),
      advanced: !!draft?.filters.some(advancedFilter),
      tags: (['region', 'subscription', 'node', 'group'] as const).flatMap(kind =>
        selected[kind].map(value => {
          const item = kind === 'group' ? undefined : choices[kind].find(item => item.id === value);
          const label = kind === 'region' && item ? t('group.subscriptionCount', {name: item.label, n: item.count}) : (item?.label ?? value);
          return {
            id: `${kind}:${value}`,
            label,
            nodeName: kind === 'node',
            removeLabel: t('group.removeMember', {name: item?.label ?? value}),
            remove: () =>
              edit(prev => ({
                ...prev,
                filters: editMembership(prev.filters, filters =>
                  setIncludes(
                    filters,
                    kind,
                    selected[kind].filter(id => id !== value)
                  )
                )
              }))
          };
        })
      ),
      stillIn: (() => {
        const prior = history.at(-1)?.filters;
        if (dae || !prior) return '';
        const retained = retainedIncludes(groupFilterTexts(prior), filters, nodes);
        return retained.length ? t('group.stillIn', {n: retained.length}) : '';
      })()
    },
    nodesHref: !creating && context.g ? href('nodes', {group: context.g.id}) : undefined,
    canUndo: history.length > 0,
    undo: () => {
      if (!busy && !saving.current && history.length) {
        // A refusal outlives the undo: the next save still merges into the group as read again.
        setDraft({...history.at(-1)!, refused: draft!.refused});
        setHistory(history.slice(0, -1));
      }
    },
    routes: draft
      ? routes.map(id => {
          const key = routeKeys[id];
          const held = [routeValue(entry?.[key] ?? null), draft[key]];
          return {
            id,
            label: t(groupConfigLabels[id]),
            description: t(routeHelp[id]),
            searchLabel: t(id === 'default_member_id' ? 'ui.filterMembers' : 'ui.filterOutbounds'),
            value: routeChoiceId(draft[key]),
            sections: id === 'default_member_id' ? memberSections(members, held, t) : finalSections(groupName, context.outbounds, held, t, nodeSources),
            change: (choice: string) => edit(prev => ({...prev, [key]: routeChoiceValue(choice)}))
          };
        })
      : [],
    exit:
      draft && exitShown
        ? {
            label: t('ui.aside', {text: t('groups.exit.label'), note: t('groups.exit.experimental')}),
            description: t('groups.exit.help'),
            searchLabel: t('nodes.search'),
            value: routeChoiceId(draft.exit),
            sections: exitSections(nodes, [routeValue(entry?.exit ?? null), draft.exit], t),
            change: choice => edit(prev => ({...prev, exit: routeChoiceValue(choice)}))
          }
        : null,
    show: (filters = []) => {
      session.next();
      setHistory([]);
      setProblem(null);
      setTried(false);
      if (creating)
        setDraft({
          name: '',
          byApi: !!post,
          origin: source.main,
          opened: null,
          refused: false,
          policy: policies[0],
          filters: filters.map(filter => groupFilterDraft(filter)),
          default: null,
          final: null,
          exit: null,
          interrupt: null
        });
      else if (declared && !blocked)
        setDraft({
          name: declared.entry.name,
          origin: declared.origin,
          opened: declared.entry,
          refused: false,
          policy: declared.entry.policy,
          filters: (filters.length
            ? [...declared.entry.filters, ...filters.filter(filter => !declared.entry.filters.includes(filter))]
            : declared.entry.filters
          ).map(filter => groupFilterDraft(filter)),
          default: routeValue(declared.entry.default),
          final: routeValue(declared.entry.final),
          exit: routeValue(declared.entry.exit),
          interrupt: declared.entry.interrupt
        });
    },
    view: () => {
      session.next();
      setProblem(null);
      setViewing(true);
    },
    close,
    dismiss: () => (dirty ? setDiscarding(true) : close()),
    discard: {isOpen: discarding, onCancel: () => setDiscarding(false), onConfirm: close},
    setPolicy: policy => edit(prev => ({...prev, policy: dae && policy === 'fixed' ? 'fixed(0)' : policy})),
    add: () => edit(prev => ({...prev, filters: [...prev.filters, newGroupFilter()]})),
    save,
    interrupt: draft && !dae ? (draft.interrupt === null ? null : unquote(draft.interrupt) === 'true') : undefined,
    setInterrupt: value => edit(prev => ({...prev, interrupt: value ? 'true' : prev.interrupt === null ? null : 'false'}))
  };
}
