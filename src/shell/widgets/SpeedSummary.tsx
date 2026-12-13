import {useT, useLang, LOCALE} from '../../i18n';
import {formatRate, formatUnit} from '../../i18n/format';
import {useCapabilities, useRuntime} from '../../store';
import {WidgetSpeed} from '../../ui/WidgetPanel';
import {usePalette} from '../../ui/charts';
import ArrowDown from '../../ui/icons/ArrowDown';
import ArrowUp from '../../ui/icons/ArrowUp';

// The rates widget's reading for a collapsed header: upload above download, each in its chart colour.
export function SpeedSummary({reserveWidth = false}: {reserveWidth?: boolean}) {
  const t = useT();
  const locale = LOCALE[useLang()];
  const p = usePalette();
  const capabilities = useCapabilities();
  const runtime = useRuntime(capabilities.data?.resources.runtime.available === true);
  const rates = runtime.data?.traffic.rates;
  return (
    <WidgetSpeed
      reserve={reserveWidth ? formatUnit(999.9, locale, 'unit.megabytePerSecond', 1) : undefined}
      rates={[
        {icon: <ArrowUp />, label: t('ui.upload'), value: formatRate(rates?.upload_bytes_per_second ?? null, locale), color: p.cat[3]},
        {icon: <ArrowDown />, label: t('ui.download'), value: formatRate(rates?.download_bytes_per_second ?? null, locale), color: p.cat[0]}
      ]}
    />
  );
}
