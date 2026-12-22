import {expect, it} from 'vitest';
import type {ProbeResult} from '../../api/model';
import {translate, type Translator} from '../../i18n';
const t: Translator = (key, params) => translate('en', key, params);
import {probeToast} from './probe';

it('tells a failed probe from one whose result is unknown', () => {
  const item = (state: 'healthy' | 'unavailable' | 'unknown', latency_ms: number | null, error: string | null = null, ip_version = 'ipv4') =>
    ({member_id: 'hk', state, latency_ms, error, ip_version}) as ProbeResult['results'][number];
  const result = (...results: ProbeResult['results']) => ({results}) as ProbeResult;
  expect(probeToast(result(item('healthy', 5.4)), 'hk', 'HK', t)).toEqual({kind: 'positive', text: t('nodes.probed', {name: 'HK', n: 5.4})});
  expect(probeToast(result(item('unavailable', null, 'refused')), 'hk', 'HK', t)).toEqual({kind: 'negative', text: t('nodes.probeFailed', {name: 'HK'})});
  expect(probeToast(result(item('unknown', null, 'deadline')), 'hk', 'HK', t)).toEqual({
    kind: 'neutral',
    text: t('nodes.probeUnknownWhy', {name: 'HK', error: t('ui.backend.probeDeadline')})
  });
  // A reason without words of its own is left out rather than shown as a bare code.
  expect(probeToast(result(item('unknown', null, 'socket_gone')), 'hk', 'HK', t)).toEqual({kind: 'neutral', text: t('nodes.probeUnknown', {name: 'HK'})});
  expect(probeToast(result(item('unknown', null)), 'hk', 'HK', t)).toEqual({kind: 'neutral', text: t('nodes.probeUnknown', {name: 'HK'})});
  expect(probeToast(result(), 'hk', 'HK', t)).toEqual({kind: 'neutral', text: t('nodes.probeUnknown', {name: 'HK'})});
});

it('folds the IPv4 and IPv6 rows of a probe into one state', () => {
  const item = (ip_version: 'ipv4' | 'ipv6', state: 'healthy' | 'unavailable' | 'unknown', latency_ms: number | null = null) =>
    ({
      member_id: 'hk',
      ip_version,
      state,
      latency_ms,
      error: state === 'unavailable' ? 'probe_failed' : state === 'unknown' ? 'address_unavailable' : null
    }) as ProbeResult['results'][number];
  const toast = (...results: ProbeResult['results']) => probeToast({results} as ProbeResult, 'hk', 'HK', t);
  expect(toast(item('ipv4', 'unavailable'), item('ipv6', 'healthy', 12))).toEqual({kind: 'positive', text: t('nodes.probed', {name: 'HK', n: 12})});
  expect(toast(item('ipv4', 'unavailable'), item('ipv6', 'unknown'))).toEqual({kind: 'negative', text: t('nodes.probeFailed', {name: 'HK'})});
  expect(toast(item('ipv4', 'unavailable'), item('ipv6', 'unavailable'))).toEqual({kind: 'negative', text: t('nodes.probeFailed', {name: 'HK'})});
  expect(toast(item('ipv4', 'unknown'), item('ipv6', 'unknown')).kind).toBe('neutral');
});

it('says why the first hop of an unavailable node could not be reached', () => {
  const item = (ip_version: 'ipv4' | 'ipv6', os_error: string | null, error = 'probe_failed') =>
    ({
      member_id: 'hk',
      ip_version,
      state: 'unavailable',
      latency_ms: null,
      error,
      socket_error: os_error && {dialed_ip: ip_version === 'ipv4' ? '203.0.113.5' : '2001:db8::5', os_error}
    }) as ProbeResult['results'][number];
  const text = (...results: ProbeResult['results']) => probeToast({results} as ProbeResult, 'hk', 'HK', t).text;
  const why = (key: Parameters<Translator>[0], ip: string) => t('nodes.probeFailedSocket', {name: 'HK', reason: t(key, {ip})});
  expect(text(item('ipv4', 'host_unreachable'))).toBe('HK: unreachable, host unreachable (203.0.113.5)');
  expect(text(item('ipv4', 'network_unreachable'))).toBe(why('nodes.socketError.networkUnreachable', '203.0.113.5'));
  expect(text(item('ipv4', 'permission_denied'))).toBe(why('nodes.socketError.permissionDenied', '203.0.113.5'));
  // IPv4 is the row described; IPv6 speaks only when IPv4 has no reason.
  expect(text(item('ipv6', 'network_unreachable'), item('ipv4', 'host_unreachable'))).toBe(why('nodes.socketError.hostUnreachable', '203.0.113.5'));
  expect(text(item('ipv4', null), item('ipv6', 'network_unreachable'))).toBe(why('nodes.socketError.networkUnreachable', '2001:db8::5'));
  // Without a socket error, a code that says more than "the probe failed" is given.
  expect(text(item('ipv4', null, 'deadline'))).toBe(t('nodes.probeFailedWhy', {name: 'HK', error: t('ui.backend.probeDeadline')}));
  expect(text(item('ipv4', null))).toBe(t('nodes.probeFailed', {name: 'HK'}));
});
