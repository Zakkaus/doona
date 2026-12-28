import {formatBytes, formatDuration} from '../../i18n/format';
import type {Capabilities, RecorderState, RuntimeSettingField, RuntimeSettings, RuntimeSettingsPatch, GeoData, Version} from '../../api/model';
import {engineOf} from '../../api/engines';
import {formatList, type Lang, type Params, type Translator} from '../../i18n';
import {href} from '../../shell/route';
import {docsHref, type DocsAnchor} from '../shared/docs';
import {geodataConfigurable, runtimeFieldLabels} from './nav';
import {ApiError} from '../../api/error';
import type {Key} from '../../i18n';

export type Recorder = Extract<RuntimeSettingField, 'record_flows' | 'record_logs' | 'record_dns_log'>;
export type Numeric = Exclude<RuntimeSettingField, 'log.level' | Recorder | 'geodata' | 'subscriptions.auto_update' | 'auth.session_lifetime_seconds'>;
const HOUR = 3600;
const sessionLifetimes = [HOUR, 12 * HOUR, 24 * HOUR, 7 * 24 * HOUR, 30 * 24 * HOUR, 90 * 24 * HOUR];
// A lifetime set outside this list joins it, so the select always shows the stored value.
export const sessionLifetimeItems = (seconds: number, locale: string, t: Translator) =>
  [...new Set([...sessionLifetimes, seconds])]
    .sort((a, b) => a - b)
    .map(value => ({
      id: String(value),
      label:
        value % (24 * HOUR) === 0
          ? t('ui.duration.day', {n: value / (24 * HOUR)})
          : value % HOUR === 0 && value < 24 * HOUR
            ? t('ui.duration.hour', {n: value / HOUR})
            : formatDuration(String(value), locale)
    }));
export type RecorderChoice = 'auto' | 'on' | 'off';
export const recorderAccess: Record<Recorder, {state: 'flows' | 'logs' | 'dns_log'}> = {
  record_flows: {state: 'flows'},
  record_logs: {state: 'logs'},
  record_dns_log: {state: 'dns_log'}
};
export const recorderFields = Object.keys(recorderAccess) as Recorder[];
const recorderAutoLabel: Record<Recorder, Key> = {
  record_flows: 'settings.record.autoFlows',
  record_logs: 'settings.record.autoLogs',
  record_dns_log: 'settings.record.autoDnsLog'
};
const recorderChoiceLabel = {on: 'settings.record.on', off: 'settings.record.off'} as const;
export function recorderView(id: Recorder, choice: RecorderChoice, state: RecorderState | undefined, t: Translator) {
  const forbidden = state ? !state.allowed : false;
  return {
    id,
    label: t(runtimeFieldLabels[id]),
    value: choice,
    items: (['auto', 'on', 'off'] as const).map(mode => ({
      id: mode,
      label: t(mode === 'auto' ? recorderAutoLabel[id] : recorderChoiceLabel[mode])
    })),
    disabled: forbidden,
    tone: forbidden ? ('muted' as const) : state?.active ? ('ok' as const) : ('neutral' as const),
    status: t(forbidden ? 'settings.recordingForbidden' : state?.active ? 'settings.recordingActive' : 'settings.recordingIdle')
  };
}
// engineGrace is how long the engine keeps a recorder after its demand ends, when the engine defines one.
export function recordingNote(recording: RuntimeSettings['recording'] | undefined, engineGrace: number | null, t: Translator) {
  if (!recording) return null;
  const grace = recording.grace_remaining_seconds ?? 0;
  if (grace > 0) return t('settings.recordingGrace', {n: grace});
  if (!recording.events) return null;
  if (!recording.events.active) return t('settings.recordingDetached');
  return engineGrace === null ? t('settings.recordingEvents') : t('settings.recordingEventsGrace', {n: engineGrace});
}
export const flowRecordingNote = (choice: RecorderChoice, grace: number | null, t: Translator) =>
  choice === 'auto' && grace !== null ? t('settings.recordFlowsAuto', {n: grace}) : null;
export const numericAccess: Record<
  Numeric,
  // read is undefined when the engine omits the section or member.
  {read: (value: RuntimeSettings) => number | undefined; write: (patch: RuntimeSettingsPatch, value: number) => void}
> = {
  'log.buffered_records': {
    read: s => s.log?.buffered_records,
    write: (p, v) => {
      (p.log ??= {}).buffered_records = v;
    }
  },
  'dns_log.max_records': {
    read: s => s.dns_log?.max_records,
    write: (p, v) => {
      (p.dns_log ??= {}).max_records = v;
    }
  },
  'flows.max_flows': {
    read: s => s.flows?.max_flows,
    write: (p, v) => {
      (p.flows ??= {}).max_flows = v;
    }
  },
  'flows.retention_seconds': {
    read: s => s.flows?.retention_seconds,
    write: (p, v) => {
      (p.flows ??= {}).retention_seconds = v;
    }
  }
};
export const numericFields = Object.keys(numericAccess) as Numeric[];
export function numericFieldView(id: Numeric, value: string, floor: number, ceiling: number | undefined, t: Translator) {
  return {
    id,
    value,
    label: t(runtimeFieldLabels[id]),
    floor,
    ceiling,
    invalid: !/^\d+$/.test(value) || Number(value) < floor || (ceiling !== undefined && Number(value) > ceiling),
    description: ceiling === undefined ? t('settings.rangeMin', {min: floor}) : t('settings.range', {min: floor, max: ceiling})
  };
}
export function geodataRows(assets: GeoData['assets'], locale: string) {
  return assets.map(asset => ({
    id: asset.kind,
    kind: asset.kind,
    size: formatBytes(asset.size_bytes, locale),
    modifiedAt: asset.modified_at,
    sha: asset.sha256.slice(0, 12),
    shaTitle: asset.sha256,
    source: asset.source_redacted ?? '—'
  }));
}
// A LAN address on the native API's default port, as the engine's listener is usually reached.
export const apiPlaceholder = 'http://192.168.1.1:9527';
// A failed connection test links the sign-in section, which also leads to access from another origin.
export type ConnectionDocs = Extract<DocsAnchor, 'sign-in'>;
export function profileView(
  profiles: Array<{id: string; name: string}>,
  result: {key: Key; params?: Params; error?: boolean; requestId?: string | null; id?: number; docs?: ConnectionDocs} | null,
  t: Translator,
  lang: Lang
) {
  return {
    choices: profiles.map(profile => ({id: profile.id, label: profile.name})),
    result: result
      ? {
          text: t(result.key, result.params),
          request: result.requestId ? t('ui.requestNote', {requestId: result.requestId}) : '',
          error: !!result.error,
          id: result.id ?? 0,
          steps: result.key === 'settings.corsHttps',
          link: result.docs ? {href: docsHref(lang, result.docs), text: t('ov.lim.docsSignIn'), external: true} : undefined
        }
      : null
  };
}
export function runtimeApplyReason({busy, invalid}: {busy: boolean; invalid: string | null}, t: Translator): string | null {
  return !busy && invalid ? t('settings.runtimeInvalid', {field: invalid}) : null;
}

export function geodataUpdateReason({busy, loaded, failed}: {busy: boolean; loaded: boolean; failed: boolean}, t: Translator): string | null {
  return !busy && !loaded && failed ? t('settings.geodataUnread') : null;
}

// Where sources cannot be edited here, the engine may take download URLs from the configuration file.
export function geodataFromConfig(
  capabilities: Capabilities | undefined,
  version: Pick<Version, 'engine'> | undefined,
  t: Translator,
  lang: Lang
): {text: string; docs: {href: string; text: string}; config?: {href: string; text: string}} | null {
  const resources = capabilities?.resources;
  if (!resources?.geodata.available || resources.geodata.can_update !== true || geodataConfigurable(resources)) return null;
  const engine = engineOf(version);
  const reason = engine.reason('geodata', capabilities!);
  if (reason?.code !== 'no-download-urls') return null;
  const keys = formatList(
    lang,
    reason.settings.map(setting => setting.key)
  );
  return {
    text: t('settings.geodataFromConfig', {keys}),
    docs: {href: docsHref(lang, 'state-db'), text: t('ov.lim.docsStateDb')},
    config: resources.config.available ? {href: href('config', {tab: 'source'}), text: t('nav.config')} : undefined
  };
}

// Why a connection test failed, in the page language; null when the test was cancelled rather than timed out.
export function probeFailure(
  error: unknown,
  signal: Pick<AbortSignal, 'aborted' | 'reason'>,
  base: string,
  origin: string,
  token = ''
): {key: Key; params?: Params; docs?: ConnectionDocs} | null {
  const backend = new URL(base);
  // An HTTPS page reaches an HTTP backend only with permission from both the backend and the browser, whose prompt can
  // outlast the test.
  const mixed = backend.protocol === 'http:' && origin.startsWith('https:');
  if (signal.aborted && (signal.reason as {name?: string} | undefined)?.name === 'TimeoutError')
    return mixed ? {key: 'settings.corsHttps', docs: 'sign-in'} : {key: 'settings.timeout'};
  if (signal.aborted) return null;
  // Fetch does not distinguish cross-origin network failures from CORS rejection; the client wraps both as status 0.
  const unreachable = (error instanceof ApiError && error.code === 'network_error') || error instanceof TypeError;
  if (unreachable && backend.origin !== origin) return {key: mixed ? 'settings.corsHttps' : 'settings.cors', docs: 'sign-in'};
  if (unreachable) return {key: 'settings.network', docs: 'sign-in'};
  if (error instanceof ApiError) {
    // The backend refuses a missing and a wrong token alike; which one it was is known here.
    if (error.status === 401) return {key: token ? 'settings.tokenRejected' : 'settings.unauthorized'};
    if (error.code === 'empty_response') return {key: 'settings.nonJson'};
    if (error.code === 'invalid_discovery') return {key: 'settings.invalidResponse'};
    return {key: 'settings.httpError', params: {status: error.status}};
  }
  if (error instanceof SyntaxError) return {key: 'settings.nonJson'};
  return {key: 'settings.network', docs: 'sign-in'};
}
