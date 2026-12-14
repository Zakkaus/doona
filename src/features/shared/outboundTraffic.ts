import {offered} from '../../api/capabilities';
import type {OutboundTraffic} from '../../api/selectors';
import {parseU64} from '../../api/u64';
import {formatNumber, type Translator} from '../../i18n';
import {formatBytes} from '../../i18n/format';
import {useCapabilities, useRuntimeOutbounds} from '../../store';

// The runtime's outbound counters, the read the dashboard's outbounds card polls: every card on a page shares it, and
// a backend without them, as dae, reads none. A paused reader, as a card scrolled away, keeps what it last read.
export function useOutboundTraffic(paused = false) {
  const capabilities = useCapabilities();
  return useRuntimeOutbounds(offered(capabilities.data?.resources, 'runtime_outbounds', {whileLoading: false}), paused).data;
}

// A count as the reader's locale writes it; a dash for none.
export const count = (value: string | number | null | undefined, locale: string) => {
  const n = typeof value === 'number' ? value : parseU64(value ?? null);
  return n === null ? '—' : formatNumber(n, locale);
};
// An outbound's counters as the card's facts: what went up and down, the connections open now and since the counters
// started, and the failures. Without counters, as on dae or for a name honk has not counted yet, each reads a dash.
export function trafficFacts(traffic: OutboundTraffic | null, locale: string, t: Translator): Array<[string, string]> {
  return [
    [t('ui.upload'), traffic ? formatBytes(traffic.upload_bytes, locale) : '—'],
    [t('ui.download'), traffic ? formatBytes(traffic.download_bytes, locale) : '—'],
    [t('act.active'), count(traffic?.active_connections, locale)],
    [t('obs.connections'), count(traffic?.total_connections, locale)],
    [t('obs.failures'), count(traffic?.errors, locale)]
  ];
}
