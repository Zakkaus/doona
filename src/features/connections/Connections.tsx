import {IpLookup} from '../../ui/IpLookup';
import {Link} from '../../ui/Link';
import {copyAddressAction, ipLookupSites} from '../shared/ipLookup';
import {OutboundTag} from '../shared/OutboundTag';
import {
  Badge,
  Button,
  ConfirmButton,
  ConfirmDialog,
  Form,
  HelpRow,
  DetailPanel,
  Kv,
  KvSections,
  LabeledSelect,
  Light,
  ChoiceMenu,
  RuleRef,
  Segmented,
  TextField,
  ErrorMessage,
  Tabs,
  TextTooltip,
  MoreMenu,
  Toolbar
} from '../../ui/ui';
import Download from '../../ui/icons/Download';
import Upload from '../../ui/icons/Upload';
import {FactStrip, type ChartFact} from '../../ui/charts';
import {SearchSelect} from '../../ui/SearchSelect';
import {Traffic} from './Traffic';
import {ConnectionTable} from './ConnectionTable';
import {RuleDialog} from '../shared/RuleDialog';
import type {PageProps} from '../../shell/routes';
import {useT} from '../../i18n';
import {useConnectionsPage} from './useConnectionsPage';
import {connectionsTabs} from './nav';
import type {ConnectionView} from './viewState';
import {useId, type ReactNode} from 'react';

// The summary's traffic tiles take the traffic tab's icons and tints.
const summaryIcons: Record<string, Pick<ChartFact, 'icon' | 'tint'>> = {up: {icon: <Upload />, tint: 'c4'}, down: {icon: <Download />, tint: 'c1'}};

export function Connections(props: PageProps) {
  const t = useT();
  const vm = useConnectionsPage(props);
  const nameFormId = useId();
  const cur = vm.detail;
  const list = (
    <>
      <Toolbar page>
        {vm.compact ? (
          <span className="rp-filter-row">
            <TextField search label={t('ui.filter')} value={vm.text} onChange={vm.setText} placeholder={t('conn.filterHint')} className="rp-filter" />
            <ChoiceMenu
              label={vm.filterMenu.active ? t('conn.filtersActive', {n: vm.filterMenu.active}) : t('conn.filters')}
              count={vm.filterMenu.active}
              submenus={vm.filterMenu.submenus}
            >
              {t('conn.filters')}
            </ChoiceMenu>
          </span>
        ) : (
          <>
            <TextField search label={t('ui.filter')} value={vm.text} onChange={vm.setText} placeholder={t('conn.filterHint')} className="rp-filter" />
            <Segmented label={t('ui.network')} value={vm.network} onChange={vm.setNetwork} items={vm.networks} />
            <SearchSelect
              side
              label={t('ui.outbound')}
              searchLabel={t('ui.filterOutbounds')}
              value={vm.out}
              onChange={vm.setOut}
              sections={vm.outboundSections}
            />
            <ChoiceMenu label={t('conn.pick')} sections={vm.picks} onAction={vm.pick} searchLabel={t('conn.filterPick')}>
              {t('conn.pick')}
            </ChoiceMenu>
          </>
        )}
        <LabeledSelect
          label={t('conn.group')}
          side
          value={vm.view.group}
          onChange={group => vm.updateView({group: group as ConnectionView['group']})}
          items={[
            {id: 'source', label: t('conn.byClient')},
            {id: 'outbound', label: t('ui.outbound')},
            {id: 'none', label: t('conn.ungrouped')}
          ]}
        />
        {vm.view.group !== 'none' && <Button onPress={vm.toggleCollapseAll}>{t(vm.collapse.allCollapsed ? 'conn.expandAll' : 'conn.collapseAll')}</Button>}
        <ChoiceMenu label={t('conn.columns')} selectionMode="multiple" items={vm.columns} value={vm.visibleColumns} onAction={vm.toggleColumn}>
          {t('conn.columns')}
        </ChoiceMenu>
        {vm.filtered && (
          <Button quiet onPress={vm.clear}>
            {t('ui.clearFilters')}
          </Button>
        )}
        {vm.truncated && <Badge tone="warn">{t('conn.truncated')}</Badge>}
        {vm.visibility && (
          <TextTooltip text={t('conn.visibilityNote')}>
            <Badge>{vm.visibility}</Badge>
          </TextTooltip>
        )}
        <span className="rp-grow" />
        {vm.canClose && <ConfirmButton label={t('conn.closeAll')} {...vm.closeAll} />}
        <Button isDisabled={!vm.canExport} onPress={vm.export}>
          <Download />
          {t('conn.export')}
        </Button>
      </Toolbar>
      <FactStrip loading={vm.loading} facts={vm.summary.map(fact => ({...fact, ...summaryIcons[fact.id]}))} />
      <div className="rp-with-panel" data-open={cur ? '' : undefined}>
        <ConnectionTable
          collection={vm.collection}
          loading={vm.loading}
          selected={vm.sel}
          onSelect={vm.select}
          selectOnFocus={vm.wide}
          view={vm.view}
          collapse={vm.collapse}
          onToggleGroup={vm.toggleCollapse}
          onSort={sort => vm.updateView({sort})}
          rule={vm.ruleAction.row}
          rowMenu={vm.rowMenu}
        />
        <DetailPanel open={!!cur} title={vm.detailTitle} onClose={() => vm.select(null)}>
          {cur && (
            <>
              <HelpRow help={cur.stateHelp}>
                <Light small tone={cur.tone}>
                  {cur.status}
                </Light>
              </HelpRow>
              {/* One primary action; the rest go into the trailing More menu, Close connection, the destructive one, last. */}
              <div className="rp-cluster">
                {vm.ruleAction.canAdd && <Button onPress={vm.ruleAction.openAdd}>{t('rule.add')}</Button>}
                <MoreMenu
                  actions={[
                    ...(vm.ruleAction.canShow ? [{id: 'show-rule', label: t('conn.showRule'), onAction: () => vm.showRule()}] : []),
                    ...(vm.ruleAction.canEdit ? [{id: 'edit-rule', label: t('conn.editRule'), onAction: () => vm.showRule(true)}] : []),
                    ...(vm.canViewFlow ? [{id: 'view-flow', label: t('conn.viewFlow'), onAction: vm.showFlow}] : []),
                    ...(vm.canTrace ? [{id: 'trace', label: t('conn.trace'), onAction: vm.traceConnection}] : []),
                    ...(cur.source || cur.mac ? [{id: 'only-client', label: t('conn.onlyThisClient'), onAction: vm.onlyClient}] : []),
                    ...(vm.canClose && cur.closable
                      ? [
                          {
                            id: 'close',
                            label: t('conn.close'),
                            negative: true,
                            isPending: vm.close.pending,
                            isDisabled: vm.close.disabled || !!cur.closeReason,
                            reason: cur.closeReason ?? undefined,
                            onAction: vm.close.run
                          }
                        ]
                      : [])
                  ]}
                />
              </div>
              {/* The route first, as the reason a connection is opened; the diagnostics last. */}
              <KvSections>
                <Kv
                  detail
                  title={t('conn.section.route')}
                  items={[
                    ...(cur.rule
                      ? [
                          [
                            t('ui.rule'),
                            <span className="rp-rule">
                              <RuleRef {...cur.rule} />
                            </span>
                          ] satisfies [string, ReactNode]
                        ]
                      : []),
                    ...(cur.outbound ? [[t('ui.outbound'), <OutboundTag {...cur.outboundTag} />] satisfies [string, ReactNode]] : []),
                    ...(cur.chain ? [[t('conn.chain'), cur.chain] satisfies [string, ReactNode]] : []),
                    ...(cur.subscription ? [[t('nodes.kind.subscription'), cur.subscription] satisfies [string, ReactNode]] : [])
                  ]}
                />
                <Kv
                  detail
                  title={t('conn.section.connection')}
                  items={cur.sections.connection.map(([label, value]) => [
                    label,
                    typeof value === 'string' ? (
                      value
                    ) : 'mac' in value ? (
                      <Link appearance="link" layout="inline" tip={t('conn.nameDevice')} onPress={vm.naming.open}>
                        {cur.macText}
                      </Link>
                    ) : (
                      <IpLookup
                        ip={value.ip}
                        address={value.address}
                        sites={ipLookupSites(value.ip)}
                        actions={[
                          copyAddressAction(value.address, t),
                          ...(vm.ruleAction.canAdd ? [{id: 'rule', label: t('rule.add'), onAction: vm.ruleAction.openAdd}] : [])
                        ]}
                      />
                    )
                  ])}
                />
                {cur.sections.traffic.length > 0 && (
                  <Kv
                    detail
                    title={t('conn.section.traffic')}
                    items={cur.sections.traffic.map(([label, {total, rate}]) => [
                      label,
                      rate ? (
                        <>
                          {total} <span className="rp-label">{rate}</span>
                        </>
                      ) : (
                        total
                      )
                    ])}
                  />
                )}
                <Kv detail title={t('conn.section.sources')} items={cur.sections.provenance} />
              </KvSections>
            </>
          )}
        </DetailPanel>
      </div>
      {vm.notInSnapshot && <span className="rp-label">{t('conn.notInSnapshot')}</span>}
      <RuleDialog dialog={vm.ruleAction.dialog} />
      <ConfirmDialog
        title={t('conn.nameDevice')}
        isOpen={vm.naming.isOpen}
        onCancel={vm.naming.cancel}
        tone="accent"
        confirmLabel={t('settings.save')}
        form={nameFormId}
      >
        <Form
          id={nameFormId}
          className="rp-contents"
          onSubmit={event => {
            event.preventDefault();
            vm.naming.save();
          }}
        >
          <TextField
            label={t('conn.deviceName')}
            value={vm.naming.name}
            onChange={vm.naming.setName}
            placeholder={vm.naming.mac}
            description={t('conn.deviceNameHelp')}
          />
        </Form>
      </ConfirmDialog>
    </>
  );
  const content = {
    list,
    traffic: (
      <Traffic
        records={vm.rows}
        outbounds={vm.outboundKeys}
        latency={vm.latency}
        latencyError={vm.latencyError}
        retryLatency={vm.retryLatency}
        truncated={vm.truncated}
        uncounted={vm.trafficUncounted}
        onSelect={vm.openInList}
        loading={vm.loading}
      />
    )
  };
  return (
    <div className="rp-page">
      {vm.error && <ErrorMessage error={vm.error} onRetry={vm.retry} />}
      <Tabs
        page
        keepMounted
        label={t('nav.connections')}
        value={vm.tab}
        onChange={vm.setTab}
        items={connectionsTabs().map(tab => ({id: tab.id, label: t(tab.titleKey), content: content[tab.id]}))}
      />
    </div>
  );
}
