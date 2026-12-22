import {useEffect, useEffectEvent, useRef, useState} from 'react';
import {useConfigEditor} from '../../store';
import type {EditResult} from '../../store/mainSource';
import {useT} from '../../i18n';
import type {ConfigSource, RuleSource} from '../../api/model';
import {toast} from '../../ui/ui';
import {parseConditions, serializeConditions, type RuleConditionRow} from '../../dae/conditions';
import type {RuleConditionKind} from '../../dae/groups';
import {addFallback, addRule, removeRule, replaceRule, type RuleAnchor} from '../../dae/ruleText';
import type {RuleSeed} from '../shared/link';
import {editProblem, editToast} from '../shared/pending';
import {ruleWritten} from '../shared/ruleNotice';
import {addRuleReason, addRuleTip, removalView, ruleDraftView, type ReasonKeys, type RuleDraftView} from './view';
import {useDraftGuard} from '../../shell/draft';

// A rule of either list as the editor needs it: GET /rules and GET /dns/rules entries share these fields.
type EditedRule = {rule_id: string; kind: 'rule' | 'fallback'; expression: string; source: RuleSource | null};
// An edit starts from the located source condition and the listed target.
type Opened<R> = {kind: 'add'; preset?: RuleSeed} | {kind: 'remove'; rule: R} | {kind: 'edit'; rule: R; outbound: string; must: boolean};
type Dialog<R> = Opened<R> & {
  generation: string;
  sources: ConfigSource[];
  rules: R[];
};
type RuleForm = {condition: string; outbound: string; must: boolean; before: string};
export type RuleEditorModel = {
  canWrite: boolean;
  busy: boolean;
  addDisabled: boolean;
  addReason: string | null;
  dialog: {kind: 'add'} | {kind: 'remove'; expression: string; help: string} | {kind: 'edit'; expression: string; outbound: string; fallback: boolean} | null;
  dialogTitle: string;
  submitLabel: string;
  close: () => void;
  openAdd: () => void;
  openRemove: (id: string) => void;
  submit: (dismiss: () => void) => Promise<void>;
  form: RuleForm;
  setForm: (form: RuleForm) => void;
  conditions: Array<RuleConditionRow & {id: number; draft: RuleDraftView}> | null;
  setCondition: (id: number, row: RuleConditionRow) => void;
  addCondition: () => void;
  removeCondition: (id: number) => void;
  draft: RuleDraftView;
  submitDisabled: boolean;
  submitReason: string | null;
  changeMode: (mode: string) => void;
  // Why the switch back to Select was refused, shown under the expression.
  expressionHint: string | null;
};
type RuleEditorOptions<R extends EditedRule> = {
  canWrite: boolean;
  // The listed rules and the configuration they were read with; an edit needs both from one generation.
  list: {rules: R[]; generation_id: string} | undefined;
  // Rules paused in the configuration, which the backend does not list; they can be removed, never inserted beside.
  paused?: R[];
  config: {sources: ConfigSource[]; generation_id: string} | undefined;
  retry: () => void;
  // Insertion points, by rule ID or `end` for before the fallback.
  positions: Array<{id: string}>;
  // What a new rule targets first: an outbound, or a DNS action or upstream.
  target: string;
  anchor: (source: ConfigSource, rule: R) => RuleAnchor | null;
  // Where a rule goes at the end of a list whose fallback is not written, if anywhere.
  end?: (sources: ConfigSource[], rules: R[]) => {source: ConfigSource; anchor: RuleAnchor} | null;
  kinds: readonly RuleConditionKind[];
  // What the list refuses in a typed condition, beyond the form every condition has.
  accepts?: (condition: string) => boolean;
  reasons?: ReasonKeys;
  // What Cancel does beyond closing the dialog, such as dropping a navigation's seed.
  onClose?: () => void;
  // A dialog a link opens, named by `key`; `open` is null until the rule it names is read.
  link?: {key: string | null; open: Opened<R> | null};
};

// The dialogs of a rule list, which write by splicing one line into the source that holds the rule
// and replacing that source whole.
export function useRuleEditor<R extends EditedRule>({
  canWrite,
  list,
  paused = [],
  config,
  retry,
  positions,
  target,
  anchor,
  end,
  kinds,
  accepts,
  reasons,
  onClose,
  link
}: RuleEditorOptions<R>) {
  const t = useT();
  const editor = useConfigEditor(retry);
  const refuse = (result: EditResult) => {
    const problem = editProblem(result, config?.sources ?? [], t);
    if (problem) toast(...editToast(problem));
  };
  const report = useEffectEvent((error: Error) => refuse({kind: 'failed', error}));
  useEffect(() => {
    if (editor.error) report(editor.error);
  }, [editor.error]);
  const [dialog, setDialog] = useState<Dialog<R> | null>(null);
  const pending = useRef(false);
  const [form, setForm] = useState<RuleForm>({condition: '', outbound: '', must: false, before: 'end'});
  const [pick, setPick] = useState(true);
  const [refused, setRefused] = useState(false);

  const [conditions, setConditions] = useState<Array<RuleConditionRow & {id: number}> | null>(null);
  const [originalCondition, setOriginalCondition] = useState('');
  const [initialRows, setInitialRows] = useState('');
  const editing = dialog?.kind === 'edit';
  const fallback = editing && dialog.rule.kind === 'fallback';
  const visual = editing ? conditions !== null : pick;
  const serialized = conditions ? serializeConditions(conditions) : null;
  const condition = visual ? (editing && serialized === initialRows ? originalCondition : serialized) : form.condition.trim();
  const drafted =
    dialog?.kind === 'add'
      ? !!(conditions?.some(row => row.value.trim()) || form.condition.trim())
      : dialog?.kind === 'edit' && (condition !== originalCondition || form.outbound !== dialog.outbound || form.must !== dialog.must);
  const guard = useDraftGuard(drafted, () => setDialog(null), 'config.draftRule');
  const rules: R[] = list?.rules ?? [];
  const sources = config?.sources ?? [];
  const stale = () => {
    toast('negative', t('rule.stale'));
    retry();
  };
  const initialize = (next: Opened<R>) => {
    if (editor.busy || !list) return;
    const edit = next.kind === 'edit' ? next : null;
    const source = edit && sources.find(source => source.id === edit.rule.source?.source_id);
    const at = source && edit ? anchor(source, edit.rule) : null;
    const raw = at?.condition && source ? source.content.slice(at.condition.from, at.condition.to) : '';
    const parsed =
      next.kind === 'add'
        ? [{kind: next.preset?.kind ?? kinds[0], value: next.preset?.value ?? '', negate: false}]
        : edit && edit.rule.kind !== 'fallback'
          ? parseConditions(raw, kinds)
          : null;
    const rows = parsed?.map((row, id) => ({...row, id})) ?? null;
    setConditions(rows);
    setInitialRows(serializeConditions(rows ?? []) ?? '');
    setOriginalCondition(raw);
    setForm({condition: raw, outbound: edit?.outbound ?? target, must: edit?.must ?? false, before: positions[0]?.id ?? 'end'});
    setPick(true);
    setRefused(false);
    setDialog({...next, generation: list.generation_id, sources, rules});
  };
  // A link opens its dialog once the list and sources are read in one generation; a refresh must not open it again.
  const [linked, setLinked] = useState<{key: string | null; consumed: boolean}>({key: null, consumed: false});
  const current = linked.key === (link?.key ?? null) ? linked : {key: link?.key ?? null, consumed: false};
  if (current !== linked) setLinked(current);
  if (
    !current.consumed &&
    link?.open &&
    canWrite &&
    list &&
    config &&
    list.generation_id === config.generation_id &&
    (link.open.kind !== 'add' || positions.length)
  ) {
    setLinked({...current, consumed: true});
    initialize(link.open);
  }
  const open = (next: Opened<R>) => {
    if (pending.current) return;
    if (list?.generation_id !== config?.generation_id) {
      stale();
      return;
    }
    initialize(next);
  };
  // Cancel while a write is pending abandons it; the write may still land, so the rules and sources are read again.
  const close = () => {
    if (pending.current) {
      editor.cancel();
      pending.current = false;
      retry();
    }
    guard.clear();
    setDialog(null);
    onClose?.();
  };
  const write = async (source: ConfigSource, transform: (text: string) => string | null) => {
    const result = await editor.apply(source, text => {
      const next = transform(text);
      if (next === null) stale();
      return next;
    });
    if (!result) return false;
    if (result.diagnostics) {
      refuse({kind: 'invalid', diagnostics: result.diagnostics});
      return false;
    }
    return true;
  };
  // Rewrites a rule's line at once, without a dialog.
  const rewrite = async (rule: R, transform: (text: string, at: RuleAnchor) => string | null, done: Parameters<typeof ruleWritten>[0], locate = anchor) => {
    if (pending.current || editor.busy) return;
    const source = sources.find(source => source.id === rule.source?.source_id);
    const at = source ? locate(source, rule) : null;
    if (!canWrite || !source?.writable || !at || list?.generation_id !== config?.generation_id) {
      stale();
      return;
    }
    pending.current = true;
    try {
      if (await write(source, text => transform(text, at))) {
        const notice = ruleWritten(done, t);
        toast('positive', notice.text, {detail: notice.detail});
      }
    } finally {
      pending.current = false;
    }
  };
  const submit = async (dismiss: () => void) => {
    if (pending.current) return;
    // Both writes address a line the dialog saw in one generation; a reload since then means starting over.
    if (!dialog || !list || !config || list.generation_id !== dialog.generation || config.generation_id !== dialog.generation) {
      stale();
      return;
    }
    const rule =
      dialog.kind !== 'add' ? dialog.rule : dialog.rules.find(rule => (form.before === 'end' ? rule.kind === 'fallback' : rule.rule_id === form.before));
    const appended =
      ((dialog.kind === 'add' && form.before === 'end') || (dialog.kind === 'edit' && rule?.kind === 'fallback')) && !rule?.source
        ? (end?.(dialog.sources, dialog.kind === 'add' ? dialog.rules : []) ?? null)
        : null;
    const source = appended?.source ?? dialog.sources.find(source => source.id === rule?.source?.source_id);
    const at = appended?.anchor ?? (source && rule ? anchor(source, rule) : null);
    if (dialog.kind !== 'remove' && !fallback && (condition === null || !condition.trim())) return;
    if (!canWrite || !source?.writable || !at) {
      stale();
      return;
    }
    pending.current = true;
    try {
      const written = await write(source, text =>
        dialog.kind === 'remove'
          ? removeRule(text, at)
          : dialog.kind === 'edit'
            ? appended
              ? addFallback(text, at, form.outbound)
              : replaceRule(text, at, condition ?? '', form.outbound, form.must)
            : addRule(text, at, condition!, form.outbound, form.must)
      );
      if (written) {
        const notice = ruleWritten(dialog.kind === 'remove' ? 'rule.removed' : dialog.kind === 'edit' ? 'rule.edited' : 'rule.added', t);
        toast('positive', notice.text, {detail: notice.detail});
        pending.current = false;
        dismiss();
      }
    } finally {
      pending.current = false;
    }
  };
  const conditionRows = conditions?.map(row => ({...row, draft: ruleDraftView(row.kind, row.value, true, serializeConditions([row]), '', t, kinds)})) ?? null;
  const first = conditions?.[0];
  const rawDraft = ruleDraftView(first?.kind ?? kinds[0], first?.value ?? '', visual, condition, form.condition, t, kinds, accepts);
  const draft =
    visual && conditionRows
      ? {...rawDraft, valid: conditionRows.every(row => row.draft.valid), pickError: conditionRows.find(row => !row.draft.valid)?.draft.pickError}
      : rawDraft;
  const editValid = fallback || (conditionRows ? conditionRows.every(row => row.draft.valid) : condition === originalCondition || draft.valid);
  const dialogView =
    dialog?.kind === 'remove'
      ? {kind: 'remove' as const, ...removalView(dialog.rule, sources, t)}
      : dialog?.kind === 'edit'
        ? {kind: 'edit' as const, expression: dialog.rule.expression, outbound: dialog.outbound, fallback: dialog.rule.kind === 'fallback'}
        : dialog && {kind: dialog.kind};
  const noPosition = !!list && !!config && !positions.length;
  const model: RuleEditorModel = {
    canWrite,
    busy: !!editor.busy,
    addDisabled: !positions.length || !!editor.busy,
    addReason: addRuleTip(noPosition, !!editor.busy, t) ?? null,
    dialog: dialogView,
    dialogTitle: t(dialog?.kind === 'remove' ? 'rule.removeTitle' : dialog?.kind === 'edit' ? 'rule.edit' : 'rule.add'),
    submitLabel: t(dialog?.kind === 'remove' ? 'rule.remove' : dialog?.kind === 'edit' ? 'settings.save' : 'rule.add'),
    close,
    openAdd: () => {
      if (list) open({kind: 'add'});
    },
    openRemove: (id: string) => {
      const rule = [...rules, ...paused].find(rule => rule.rule_id === id);
      if (rule && list) open({kind: 'remove', rule});
    },
    submit,
    form,
    setForm: (next: RuleForm) => {
      if (pending.current) return;
      if (next.condition !== form.condition) setRefused(false);
      setForm(next);
    },
    conditions: conditionRows,
    setCondition: (id, row) => {
      if (!pending.current)
        setConditions(current => current?.map(item => (item.id === id ? {id, kind: row.kind, value: row.value, negate: row.negate} : item)) ?? null);
    },
    addCondition: () => {
      if (!pending.current)
        setConditions(current => [...(current ?? []), {id: Math.max(-1, ...(current ?? []).map(row => row.id)) + 1, kind: kinds[0], value: '', negate: false}]);
    },
    removeCondition: id => {
      if (!pending.current) setConditions(current => (current && current.length > 1 ? current.filter(row => row.id !== id) : current));
    },
    draft,
    submitDisabled: dialog?.kind === 'add' ? !draft.valid || !form.outbound : dialog?.kind === 'edit' && (!form.outbound || !editValid),
    submitReason:
      !editor.busy && (dialog?.kind === 'add' || (editing && !fallback))
        ? addRuleReason(editing ? {...draft, valid: editValid} : draft, form.outbound, t, reasons)
        : null,
    changeMode: (mode: string) => {
      if (pending.current) return;
      if (mode === 'text' && pick && condition) setForm({...form, condition});
      // Back to the rows, the edited text becomes rows and empty text one empty row; text the rows cannot hold stays
      // in the text mode with a hint.
      const text = form.condition.trim();
      if (mode === 'pick' && !pick) {
        if (!text) setConditions([{id: 0, kind: kinds[0], value: '', negate: false}]);
        else if (text !== serialized) {
          const parsed = parseConditions(text, kinds);
          if (!parsed) {
            setRefused(true);
            return;
          }
          setConditions(parsed.map((row, id) => ({...row, id})));
        }
      }
      setRefused(false);
      setPick(mode === 'pick');
    },
    expressionHint: refused ? t('rule.expressionNoRows') : null
  };
  // `open` lets each list start an edit with its own target vocabulary.
  return {model, open, rewrite};
}
