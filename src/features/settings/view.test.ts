import {afterEach, expect, it, vi} from 'vitest';
import {runtimeSettings} from '../../../mock/fixtures';
import type {RuntimeSettingsPatch} from '../../api/model';
import {translate, type Translator} from '../../i18n';
import {
  geodataUpdateReason,
  numericAccess,
  numericFields,
  numericFieldView,
  probeFailure,
  profileView,
  recorderAccess,
  recorderFields,
  recorderView,
  flowRecordingNote,
  recordingNote,
  runtimeApplyReason
} from './view';
import {ApiError} from '../../api/error';
const t: Translator = (key, params) => translate('en', key, params);
it('validates numeric bounds and writes typed partial patches without losing sibling edits', () => {
  expect(numericFieldView('flows.max_flows', '63', 64, 128, t).invalid).toBe(true);
  expect(numericFieldView('flows.max_flows', '128', 64, 128, t).invalid).toBe(false);
  expect(numericFieldView('flows.max_flows', '129', 64, 128, t).invalid).toBe(true);
  expect(numericFieldView('flows.retention_seconds', '1.5', 1, undefined, t).invalid).toBe(true);
  expect(numericFieldView('flows.max_flows', '100', 64, undefined, t).description).toBe('At least 64');
  expect(numericFieldView('flows.max_flows', '1', 1, undefined, t).invalid).toBe(false);
  const patch: RuntimeSettingsPatch = {log: {level: 'debug'}};
  numericAccess['log.buffered_records'].write(patch, 128);
  numericAccess['flows.max_flows'].write(patch, 256);
  numericAccess['flows.retention_seconds'].write(patch, 10);
  numericAccess['dns_log.max_records'].write(patch, 64);
  expect(patch).toEqual({log: {level: 'debug', buffered_records: 128}, flows: {max_flows: 256, retention_seconds: 10}, dns_log: {max_records: 64}});
  expect(numericAccess['log.buffered_records'].read(runtimeSettings)).toBe(1024);
  expect(numericAccess['flows.max_flows'].read({...runtimeSettings, flows: undefined})).toBeUndefined();
});
it('distinguishes connection errors from successful status', () => {
  const view = profileView([{id: 'a', name: 'Home'}], {key: 'settings.httpError', params: {status: 503}, error: true, requestId: 'req-1'}, t, 'en');
  expect(view.choices).toEqual([{id: 'a', label: 'Home'}]);
  expect(view.result).toMatchObject({error: true});
  expect(view.result?.text).toContain('503');
  expect(view.result?.request).toContain('req-1');
  expect(view.result?.link).toBeUndefined();
  expect(profileView([], null, t, 'en').result).toBeNull();
  expect(profileView([], {key: 'settings.cors', error: true, docs: 'sign-in'}, t, 'zh-TW').result?.link).toEqual({
    href: 'https://daeuniverse.org/zh-TW/doona/troubleshooting#sign-in',
    text: 'Sign-in and cross-origin failures',
    external: true
  });
});

it('offers a control for every setting its access table covers, in table order', () => {
  expect(recorderFields).toEqual(['record_flows', 'record_logs', 'record_dns_log']);
  expect(recorderFields).toEqual(Object.keys(recorderAccess));
  expect(numericFields).toEqual(['log.buffered_records', 'dns_log.max_records', 'flows.max_flows', 'flows.retention_seconds']);
  expect(numericFields).toEqual(Object.keys(numericAccess));
});
it('recorder controls follow the reported state and the wire form', () => {
  const t = ((key: string, params?: Record<string, unknown>) => (params ? `${key}:${JSON.stringify(params)}` : key)) as unknown as Translator;
  const active = recorderView('record_flows', 'auto', {allowed: true, mode: 'auto', active: true}, t);
  expect(active.tone).toBe('ok');
  expect(active.disabled).toBe(false);
  expect(active.items.map(item => item.id)).toEqual(['auto', 'on', 'off']);
  const forbidden = recorderView('record_logs', 'auto', {allowed: false, mode: 'auto', active: false}, t);
  expect(forbidden.tone).toBe('muted');
  expect(forbidden.disabled).toBe(true);
  expect(forbidden.status).toBe('settings.recordingForbidden');
  expect(recorderView('record_dns_log', 'off', undefined, t).tone).toBe('neutral');
  const recording = {flows: active, logs: active, dns_log: active, events: {active: false}, grace_remaining_seconds: 0} as never;
  expect(recordingNote(recording, 60, t)).toBe('settings.recordingDetached');
  expect(recordingNote({...(recording as object), grace_remaining_seconds: 42} as never, 60, t)).toBe('settings.recordingGrace:{"n":42}');
  const capturing = {...(recording as object), events: {active: true}} as never;
  expect(recordingNote(capturing, 60, t)).toBe('settings.recordingEventsGrace:{"n":60}');
  expect(recordingNote(capturing, null, t)).toBe('settings.recordingEvents');
  expect(recordingNote(undefined, 60, t)).toBeNull();
  expect(recordingNote({} as never, null, t)).toBeNull();
});

it('names the pages that make automatic flow recording capture', () => {
  const auto = (id: 'record_flows' | 'record_logs') => recorderView(id, 'auto', undefined, t).items.find(item => item.id === 'auto')?.label;
  expect(auto('record_flows')).toBe('On flow demand');
  expect(auto('record_logs')).toBe('On log demand');
  expect(flowRecordingNote('auto', 60, t)).toContain('60');
  expect(flowRecordingNote('auto', null, t)).toBeNull();
  expect(flowRecordingNote('on', 60, t)).toBeNull();
  for (const lang of ['zh-TW', 'zh-CN'] as const)
    for (const key of ['settings.record.autoFlows', 'settings.recordFlowsAuto'] as const) expect(translate(lang, key)).not.toBe(translate('en', key));
});

it('names why a connection test failed and ignores a cancelled test', () => {
  const idle = {aborted: false, reason: undefined};
  const base = 'https://router.example/api';
  const origin = 'https://doona.example';
  expect(probeFailure(new Error('late'), {aborted: true, reason: new DOMException('Connection timeout', 'TimeoutError')}, base, origin)).toEqual({
    key: 'settings.timeout'
  });
  expect(probeFailure(new DOMException('Aborted', 'AbortError'), {aborted: true, reason: new DOMException('Aborted', 'AbortError')}, base, origin)).toBeNull();
  expect(probeFailure(new ApiError(401, 'authentication_required', 'Token required'), idle, base, origin)).toEqual({key: 'settings.unauthorized'});
  expect(probeFailure(new ApiError(401, 'authentication_required', 'Token required'), idle, base, origin, 'wrong')).toEqual({key: 'settings.tokenRejected'});
  expect(probeFailure(new ApiError(200, 'empty_response', 'Empty'), idle, base, origin)).toEqual({key: 'settings.nonJson'});
  expect(probeFailure(new ApiError(200, 'invalid_discovery', 'Missing API version'), idle, base, origin)).toEqual({key: 'settings.invalidResponse'});
  expect(probeFailure(new ApiError(502, 'bad_gateway', 'Bad gateway'), idle, base, origin)).toEqual({key: 'settings.httpError', params: {status: 502}});
  expect(probeFailure(new SyntaxError('Unexpected token'), idle, base, origin)).toEqual({key: 'settings.nonJson'});
});

it('gives a failed request the network advice and its docs, whether fetch threw or the client wrapped it as status 0', () => {
  const idle = {aborted: false, reason: undefined};
  const base = 'https://router.example/api';
  const wrapped = new ApiError(0, 'network_error', 'Failed to fetch');
  const cases: [error: unknown, origin: string, expected: ReturnType<typeof probeFailure>][] = [
    [new TypeError('Failed to fetch'), 'https://doona.example', {key: 'settings.cors', docs: 'sign-in'}],
    [wrapped, 'https://doona.example', {key: 'settings.cors', docs: 'sign-in'}],
    [new TypeError('Failed to fetch'), 'https://router.example', {key: 'settings.network', docs: 'sign-in'}],
    [wrapped, 'https://router.example', {key: 'settings.network', docs: 'sign-in'}]
  ];
  for (const [error, origin, expected] of cases) expect(probeFailure(error, idle, base, origin)).toEqual(expected);
});

it('says why Apply for backend options is disabled only for a value out of range, not for having nothing to apply', () => {
  const idle = {busy: false, invalid: null};
  expect(runtimeApplyReason(idle, t)).toBeNull();
  expect(runtimeApplyReason({...idle, invalid: 'Flow table size'}, t)).toBe('Flow table size must be a whole number within the range shown');
  expect(runtimeApplyReason({busy: true, invalid: 'x'}, t)).toBeNull();
});

it('says a geodata update needs its status, and nothing while it loads', () => {
  expect(geodataUpdateReason({busy: false, loaded: false, failed: true}, t)).toBe('The geodata status could not be read, so it cannot be updated');
  expect(geodataUpdateReason({busy: false, loaded: false, failed: false}, t)).toBeNull();
  expect(geodataUpdateReason({busy: true, loaded: false, failed: true}, t)).toBeNull();
  expect(geodataUpdateReason({busy: false, loaded: true, failed: true}, t)).toBeNull();
});

import {hookHarness} from '../../store/testHelpers';
import {useBackendForm} from './useBackendForm';
import {readProfiles, writeProfiles} from '../../api/profiles';
import {replaceAddress} from '../../shell/route';
import {toast} from '../../ui/ui';
vi.mock('react', async original => ({
  ...(await original<typeof import('react')>()),
  ...(await import('../../store/testHelpers')).hookHarness.hooks,
  useState: (initial: unknown) => hookHarness.hooks.useState(typeof initial === 'function' ? initial() : initial),
  useCallback: (fn: unknown) => fn,
  useLayoutEffect: () => undefined
}));
vi.mock('../../shell/preferences', () => ({
  readSettings: () => ({
    api: 'mock',
    token: '',
    activeId: 'demo',
    profiles: [
      {id: 'demo', name: 'Demo', api: 'mock', token: ''},
      {id: 'home', name: 'Home', api: 'http://home.test', token: ''}
    ]
  })
}));
const leave = vi.hoisted(() => vi.fn<(action: () => void) => void>());
vi.mock('../../shell/draft', () => ({useDraftGuard: () => ({clear: vi.fn(), leave: (action: () => void) => action()}), useLeave: () => leave}));
vi.mock('../../shell/route', async original => ({...(await original<typeof import('../../shell/route')>()), replaceAddress: vi.fn()}));
vi.mock('../../api/profiles', async original => {
  const actual = await original<typeof import('../../api/profiles')>();
  return {...actual, readProfiles: vi.fn(actual.readProfiles), writeProfiles: vi.fn()};
});
vi.mock('../../api/session', () => ({dropOrphanSession: vi.fn()}));
vi.mock('../../ui/ui', async original => ({...(await original<typeof import('../../ui/ui')>()), toast: vi.fn()}));
vi.mock('../../i18n', async original => ({...(await original<typeof import('../../i18n')>()), useT: () => t}));
afterEach(() => vi.unstubAllGlobals());
it('refuses an invalid backend URL without persisting or scheduling a saved toast', () => {
  hookHarness.reset();
  vi.mocked(writeProfiles).mockClear();
  vi.mocked(toast).mockClear();
  const setItem = vi.fn();
  const reload = vi.fn();
  vi.stubGlobal('sessionStorage', {setItem});
  vi.stubGlobal('location', {reload});
  const read = () => hookHarness.render(() => useBackendForm(''));
  read().changeApi('garbage://x');
  expect(read().invalid).toBe(true);
  read().save();
  expect(writeProfiles).not.toHaveBeenCalled();
  expect(setItem).not.toHaveBeenCalled();
  expect(toast).not.toHaveBeenCalled();
  expect(reload).not.toHaveBeenCalled();
});
it('leaves the question about unsaved edits to the shell when the profile is switched', () => {
  hookHarness.reset();
  vi.mocked(writeProfiles).mockClear();
  vi.stubGlobal('sessionStorage', {setItem: vi.fn()});
  vi.stubGlobal('location', {reload: vi.fn()});
  const read = () => hookHarness.render(() => useBackendForm(''));
  read().changeApi('https://router.test');
  read().switchProfile('home');
  expect(writeProfiles).not.toHaveBeenCalled();
  expect(leave).toHaveBeenCalledOnce();
  vi.mocked(readProfiles).mockReturnValueOnce({profiles: [{id: 'home', name: 'Home', api: 'http://home.test', token: ''}], activeId: 'demo'});
  leave.mock.calls[0][0]();
  expect(writeProfiles).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({activeId: 'home'}));
});
it('stays on its profile when the one to switch to was deleted while the question was open', () => {
  hookHarness.reset();
  vi.mocked(writeProfiles).mockClear();
  vi.mocked(toast).mockClear();
  leave.mockClear();
  const read = () => hookHarness.render(() => useBackendForm(''));
  read().switchProfile('home');
  vi.mocked(readProfiles).mockReturnValueOnce({profiles: [], activeId: ''});
  leave.mock.calls[0][0]();
  expect(writeProfiles).not.toHaveBeenCalled();
  expect(toast).toHaveBeenCalledExactlyOnceWith('warning', t('settings.switchProfileGone'));
});
it.each(['activity', 'settings'] as const)('sends a changed connection through a protected page when the start page is %s', start => {
  hookHarness.reset();
  vi.mocked(replaceAddress).mockClear();
  const reload = vi.fn();
  vi.stubGlobal('sessionStorage', {setItem: vi.fn()});
  vi.stubGlobal('location', {reload});
  const read = () => hookHarness.render(() => useBackendForm('', start));
  read().changeApi('https://router.test');
  read().save();
  expect(replaceAddress).toHaveBeenCalledExactlyOnceWith('activity', '');
  expect(reload).toHaveBeenCalledOnce();
});
