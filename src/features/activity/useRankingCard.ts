import {useMemo, useState} from 'react';
import {poll, useCapabilities, useConnections, useDeviceAliases} from '../../store';
import {LOCALE, useLang, useT} from '../../i18n';
import {usePalette} from '../../ui/charts';
import {useNearViewport} from '../../ui/ui';
import {activityRanking} from './view';

// The poll runs every 20 seconds while the card is near the viewport; off screen it is paused and keeps its last list.
export function useRankingCard(enabled = true, selection?: {by: string; setBy: (by: string) => void}, limit = 5) {
  const t = useT();
  const locale = LOCALE[useLang()];
  const p = usePalette();
  const [localBy, setLocalBy] = useState('dev');
  const by = selection?.by ?? localBy;
  const setBy = selection?.setBy ?? setLocalBy;
  const available = useCapabilities().data?.resources.connections.available;
  const [ref, near] = useNearViewport();
  // Paused only once it has a list to keep showing; before that it loads wherever it is.
  const [loaded, setLoaded] = useState(false);
  const connections = useConnections(undefined, enabled && available === true, !near && loaded, poll.summary);
  if (connections.data && !loaded) setLoaded(true);
  const aliases = useDeviceAliases();
  const rows = useMemo(() => activityRanking(connections.data, by, p, locale, t, limit, aliases), [connections.data, by, p, locale, t, limit, aliases]);
  const state = connections.data ? (rows.length ? 'ready' : 'empty') : connections.error ? 'error' : available === true ? 'loading' : 'unavailable';
  return {
    ref,
    connections: connections.data,
    by,
    setBy,
    rows,
    state,
    // A refresh that fails keeps the list read before; the card says so above it.
    error: connections.error ?? undefined,
    retry: connections.refetch,
    truncated: !!connections.data?.truncated
  };
}
