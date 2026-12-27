import {sourceForms} from './sourceForms';
import {useEffect, useMemo, useRef, useState} from 'react';
import {useT, useLang, LOCALE, formatNumber} from '../../i18n';
import {validationBodyLimit} from '../../dae/fitsBody';
import {useCapabilities, useConfig, useConfigEditor, useVersion, useRules, useDnsRules, useGroups} from '../../store';
import {readGroupEntries} from '../../dae/groups';
import {groupQuery} from '../shared/link';
import type {ConfigDiagnostic, ConfigSource, ConfigValidationRequest, ConfigValidationResult} from '../../api/model';
import {refusalDetails} from '../shared/pending';
import {downloadFile, isMac, toast, toastFailure, useLinked} from '../../ui/ui';
import {allGroupNames, allUpstreamNames, fileName, restartRequired, restartSettings, unwrittenRestartSettings} from '../../dae/sources';
import type {PageProps} from '../../shell/routes';
import {buildHash, href, pickTab, tabQuery, within} from '../../shell/route';
import {configMetadata, saveView, validateReason, sourceView, sourceMarks, readOnlyBadge, reportedDiagnostics, listedCount} from './view';
import {diagnosticRows, type DiagnosticRow} from '../shared/diagnosticRows';
import {diffRows} from '../shared/diff';
import {configTabs} from './nav';
import {useDraftGuard} from '../../shell/draft';
import {useValidationSources} from './useValidationSources';
import {useCompleteness} from '../../store/config';
import {useBackgroundValidation} from './useBackgroundValidation';
import {offered} from '../../api/capabilities';
import {configOf, engineOf, type ConfigReport} from '../../api/engines';
import {limitHint} from '../shared/limitHint';
import type {NewSourceProps} from './useNewSource';
export type ConfigEditor = {
  busy: 'save' | 'validate' | null;
  error: unknown;
  errorSource: string | null;
  diagnostics: ConfigDiagnostic[] | null;
  cancel: () => void;
  validate: (request: ConfigValidationRequest) => Promise<ConfigValidationResult | undefined>;
  apply: (source: ConfigSource, content: string) => Promise<{diagnostics?: ConfigDiagnostic[]} | undefined>;
};
function useConfigEditorController(refetch: () => unknown) {
  const t = useT();
  const editor = useConfigEditor(refetch);
  const diagnostics = useMemo(() => {
    const refused = refusalDetails(editor.error);
    return refused ? (refused.diagnostics ?? []) : null;
  }, [editor.error]);
  useEffect(() => {
    if (!editor.error) return;
    if (diagnostics) {
      const restart = restartRequired(diagnostics);
      toast('negative', restart ? t('config.writeRestart', {n: restart}) : t('ui.writeInvalid', {n: diagnostics.filter(d => d.level === 'error').length}));
    } else toastFailure(editor.error, t, t('ui.writeFailed'));
  }, [editor.error, diagnostics, t]);
  return {...editor, diagnostics};
}

const severity = {error: 0, warning: 1, info: 2};

export function useConfigPage({go, query}: PageProps) {
  const t = useT();
  const lang = useLang();
  const locale = LOCALE[lang];
  const capabilities = useCapabilities();
  const resources = capabilities.data?.resources;
  const config = useConfig(offered(resources, 'config', {whileLoading: true}));
  const editor = useConfigEditorController(config.refetch);
  const params = useMemo(() => new URLSearchParams(query), [query]);
  const sources = useMemo(() => config.data?.sources ?? [], [config.data]);
  const mainSource = sources.find(item => item.kind === 'main') ?? null;
  // A stale link to a source that no longer exists opens the first one rather than an empty card.
  const source = sources.find(item => item.id === params.get('source')) ?? sources[0] ?? null;
  const selectedId = source?.id ?? null;
  const select = (id: string | null) => go('config', within(query, {source: id, line: null}));
  const openSource = (sourceId: string, line: number | null) =>
    go('config', within(query, {tab: 'source', source: sourceId, line: line === null ? null : String(line)}));
  const focusLine = Number(params.get('line')) || null;
  const version = useVersion().data;
  const accepted = useMemo(
    () => (config.data ? reportedDiagnostics(configOf(version), resources?.config, config.data) : {diagnostics: [], truncated: false}),
    [config.data, version, resources]
  );
  const counts = useMemo(() => {
    const all = accepted.diagnostics;
    // Warnings count as the list shows them, repeats of one in a single row.
    const warnings = diagnosticRows(
      all.filter(d => d.level === 'warning'),
      sources,
      locale,
      t
    );
    return {error: all.filter(d => d.level === 'error').length, warning: warnings.length};
  }, [accepted, sources, locale, t]);
  const canValidate = offered(resources, 'config_validate', {whileLoading: false}) && (resources?.config_validate.modes ?? []).includes('full');
  const configWritable = resources?.config.writable === true;
  const isComplete = useCompleteness(sources);
  // The engine names the secrets that make a source read-only.
  const engine = useMemo(() => engineOf(version), [version]);
  const tabs = configTabs(!!engine.globalSettings, configOf(version), capabilities.data);
  const hint = capabilities.data && limitHint('config', capabilities.data, version, t, lang);
  const sourceNote = source && !source.writable && engine.sourceReadOnlyNote?.(source);
  const readOnly = sourceNote
    ? {reason: 'refused' as const, label: t('config.readOnly'), note: t(sourceNote)}
    : source && readOnlyBadge(source, configWritable, isComplete(source), engine, t, hint);
  const canWrite = !!source && !readOnly;
  // The card reports the errors it shows for the tab, a draft's included; away from the card the tab counts the accepted
  // configuration's.
  const [shownErrors, setShownErrors] = useState<number | null>(null);
  const tabErrors = shownErrors ?? counts.error;
  // The Modules tab until the read says the configuration has no readable source, so the tab does not change on arrival.
  const fallback = params.has('source') || (config.data && mainSource?.content === undefined) ? 'source' : 'modules';
  const tab = pickTab(
    params.get('tab') === 'validate' ? within(query, {tab: 'source'}) : query,
    tabs.map(item => item.id),
    fallback
  );
  const sourceProps: SourceCardProps | null = source
    ? {
        source,
        sources,
        open: openSource,
        diagnostics: accepted.diagnostics,
        canValidate: canValidate && (source.kind === 'main' || source.kind === 'include'),
        canWrite,
        readOnly,
        isComplete,
        editor,
        focusLine,
        generation: config.data?.generation_id ?? '',
        focusDiagnostics: params.get('tab') === 'validate',
        reportErrors: setShownErrors
      }
    : null;
  const newSourceProps: NewSourceProps | null =
    resources?.config.create === true && resources.config.writable === true ? {sources, refetch: config.refetch, open: id => openSource(id, null)} : null;
  return {
    error: capabilities.error ?? config.error,
    reload: () => {
      void capabilities.refetch();
      void config.refetch();
    },
    loading: config.loading && !config.data,
    ready: !!config.data,
    tabsReady: !!config.data || tabs.some(item => item.id === 'history'),
    metadata: config.data ? configMetadata(config.data.revision, t) : [],
    redacted: !!config.data?.secrets_redacted,
    tabs: tabs.map(item => ({
      id: item.id,
      label: item.id === 'source' && tabErrors ? t('ui.aside', {text: t(item.titleKey), note: formatNumber(tabErrors, locale)}) : t(item.titleKey)
    })),
    tab,
    setTab: (tab: string) => go('config', within(tabQuery(query, tab, null), {field: null})),
    selectedId: selectedId ?? '',
    select,
    sourceProps,
    newSourceProps,
    modulesProps: config.data ? {config: config.data} : null,
    sourceModel: source ? {...sourceView(source, locale, t), readOnly} : null,
    sourceOptions: sources.map(item => {
      const view = sourceView(item, locale, t);
      return {id: view.id, label: view.label, desc: view.kind};
    }),
    exportSource: () => {
      if (source) downloadFile(fileName(source), source.content, 'text/plain;charset=utf-8');
    },
    summaryTone: counts.error ? ('err' as const) : counts.warning ? ('warn' as const) : ('ok' as const),
    summaryText: counts.error
      ? t('config.errors', {n: counts.error})
      : counts.warning
        ? t('config.warnings', {n: listedCount(counts.warning, accepted.truncated, locale)})
        : t('config.clean')
  };
}
export type SourceCardProps = {
  source: ConfigSource;
  sources: ConfigSource[];
  open: (sourceId: string, line: number | null) => void;
  diagnostics: ConfigDiagnostic[];
  canValidate: boolean;
  canWrite: boolean;
  readOnly: ReturnType<typeof readOnlyBadge>;
  isComplete: (source: ConfigSource) => boolean | undefined;
  editor: ConfigEditor;
  focusLine: number | null;
  generation: string;
  focusDiagnostics: boolean;
  reportErrors: (errors: number | null) => void;
};

export function useSourceCard({
  source,
  sources,
  diagnostics,
  canValidate,
  canWrite,
  readOnly,
  isComplete,
  editor,
  focusLine,
  generation,
  open,
  reportErrors
}: SourceCardProps) {
  const t = useT();
  const locale = LOCALE[useLang()];
  const version = useVersion().data;
  const engine = engineOf(version);
  const discovery = useCapabilities().data;
  const capabilities = discovery?.resources;
  const routing = useRules(!!focusLine && capabilities?.rules.available === true).data;
  const dns = useDnsRules(!!focusLine && capabilities?.dns_rules.available === true).data;
  const groups = useGroups(!!focusLine && capabilities?.groups.available === true).data;
  const locatedGroup = focusLine ? readGroupEntries(source.content).find(entry => entry.from < focusLine && entry.to >= focusLine - 1) : undefined;
  const groupLink = locatedGroup && groupQuery(groups, locatedGroup.name);
  const rule = routing?.rules.find(rule => rule.source?.source_id === source.id && rule.source.line === focusLine);
  const dnsList = dns?.request.some(rule => rule.source?.source_id === source.id && rule.source.line === focusLine) ? 'request' : 'response';
  const dnsRule = dns?.[dnsList].find(rule => rule.source?.source_id === source.id && rule.source.line === focusLine);

  // The text typed over the loaded source; null while it is unchanged. If-Match uses the draft's original digest to
  // reject changes made on disk while editing.
  const [draft, setDraft] = useState<{text: string; origin: ConfigSource} | null>(null);
  const [found, setFound] = useState<ConfigReport | null>(null);
  // The diagnostics of the last write the backend refused after its own check; a refusal at the HTTP level is the editor's.
  const [refusal, setRefusal] = useState<ConfigDiagnostic[] | null>(null);
  // Editable until busy; while the digest check is pending the text is not known to be whole yet.
  const writable = canWrite && isComplete(source) === true;
  // The read-only notice shows once for this source; the card remounts when another source is chosen.
  const told = useRef(false);
  const saveErrors = editor.errorSource === source.id ? editor.diagnostics : null;
  const validation = capabilities?.config_validate;
  const shown = useMemo(() => {
    if (!saveErrors && found) return reportedDiagnostics(configOf(version), validation, found).diagnostics;
    if (!saveErrors && !draft) return diagnostics;
    return saveErrors ?? [];
  }, [saveErrors, found, draft, diagnostics, version, validation]);
  useLinked(generation, () => setFound(null));
  const marks = useMemo(() => sourceMarks(shown, source.id, t), [shown, source.id, t]);
  const text = draft?.text ?? source.content ?? '';
  // Names to complete after "->": the groups and DNS upstreams of every source, this one as edited.
  const edited = {id: source.id, content: text};
  const names = () => ({groups: allGroupNames(sources, edited), upstreams: allUpstreamNames(sources, edited)});
  // A line the card moves the editor to; the key makes a second request for the same line move it again.
  const [jump, setJump] = useState<{line: number; key: number} | null>(null);
  const jumps = useRef(0);
  const jumpTo = (line: number | null) => setJump(line === null ? null : {line, key: ++jumps.current});
  // A line asked for through the address (a diagnostic in another source) wins over the last validation's first error.
  useLinked(focusLine, () => setJump(null));
  const dirty = draft !== null && draft.text !== source.content;
  // The file changed on disk under the draft, whether a refetch or a refused save showed it. Saving waits until the
  // person keeps the draft over the new text or cancels it, since the draft would replace a change they have not seen.
  const conflict = dirty && draft.origin.content_sha256 !== source.content_sha256;
  const guard = useDraftGuard(
    dirty,
    () => {
      setDraft(null);
      setFound(null);
    },
    'config.draftConfig'
  );
  useEffect(() => editor.cancel, [editor.cancel, guard.revision]);
  const draftText = draft?.text;
  const candidates = useValidationSources(sources, isComplete, {id: source.id, content: text}, validationBodyLimit(discovery));
  useBackgroundValidation(canValidate && draftText !== undefined ? candidates : null, setFound);
  const checkedDraft = found !== null || saveErrors !== null;
  const pending = dirty && !checkedDraft;
  // Errors first, each level in the order reported.
  const rows = useMemo(
    () => diagnosticRows(shown, sources, locale, t, source.id).sort((a, b) => severity[a.level] - severity[b.level]),
    [shown, sources, locale, t, source.id]
  );
  // The rows from before an edit stay listed until its check answers, so the editor does not move at every pause in typing.
  const [held, setHeld] = useState<DiagnosticRow[]>([]);
  const listed = pending && canValidate && candidates ? held : pending ? [] : rows;
  const presentValidation = (result: Pick<ConfigValidationResult, 'valid' | 'diagnostics' | 'x-honk'>, announce = true) => {
    setFound(result);
    // Put the cursor on the first error so the problem is on screen, not below a long file.
    const first = result.diagnostics.find(d => d.source_id === source.id && d.level === 'error' && d.line !== null);
    jumpTo(first ? first.line : null);
    const restart = restartSettings(result.diagnostics);
    // A named setting no file contains is honk's startup downgrade, not an edit of the draft.
    const files = sources.filter(item => item.kind === 'main' || item.kind === 'include').map(item => (item.id === source.id ? {content: text} : item));
    const unwritten = restart.length > 0 && unwrittenRestartSettings(restart, files).length === restart.length;
    if (!result.valid)
      toast(
        'negative',
        restart.length > 0
          ? t(unwritten ? 'config.writeRestartAbsent' : 'config.writeRestart', {n: restart.length})
          : t('config.invalid', {n: result.diagnostics.filter(d => d.level === 'error').length})
      );
    else if (announce) toast('positive', t('config.valid'));
    return result.valid;
  };
  const validate = async () => {
    if (!candidates) return false;
    const result = await editor.validate({sources: candidates, mode: 'full'});
    return result ? presentValidation(result) : false;
  };
  const save = async () => {
    if (draft === null || editor.busy || !writable || conflict) return;
    setRefusal(null);
    const result = await editor.apply(draft.origin, draft.text);
    setFound(null);
    if (!result) return;
    if (result.diagnostics) {
      setRefusal(result.diagnostics);
      presentValidation({valid: false, diagnostics: result.diagnostics}, false);
      return;
    }
    toast('positive', t('config.saved', {path: sourceView(source, locale, t).label}));
    guard.clear();
    setDraft(null);
  };
  // The draft whose changes the dialog lists before they are written. Closing keeps it, so the list stays while the
  // dialog leaves; a draft edited or kept over a new file is another object, which the dialog no longer stands for.
  const [review, setReview] = useState<{draft: NonNullable<typeof draft>; open: boolean} | null>(null);
  const reviewing = !!review?.open && review.draft === draft && dirty;
  const reviewRows = useMemo(() => (review ? diffRows(review.draft.origin.content, review.draft.text, t) : []), [review, t]);
  const closeReview = () => setReview(current => current && {...current, open: false});
  const requestSave = () => {
    if (draft !== null && !editor.busy && writable && !conflict) setReview({draft, open: true});
  };
  const confirmSave = () => {
    if (!reviewing || conflict) return;
    closeReview();
    void save();
  };
  const cancel = () => {
    editor.cancel();
    setDraft(null);
    setFound(null);
    setRefusal(null);
  };
  // Typing back to the loaded text leaves nothing to save, so it ends the draft as a cancel does.
  const change = (value: string) => {
    editor.cancel();
    if (!pending) setHeld(rows);
    if (value === source.content) cancel();
    else {
      setFound(null);
      setRefusal(null);
      setDraft(prev => ({text: value, origin: prev?.origin ?? source}));
    }
  };
  const refused = readOnly
    ? () => {
        if (told.current) return;
        told.current = true;
        toast('info', t('config.readOnlyAttempt'), {detail: readOnly.note});
      }
    : undefined;
  const view = sourceView(source, locale, t);
  const errors = shown.filter(d => d.level === 'error').length;
  useEffect(() => reportErrors(pending ? null : errors), [reportErrors, pending, errors]);
  useEffect(() => () => reportErrors(null), [reportErrors]);
  return {
    writable,
    links: groupLink
      ? [{from: 0, to: 0, line: focusLine!, label: locatedGroup!.name, href: buildHash('policies', groupLink)}]
      : rule || dnsRule
        ? [
            {
              from: 0,
              to: 0,
              line: focusLine!,
              label: rule?.expression ?? dnsRule!.expression,
              href: href('rules', {
                tab: rule ? 'list' : 'dns',
                view: rule ? 'advanced' : null,
                edit: rule?.rule_id ?? dnsRule!.rule_id,
                list: rule ? null : dnsList
              })
            }
          ]
        : sourceForms(text, source.id, engine, source.kind),
    note: readOnly?.note ?? t(canValidate ? 'config.editNoteValidate' : 'config.editNote'),
    refused,
    diagnostics: {
      rows: listed,
      // What the rows belong to; without rows it stands alone.
      caption: pending
        ? t('config.draftPending')
        : !rows.length
          ? t('config.clean')
          : dirty
            ? t('config.draftDiagnostics')
            : checkedDraft
              ? t('config.fileDiagnostics')
              : t('config.acceptedDiagnostics', {generation}),
      captionHelp: rows.length && !dirty && !checkedDraft ? {title: t('ui.generation'), text: t('ui.generationHelp')} : undefined,
      go: (row: DiagnosticRow) => {
        if (row.action === 'jump') jumpTo(row.line);
        else if (row.action === 'open') open(row.sourceId, row.line);
      }
    },
    restart: dirty ? restartSettings(saveErrors ?? refusal ?? []) : [],
    restartCommand: engine.restartCommand,
    marks,
    text,
    names,
    focus: jump?.line ?? focusLine,
    focusKey: jump?.key ?? 0,
    dirty,
    conflict: conflict ? t('config.changedOnDisk') : null,
    keep: () => setDraft(current => current && {...current, origin: source}),
    validate,
    requestSave,
    review: {isOpen: reviewing, rows: reviewRows, onCancel: closeReview, onConfirm: confirmSave},
    save,
    cancel,
    change,
    view,
    busy: !!editor.busy,
    validating: editor.busy === 'validate',
    saving: editor.busy === 'save',
    saveButton: conflict ? {disabled: true, tip: t('config.changedOnDisk')} : saveView(editor.busy, writable, readOnly?.note ?? null, isMac, t),
    validateDisabled: !!editor.busy || !candidates,
    // Save shows only with a draft; a refetch that made the source read-only while it was open says so here, since the
    // draft's hint replaces the read-only line.
    reason: dirty
      ? !writable && readOnly
        ? readOnly.note
        : editor.busy === 'validate'
          ? t('config.saveValidating')
          : !!conflict && !editor.busy
            ? t('config.saveConflict')
            : null
      : canValidate && !editor.busy
        ? validateReason(candidates, sources, isComplete, t)
        : null
  };
}
