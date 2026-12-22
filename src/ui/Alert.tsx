import {useEffect, useRef, useState, type ReactNode} from 'react';
import {Button as RButton} from 'react-aria-components';
import {useT} from '../i18n';
import {errorLines} from '../api/error';
import {cx} from './cx';
import {Button} from './Button';
import Close from './icons/Close';

// The close button leaves with its alert, so a keyboard goes on to the next control, or the one before, not the page body.
function focusBeside(alert: HTMLElement) {
  const stops = Array.from(document.querySelectorAll<HTMLElement>('a[href], button, input, select, textarea, [tabindex]')).filter(
    element => element.tabIndex >= 0 && !element.matches(':disabled') && !alert.contains(element) && element.getClientRects().length
  );
  const next = stops.find(element => alert.compareDocumentPosition(element) & Node.DOCUMENT_POSITION_FOLLOWING);
  (next ?? stops.at(-1))?.focus();
}

// A message about a whole form or view, as S2's InlineAlert: a negative one takes focus when it appears after a
// submit, so the result is announced where the person is looking. `onClose` adds a close button, for a notice that stands
// on a page rather than answering something the person did.
export function InlineAlert({
  tone = 'negative',
  title,
  children,
  action,
  takeFocus,
  onClose
}: {
  tone?: 'negative' | 'notice' | 'informative';
  title?: string;
  children: ReactNode;
  action?: ReactNode;
  takeFocus?: boolean;
  onClose?: () => void;
}) {
  const t = useT();
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (takeFocus) ref.current?.focus();
  }, [takeFocus]);
  return (
    <div
      ref={ref}
      role={tone === 'negative' ? 'alert' : 'status'}
      tabIndex={takeFocus ? -1 : undefined}
      className={cx('rp-alert', tone, onClose && 'closable')}
    >
      {title && <strong className="rp-alert-title">{title}</strong>}
      <span>{children}</span>
      {action}
      {onClose && (
        <RButton
          className="rp-btn quiet icon close"
          aria-label={t('ui.close')}
          onPress={event => {
            if (event.pointerType === 'keyboard' || event.pointerType === 'virtual') focusBeside(ref.current!);
            onClose();
          }}
        >
          <Close />
        </RButton>
      )}
    </div>
  );
}

// A form's refusal or unconfirmed outcome: a neutral one is information, not an error. The caller keys it by `id`,
// which moves focus to it again.
// `lines` are the refused lines of a configuration, shown under the text; `children` follow them.
export type Problem = {id: number; text: string; kind?: 'neutral' | 'negative'; lines?: string[]; backend?: string[]};
export function ProblemAlert({problem, children}: {problem: Problem; children?: ReactNode}) {
  return (
    <InlineAlert tone={problem.kind === 'neutral' ? 'informative' : 'negative'} takeFocus>
      {problem.text}
      {problem.lines?.map((line, index) => (
        <span key={index} className="rp-alert-detail">
          {line}
        </span>
      ))}
      {children}
    </InlineAlert>
  );
}

// Retry refetches the failed resource rather than reloading the page.
// `message` words the error for a failed action instead of as a load failure; the backend's detail goes below it.
export function ErrorMessage({error, onRetry, message}: {error: Error | null | undefined; onRetry?: () => unknown; message?: (error: string) => string}) {
  const t = useT();
  // A retry is a refetch: Retry stays pending until it settles, whatever it returns.
  const [retrying, setRetrying] = useState(false);
  if (!error) return null;
  const retry = async () => {
    setRetrying(true);
    try {
      await onRetry?.();
    } catch {
      // The refetch reports its own failure through the error this alert shows.
    } finally {
      setRetrying(false);
    }
  };
  const {summary, detail} = errorLines(error, t);
  return (
    <InlineAlert
      action={
        onRetry && (
          <Button small quiet isPending={retrying} onPress={() => void retry()}>
            {t('ui.retry')}
          </Button>
        )
      }
    >
      {message ? message(summary) : t('ui.loadFailed', {error: summary})}
      {detail && <span className="rp-alert-detail">{detail}</span>}
    </InlineAlert>
  );
}
