import type {ConfigDiagnostic, ConfigSource, ConfigValidationRequest} from '../api/model';
import type {Key} from '../i18n';
import {fitsBody} from './fitsBody';
import {readGroupEntries, type GroupEntry} from './groups';
import {dnsUpstreamNames} from './ruleText';
import {unquote} from './text';

type Named = Pick<GroupEntry, 'name' | 'written'>;
type Draft = {id: string; content: string};
const names = (sources: ConfigSource[], draft: Draft | undefined, read: (text: string) => Named[]): Named[] => {
  const entries = sources.flatMap(source => {
    const text = source.id === draft?.id ? draft.content : source.content;
    return text === undefined ? [] : read(text);
  });
  return [...new Map(entries.map(({name, written}) => [written, {name, written}])).values()];
};
// The groups a rule in any source may name: every loaded source's, with the one being edited read from its draft.
// A rule names a group by its header as written, so two headers that unquote alike are still two groups.
export const allGroupNames = (sources: ConfigSource[], draft?: Draft) => names(sources, draft, readGroupEntries);
// The DNS upstreams a DNS rule in any source may name, each by its key as written.
export const allUpstreamNames = (sources: ConfigSource[], draft?: Draft) =>
  names(sources, draft, text => dnsUpstreamNames(text).map(written => ({name: unquote(written), written})));

// Hidden paths use a source-kind label and an opaque ID for display and export.
export const redacted = (source: {path: string}) => source.path === '<redacted>' || source.path === '';
export const fileName = (source: {id: string; kind: string; path: string}) =>
  redacted(source) ? (source.kind === 'main' ? 'config.dae' : `${source.kind}-${source.id.slice(0, 8)}.dae`) : source.path.split('/').pop() || 'config.dae';

// IDs identify diagnostics only; paths provide include-resolution identities. A request over `limit` carries only the
// main file and the edited one: the backend reads the includes it is not sent from its own store.
export function validationSources(
  sources: ConfigSource[],
  replacement?: {id: string; content: string},
  limit?: number
): ConfigValidationRequest['sources'] | null {
  const main = sources.find(source => source.kind === 'main');
  if (!main) return null;
  const authored = [main, ...sources.filter(source => source.kind === 'include' && !redacted(source))];
  if (replacement && !authored.some(source => source.id === replacement.id)) return null;
  const submit = (list: ConfigSource[]) =>
    list.map(source => ({
      id: source.id,
      ...(redacted(source) ? {} : {path: source.path}),
      content: source.id === replacement?.id ? replacement.content : source.content
    }));
  const all = submit(authored);
  if (fitsBody(all, limit)) return all;
  return submit(authored.filter(source => source === main || (source.id === replacement?.id && source.content !== replacement.content)));
}

// honk refuses a write that changes a setting only a restart applies, one error per setting, and names the setting in
// the message ("Changing global.log_level requires restarting honk"); nothing was written, so the draft and every
// later write stay valid.
export type RestartSetting = {key: string | null; sourceId: string; line: number | null};
export const restartSettings = (diagnostics: ConfigDiagnostic[]): RestartSetting[] =>
  diagnostics
    .filter(item => item.level === 'error' && item.code === 'restart-required')
    .map(item => ({key: /\b[a-z][a-z0-9_]*(?:\.[a-z0-9_]+)+\b/.exec(item.message)?.[0] ?? (item.message || null), sourceId: item.source_id, line: item.line}));
export const restartRequired = (diagnostics: ConfigDiagnostic[]) => restartSettings(diagnostics).length;

// honk reports the write's own source for a restart-required setting, never where the setting is written, so a setting
// the configuration does not mention at all is one honk turned off at startup: its file default then differs from the
// running value and every write is refused until the file states the value and honk restarts once. honk stopped
// comparing against the downgraded value in 0.1.0-beta.5.
export const unwrittenRestartSettings = (settings: RestartSetting[], sources: {content?: string | null}[]) =>
  settings.filter(setting => {
    const leaf = setting.key?.split('.').pop();
    return leaf !== undefined && leaf !== '' && !sources.some(source => (source.content ?? '').includes(leaf));
  });

// The label of each kind of configuration source.
export const sourceKinds: Record<ConfigSource['kind'], Key> = {
  main: 'config.kind.main',
  include: 'config.kind.include',
  subscription: 'nodes.kind.subscription',
  generated: 'config.kind.generated'
};
