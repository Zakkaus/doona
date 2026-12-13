import type {ReactNode} from 'react';
import {useT} from '../i18n';
import {errorLines} from '../api/error';
import {ErrorMessage} from './Alert';
import {Badge} from './Badge';
import {Empty} from './Empty';
import {SkeletonBar, SkeletonGroup} from './Skeleton';
import {TextTooltip} from './Tooltip';

// What a widget's reads are doing. `stale` is a failed refresh over figures read before, which stay; `unavailable`
// is a backend that does not offer what the widget reads; `empty` is the message for a read with nothing to show.
export type ReadState = {
  loading: boolean;
  error: Error | null;
  retry: () => unknown;
  stale: boolean;
  unavailable: boolean;
  empty?: string | null;
};
type Read = {data: unknown; loading: boolean; error: Error | null; refetch: () => unknown};
// The state of one read, or of several a widget needs together: loading until each has answered once, failed when
// any failed, and stale when one failed over data it had.
export function readState(reads: Read | readonly Read[], {unavailable = false, empty}: {unavailable?: boolean; empty?: string | null} = {}): ReadState {
  const list: readonly Read[] = Array.isArray(reads) ? reads : [reads as Read];
  const error = list.find(read => read.error)?.error ?? null;
  return {
    loading: !unavailable && list.some(read => read.data === undefined && !read.error),
    error,
    retry: () => Promise.all(list.map(read => read.refetch())),
    stale: list.some(read => read.error && read.data !== undefined),
    unavailable,
    empty
  };
}

// A widget body in its read's state. Until the first answer it draws `lines` Skeleton lines and, for a chart, a block
// of `chart` pixels, or in a card that holds its height (`held`) one block filling it; a `quiet` body (a preview,
// which reads nothing) draws a dash instead. A first read that fails
// draws its error and retry alone. A failed refresh keeps the last figures under a badge that names the failure. A
// backend without the read draws a dash, and its tooltip says why.
export function ModuleState({
  state,
  lines = 2,
  chart,
  quiet = false,
  held = false,
  children
}: {
  state: ReadState;
  lines?: number;
  chart?: number;
  quiet?: boolean;
  held?: boolean;
  children: ReactNode;
}) {
  const t = useT();
  if (state.unavailable)
    return (
      <span className="rp-label">
        <TextTooltip text={t('widgets.unavailable')}>—</TextTooltip>
      </span>
    );
  if (state.error && !state.stale) return <ErrorMessage error={state.error} onRetry={state.retry} />;
  if (state.loading)
    return quiet ? (
      <span aria-hidden="true">—</span>
    ) : held ? (
      <SkeletonGroup>
        <SkeletonBar line="fill" />
      </SkeletonGroup>
    ) : (
      <SkeletonGroup>
        {Array.from({length: lines}, (_, i) => (
          <SkeletonBar key={i} line="body" />
        ))}
        {chart !== undefined && <SkeletonBar height={chart} />}
      </SkeletonGroup>
    );
  return (
    <>
      {state.error && (
        <Badge tone="warn" tip={t('ui.loadFailed', {error: errorLines(state.error, t).summary})}>
          {t('widgets.staleBadge')}
        </Badge>
      )}
      {state.empty ? <Empty>{state.empty}</Empty> : children}
    </>
  );
}
