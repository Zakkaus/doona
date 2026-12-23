import {LoadingText} from './LoadingText';
import * as stylex from '@stylexjs/stylex';
import {useContext} from 'react';
import {LocaleContext, useMessages} from '../i18n';
import {focusRing} from './focusRing';
import {RowTooltip as Tooltip} from './RowTooltip';

// How long ago a subscription was updated; the tooltip gives the full local time.
export function DateStamp({value, loading}: {value: string; loading?: boolean}) {
  const locale = useContext(LocaleContext);
  const t = useMessages();
  const date = new Date(value);
  if (!Number.isFinite(date.getTime())) return <LoadingText type="supporting" color="secondary" loading={loading} children={t.unknown} />;
  const zone = Intl.DateTimeFormat().resolvedOptions().timeZone;
  const seconds = (date.getTime() - Date.now()) / 1000;
  const units = [
    ['year', 31536000],
    ['month', 2592000],
    ['day', 86400],
    ['hour', 3600],
    ['minute', 60],
    ['second', 1]
  ] as const;
  const [unit, size] = units.find(([, size]) => Math.abs(seconds) >= size) ?? units[units.length - 1];
  const time = new Intl.RelativeTimeFormat(locale).format(Math.round(seconds / size), unit);
  return (
    <Tooltip content={new Intl.DateTimeFormat(locale, {dateStyle: 'long', timeStyle: 'long', timeZone: zone}).format(date)}>
      <LoadingText type="supporting" color="secondary" textWrap="wrap" hasTabularNumbers loading={loading}>
        <time dateTime={date.toISOString()} tabIndex={0} {...stylex.props(focusRing)}>
          {t.subscriptionUpdated.replace('{time}', time)}
        </time>
      </LoadingText>
    </Tooltip>
  );
}
