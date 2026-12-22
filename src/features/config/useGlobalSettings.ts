import {useEffect, useMemo, useState} from 'react';
import {useCapabilities, useConfig, useConfigEditor, useVersion} from '../../store';
import {useCompleteness} from '../../store/config';
import {refusalDetails} from '../shared/pending';
import {LocalError} from '../../api/error';
import {offered} from '../../api/capabilities';
import {engineOf} from '../../api/engines';
import type {ConfigDiagnostic, ConfigSource} from '../../api/model';
import {blockFields, scanConfig} from '../../dae/text';
import {numberSetting, serializeSetting, settingGroups, settingValue, writeSettings, type SettingField} from '../../dae/settings';
import {fitsBody, validationBodyLimit} from '../../dae/fitsBody';
import {fileName, restartSettings, validationSources} from '../../dae/sources';
import {useDraftGuard} from '../../shell/draft';
import {within} from '../../shell/route';
import type {PageProps} from '../../shell/routes';
import {useT} from '../../i18n';
import {toast} from '../../ui/ui';
import {fieldLanding, useLanding} from '../../ui/landing';

// The widest integer a field takes; a hint naming it would only say the value is a whole number.
const u64 = '18446744073709551615';

export function useGlobalSettings({query, go}: PageProps) {
  const t = useT();
  const discovery = useCapabilities().data;
  const caps = discovery?.resources;
  const available = offered(caps, 'config', {whileLoading: false});
  const config = useConfig(available);
  const version = useVersion().data;
  const engine = engineOf(version);
  const schema = engine.globalSettings;
  const sources = useMemo(() => config.data?.sources ?? [], [config.data?.sources]);
  const complete = useCompleteness(sources);
  const params = useMemo(() => new URLSearchParams(query), [query]);
  const choices = sources
    .filter(source => source.kind === 'main' || source.kind === 'include')
    .flatMap(source => {
      const blocks = scanConfig(source.content).blocks.filter(block => block.name === schema?.name);
      return (blocks.length ? blocks : source.kind === 'main' ? [null] : []).map((block, index) => ({
        id: `${source.id}:${index}`,
        source,
        block,
        index,
        label: `${fileName(source)}:${block ? block.line + 1 : 1}`
      }));
    });
  const chosen = choices.find(choice => choice.source.id === params.get('source') && choice.index === Number(params.get('section') ?? 0)) ?? choices[0];
  const source = chosen?.source;
  const editor = useConfigEditor(config.refetch);
  const [draft, setDraft] = useState<{source: ConfigSource; id: string; patch: Record<string, string>} | null>(null);
  const [failure, setFailure] = useState<string | ConfigDiagnostic[] | null>(null);
  const guard = useDraftGuard(
    !!draft,
    () => {
      setDraft(null);
      setFailure(null);
    },
    'config.draftConfig'
  );
  useEffect(() => editor.cancel, [editor.cancel, guard.revision]);
  const patch = draft?.patch ?? {};
  const text = draft?.source.content ?? source?.content ?? '';
  const parsed = scanConfig(text);
  const block = parsed.blocks.filter(block => block.name === schema?.name)[chosen?.index ?? 0];
  const stored = block ? blockFields(text, block, parsed.tokens) : [];
  const separator = t('ui.listSeparator');
  const hint = (field: SettingField) =>
    field.type === 'list'
      ? t('config.globalList')
      : field.choices && field.type === 'integer'
        ? t('config.globalChoice', {choices: field.choices.join(separator)})
        : field.max && field.max !== u64
          ? t('config.globalRange', {max: field.max})
          : field.units
            ? t('config.globalUnits', {units: field.units.filter(Boolean).join(separator)})
            : undefined;
  const fields = (schema?.fields ?? []).map(definition => {
    const matches = stored.filter(field => field.name === definition.key);
    const saved = matches[0] ? settingValue(definition, matches[0].value) : '';
    const value = patch[definition.key] ?? saved;
    const picked = definition.type === 'boolean' || (!!definition.choices && definition.type !== 'integer');
    const options = definition.type === 'boolean' ? ['true', 'false'] : (definition.choices ?? []);
    return {
      key: definition.key,
      group: definition.group,
      label: t(definition.label),
      hint: hint(definition),
      help: definition.help ? t(definition.help) : null,
      // A picker lists the accepted values, plus a stored value outside them so it still shows as it is.
      items: picked
        ? [
            {id: '', label: t('config.globalUnset')},
            ...[...options, ...(value && !options.includes(value) ? [value] : [])].map(item => ({id: item, label: item}))
          ]
        : null,
      value,
      // A plain whole number within a safe integer edits in a number field; a stored value it cannot show stays text.
      // The stored value decides, so the field keeps its kind, and its focus, while it is edited.
      number: numberSetting(definition) && /^\d*$/.test(saved) ? {max: Number(definition.max), value: value === '' ? NaN : Number(value)} : null,
      duplicate: matches.length > 1,
      invalid: serializeSetting(definition, value) === null,
      change: (value: string) => {
        if (!source || editor.busy) return;
        editor.cancel();
        setFailure(null);
        const next = {...patch, [definition.key]: value};
        if (value === saved) delete next[definition.key];
        setDraft(Object.keys(next).length ? {source: draft?.source ?? source, id: chosen.id, patch: next} : null);
      }
    };
  });
  const conflict = !!draft && (draft.source.content_sha256 !== source?.content_sha256 || draft.id !== chosen?.id);
  const writable =
    available &&
    !config.error &&
    !!source &&
    caps?.config.writable === true &&
    source.writable &&
    complete(source) === true &&
    !engine.holdsCredentials(source);
  const busy = !!editor.busy;
  // The draft can move onto the file as it is now only where its section is plainly the same one: no more than one
  // before and after, and no edited key written twice.
  const sections = (content: string) => {
    const {blocks, tokens} = scanConfig(content);
    return blocks.filter(block => block.name === schema?.name).map(block => blockFields(content, block, tokens));
  };
  const before = conflict ? sections(draft.source.content) : [];
  const after = conflict ? sections(source?.content ?? '') : [];
  const rebase =
    conflict &&
    source &&
    draft.id === chosen.id &&
    before.length <= 1 &&
    before.length === after.length &&
    !Object.keys(patch).some(key => (after[0] ?? []).filter(field => field.name === key).length > 1)
      ? {...draft, source}
      : null;
  const blocked = !draft || !writable || conflict || fields.some(field => field.key in patch && field.invalid);
  const rejected = refusalDetails(editor.error)?.diagnostics ?? null;
  const unread = editor.error instanceof LocalError && editor.error.key === 'ui.writtenNotRead';
  const refusal = failure ?? rejected ?? null;
  // Shown while the draft that was refused is still open, as the source editor shows it.
  const restart = draft && Array.isArray(refusal) ? restartSettings(refusal) : [];
  const save = async () => {
    if (blocked || busy || !schema || !chosen) return;
    const content = writeSettings(draft.source.content, schema, chosen.index, patch);
    const limit = validationBodyLimit(discovery);
    const candidates = validationSources(
      sources.filter(source => complete(source)),
      {id: source.id, content},
      limit
    );
    if (caps?.config_validate.available && caps.config_validate.modes?.includes('full')) {
      if (!candidates) {
        setFailure(t('config.incomplete'));
        return;
      }
      // A check too large to send is left to the write, which the backend validates itself.
      if (fitsBody(candidates, limit)) {
        const result = await editor.validate({sources: candidates, mode: 'full'});
        if (!result) return;
        if (!result.valid) {
          setFailure(result.diagnostics);
          return;
        }
      }
    }
    const result = await editor.apply(draft.source, content);
    if (!result) return;
    if (result.diagnostics) {
      setFailure(result.diagnostics);
      return;
    }
    guard.clear();
    setDraft(null);
    toast('positive', t('config.globalSaved'));
  };
  const field = params.get('tab') === 'global' ? params.get('field') : null;
  useLanding(field, () => {
    const form = document.getElementById('config-global-form');
    return form && field ? fieldLanding(form, field) : null;
  });
  return {
    available: available && !!schema,
    // The first config read, before any source is known.
    loading: !!config.loading && !config.data,
    fields,
    groups: Object.entries(settingGroups)
      .map(([id, title]) => ({id, title: t(title), fields: fields.filter(field => field.group === id)}))
      .filter(group => group.fields.length > 0),
    source,
    busy,
    blocked,
    writable,
    dirty: !!draft,
    conflict,
    keep: rebase
      ? () => {
          editor.cancel();
          setFailure(null);
          setDraft(rebase);
        }
      : null,
    failure: Array.isArray(refusal) ? (restart.length ? null : t('config.invalid', {n: refusal.filter(item => item.level === 'error').length})) : refusal,
    restart,
    restartCommand: engine.restartCommand,
    sources,
    // A write that landed but could not be read back is told on its own; the failed read is `config.error`, with Retry.
    unread: unread ? t('ui.writtenNotRead') : null,
    error: (rejected || unread ? null : editor.error) ?? config.error,
    retry: config.refetch,
    save,
    cancel: () => {
      editor.cancel();
      guard.clear();
      setDraft(null);
      setFailure(null);
    },
    choices: choices.map(({id, label}) => ({id, label})),
    selected: chosen?.id ?? '',
    select: (id: string) => {
      const choice = choices.find(choice => choice.id === id);
      if (choice) go('config', within(query, {tab: 'global', source: choice.source.id, section: String(choice.index), field: null}));
    }
  };
}
