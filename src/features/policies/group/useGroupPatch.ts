import {useEffect, useState} from 'react';
import {useT} from '../../../i18n';
import {noticeText} from '../../../api/error';
import type {Group, JsonPatch} from '../../../api/model';
import {newGroupPolicies, policyKind} from '../../../dae/vocab';
import {useDialogSession, useDraftGuard} from '../../../shell/draft';
import type {EditResult} from '../../../store/mainSource';
import {toast} from '../../../ui/ui';
import {holdsListenerSecret} from '../../shared/groupText';
import {editProblem, editToast} from '../../shared/pending';
import {policyLabel} from '../../shared/policyText';
import type {GroupDialogView, PolicyDeclaration} from './useGroupDialog';

// The fields the user set, each absent until then, so a field left alone follows the group. `was` is what the group held
// when the user first changed the field.
type Change<T> = {value: T; was: T};
export type GroupPatchDraft = {policy?: Change<string>; interrupt?: Change<boolean | null>};
export function groupPatch(g: Group, draft: GroupPatchDraft): JsonPatch {
  const ops: JsonPatch = [];
  const kind = draft.policy?.value as Group['policy']['kind'] | undefined;
  if (kind !== undefined && kind !== g.policy.kind) ops.push({op: 'replace', path: '/policy', value: {kind, native: kind}});
  if (draft.interrupt && draft.interrupt.value !== g.config.interrupt_connections)
    ops.push({op: 'replace', path: '/config/interrupt_connections', value: draft.interrupt.value});
  return ops;
}
// Another client set a field of the draft to something else after the user changed it here.
const overtaken = (g: Group, {policy, interrupt}: GroupPatchDraft) =>
  (!!policy && ![policy.was, policy.value].includes(g.policy.native)) ||
  (!!interrupt && ![interrupt.was, interrupt.value].includes(g.config.interrupt_connections));
// Edit for a group whose file holds a listener secret: the file's text cannot be written back, so the dialog offers what
// the backend changes by itself. Any other group keeps `declared`, the edit of its file.
export function useGroupPatch(
  declared: GroupDialogView,
  {
    g,
    declaration,
    gone,
    busy,
    write
  }: {g: Group | undefined; declaration: PolicyDeclaration; gone?: boolean; busy: boolean; write: (ops: JsonPatch) => Promise<EditResult>}
): GroupDialogView {
  const t = useT();
  const [draft, setDraft] = useState<GroupPatchDraft | null>(null);
  const [history, setHistory] = useState<GroupPatchDraft[]>([]);
  const [problem, setProblem] = useState<GroupDialogView['problem']>(null);
  const [discarding, setDiscarding] = useState(false);
  const session = useDialogSession();
  useEffect(() => session.next, [session]);
  const ops = g && draft ? groupPatch(g, draft) : [];
  const reset = () => {
    session.next();
    setDraft(null);
    setHistory([]);
    setProblem(null);
    setDiscarding(false);
  };
  const guard = useDraftGuard(ops.length > 0, reset, 'config.draftGroup');
  const close = () => {
    guard.clear();
    reset();
  };
  const {owner} = declaration;
  const offered = !!owner && owner !== 'ambiguous' && holdsListenerSecret(owner.origin) && !!g?.capabilities.mutable_config.includes('policy');
  if (!g || (!draft && !offered)) return declared;
  const removed = draft && gone ? t('policy.groupRemoved') : null;
  const edit = (change: GroupPatchDraft) => {
    if (busy || !draft) return;
    setHistory(previous => [...previous, draft]);
    setDraft({...draft, ...change});
  };
  const refuse = (problem: Omit<NonNullable<GroupDialogView['problem']>, 'id'>) => setProblem(prev => ({id: (prev?.id ?? 0) + 1, ...problem}));
  const choices = newGroupPolicies.map(item => ({id: policyKind(item.id)!, label: t(item.label), desc: t(item.description)}));
  return {
    ...declared,
    title: t('policy.editTitle', {name: g.name}),
    open: !!draft,
    editing: !!draft,
    editable: true,
    disabled: busy,
    tip: undefined,
    busy,
    problem,
    removed,
    memberNote: t('policy.secretMembers'),
    picker: {
      selected: draft?.policy?.value ?? g.policy.kind,
      // A policy the API cannot set is listed only while the group has it.
      items: choices.some(item => item.id === g.policy.kind) ? choices : [{id: g.policy.kind, label: policyLabel(g.policy.native, t)}, ...choices]
    },
    index: null,
    invalid: false,
    routes: [],
    exit: null,
    canUndo: history.length > 0,
    undo: () => {
      if (busy || !history.length) return;
      setDraft(history.at(-1)!);
      setHistory(history.slice(0, -1));
    },
    show: () => {
      reset();
      setDraft({});
    },
    close,
    dismiss: () => (ops.length ? setDiscarding(true) : close()),
    discard: {isOpen: discarding, onCancel: () => setDiscarding(false), onConfirm: close},
    setPolicy: value => edit({policy: {value, was: draft?.policy?.was ?? g.policy.native}}),
    interrupt: draft?.interrupt ? draft.interrupt.value : g.config.interrupt_connections,
    // Turning off a value the group never set clears it again rather than writing false.
    setInterrupt: value => {
      const was = draft?.interrupt ? draft.interrupt.was : g.config.interrupt_connections;
      edit({interrupt: {value: value || was !== null ? value : null, was}});
    },
    save: () => {
      if (removed || busy) return;
      if (!ops.length) {
        close();
        return;
      }
      if (draft && overtaken(g, draft)) {
        refuse({text: t('policy.editReopen')});
        return;
      }
      const current = session.start();
      void write(ops).then(result => {
        const open = current();
        if (result.kind === 'ok') {
          if (open) close();
          toast('positive', t('policy.updated', {name: g.name}));
        }
        const refused = editProblem(result, [], t);
        if (!refused) return;
        if (open) refuse({text: noticeText(refused, t), kind: refused.kind, lines: refused.lines, backend: refused.backend});
        // A refusal after the dialog closed has nowhere inline to go.
        else toast(...editToast(refused));
      });
    }
  };
}
