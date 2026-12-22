import type {Key, Translator} from '../../i18n';
import {enumLabel} from '../../i18n/enum';
import type {HonkNodeLinkPreview} from '../../api/model';

// Why honk skips a pasted line, by its fixed code.
const skipKeys = {
  'config-parse': 'nodes.preview.skip.configParse',
  'unknown-protocol': 'nodes.preview.skip.unknownProtocol',
  'invalid-config-value': 'nodes.preview.skip.invalidValue',
  'removed-vless-mode': 'nodes.preview.skip.removedVlessMode',
  'unsupported-vless-parameter': 'nodes.preview.skip.unsupportedVlessParameter',
  'duplicate-vless-parameter': 'nodes.preview.skip.duplicateVlessParameter',
  'unsupported-wireguard-peers': 'nodes.preview.skip.unsupportedWireguardPeers'
} as const satisfies Record<HonkNodeLinkPreview['skipped'][number]['code'], Key>;

// One pasted line as honk read it: whether it imports, and the reason it does not or the warnings it carries.
export type PreviewLine = {id: string; line: number; name: string; protocol: string; imports: boolean; text: string};

// Every line honk reported, in the order pasted. A skipped line has no name or protocol; its reason names the setting that
// failed when honk says which.
export function previewLines(preview: HonkNodeLinkPreview, t: Translator): PreviewLine[] {
  const imported = preview.importable.map(row => ({
    id: `i${row.line}`,
    line: row.line,
    name: row.name,
    protocol: row.protocol,
    imports: true,
    text: row.warnings.length ? t('ui.aside', {text: t('nodes.preview.import'), note: row.warnings.join(t('ui.separator'))}) : t('nodes.preview.import')
  }));
  const skipped = preview.skipped.map(row => ({
    id: `s${row.line}`,
    line: row.line,
    name: '—',
    protocol: '—',
    imports: false,
    text: row.field ? t('ui.aside', {text: enumLabel(skipKeys, row.code, t), note: row.field}) : enumLabel(skipKeys, row.code, t)
  }));
  return [...imported, ...skipped].sort((a, b) => a.line - b.line);
}
