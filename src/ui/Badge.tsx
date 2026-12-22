import type {ReactNode} from 'react';
import {cx} from './cx';
import {TextTooltip} from './Tooltip';

// Without children the light is the dot alone, for a place that names the state elsewhere.
export function Light({tone, children, small}: {tone: 'ok' | 'warn' | 'err' | 'info' | 'neutral' | 'muted'; children?: ReactNode; small?: boolean}) {
  return <span className={cx('rp-light', tone, small && 'sm')}>{children != null && <span>{children}</span>}</span>;
}
// Small lights in a row that wraps, one per line of text, all in one tone.
export function Lights({lines, tone}: {lines: string[]; tone: 'ok' | 'warn' | 'err' | 'info' | 'neutral' | 'muted'}) {
  return (
    <div className="rp-cluster">
      {lines.map(line => (
        <Light key={line} small tone={tone}>
          {line}
        </Light>
      ))}
    </div>
  );
}
// A line of subtle text that explains what is beside it.
export function Note({children}: {children: ReactNode}) {
  return <p className="rp-note">{children}</p>;
}
// S2's NotificationBadge in its indicator form: a dot for new or pending activity, which `label` names; a link points
// its aria-describedby at the `id`.
export function NotificationBadge({id, label}: {id: string; label: string}) {
  return <span id={id} className="rp-notification-badge" role="img" aria-label={label} />;
}
export function Badge({children, tone, className, tip}: {children: ReactNode; tone?: 'warn' | 'negative'; className?: string; tip?: string}) {
  return (
    <TextTooltip className={cx('rp-badge', tone, className)} text={tip}>
      {children}
    </TextTooltip>
  );
}
