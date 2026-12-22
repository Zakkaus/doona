import {cardHeadings, useOverview} from './useOverview';
import {statusRow} from './skeleton';
import {useT} from '../../i18n';
import {
  ActionGroup,
  Badge,
  Card,
  ConfirmDialog,
  HelpRow,
  DataTable,
  Kv,
  Light,
  Link,
  Note,
  TextLink,
  TextTooltip,
  ErrorMessage,
  PageSkeleton,
  SkeletonBody,
  Skeleton,
  Empty,
  VisuallyHidden
} from '../../ui/ui';
import Download from '../../ui/icons/Download';
import {LimitHelpButton} from '../shared/MissingData';
import {ReloadConfirm} from '../shared/ReloadConfirm';
import type {PageProps} from '../../shell/routes';
import {href} from '../../shell/route';

// The attachments table's height, at most, which its Skeleton draws while the datapath loads; its rows set the height below it.
const attachmentsHeight = 250;
// The status card's count of these is a display preference; the card's link opens its switch.
const limitNoticeSetting = href('settings', {card: 'appearance', field: 'limitNotice'});
export function Overview({query}: PageProps) {
  const t = useT();
  const vm = useOverview(query);
  const status = <Light tone={vm.status.tone}>{vm.status.text}</Light>;
  return (
    <div className="rp-page">
      <ErrorMessage error={vm.errors.capabilities} onRetry={vm.retry.capabilities} />
      {vm.waiting ? (
        <PageSkeleton shape={statusRow} />
      ) : (
        <div className="rp-between" id={cardHeadings.status}>
          <div className="rp-cluster">
            {vm.status.href ? (
              <Link appearance="link" href={vm.status.href}>
                {status}
              </Link>
            ) : (
              status
            )}
            <Kv row items={vm.strip} />
            {vm.reload && (
              <TextTooltip text={vm.reload.tooltip}>
                <Light small tone={vm.reload.tone}>
                  {vm.reload.text}
                </Light>
              </TextTooltip>
            )}
          </div>
          <div className="rp-cluster">
            <ActionGroup actions={[{id: 'export', label: t('ov.export'), icon: <Download />, isDisabled: !vm.canExport, onAction: vm.export}, ...vm.actions]} />
            <ReloadConfirm {...vm.confirmReload} />
            <ConfirmDialog {...vm.confirmSuspend} title={t('ov.suspendTitle')} confirmLabel={t('ov.suspend')}>
              <p className="rp-label">{t('ov.suspendHelp')}</p>
            </ConfirmDialog>
          </div>
        </div>
      )}
      <div className="rp-g3">
        <Card title={t('ov.f.engine')}>
          <ErrorMessage error={vm.errors.version} onRetry={vm.retry.version} />
          {vm.engine.state === 'ready' ? (
            <>
              <Kv items={vm.engine.fields} />
              {vm.engine.profiles.length > 0 && (
                <div className="rp-cluster">
                  {vm.engine.profiles.map(profile => (
                    <Badge key={profile.id}>{profile.text}</Badge>
                  ))}
                </div>
              )}
            </>
          ) : vm.engine.state === 'loading' ? (
            <Skeleton facts={6} below={vm.engine.profiles.length > 0 ? 'body' : undefined} />
          ) : vm.errors.version ? null : (
            <Empty>{t('ov.unavailable')}</Empty>
          )}
        </Card>
        <Card title={t('ov.counters')}>
          <ErrorMessage error={vm.errors.runtime} onRetry={vm.retry.runtime} />
          {vm.counters.state === 'ready' ? (
            <>
              <Kv items={vm.counters.fields} />
              <span className="rp-label">{vm.counters.since}</span>
            </>
          ) : vm.counters.state === 'loading' ? (
            <Skeleton facts={6} helped={[5]} below="caption" />
          ) : vm.errors.runtime ? null : (
            <Empty>{t('ov.unavailable')}</Empty>
          )}
        </Card>
        <Card title={t('act.memory')}>
          <ErrorMessage error={vm.errors.memory} onRetry={vm.retry.memory} />
          {vm.memory.state === 'ready' ? (
            <Kv items={vm.memory.fields} />
          ) : vm.memory.state === 'loading' ? (
            <Skeleton facts={7} helped={[2]} metered={[0]} />
          ) : vm.errors.memory ? null : (
            <Empty>{t('ov.unavailable')}</Empty>
          )}
        </Card>
      </div>
      <div className="rp-g21 rp-overview-lower">
        <Card title={t('ov.datapath')} titleId={cardHeadings.datapath} help={{title: t('ov.datapath'), text: vm.datapath.help}}>
          <ErrorMessage error={vm.errors.datapath} onRetry={vm.retry.datapath} />
          {vm.datapath.state === 'ready' ? (
            <>
              <Kv items={vm.datapath.fields} />
              {vm.datapath.countNote && <Note>{vm.datapath.countNote}</Note>}
              {vm.datapath.showAttachments && (
                <DataTable
                  label={t('ov.attachments')}
                  height={attachmentsHeight}
                  rows={vm.datapath.attachments}
                  empty={t('ov.noAttachments')}
                  cols={[
                    {id: 'n', label: t('ui.name'), minWidth: 128, isRowHeader: true, render: a => a.name},
                    {id: 'i', label: t('ov.interface'), minWidth: 88, drop: 2, render: a => a.interface},
                    {id: 'd', label: t('ov.direction'), minWidth: 80, grow: 0, drop: 1, render: a => a.direction},
                    {id: 's', label: t('ui.state'), minWidth: 88, grow: 0, render: a => a.state}
                  ]}
                />
              )}
            </>
          ) : vm.datapath.state === 'loading' ? (
            vm.datapath.userspace ? (
              <Skeleton facts={5} below="caption" typical />
            ) : (
              <Skeleton facts={10} below={attachmentsHeight} typical />
            )
          ) : vm.errors.datapath ? null : (
            <Empty>{t('ov.unavailable')}</Empty>
          )}
          {/* The runtime's degradations show even when the datapath could not be read. */}
          {(vm.datapath.errors.length > 0 || vm.datapath.warning || vm.datapath.degradations.length > 0) && (
            <div className="rp-cluster">
              {vm.datapath.errors.map((error, i) => (
                <TextTooltip key={i} text={error.tooltip}>
                  <Light small tone="err">
                    {error.text}
                  </Light>
                </TextTooltip>
              ))}
              {vm.datapath.warning && (
                <Light small tone="warn">
                  {vm.datapath.warning}
                </Light>
              )}
              {vm.datapath.degradations.map(d => (
                <HelpRow key={d.id} help={d.tooltip ? {title: d.text, text: d.tooltip, link: d.link} : undefined}>
                  <Light small tone="warn">
                    {d.text}
                  </Light>
                </HelpRow>
              ))}
            </div>
          )}
        </Card>
        <Card title={t('ov.resources')}>
          {vm.resources.state === 'ready' ? (
            <div className="rp-capabilities">
              {vm.resources.rows.map(row => (
                <div key={row.id} className="rp-capability">
                  {/* The dot leads its label, so a wide column cannot set it nearer the next label than its own. */}
                  <Light tone="ok">
                    <Link appearance="link" href={row.href}>
                      {row.label}
                    </Link>
                  </Light>
                  {/* The status is the dot alone; the text still reaches assistive technology. */}
                  <VisuallyHidden>{row.text}</VisuallyHidden>
                </div>
              ))}
            </div>
          ) : vm.resources.state === 'loading' ? (
            <SkeletonBody shape="rows" />
          ) : vm.errors.capabilities ? null : (
            <Empty>{t('ov.unavailable')}</Empty>
          )}
        </Card>
      </div>
      {vm.limits.length > 0 && (
        <Card title={t('ov.lim.title')} titleId={cardHeadings.limits} aside={<TextLink link={{href: limitNoticeSetting, text: t('ov.lim.noticeSetting')}} />}>
          <ul className="rp-limits">
            {vm.limits.map(group => (
              <li key={group.cause} className="rp-limit">
                <div className="rp-limit-text">
                  <span>{group.headline}</span>
                  {group.features && <span className="rp-note">{group.features}</span>}
                </div>
                {group.help ? <LimitHelpButton help={group.help} /> : group.link && <TextLink link={group.link} />}
              </li>
            ))}
          </ul>
        </Card>
      )}
    </div>
  );
}
