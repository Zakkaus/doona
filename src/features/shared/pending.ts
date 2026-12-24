import type {ConfigDiagnostic, ConfigSource} from '../../api/model';
import {ApiError, failureNotice, noticeText, requestIdOf, type Notice} from '../../api/error';
import {oneLine} from '../../i18n/backend';
import {backendWords, explainDiagnostic} from './offlineDependency';
import type {Translator} from '../../i18n';
import type {PendingFailure, PendingRule} from '../../store';
import type {EditResult} from '../../store/mainSource';
import {scanConfig} from '../../dae/text';
import {fileName, restartSettings, unwrittenRestartSettings} from '../../dae/sources';
import {dnsListEnd, dnsPipelineAnchor, dnsPipelineEnd, dnsRuleAnchor, ruleAnchor, ruleLine, type RuleAnchor} from '../../dae/ruleText';
import {dnsEndPosition} from './ruleNotice';

// Where a held rule goes in the text as it is now, or null when the rule it names is no longer where the list said. A
// rule for the end of a DNS list goes where that list ends now, and only while that is in the file it was held for; for
// the flat list, only while the rule that was last still is.
function placeOf(sources: ConfigSource[], source: ConfigSource, rule: PendingRule, scan: ReturnType<typeof scanConfig>): RuleAnchor | null {
  if (rule.list === 'routing') return ruleAnchor(source, rule.before, scan);
  if (rule.list === 'dnsRouting' && rule.before) return dnsPipelineAnchor(source, rule.before, scan);
  if (rule.list !== 'dnsRouting' && rule.before) return dnsRuleAnchor(source, rule.before, rule.list, scan);
  const end = rule.list === 'dnsRouting' ? dnsPipelineEnd(sources, [rule.last]) : dnsListEnd(sources, rule.list);
  return end?.source.id === source.id ? end.anchor : null;
}

// Every held rule for one of `sources`, each in its place, in one pass over the text; rules held for the same place
// keep the order they were held in, and rules for a list block the text lacks share one new block. Null when a place
// is gone.
export function insertRules(sources: ConfigSource[], source: ConfigSource, rules: PendingRule[]): string | null {
  const text = source.content;
  const newline = text.includes('\r\n') ? '\r\n' : '\n';
  const scan = scanConfig(text);
  const inserts = rules.map(rule => ({rule, anchor: placeOf(sources, source, rule, scan)}));
  if (inserts.some(insert => !insert.anchor)) return null;
  inserts.sort((a, b) => a.anchor!.from - b.anchor!.from || a.rule.id - b.rule.id);
  let out = '';
  let at = 0;
  for (let i = 0; i < inserts.length;) {
    const from = inserts[i].anchor!.from;
    // The rules at one place, by the block they open, if any, in the order first held.
    const blocks = new Map<string, typeof inserts>();
    for (; i < inserts.length && inserts[i].anchor!.from === from; i++) {
      const key = inserts[i].anchor!.open ?? '';
      const group = blocks.get(key);
      if (group) group.push(inserts[i]);
      else blocks.set(key, [inserts[i]]);
    }
    out += text.slice(at, from);
    for (const [open, group] of blocks)
      out +=
        open.replaceAll('\n', newline) +
        group.map(({rule, anchor}) => anchor!.indent + ruleLine(rule.condition, rule.outbound, rule.must) + newline).join('') +
        (group[0].anchor!.close ?? '').replaceAll('\n', newline);
    at = from;
  }
  return out + text.slice(at);
}

// The held rules grouped by the file they go into, in the order the files were first used.
export function byFile(rules: PendingRule[]): PendingRule[][] {
  const files = new Map<string, PendingRule[]>();
  for (const rule of rules) {
    const group = files.get(rule.sourceId);
    if (group) group.push(rule);
    else files.set(rule.sourceId, [rule]);
  }
  return [...files.values()];
}

// The rules to write next into a file that takes one section at a time: those of the section lower in the file, since a
// write moves the lines below it and a rule is placed by the line read when it was held. A section whose rules name no
// line goes last: its place is found in the text as it is then.
export function nextSection(rules: PendingRule[]): PendingRule[] {
  const line = (rule: PendingRule) => (rule.list === 'dnsRouting' && !rule.before ? rule.last : rule.before)?.source?.line ?? 0;
  const lowest = (group: PendingRule[]) => Math.max(0, ...group.map(line));
  const routing = rules.filter(rule => rule.list === 'routing');
  const dns = rules.filter(rule => rule.list !== 'routing');
  return !routing.length || lowest(dns) > lowest(routing) ? dns : routing;
}

export const refusalDetails = (error: unknown): {diagnostics?: ConfigDiagnostic[]} | null =>
  error instanceof ApiError && error.status === 422 ? ((error.details as {diagnostics?: ConfigDiagnostic[]} | null) ?? {}) : null;

// A refused write: the validation errors with their lines when the backend sent them, else what went wrong. The
// backend's words a line leaves out go to `backend`.
export function ruleFailure(error: unknown, diagnostics: ConfigDiagnostic[] | null, sources: ConfigSource[], t: Translator): PendingFailure {
  const found = diagnostics ?? refusalDetails(error)?.diagnostics ?? null;
  if (!found) {
    const notice = failureNotice(error, t, t('ui.writeFailed'));
    return {
      text: noticeText(notice, t),
      lines: [],
      ...(notice.requestId ? {toastText: noticeText(notice, t, false), requestId: notice.requestId} : {}),
      ...(notice.kind === 'neutral' ? {neutral: true as const} : {})
    };
  }
  const errors = found.filter(item => item.level === 'error').length;
  const restart = restartSettings(found);
  // Every named setting missing from the configuration means the restart is honk's startup downgrade, not an edit.
  const unwritten = unwrittenRestartSettings(restart, sources).length === restart.length;
  const shown = found.map(item => ({item, message: oneLine(explainDiagnostic(item, t), t)}));
  const backend = backendWords(shown);
  return {
    text: restart.length
      ? t(unwritten ? 'config.writeRestartAbsent' : 'config.writeRestart', {n: restart.length})
      : errors
        ? t('ui.writeInvalid', {n: errors})
        : t('rule.refused'),
    lines: shown.map(({item, message}) => {
      const source = sources.find(source => source.id === item.source_id);
      return item.line === null ? message : t('config.atFile', {file: source ? fileName(source) : item.source_id, line: item.line, message});
    }),
    ...(backend.length ? {backend} : {})
  };
}

// What to tell the person about an edit that did not land; null when it was written or cancelled. A refusal that names
// lines, from the preflight or from the write, lists them as the rules panel does; any other failure reads as its
// error does. An unknown operation outcome is not a failure, so it reads neutrally.
export function editProblem(result: EditResult, sources: ConfigSource[], t: Translator): Notice | null {
  if (result.kind === 'ok' || result.kind === 'cancelled') return null;
  const error = result.kind === 'failed' ? result.error : null;
  const diagnostics = result.kind === 'invalid' ? result.diagnostics : refusalDetails(error)?.diagnostics;
  if (!diagnostics?.length && result.kind === 'failed') return failureNotice(result.error, t, t('ui.writeFailed'));
  const {text, lines, backend} = ruleFailure(error, diagnostics ?? [], sources, t);
  return {kind: 'negative', text, lines, ...(backend ? {backend} : {}), ...(error ? {requestId: requestIdOf(error), error} : {})};
}

// The toast for an edit that did not land: its summary, with the refused lines as the detail.
export const editToast = ({kind, text, detail, lines, requestId, error}: Notice) =>
  [kind, text, {detail: lines?.length ? lines.join('\n') : detail, requestId, error}] as const;

// The held rules of one list as that list shows them, or null when it holds none. An apply writes every held rule, so
// the rules other lists hold are counted too.
export function pendingView(rules: PendingRule[], list: PendingRule['list'], failure: PendingFailure | null, sources: ConfigSource[], t: Translator) {
  const files = byFile(rules).length;
  const shown = rules.filter(rule => rule.list === list);
  const elsewhere = rules.length - shown.length;
  return shown.length
    ? {
        title: t('rule.pending', {n: shown.length}),
        files: files > 1 ? t('rule.pendingFiles', {files}, 'files') : null,
        elsewhere: elsewhere ? t('rule.pendingElsewhere', {n: elsewhere}) : null,
        failure,
        rows: shown.map(rule => ({
          id: rule.id,
          line: ruleLine(rule.condition, rule.outbound, rule.must),
          position: heldPlace(rule, sources, t)
        }))
      }
    : null;
}

// Where a held rule goes: before the rule it names, last before the fallback, or at the end of a DNS list that writes
// none, where that list ends now, as an apply writes it.
function heldPlace(rule: PendingRule, sources: ConfigSource[], t: Translator): string {
  if (rule.list === 'dnsRouting' && !rule.before) return t('rule.positionLast');
  if (rule.list !== 'routing' && rule.list !== 'dnsRouting' && !rule.before) return dnsEndPosition(dnsListEnd(sources, rule.list)?.anchor, rule.list, t).label;
  return rule.before && rule.before.kind !== 'fallback' ? t('rule.positionBefore', {n: rule.before.index + 1}) : t('rule.positionEnd');
}

// A failure after earlier files were written: those rules are in place and reloaded, so it leads with them. Rules
// still held make it a failure; with none left, a last file whose outcome is unknown keeps the neutral notice.
export function partialFailure(failure: PendingFailure, written: number, held: number, t: Translator): PendingFailure {
  return written
    ? {
        text: t('rule.partial', {n: written, held}),
        lines: [failure.text, ...failure.lines],
        ...(failure.backend ? {backend: failure.backend} : {}),
        ...(failure.requestId ? {requestId: failure.requestId} : {}),
        ...(failure.neutral && !held ? {neutral: true as const} : {})
      }
    : failure;
}

// The toast for an apply that did not finish, with the refused lines as the detail: neutral when the write's outcome is
// unknown.
export const failureToast = (failure: PendingFailure) =>
  [
    failure.neutral ? 'neutral' : 'negative',
    failure.toastText ?? failure.text,
    {detail: failure.lines.length ? failure.lines.join('\n') : undefined, requestId: failure.requestId}
  ] as const;
