import type {ConfigDiagnostic, ConfigSource} from '../../api/model';
import {fileName} from '../../dae/sources';
import {formatNumber, type Key, type Translator} from '../../i18n';
import {enumLabel} from '../../i18n/enum';
import {explainDiagnostic, offlineDependencyCode} from './offlineDependency';

export type DiagnosticRow = {
  id: string;
  level: ConfigDiagnostic['level'];
  tone: 'err' | 'warn' | 'info';
  levelText: string;
  sourceId: string;
  line: number | null;
  where: string;
  message: string;
  code: string;
  // What the diagnostic says, without where: the same error moved by an edit above it keeps it.
  identity: string;
  // The row as listed: its line (with the file when it is another source) and its message.
  text: string;
  // The backend's own words, kept under every row that has them, even where the message repeats them.
  backend: string | null;
  // A line in the source on show moves its editor; another source opens there.
  action: 'jump' | 'open' | null;
  // A missing or unreadable offline file, which the docs explain how to restore.
  offline: boolean;
  count: number;
};
const tones = {error: 'err', warning: 'warn', info: 'info'} as const;
const levels: Record<ConfigDiagnostic['level'], Key> = {error: 'config.level.error', warning: 'config.level.warning', info: 'config.level.info'};
// Identical diagnostics, such as one warning per duplicate entry at the same place, share one row with their count.
export function diagnosticRows(
  diagnostics: ConfigDiagnostic[],
  sources: ConfigSource[],
  locale: string,
  t: Translator,
  current: string | null = null
): DiagnosticRow[] {
  const paths = new Map(sources.map(source => [source.id, fileName(source)]));
  // The key is also the row id, so a selection follows its diagnostic when the polled list changes around it.
  const groups = new Map<string, {item: ConfigDiagnostic; count: number}>();
  for (const item of diagnostics) {
    const key = JSON.stringify([item.level, item.source_id, item.line, item.column, item.code, item.message, item.params]);
    const group = groups.get(key);
    if (group) group.count++;
    else groups.set(key, {item, count: 1});
  }
  return [...groups].map(([key, {item, count}]) => {
    const path = paths.get(item.source_id) ?? item.source_id;
    const text = explainDiagnostic(item, t).summary;
    const message = count > 1 ? t('config.repeated', {text, n: formatNumber(count, locale)}) : text;
    const own = item.source_id === current;
    const line = item.line === null ? null : formatNumber(item.line, locale);
    return {
      id: key,
      level: item.level,
      tone: tones[item.level],
      levelText: enumLabel(levels, item.level, t),
      sourceId: item.source_id,
      line: item.line,
      where: item.line === null ? path : `${path}:${item.line}`,
      message,
      code: item.code,
      identity: JSON.stringify([item.source_id, item.code, item.message, item.params]),
      text:
        line === null
          ? own
            ? message
            : t('ui.valuePair', {label: path, value: message})
          : own
            ? t('config.atLine', {line, message})
            : t('config.atFile', {file: path, line, message}),
      backend: item.message || null,
      action: !own ? 'open' : item.line === null ? null : 'jump',
      offline: offlineDependencyCode(item.code),
      count
    };
  });
}
