import {engineOf, type EngineReason} from '../../api/engines';
import type {Capabilities, RuntimeSettings, Version} from '../../api/model';
import type {Key, Lang, Translator} from '../../i18n';
import {docsHref} from './docs';
import {featureLink, reasonsHelp, resourceLabels, type LimitHelp, type LimitLink} from './limitHint';
import type {Resource} from './limitCauses';
import {recordingSettingsHref} from './link';

// What a page says in place of data a feature that is off would give: one line with what is missing and why, then help
// on how to turn it on or one link. `cause` stays the same in every language, for a closed notice to be remembered by.
export type Missing = {cause: EngineReason['code']; text: string; help?: LimitHelp; link?: LimitLink};

export const isLimited = (id: string): id is Resource => Object.hasOwn(resourceLabels, id);
type Recorder = 'flows' | 'logs' | 'dns_log';
export const isRecorder = (id: Resource): id is Recorder => id === 'flows' || id === 'logs' || id === 'dns_log';

// The cause after the feature's name; an unread configuration has a line of its own.
const causes: Partial<Record<EngineReason['code'], Key>> = {
  'recorder-off': 'ov.lim.r.recordOff',
  'mode-off': 'ov.lim.r.modeOff',
  'recorded-on-demand': 'ov.lim.r.onDemand',
  'build-lacks': 'ov.lim.r.lacks',
  'starting-or-stopping': 'ov.lim.notRunningReason'
};

// Why `id` is off. The runtime settings say when a recorder the configuration allows is set to Off; the engine gives
// every other reason, and is asked only about a feature that is off.
function offReason(id: Resource, capabilities: Capabilities, version: Pick<Version, 'engine'> | undefined, recording?: RuntimeSettings['recording']) {
  const resource = capabilities.resources[id];
  const recorder = isRecorder(id) ? recording?.[id] : undefined;
  if (resource.available && recorder?.allowed && recorder.mode === 'off') return {code: 'mode-off'} satisfies EngineReason;
  const flows = capabilities.resources.flows.recording;
  const off = !resource.available || recorder?.allowed === false || (id === 'flows' && (flows === 'off' || flows === 'auto'));
  return off ? engineOf(version).reason(id, capabilities, recording) : undefined;
}

// Undefined when the feature is on or nothing gives the reason; the page then keeps its own text. `label` names a whole
// page in place of the feature; null leaves the name to the card's title.
export function missingData(
  id: Resource,
  {
    capabilities,
    version,
    recording,
    label
  }: {capabilities: Capabilities; version: Pick<Version, 'engine'> | undefined; recording?: RuntimeSettings['recording']; label?: string | null},
  t: Translator,
  lang: Lang
): Missing | undefined {
  const reason = offReason(id, capabilities, version, recording);
  if (!reason) return undefined;
  const requirements = featureLink(t, lang, id, reason.code);
  const help = (links: LimitLink[] = []) => {
    const found = reasonsHelp([reason], engineOf(version), t, lang);
    return found && {...found, links: [...found.links, ...links, requirements]};
  };
  const found = {cause: reason.code};
  if (reason.code === 'config-unloaded') return {...found, text: t('ov.lim.h.configNotLoaded'), help: help()};
  const key = causes[reason.code];
  if (!key) return undefined;
  const value = t(key);
  // The not-running cause is a sentence of its own and begins with honk's name, which stays in lower case.
  const alone = reason.code === 'starting-or-stopping' ? value : value.charAt(0).toUpperCase() + value.slice(1);
  const text = label === null ? alone : t('ui.valuePair', {label: label ?? t(resourceLabels[id]), value});
  const runtime = capabilities.resources.runtime_settings;
  const settings: LimitLink[] =
    isRecorder(id) && runtime.available && runtime.fields?.includes(`record_${id}`) ? [{href: recordingSettingsHref, text: t('ui.recordingSettings')}] : [];
  switch (reason.code) {
    case 'recorder-off':
      return {...found, text, help: help()};
    case 'recorded-on-demand':
      return {...found, text, help: {...help(settings)!, label: t('ov.lim.howTo')}};
    case 'mode-off':
      return {...found, text, link: settings[0] ?? requirements};
    case 'build-lacks':
      return {...found, text, link: {href: docsHref(lang, 'honk-version'), text: t('ov.lim.docsVersion'), external: true}};
    default:
      return {...found, text, link: requirements};
  }
}
