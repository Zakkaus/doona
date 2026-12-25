import type {Provider} from '../../api/model';
import {enumLabel} from '../../i18n/enum';
import {memoryTone, providerUsage, type OutboundNames} from '../../api/selectors';
import {formatNumber, type Key, type Translator} from '../../i18n';
import {formatDuration, localMinute, localTime, formatBytes, formatBytesFraction} from '../../i18n/format';
import {backendMessage, knownCode, oneLine} from '../../i18n/backend';
// Its own file, so the start page's subscription card does not load the whole nodes page view.
import type {ProviderRow} from './view';

export function intervalText(seconds: number, locale: string, t: Translator) {
  return seconds === 0
    ? t('nodes.manualOnly')
    : seconds % 3600 === 0
      ? t('nodes.everyHours', {n: seconds / 3600})
      : t('nodes.everyDuration', {duration: formatDuration(String(seconds), locale)});
}

// honk sends details {stage, node, group_id} with a fetch_failed: the step that failed, and the node name and group id the download took.
// An engine that sends none keeps the plain error text. A direct download has neither node nor group, and an engine
// that omits `download` only fetches directly; a download that failed before an outbound was chosen says nothing.
function fetchFailure(item: ProviderRow, names: OutboundNames | undefined, t: Translator): string[] | undefined {
  const error = item.last_error;
  const details = error?.details as {stage?: unknown; node?: unknown; group_id?: unknown} | null | undefined;
  if (error?.code !== 'fetch_failed' || typeof details?.stage !== 'string') return undefined;
  const {stage} = details;
  // The node comes as the name the engine knows it by; only the group is an id, which the page words by its name.
  const node = typeof details.node === 'string' && details.node ? details.node : null;
  const group = typeof details.group_id === 'string' && details.group_id ? (names?.get(details.group_id) ?? details.group_id) : null;
  const via =
    node && group
      ? t('nodes.fetchViaNodeGroup', {node, group})
      : node
        ? t('nodes.fetchViaNode', {node})
        : group
          ? t('nodes.fetchViaGroup', {group})
          : !item.download || item.download.route === 'direct'
            ? t('nodes.fetchDirect')
            : null;
  // A stage with words of its own replaces the code's, which said the nodes are kept; any other stage is appended to them.
  const ownWords = stage !== error.code && knownCode(stage);
  const reason = oneLine(backendMessage(error.code, error.message, t, details), t);
  return [reason, via, ownWords ? t('nodes.fetchKept') : null].filter((line): line is string => line !== null);
}

// The diagnostics with which honk refuses a refresh that would break a proxy chain hop or a group exit; it keeps the previous nodes.
const referenceCodes = new Set([
  'invalid-chain-hop-reference',
  'ambiguous-chain-hop-reference',
  'unsupported-chain-hop',
  'invalid-group-exit-target',
  'ambiguous-group-exit-target',
  'unsupported-group-exit-target',
  'group-exit-route-too-long'
]);
const referenceRejected = (error: Provider['last_error']) =>
  error?.code === 'publication_rejected' && referenceCodes.has((error.details as {diagnostic_code?: string} | null | undefined)?.diagnostic_code ?? '');

export function providerRowView(item: ProviderRow, seconds: number | null | undefined, locale: string, t: Translator, names?: OutboundNames) {
  const kinds: Record<ProviderRow['kind'], Key> = {
    subscription: 'nodes.kind.subscription',
    file: 'nodes.kind.file',
    inline: 'nodes.kind.inline',
    builtin: 'nodes.kind.builtin',
    unattributed: 'nodes.kind.unattributed'
  };
  const statuses: Record<Provider['status'], Key> = {ok: 'nodes.status.ok', stale: 'nodes.status.stale', error: 'nodes.status.error'};
  const tones = {ok: 'ok', stale: 'warn', error: 'err'} as const;
  const pseudo = item.kind === 'builtin' || item.kind === 'unattributed';
  // stale also covers a subscription that holds nothing yet: never loaded, and no failure to say why.
  const never = item.kind === 'subscription' && item.status === 'stale' && item.updated_at === null && item.last_error === null;
  // The share of the allowance used, for a meter.
  const {used, share} = providerUsage(item.traffic);
  // undefined: no configuration entry to write; null: an entry without an interval, which can still get one.
  const interval = item.kind === 'subscription' ? seconds : undefined;
  const name = item.displayName ?? item.name;
  const failure = fetchFailure(item, names, t) ?? (referenceRejected(item.last_error) ? [t('nodes.proxyChain.refreshRejected')] : undefined);
  return {
    id: item.id,
    name,
    url: item.url_redacted ?? undefined,
    kind: enumLabel(kinds, item.kind, t),
    count: formatNumber(item.node_count, locale),
    usage: used === null ? '—' : item.traffic?.total_bytes ? formatBytesFraction(used, item.traffic.total_bytes, locale, t) : formatBytes(used, locale),
    updatedAt: pseudo ? null : item.updated_at,
    expires: item.expires_at ? localTime(item.expires_at, locale) : '—',
    // The date a subscription runs out, which its card tones as it nears.
    expiresAt: item.kind === 'subscription' ? item.expires_at : null,
    // To the minute, for a card too narrow for the seconds; `expires` is its full form.
    expiresShort: item.expires_at ? localMinute(item.expires_at, locale) : '—',
    quota: share === null ? null : {pct: share, tone: memoryTone(share)},
    interval: interval == null ? '—' : intervalText(interval, locale, t),
    status: pseudo ? null : never ? t('nodes.status.never') : enumLabel(statuses, item.status, t),
    tone: never ? ('neutral' as const) : tones[item.status],
    // A failure the engine explained is shown by the help popover beside the status, so it has no tooltip as well.
    error: !failure && item.last_error ? oneLine(backendMessage(item.last_error.code, item.last_error.message, t), t) : undefined,
    failure,
    refreshLabel: t('nodes.refresh', {name}),
    removeLabel: t('nodes.remove', {name})
  };
}
