import {probeFallbackNotice, probeLevel} from '../shared/probe';
import type {ProbeOptions} from '../../store/probeOptions';
import {href} from '../../shell/route';
import {selectedIncludeLabels, selectedIncludes, recogniseInclude} from './group/groupIncludes';
import {quoteName, isWritableName} from '../../dae/groups';
import {useEffect, useEffectEvent, useMemo, useState} from 'react';
import {useT, useLang} from '../../i18n';
import {groupConflict, useGroupControl} from '../../store';
import type {GroupSummary, HealthObservation, Node, Provider} from '../../api/model';
import type {MainSourceEdit} from '../../store/mainSource';
import {memberHealth} from './health';
import {probeSwitch} from './runtimeFacts';
import {actionErrorText, groupActionsReason, groupReferenceLines, memberViews, policyCardView, selectionSummary, probeSummary, untestedHelp} from './view';
import {useGroupDialog, type PolicyDeclaration} from './group/useGroupDialog';
import {useGroupPatch} from './group/useGroupPatch';
import {useGroupRename} from './group/useGroupRename';
import {routeValue, type OutboundCatalogue} from '../shared/groupText';
import {useCheckEdit} from './useCheckEdit';
import {toast, type Problem} from '../../ui/ui';
import {errorText, failureNotice, requestIdOf} from '../../api/error';
import {foldFamilies, measured} from '../../api/selectors';
import {selectMember} from '../shared/selectMember';
import {featureLink} from '../shared/limitHint';
import {readFold, saveFold} from './folds';
export type PolicyGroupInput = {
  nodes?: Node[];
  providers?: Provider[];
  // Every group the page lists, for the names a refused delete gives by id.
  groups?: ReadonlyArray<{id: string; name: string}>;
  // The subscription each node comes from, by node id.
  memberSources?: ReadonlyMap<string, string>;
  editRequested?: boolean;
  seedNode?: string;
  editorOpened?: () => void;
  id: string;
  name: string;
  kind: 'manual' | 'auto';
  health: Map<string, HealthObservation | undefined>;
  // What the edit dialog's final outbound can name.
  outbounds: OutboundCatalogue;
  refreshGroups: () => void;
  refreshNodes: () => void;
  source: MainSourceEdit;
  declaration: PolicyDeclaration;
  members: number;
  // The selection the groups list last reported.
  selection: GroupSummary['selection'];
  // An off-screen card keeps what it shows and stops polling until it scrolls back.
  paused: boolean;
  // The group a link opened, which shows its members at once.
  focused: boolean;
  // The group has left the list while its editor is open, and the card stays only for the editor.
  gone?: boolean;
  // Reports the editor opening and closing, so the list keeps this card while it is open.
  onEditing?: (id: string, editing: boolean) => void;
  onRenamed?: (name: string) => void;
};
export function usePolicyGroup(input: PolicyGroupInput) {
  const {id, health, outbounds, refreshGroups, refreshNodes, source, declaration, selection, paused, focused} = input;
  const t = useT();
  const lang = useLang();
  const [probeOptionsOpen, setProbeOptionsOpen] = useState(false);
  const [removeOpen, setRemoveOpen] = useState(false);
  const [removeProblem, setRemoveProblem] = useState<Problem | null>(null);
  const control = useGroupControl(id, refreshGroups, refreshNodes, paused && !focused, {nodes: input.nodes});
  // A language switch does not repeat the toast. The notice decides its kind, so an unknown outcome stays neutral; the
  // group's own summary already carries the error and adds no detail.
  const report = useEffectEvent((error: Error) => {
    const summary = t('policy.actionFailed', {name: control.data?.name ?? input.name, error: actionErrorText(error, t, false)});
    const notice = failureNotice(error, t, summary);
    toast(notice.kind, notice.text, {detail: notice.text === summary ? undefined : notice.detail, requestId: requestIdOf(error), error});
  });
  useEffect(() => {
    if (control.actionError) report(control.actionError);
  }, [control.actionError]);
  const g = control.data;
  // The list polls faster than each group, so a selection it reports that this group does not show yet reads the group again.
  const {refetch} = control;
  const shown = g?.runtime.selection;
  const behind =
    !paused && !!shown && (selection.tcp_member_id !== (shown.tcp?.member_id ?? null) || selection.udp_member_id !== (shown.udp?.member_id ?? null));
  useEffect(() => {
    if (behind) refetch();
  }, [behind, selection, refetch]);
  const {memberSources} = input;
  const members = useMemo(() => memberViews(memberHealth(g, health), t, memberSources), [g, health, t, memberSources]);
  const card = g ? policyCardView(g, members, control.network, t, outbounds, control.engineId) : null;
  // The fold the reader left the group in. Pinning opens members once and each new visit from a link opens them again,
  // neither of which is remembered.
  const automatic = input.kind === 'auto';
  const [expanded, setExpanded] = useState(() => readFold(id, automatic));
  const [opened, setOpened] = useState(false);
  const [wasFocused, setWasFocused] = useState(focused);
  if (wasFocused !== focused) {
    setWasFocused(focused);
    if (focused) setExpanded(true);
  }
  if (!opened && card && (card.pinned || focused)) {
    setOpened(true);
    setExpanded(true);
  }
  const file = useGroupDialog({mode: 'edit', name: g?.name ?? input.name, source, declaration, context: {g, members, outbounds}, gone: input.gone});
  const write = {busy: control.writing, write: control.writeConfig};
  const declared = useGroupPatch(file, {g, declaration, gone: input.gone, ...write});
  const rename = useGroupRename({g, outbounds, onRenamed: input.onRenamed, ...write});
  const {onEditing} = input;
  const editorOpen = declared.editing || rename.open;
  useEffect(() => {
    if (!editorOpen || !onEditing) return;
    onEditing(id, true);
    return () => onEditing(id, false);
  }, [editorOpen, id, onEditing]);
  // The dialog shows the group's configuration, so opening it reads the group again rather than waiting for its poll.
  const edit = {
    ...declared,
    show: () => {
      refetch();
      declared.show();
    },
    view: () => {
      refetch();
      declared.view();
    }
  };
  const openRequested = useEffectEvent(() => {
    refetch();
    declared.show(input.seedNode && isWritableName(input.seedNode) ? [`name(${quoteName(input.seedNode)})`] : []);
    input.editorOpened?.();
  });
  useEffect(() => {
    if (input.editRequested && declared.editable && !declared.open) openRequested();
  }, [input.editRequested, declared.editable, declared.open]);
  const filters = useMemo(() => (declaration.owner && declaration.owner !== 'ambiguous' ? declaration.owner.entry.filters : []), [declaration.owner]);
  // The API leaves `exit` out of a group's configuration, so it is read from the declaration.
  const exit = declaration.owner && declaration.owner !== 'ambiguous' ? routeValue(declaration.owner.entry.exit) : null;
  const otherFilters = useMemo(() => filters.filter(filter => !recogniseInclude(filter)), [filters]);
  const named = useMemo(() => selectedIncludeLabels(filters, input.nodes ?? [], input.providers ?? [], lang), [filters, input.nodes, input.providers, lang]);
  const includes = {
    filters: declaration.owner && declaration.owner !== 'ambiguous' ? (!filters.length || otherFilters.length ? otherFilters : null) : null,
    tags: (['region', 'subscription', 'node', 'group'] as const).flatMap(kind =>
      selectedIncludes(filters, kind).map(value => {
        const region = kind === 'region' ? named.regions.get(value) : undefined;
        return {
          id: `${kind}:${value}`,
          nodeName: kind === 'node',
          href: kind === 'group' ? href('policies', {group: value}) : undefined,
          label: region
            ? t('group.subscriptionCount', {name: region.label, n: region.count})
            : kind === 'subscription'
              ? (named.subscriptions.get(value) ?? value)
              : value
        };
      })
    )
  };
  const conflict = groupConflict(control.actionError);
  const check = useCheckEdit(g, control.patchConfig, !!control.busy, conflict);
  const memberName = (id: string) => members.find(member => member.id === id)?.name ?? id;
  // What the last speed test switched, kept on the card until the next one.
  const [switched, setSwitched] = useState<string[] | null>(null);
  const probe = (options?: ProbeOptions) => {
    setSwitched(null);
    void control.probe(options).then(result => {
      if (result) setSwitched(probeSwitch(result.batches, memberName, t));
      if (result && g) {
        toast(
          probeLevel(foldFamilies(result.results.filter(measured))),
          t('ui.valuePair', {label: g.name, value: probeSummary(result, t, lang)}) + probeFallbackNotice(result.fallback, g.name, t)
        );
      }
    });
  };
  const release = () =>
    void control.clearOverride(card?.automatic && !expanded ? 'both' : control.network).then(result => {
      if (!result || !g) return;
      const tcp = result.selection.tcp?.member_id,
        udp = result.selection.udp?.member_id;
      const member =
        tcp && udp && tcp !== udp
          ? t('policy.memberPerNetwork', {tcp: memberName(tcp), udp: memberName(udp)})
          : tcp || udp
            ? memberName((tcp ?? udp)!)
            : t('policy.noneSelected');
      toast('positive', t('policy.backToAutomatic', {name: g.name, member}));
    });
  const interrupt = (value: boolean) => {
    if (declared.editing) {
      declared.setInterrupt(value);
      return;
    }
    void control.setInterrupt(value).then(saved => {
      if (saved && g) toast('positive', t('policy.updated', {name: g.name}));
    });
  };
  // The confirmation stays open with the backend's refusal (a rule or group still names it, or its file is read-only),
  // listing what still names the group; once the delete goes through, the lists drop the card and the toast names it.
  const remove = {
    available: control.canDelete,
    open: removeOpen,
    pending: control.removing,
    problem: removeProblem,
    show: () => {
      setRemoveProblem(null);
      setRemoveOpen(true);
    },
    cancel: () => {
      control.cancelRemove();
      setRemoveOpen(false);
    },
    confirm: () =>
      void control.remove().then(
        done => {
          if (!done) return;
          setRemoveOpen(false);
          toast('positive', t('policy.deleted', {name: g?.name ?? input.name}));
        },
        (error: unknown) =>
          setRemoveProblem(prev => ({
            id: (prev?.id ?? 0) + 1,
            text: errorText(error, t),
            lines: groupReferenceLines(error, input.groups ?? [], input.providers ?? [], t)
          }))
      )
  };
  const select =
    card && (card.selectable || card.overridable)
      ? (memberId: string) => selectMember(control.select, memberId, card.selected, g?.name, memberName, t)
      : undefined;
  return {
    includes,
    card,
    group: g,
    switched,
    summary: g
      ? selectionSummary(g, members, t, id => {
          const index = members.findIndex(member => member.id === id);
          return index < 0 ? id : `{${index}}`;
        })
      : {text: ''},
    edit,
    rename,
    check,
    members,
    error: control.error,
    retry: control.refetch,
    loading: !g && !control.error,
    loadingText: t('policy.loading', {groupId: id}),
    busy: !!control.busy,
    probing: control.busy === 'probe',
    probeDisabled: !!control.busy || !control.canProbe,
    probeTip: !control.canProbe ? t('policy.noProbe') : undefined,
    expanded,
    setExpanded: (value: boolean) => {
      setExpanded(value);
      saveFold(id, automatic, value);
    },
    // What the dialog shows beside the declaration, and alone when it opens read-only: the group's configuration as
    // the backend reports it. The interrupt switch edits the draft when present, otherwise the live group.
    details: card
      ? {
          fields: exit ? [...card.fields, {label: t('groups.exit.label'), value: exit, nodeName: true}] : card.fields,
          heading: edit.editing ? t('policy.liveConfig') : null,
          reason: edit.editing ? null : (edit.tip ?? null),
          interrupt:
            card.interruptable && (!edit.editing || edit.interrupt !== undefined)
              ? {
                  selected: edit.editing ? edit.interrupt === true : card.interrupt,
                  unset: edit.editing ? edit.interrupt === null : card.interruptUnset,
                  isDisabled: !!control.busy || edit.busy,
                  change: interrupt
                }
              : null
        }
      : null,
    // Why the group's actions are locked, which the card gives as the lock beside its name.
    actionsReason: groupActionsReason(
      {shown: source.writable, busy: source.busy, blocked: edit.tip ?? null},
      {busy: !!control.busy, canProbe: !!control.canProbe},
      t
    ),
    // A blocked edit links the requirements for editing groups.
    actionsLink: source.writable && !source.busy && edit.tip ? featureLink(t, lang, 'group_edit') : undefined,
    untestedHelp: untestedHelp(card?.untested ?? null, !!control.canProbe, t),
    probeText: t(control.busy === 'probe' ? 'policy.probing' : 'policy.probeAll'),
    probe,
    canProbeOptions: control.probeChoices.length > 0,
    openProbeOptions: () => setProbeOptionsOpen(true),
    probeOptions: probeOptionsOpen
      ? {
          name: input.name,
          group: true,
          choices: control.probeChoices,
          busy: !!control.busy,
          close: () => setProbeOptionsOpen(false),
          submit: (options: ProbeOptions) => {
            probe(options);
            setProbeOptionsOpen(false);
          }
        }
      : null,
    release,
    releasing: control.busy === 'selection',
    remove,
    interrupt,
    select,
    network: control.network,
    setNetwork: (value: string) => {
      if (value === 'both' || value === 'tcp' || value === 'udp') control.setNetwork(value);
    }
  };
}
