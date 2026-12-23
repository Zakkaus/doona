import {useRef} from 'react';
import {getApi} from '../../api/index';
import {LocalError} from '../../api/error';
import type {ConfigSource} from '../../api/model';
import {pendingRules, readConfigFresh, refetchAll, useConfigEditor, usePendingRules, type PendingFailure, type PendingRule} from '../../store';
import {toast} from '../../ui/ui';
import {useT} from '../../i18n';
import {byFile, failureToast, insertRules, partialFailure, ruleFailure} from './pending';
import {ruleWritten} from './ruleNotice';

// How many rules reached their files, and the failure that stopped the rest, if any.
type ApplyOutcome = {written: number; failure: PendingFailure | null};
type FileOutcome = {written: boolean; failure: PendingFailure | null};
// The new text of a file as it is read just before the write, or null when the edit no longer fits it.
type FileEdit = (sources: ConfigSource[], source: ConfigSource) => string | null;

const reread = () => void refetchAll();
// Writes held rules one file at a time, each with its own validation, If-Match and reload, and stops at the first
// file that fails. Resolves to the outcome, or to undefined when cancelled or while another apply runs. Rules in a
// written file leave the held list, even when its reload failed; the rest stay for the next attempt. The apply belongs
// to the held list rather than the page that started it: closing that page leaves it running, so a write the backend
// accepted is still settled and its rules leave the list instead of being inserted again by the next apply.
export function usePendingApply() {
  const t = useT();
  const editor = useConfigEditor(reread, {rethrow: true, shared: 'pending-apply'});
  const busy = usePendingRules().applying;
  const active = useRef<AbortController | null>(null);
  const writeFile = async (sourceId: string, edit: FileEdit, signal: AbortSignal): Promise<FileOutcome | undefined> => {
    let sources: ConfigSource[] = [];
    let text: string | null | undefined;
    try {
      sources = (await readConfigFresh(getApi(), signal)).sources;
      if (signal.aborted) return undefined;
      const source = sources.find(source => source.id === sourceId);
      const result = source && (await editor.apply(source, () => (text = edit(sources, source))));
      if (!source || text === null) {
        reread();
        return {written: false, failure: {text: t('rule.stale'), lines: []}};
      }
      if (!result) return undefined;
      return result.diagnostics ? {written: false, failure: ruleFailure(null, result.diagnostics, sources, t)} : {written: true, failure: null};
    } catch (error) {
      if (signal.aborted) return undefined;
      // A lost operation is only reported after the backend accepted the write, so the file already holds the rules, as
      // it does after an activation that reports the write saved or leaves its outcome unknown, unless the backend
      // says `written: false`: then nothing is stored and the rules stay held.
      const written =
        error instanceof LocalError &&
        ['ui.writtenNotApplied', 'ui.operationUnknown', 'ui.activationDegradedSaved', 'ui.activationDegradedUnconfirmed', 'ui.activationUnknown'].includes(
          error.key
        ) &&
        (error.details as {written?: unknown} | null)?.written !== false;
      return {written, failure: ruleFailure(error, null, sources, t)};
    }
  };
  const writeAll = async (rules: PendingRule[], signal: AbortSignal): Promise<ApplyOutcome | undefined> => {
    let written = 0;
    for (const group of byFile(rules)) {
      const outcome = await writeFile(group[0].sourceId, (sources, source) => insertRules(sources, source, group), signal);
      if (!outcome) return undefined;
      if (outcome.written) pendingRules.remove(group.map(rule => rule.id));
      const done = outcome.written ? group.length : 0;
      // A failed file whose rules still landed counts with the earlier ones; when it is the first, its own failure says so.
      if (outcome.failure)
        return {written: written + done, failure: partialFailure(outcome.failure, written && written + done, rules.length - written - done, t)};
      written += done;
    }
    return {written, failure: null};
  };
  const start = async <T>(write: (signal: AbortSignal) => Promise<T>) => {
    if (!pendingRules.begin()) return undefined;
    const controller = new AbortController();
    active.current = controller;
    try {
      return await write(controller.signal);
    } finally {
      if (active.current === controller) active.current = null;
      pendingRules.end();
    }
  };
  const apply = (rules: PendingRule[]) => start(signal => writeAll(rules, signal));
  // One edit of one file, under the same guard and with the same outcome as held rules.
  const applyEdit = (sourceId: string, edit: FileEdit) => start(signal => writeFile(sourceId, edit, signal));
  // Stops this hook's apply wherever it is, before the write or during it; an apply another control started goes on.
  const cancel = () => {
    if (!active.current) return;
    active.current.abort();
    editor.cancel();
  };
  return {apply, applyEdit, busy, cancel};
}

// The top bar's apply: every held rule at once, with the outcome toasted and a failure kept for the rule list.
export function useApplyHeld() {
  const t = useT();
  const {rules} = usePendingRules();
  const {apply, busy} = usePendingApply();
  const files = byFile(rules).length;
  const label = t('rule.applyPending', {n: rules.length});
  return {
    count: rules.length,
    label: files > 1 ? t('rule.applyFiles', {rules: label, files}, 'files') : label,
    busy,
    apply: async () => {
      const outcome = await apply(rules);
      if (!outcome) return;
      pendingRules.fail(outcome.failure);
      if (outcome.failure) {
        toast(...failureToast(outcome.failure));
        return;
      }
      const notice = ruleWritten('rule.applied', t, rules.length);
      toast('positive', notice.text, {detail: notice.detail});
    }
  };
}
