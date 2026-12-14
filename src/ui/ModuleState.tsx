import type {ReactNode} from 'react';
import {useT, type Key, type Translator} from '../i18n';
import {formatDuration, relativeStart} from '../i18n/format';
import {ApiError, errorLines} from '../api/error';
import {ErrorMessage} from './Alert';
import {Badge} from './Badge';
import {Empty} from './Empty';
import {SkeletonBar, SkeletonGroup} from './Skeleton';
import {TextTooltip} from './Tooltip';

// Why a value reads "—": the backend does not provide it, the credentials may not read it (a 403), it has not been
// read yet (an exit IP is looked up on request only), or its read failed.
export type MissingReason = 'unsupported' | 'forbidden' | 'notQueried' | 'failed';
const missingKeys = {
  unsupported: 'widgets.missing.unsupported',
  forbidden: 'widgets.missing.forbidden',
  notQueried: 'widgets.missing.notQueried',
  failed: 'widgets.missing.failed'
} as const satisfies Record<MissingReason, Key>;
export const missingText = (reason: MissingReason, t: Translator) => t(missingKeys[reason]);
// A dash in a value's place, its tooltip naming why the value is missing.
export function MissingDash({reason}: {reason: MissingReason}) {
  const t = useT();
  return <TextTooltip text={missingText(reason, t)}>—</TextTooltip>;
}
// The reason a read's data is missing, from its error: a 403 is a refusal, any other error a failed read.
export const missingFrom = (error: Error | null): MissingReason | null =>
  !error ? null : error instanceof ApiError && error.status === 403 ? 'forbidden' : 'failed';

// When a card's data was last read and how often it is read (`every` in milliseconds, 0 when only changes bring a read),
// or `live` for a stream; `at` is undefined until the first read answers.
export type Freshness = {at: number | undefined; every: number} | 'live';
// The data time in words, worked out when called, so a tooltip says it as it opens and nothing re-renders each second.
export function freshnessText(fresh: Freshness, t: Translator, locale: string, now = Date.now()) {
  if (fresh === 'live') return t('widgets.updatedLive');
  if (fresh.at === undefined) return missingText('notQueried', t);
  const ago = relativeStart(new Date(fresh.at).toISOString(), locale, now);
  if (!fresh.every) return t('widgets.updatedOnChange', {ago});
  return t('widgets.updated', {ago, every: formatDuration(String(Math.max(1, Math.round(fresh.every / 1000))), locale)});
}

// What a widget's reads are doing. `stale` is a failed refresh over figures read before, which stay; `missing` is why
// the widget has nothing to draw but a dash: a backend that does not offer what it reads, or a read it may not make;
// `empty` is the message for a read with nothing to show. `fresh` gives the data time, asked for when it is shown.
export type ReadState = {
  loading: boolean;
  error: Error | null;
  retry: () => unknown;
  stale: boolean;
  missing: MissingReason | null;
  empty?: string | null;
  fresh?: () => Freshness | null;
};
// An `optional` read feeds one field only: it is waited for, and its failure over data it had marks the widget stale,
// but a first read it fails or is refused leaves the rest drawn, and the widget marks that field with `missingFrom`.
type Read = {
  data: unknown;
  loading: boolean;
  error: Error | null;
  refetch: () => unknown;
  fresh?: () => Freshness | null;
  optional?: boolean;
};
// The state of one read, or of several a widget needs together: loading until each has answered once, failed when
// any failed, and stale when one failed over data it had. When the main read, the first, is refused with a 403 before
// it had data, the widget draws a dash that says so, since a retry would be refused again; another read's refusal
// draws its error or keeps the main read's data. The data time is the first read's that keeps one, so a widget lists
// its main read first.
export function readState(reads: Read | readonly Read[], {missing = null, empty}: {missing?: MissingReason | null; empty?: string | null} = {}): ReadState {
  const list: readonly Read[] = Array.isArray(reads) ? reads : [reads as Read];
  // An optional read counts only when its failure is over data it had.
  const counted = list.filter(read => !read.optional || read.data !== undefined);
  const failed = counted.find(read => read.error);
  const error = failed?.error ?? null;
  const main = list[0];
  const refused = main && !main.optional && main.data === undefined && missingFrom(main.error) === 'forbidden' ? 'forbidden' : null;
  const timed = list.find(read => read.fresh);
  return {
    loading: !missing && list.some(read => read.data === undefined && !read.error),
    error,
    retry: () => Promise.all(list.map(read => read.refetch())),
    stale: counted.some(read => read.error && read.data !== undefined),
    missing: missing ?? refused,
    empty,
    fresh: timed?.fresh
  };
}

// A widget body in its read's state. Until the first answer it draws `lines` Skeleton lines and, for a chart, a block
// of `chart` pixels, or in a card that holds its height (`held`) one block filling it; a `quiet` body (a preview,
// which reads nothing) draws a dash instead. A first read that fails
// draws its error and retry alone. A failed refresh keeps the last figures under a badge that names the failure. A
// backend without the read, or a read refused, draws a dash, and its tooltip says why.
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
  if (state.missing)
    return (
      <span className="rp-label">
        <MissingDash reason={state.missing} />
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
