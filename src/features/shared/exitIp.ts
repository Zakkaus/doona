import type {Key, Translator} from '../../i18n';
import type {HonkExitIpResult, HonkExitIpRow} from '../../api/model';

// Why an exit IP query failed for one address family, by honk's fixed code. A code this build does not know reads as
// the query's own failure.
const reasonKeys = {
  target_ambiguous: 'widgets.exitIpReason.targetAmbiguous',
  target_blocked: 'widgets.exitIpReason.targetBlocked',
  protocol_unsupported: 'widgets.exitIpReason.protocolUnsupported',
  timeout: 'widgets.exitIpReason.timeout',
  cancelled: 'widgets.exitIpReason.cancelled',
  local_refusal: 'widgets.exitIpReason.localRefusal',
  dial_failed: 'widgets.exitIpReason.dialFailed',
  tls_failed: 'widgets.exitIpReason.tlsFailed',
  http_failed: 'widgets.exitIpReason.httpFailed',
  http_status_rejected: 'widgets.exitIpReason.httpStatusRejected',
  redirect_rejected: 'widgets.exitIpReason.redirectRejected',
  response_too_large: 'widgets.exitIpReason.responseTooLarge',
  invalid_trace: 'widgets.exitIpReason.invalidTrace'
} as const satisfies Record<NonNullable<HonkExitIpRow['error']>, Key>;
export const exitIpReason = (code: string, t: Translator) => t(code in reasonKeys ? reasonKeys[code as keyof typeof reasonKeys] : 'widgets.exitIpFailed');

// The families an answer reports, IPv4 first: its address, or the reason it has none. A family the query did not ask
// about is not listed.
export type ExitIpFamily = {family: 'IPv4' | 'IPv6'; ip: string | null; reason: string | null};
export function exitIpFamilies(result: HonkExitIpResult, t: Translator): ExitIpFamily[] {
  const row = (family: ExitIpFamily['family'], answer: HonkExitIpResult['ipv4']): ExitIpFamily[] =>
    answer ? [{family, ip: answer.ip, reason: answer.ip ? null : answer.error ? exitIpReason(answer.error, t) : t('widgets.exitIpFailed')}] : [];
  return [...row('IPv4', result.ipv4), ...row('IPv6', result.ipv6)];
}
