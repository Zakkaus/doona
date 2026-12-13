import {useContext} from 'react';
import {useT, useLang, LOCALE} from '../../i18n';
import {formatRate, formatUnit, formatDuration} from '../../i18n/format';
import {useCapabilities, useRuntime, useDatapath, useNoticeFeed, reopenEvents} from '../../store';
import {getApi} from '../../api';
import {interestingNotice} from '../../api/selectors';
import {engineStatus} from '../../features/shared/engineStatus';
import {NoticeList, noticeRows} from '../../features/activity/widgets';
import {Divider, ErrorMessage, Kv, Light, Link} from '../../ui/ui';
import {WidgetSpeed} from '../../ui/WidgetPanel';
import {usePalette} from '../../ui/charts';
import ArrowDown from '../../ui/icons/ArrowDown';
import ArrowUp from '../../ui/icons/ArrowUp';
import {href} from '../route';
import {contentLimit, canonicalForm, WidgetSurface, type Widget} from './layout';
import {RuntimeWidget, MemoryWidget} from './ContentRuntime';
import {RankingWidget, OutboundWidget, Connections, Dns, DnsLatency} from './ContentShares';
import {ModeWidget, GroupWidget} from './ContentPolicies';
import {CurrentLatency, Latency, NodeAvailability, Sources, Groups} from './ContentNodes';
import {ModuleState, readState} from '../../ui/ModuleState';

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
export function Contents({item, onChange}: {item: Widget; onChange?: (item: Widget) => void}) {
  const surface = useContext(WidgetSurface);
  const form = canonicalForm(item, surface);
  item = {...item, form};
  switch (item.id) {
    case 'download':
    case 'upload':
    case 'history':
    case 'speed':
    case 'traffic':
    case 'connections':
    case 'cpu':
      return <RuntimeWidget item={item} form={form} />;
    case 'memory':
      return <MemoryWidget item={item} form={form} />;
    case 'ranking':
      return <RankingWidget item={item} />;
    case 'outbounds':
    case 'outboundErrors':
      return <OutboundWidget item={item} />;
    case 'global':
    case 'mode':
      return <ModeWidget targetOnly={item.id === 'global'} fill={surface === 'panel'} />;
    case 'latency':
      return <CurrentLatency item={item} onChange={onChange} />;
    case 'nodeLatency':
      return <Latency item={item} />;
    case 'nodeAvailability':
      return <NodeAvailability item={item} />;
    case 'sourceHealth':
    case 'providerBudget':
      return <Sources item={item} />;
    case 'policyGroups':
      return <Groups item={item} />;
    case 'connectionOutbounds':
    case 'connectionNetworks':
      return <Connections item={item} />;
    case 'dnsAnswers':
      return <Dns item={item} />;
    case 'dnsLatency':
      return <DnsLatency item={item} />;
    case 'group':
      return <GroupWidget item={item} onChange={onChange} />;
    case 'status':
      return <StatusWidget item={item} />;
    case 'notices':
      return <NoticesWidget item={item} />;
    case 'divider':
      return <Divider orientation="horizontal" />;
    default:
      return null;
  }
}
function StatusWidget({item}: {item: Widget}) {
  const t = useT();
  const locale = LOCALE[useLang()];
  const runtime = useRuntime();
  const path = useDatapath(useCapabilities().data?.resources.datapath?.available === true);
  const status = engineStatus(runtime.data?.lifecycle.state, path.data?.state, '—', t);
  return (
    <ModuleState state={readState(runtime)}>
      <ErrorMessage error={path.error} onRetry={path.refetch} />
      <Light tone={status.tone}>{status.text}</Light>
      <Kv compact row={item.size !== 'small'} items={[[t('ov.uptime'), formatDuration(runtime.data?.lifecycle.uptime_seconds ?? null, locale)]]} />
    </ModuleState>
  );
}
function NoticesWidget({item}: {item: Widget}) {
  const api = getApi();
  const t = useT();
  const feed = useNoticeFeed(interestingNotice);
  const records = feed.records;
  const rows = noticeRows(records, t).rows.slice(0, contentLimit(item.size));
  return (
    <>
      <ErrorMessage error={feed.error} onRetry={() => reopenEvents(api)} />
      {!rows.length ? (
        <span className="rp-label">{t('widgets.noNotices')}</span>
      ) : (
        <>
          <NoticeList rows={rows} label={t('act.issues')} />
          <Link appearance="link" href={href('events')}>
            {t('widgets.noticeCount', {n: records.length})}
          </Link>
        </>
      )}
    </>
  );
}
