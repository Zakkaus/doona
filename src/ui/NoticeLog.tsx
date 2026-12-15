import {useId} from 'react';
import Copy from './icons/Copy';
import {useT} from '../i18n';
import type {Diagnostic, Notice, NoticeKind} from '../api/diagnostics';
import {Button} from './Button';
import {Light} from './Badge';
import {TimeCell} from './TimeCell';

const TONE: Record<NoticeKind, 'ok' | 'err' | 'warn' | 'info' | 'neutral'> = {
  positive: 'ok',
  negative: 'err',
  warning: 'warn',
  info: 'info',
  neutral: 'neutral'
};

// This session's notifications, newest first, each with its tone, its words and when it showed. A failure's row copies
// its error for a bug report, as its toast did.
export function NoticeLog({entries, onCopy}: {entries: Notice[]; onCopy: (diagnostic: Diagnostic) => void}) {
  const t = useT();
  const title = useId();
  return (
    <section className="rp-notice-log" aria-labelledby={title}>
      <h3 id={title} className="rp-label">
        {t('shell.notices.title')}
      </h3>
      {entries.length ? (
        <ol className="rp-notice-list rp-overlay-scroll">
          {[...entries].reverse().map(({key, kind, text, detail, time, diagnostic}) => (
            <li key={key} className="rp-notice">
              <Light tone={TONE[kind]} small />
              <div className="msg">
                <span>{text}</span>
                {detail && <span className="rp-label">{detail}</span>}
                <span className="rp-label">
                  <TimeCell at={time} />
                </span>
              </div>
              {diagnostic && (
                <Button quiet small icon label={t('toast.copyError')} onPress={() => onCopy(diagnostic)}>
                  <Copy />
                </Button>
              )}
            </li>
          ))}
        </ol>
      ) : (
        <p className="rp-label">{t('shell.notices.empty')}</p>
      )}
    </section>
  );
}
