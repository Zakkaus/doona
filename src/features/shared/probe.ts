import type {ProbeResult} from '../../api/model';
import {foldFamilies} from '../../api/selectors';
import {millis} from '../../api/u64';
import type {Key, Translator} from '../../i18n';
import {backendCode, knownCode} from '../../i18n/backend';

export function probeLevel(row: Pick<ProbeResult['results'][number], 'state' | 'latency_ms'> | undefined): 'positive' | 'negative' | 'neutral' {
  return row?.state === 'healthy' && row.latency_ms != null ? 'positive' : row?.state === 'unavailable' ? 'negative' : 'neutral';
}
const socketReasons: Record<string, Key> = {
  permission_denied: 'nodes.socketError.permissionDenied',
  network_unreachable: 'nodes.socketError.networkUnreachable',
  host_unreachable: 'nodes.socketError.hostUnreachable'
};
// Why a node is unavailable: the first hop's socket error, else a code the UI has words for that says more than that the
// probe failed.
function probeFailure({socket_error, error}: ProbeResult['results'][number], name: string, t: Translator) {
  const key = socket_error && socketReasons[socket_error.os_error];
  if (key) return t('nodes.probeFailedSocket', {name, reason: t(key, {ip: socket_error.dialed_ip})});
  return error && error !== 'probe_failed' && knownCode(error) ? t('nodes.probeFailedWhy', {name, error: backendCode(error, t)}) : undefined;
}
// The node's rows fold as the latency column folds them: one answering family makes it available, and a probe that
// could not tell (timed out, or its cleanup failed) is not a node that is down. A reason the UI has no words for is
// left out rather than shown as a bare code.
export function probeToast(result: ProbeResult, id: string, name: string, t: Translator) {
  const items = result.results.filter(item => item.member_id === id);
  const row = foldFamilies(items);
  const kind = probeLevel(row);
  if (kind === 'positive') return {kind, text: t('nodes.probed', {name, n: millis(row!.latency_ms!)})};
  if (kind === 'negative') {
    // The row that decided the state speaks first, then any other failed row with a reason.
    const why = [row!, ...items.filter(item => item.state === 'unavailable')].map(item => probeFailure(item, name, t)).find(Boolean);
    return {kind, text: why ?? t('nodes.probeFailed', {name})};
  }
  const error = items.find(item => item.error && knownCode(item.error))?.error;
  return {kind: 'neutral' as const, text: error ? t('nodes.probeUnknownWhy', {name, error: backendCode(error, t)}) : t('nodes.probeUnknown', {name})};
}

export function probeFallbackNotice(fallback: {from: Key; to: Key} | undefined, name: string, t: Translator): string {
  return fallback ? ` ${t('probe.fallback', {name, requested: t(fallback.from), used: t(fallback.to)})}` : '';
}
