import {expect, it} from 'vitest';
import type {HonkExitIpResult, HonkExitIpRow} from '../../api/model';
import {translate, type Translator} from '../../i18n';
import {exitIpFamilies, exitIpReason} from './exitIp';

const t: Translator = (key, params) => translate('en', key, params);

const row = (ip: string | null, error: string | null) =>
  ({ip, resolved_node_id: null, target: 'https://1.1.1.1/cdn-cgi/trace', error, socket_error: null}) as HonkExitIpRow;
const answer = (ipv4: HonkExitIpResult['ipv4'], ipv6: HonkExitIpResult['ipv6']) =>
  ({observed_at: '2026-12-15T00:00:00Z', target: {type: 'node', node_id: 'hk-01'}, ip_version: 'both', ipv4, ipv6}) as HonkExitIpResult;

it('lists IPv4 first, an address where a family answered and the reason where it failed', () => {
  expect(exitIpFamilies(answer(row('203.0.113.7', null), row(null, 'timeout')), t)).toEqual([
    {family: 'IPv4', ip: '203.0.113.7', reason: null},
    {family: 'IPv6', ip: null, reason: 'Timed out'}
  ]);
});

it('leaves out a family the query did not ask about', () => {
  expect(exitIpFamilies(answer(null, row('2001:db8::1', null)), t)).toEqual([{family: 'IPv6', ip: '2001:db8::1', reason: null}]);
});

it('reads a failure code this build does not know as the query failing', () => {
  expect(exitIpReason('dial_failed', t)).toBe('Could not connect');
  expect(exitIpReason('something_new', t)).toBe(t('widgets.exitIpFailed'));
});
