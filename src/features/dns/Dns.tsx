import {useMemo, type ReactNode} from 'react';
import {useT} from '../../i18n';
import Delete from '../../ui/icons/Delete';
import Download from '../../ui/icons/Download';
import ListBulleted from '../../ui/icons/ListBulleted';
import Refresh from '../../ui/icons/Refresh';
import {IpLookup, type IpAction} from '../../ui/IpLookup';
import {PageActions} from '../../ui/PageActions';
import {pasteTarget} from '../shared/pastedUrl';
import {copyAddressAction, ipLookupSites} from '../shared/ipLookup';
import {AddressMenu} from '../shared/AddressMenu';
import {
  ActionGroup,
  ActionHelp,
  Badge,
  Button,
  DataTable,
  ErrorMessage,
  Light,
  Link,
  TextTooltip,
  TimeCell,
  Kv,
  LabeledSelect,
  Tabs,
  TextField,
  Switch,
  DetailPanel,
  ConfirmButton,
  Empty,
  Card,
  cardClass,
  HelpRow,
  type Action,
  type TableColumn,
  Toolbar,
  Form
} from '../../ui/ui';
import type {PageProps} from '../../shell/routes';
import {useDns, useDnsCacheTab, useDnsLogTab, type DnsRowRule} from './useDns';
import {DnsStats} from './Analysis';
import {DnsServers} from './Servers';
import {MissingLine, useMissing} from '../shared/MissingData';
import type {MatchKind} from './match';
import type {dnsAnswerView} from './view';
import {QuickRuleButton, RuleDialog} from '../shared/RuleDialog';
import '../../ui/styles/impact.css';
import '../../ui/styles/dns-answer.css';

type DnsCacheRow = ReturnType<typeof useDnsCacheTab>['rows'][number];
type DnsLogRow = ReturnType<typeof useDnsLogTab>['rows'][number];

type DnsAnswerRow = ReturnType<typeof dnsAnswerView>['answers'][number];

// One answer: the record data first, so an address reads at a glance, then its owner when it differs from the name
// asked, its type and TTL. An address opens its menu: copy it, `actions`, and for a public one the lookup sites.
function DnsAnswer({answer, actions = [], children}: {answer: DnsAnswerRow; actions?: IpAction[]; children?: ReactNode}) {
  const t = useT();
  return (
    <div className="rp-dns-answer">
      <span className="rp-code">
        {answer.ip ? (
          <IpLookup ip={answer.ip} address={answer.data} sites={ipLookupSites(answer.ip)} actions={[copyAddressAction(answer.data, t), ...actions]} />
        ) : (
          answer.data
        )}
      </span>
      <span className="meta">
        {answer.name && <span>{answer.name}</span>}
        <span>{answer.type}</span>
        <span>{answer.ttl}</span>
      </span>
      {children}
    </div>
  );
}

export function Dns(props: PageProps) {
  const t = useT();
  const vm = useDns(props);
  const queryTab = (
    <>
      {vm.queryError && <ErrorMessage error={vm.queryError} onRetry={vm.submit} message={error => t('dns.queryFailed', {error})} />}
      <Form
        className={cardClass()}
        onSubmit={event => {
          event.preventDefault();
          vm.submit();
        }}
      >
        <ActionHelp reason={vm.reason}>
          <Toolbar>
            <TextField
              side
              label={t('ui.domain')}
              value={vm.domain}
              onChange={vm.setDomain}
              onPaste={pasteTarget(({host}) => vm.setDomain(host))}
              width={280}
              placeholder="example.com"
            />
            <LabeledSelect label={t('ui.type')} side value={vm.type} onChange={vm.setType} items={vm.choices} />
            {vm.upstreams.length > 0 && <LabeledSelect label={t('ui.upstream')} side value={vm.upstream} onChange={vm.setUpstream} items={vm.upstreams} />}
            <Switch isSelected={vm.bypassCache} onChange={vm.setBypassCache}>
              {t('dns.bypassCache')}
            </Switch>
            <Button accent type="submit" isPending={vm.pending} isDisabled={vm.disabled}>
              {t('dns.query')}
            </Button>
          </Toolbar>
        </ActionHelp>
      </Form>
      {!vm.cards.length && !vm.queryError && <Empty>{t('dns.queryIntro')}</Empty>}
      {vm.cards.length > 0 && (
        <div className="rp-col">
          {vm.cards.map(card => (
            <Card key={card.id} className="rp-col">
              <div className="rp-row">
                <div className="rp-cluster">
                  <h2 className="rp-h3">{card.title}</h2>
                  <Badge tone={card.cacheTone}>{card.cacheText}</Badge>
                </div>
                <div className="rp-cluster">
                  {vm.rule.canAdd(card.seed) && (
                    <Button quiet small onPress={() => vm.rule.open(card.seed)}>
                      {t('rule.add')}
                    </Button>
                  )}
                  {vm.showCache && (
                    <Button quiet small onPress={vm.viewCache}>
                      {t('dns.viewCache')}
                    </Button>
                  )}
                </div>
              </div>
              <Kv inline items={card.fields} />
              {card.answers.length ? (
                <div className="rp-list">
                  {card.answers.map((answer, i) => {
                    const address = card.answerSeeds[i];
                    const canAdd = !!address && vm.rule.canAdd(address.seed);
                    return (
                      <DnsAnswer
                        key={i}
                        answer={answer}
                        actions={canAdd ? [{id: 'rule', label: t('rule.add'), onAction: () => vm.rule.open(address.seed)}] : []}
                      >
                        {canAdd && (
                          <Button quiet small label={t('dns.addRuleFor', {value: address.address})} onPress={() => vm.rule.open(address.seed)}>
                            {t('rule.add')}
                          </Button>
                        )}
                      </DnsAnswer>
                    );
                  })}
                </div>
              ) : (
                <Empty>{t('dns.noAnswers')}</Empty>
              )}
            </Card>
          ))}
        </div>
      )}
    </>
  );
  const content: Record<string, React.ReactNode> = {
    stats: <DnsStats enabled={vm.logEnabled} links={{cache: vm.cacheHref, log: vm.logHref}} />,
    query: queryTab,
    cache: <DnsCache domain={vm.filterDomain} clearFilter={vm.clearCacheFilter} rule={vm.rule} />,
    log: <DnsLog enabled={vm.logEnabled} initialName={vm.filterDomain} initialSrc={vm.filterDevice} links={vm.logLinks} rule={vm.rule} />,
    servers: <DnsServers {...props} />
  };
  return (
    <div className="rp-page">
      {vm.rulesHref && (
        <PageActions>
          <Link appearance="button" href={vm.rulesHref}>
            <ListBulleted />
            {t('rule.dnsTitle')}
          </Link>
        </PageActions>
      )}
      <Tabs page keepMounted label={t('nav.dns')} items={vm.tabs.map(tab => ({...tab, content: content[tab.id]}))} value={vm.tab} onChange={vm.setTab} />
      <RuleDialog dialog={vm.rule.dialog} />
    </div>
  );
}

function DnsCache({domain, clearFilter, rule}: {domain: string; clearFilter: () => void; rule: DnsRowRule}) {
  const t = useT();
  const vm = useDnsCacheTab(domain);
  const {remove} = vm;
  // Stable column definitions: a new array on every poll would re-render every visible row.
  const columns = useMemo(
    (): TableColumn<DnsCacheRow>[] => [
      {
        id: 'q',
        label: t('ui.domain'),
        text: 'wrap',
        minWidth: 320,
        isRowHeader: true,
        render: entry => <span className="rp-code">{entry.domain}</span>
      },
      // Wide enough for a six-letter type, DNSKEY (about 52px), with the cell's padding.
      {id: 't', label: t('ui.type'), minWidth: 88, grow: 0, drop: 3, render: entry => entry.type},
      {id: 's', label: t('ui.state'), minWidth: 128, grow: 0, render: entry => entry.status},
      // Wide enough for the longest relative time ahead, English "in 59 minutes" (about 90px), with the cell's padding.
      {id: 'e', label: t('dns.expires'), minWidth: 128, drop: 2, render: entry => <TimeCell at={entry.expiresAt} />},
      {id: 'st', label: t('dns.staleUntil'), minWidth: 128, drop: 1, render: entry => <TimeCell at={entry.staleUntil} />},
      {
        id: 'a',
        actions: true,
        label: t('ui.actions'),
        minWidth: 104,
        grow: 0,
        render: entry => (
          <div className="rp-cluster nowrap">
            <QuickRuleButton label={rule.label(entry.domain)} disabled={entry.stale || !rule.canAdd(entry.seed)} onPress={() => rule.open(entry.seed)} />
            <Button quiet icon small label={entry.deleteLabel} isPending={entry.pending} isDisabled={entry.disabled} onPress={() => remove(entry.id)}>
              <Delete />
            </Button>
          </div>
        )
      }
    ],
    [t, remove, rule]
  );
  return (
    <>
      {vm.error && <ErrorMessage error={vm.error} onRetry={vm.retry} />}
      <Toolbar page className="top">
        <Kv row items={vm.fields} />
        {vm.coverage.map(badge => (
          <Badge key={badge.id} tone="warn">
            {badge.text}
          </Badge>
        ))}
        {vm.filtered && (
          <Button
            onPress={() => {
              vm.clearMatches();
              clearFilter();
            }}
          >
            {t('ui.clearFilters')}
          </Button>
        )}
        <Switch isSelected={vm.includeExpired} onChange={vm.setIncludeExpired}>
          {t('dns.includeExpired')}
        </Switch>
        <span className="rp-grow" />
        <div className="rp-col">
          <ActionHelp reason={vm.flushReason}>
            <ConfirmButton
              label={t('dns.flushAll')}
              confirmationText={vm.confirmationText}
              isPending={vm.flushPending}
              isDisabled={vm.flushPending || vm.flushDisabled}
              onConfirm={vm.flush}
              onAbort={vm.abortFlush}
            />
          </ActionHelp>
        </div>
      </Toolbar>
      {vm.matchAvailable && (
        <ActionHelp reason={vm.matchReason}>
          <Toolbar page>
            <LabeledSelect side label={t('rule.kind')} value={vm.matchKind} onChange={k => vm.setMatchKind(k as MatchKind)} items={vm.matchKinds} />
            <TextField
              side
              label={t('dns.pattern')}
              value={vm.matchText}
              onChange={vm.setMatchText}
              error={vm.matchError}
              help={vm.matchKind === 'regex' ? {title: t('dns.pattern'), text: t('dns.regexHelp')} : undefined}
              width={280}
              placeholder="example.com"
            />
            <LabeledSelect side label={t('ui.type')} value={vm.matchType} onChange={vm.setMatchType} items={vm.matchTypes} />
            {(vm.deleteBy.name || vm.deleteBy.entry) && (
              <ConfirmButton
                label={t('dns.deleteMatching')}
                confirmationText={vm.matchConfirmation}
                details={
                  <ul className="rp-impact">
                    {vm.matchListed.map(entry => (
                      <li key={entry.entry_id}>
                        <span className="rp-cluster nowrap">
                          <TextTooltip className="rp-code">{entry.domain}</TextTooltip>
                          <span className="rp-note">{entry.type}</span>
                        </span>
                      </li>
                    ))}
                    {vm.matchMore && <li className="rp-note">{vm.matchMore}</li>}
                  </ul>
                }
                isPending={vm.matchPending}
                isDisabled={vm.matchDisabled}
                onConfirm={vm.removeMatching}
                onAbort={vm.abortFlush}
              />
            )}
          </Toolbar>
        </ActionHelp>
      )}
      <ActionHelp reason={vm.deleteReason}>
        <DataTable label={t('ui.cache')} height={442} fit rows={vm.rows} loading={vm.loading} empty={vm.empty} cols={columns} />
      </ActionHelp>
    </>
  );
}

function DnsLog({
  enabled,
  initialName,
  initialSrc,
  links,
  rule
}: {
  enabled: boolean | undefined;
  initialName: string;
  initialSrc: string;
  links: Action[];
  rule: DnsRowRule;
}) {
  const t = useT();
  const vm = useDnsLogTab(enabled, initialName, initialSrc);
  const missing = useMissing('dns_log', enabled === false || vm.nothing);
  // Stable column definitions: a new array on every poll would re-render every visible row.
  const columns = useMemo(
    (): TableColumn<DnsLogRow>[] => [
      // Wide enough for the longest relative time, English "59 seconds ago" (about 101px), with the cell's padding.
      {id: 't', label: t('ui.time'), minWidth: 140, grow: 0, render: record => <TimeCell at={record.observedAt} />},
      {id: 'q', label: t('ui.domain'), minWidth: 200, grow: 2, isRowHeader: true, render: record => <TextTooltip>{record.name}</TextTooltip>},
      // Wide enough for a six-letter type, DNSKEY (about 52px), with the cell's padding.
      {id: 'ty', label: t('ui.type'), minWidth: 88, grow: 0, drop: 3, render: record => record.type},
      {id: 's', label: t('ui.device'), minWidth: 128, drop: 2, render: record => <AddressMenu address={record.source} code />},
      {
        id: 'r',
        label: t('dns.result'),
        minWidth: 160,
        grow: 2,
        render: record =>
          record.resultError ? (
            <Light small tone="err">
              {record.result}
            </Light>
          ) : (
            <AddressMenu address={record.result} code />
          )
      },
      {
        id: 'u',
        label: t('ui.upstream'),
        minWidth: 128,
        drop: 1,
        render: record =>
          record.cached ? (
            <Light small tone="ok">
              {record.upstream}
            </Light>
          ) : (
            <TextTooltip>{record.upstream}</TextTooltip>
          )
      },
      // Wide enough for four digits and the unit, "9999 ms" (about 55px), with the cell's padding.
      {id: 'e', label: t('ui.elapsed'), minWidth: 88, grow: 0, drop: 4, render: record => record.elapsed},
      {
        id: 'a',
        actions: true,
        label: t('ui.actions'),
        minWidth: 88,
        grow: 0,
        render: record => <QuickRuleButton label={rule.label(record.name)} disabled={!rule.canAdd(record.seed)} onPress={() => rule.open(record.seed)} />
      }
    ],
    [t, rule]
  );
  if (missing) return <MissingLine missing={missing} />;
  if (enabled === false) return <Empty>{t('dns.logUnavailable')}</Empty>;
  return (
    <>
      <Toolbar page>
        <TextField search label={t('ui.domain')} value={vm.name} onChange={vm.setName} placeholder={t('dns.logFilterHint')} width={240} />
        <LabeledSelect label={t('ui.type')} side value={vm.type} onChange={vm.setType} items={vm.choices} />
        <TextField side label={t('ui.device')} value={vm.src} onChange={vm.setSrc} error={vm.srcError} placeholder="10.0.0.12" width={200} />
      </Toolbar>
      {/* The counts and the actions take the row under the filters, each kept together as the row folds. */}
      <Toolbar page>
        <span className="rp-cluster">
          {vm.total && (
            <HelpRow help={vm.totalHelp}>
              <span className="rp-label">{vm.total}</span>
            </HelpRow>
          )}
          {vm.loaded && <span className="rp-label">{vm.loaded}</span>}
        </span>
        <span className="rp-grow" />
        <span className="rp-cluster nowrap">
          <ActionGroup
            actions={[
              // On a phone the first action stays a button, so Refresh keeps its place ahead of Export.
              {id: 'refresh', label: t('ui.refresh'), icon: <Refresh className="rp-spin-on-press" />, isPending: vm.refreshing, onAction: vm.refresh},
              {id: 'export', label: t('dns.exportLog'), icon: <Download />, isDisabled: !vm.rows.length, onAction: vm.export},
              ...links,
              ...(vm.hasOlder ? [{id: 'older', label: t('dns.loadOlder'), isPending: vm.loadingOlder, onAction: vm.loadOlder}] : [])
            ]}
          />
        </span>
      </Toolbar>
      {vm.error && <ErrorMessage error={vm.error} onRetry={vm.retry} />}
      {vm.newerWaiting && <p className="rp-note">{t('dns.newerWaiting')}</p>}
      <div className="rp-with-panel" data-open={vm.detail ? '' : undefined}>
        <DataTable
          label={t('dns.log')}
          rowDetail
          height={520}
          rows={vm.rows}
          selected={vm.selected}
          onSelect={vm.setSelected}
          selectOnFocus={vm.wide}
          loading={vm.loading}
          empty={vm.empty}
          cols={columns}
        />
        <DetailPanel open={!!vm.detail} title={vm.detailTitle} onClose={() => vm.setSelected(null)}>
          {vm.detail && (
            <>
              <Kv detail items={vm.detail.fields} />
              {vm.detail.answers.length ? (
                <div className="rp-list">
                  {vm.detail.answers.map((answer, i) => (
                    <DnsAnswer key={i} answer={answer} />
                  ))}
                </div>
              ) : (
                <Empty>{t('dns.noAnswers')}</Empty>
              )}
            </>
          )}
        </DetailPanel>
      </div>
      {/* On a phone the toolbar's copy is in its overflow menu, so the log's continuation also sits at its end. */}
      {vm.hasOlder && (
        <div className="rp-narrow-only">
          <div className="rp-cluster">
            <Button small isPending={vm.loadingOlder} onPress={vm.loadOlder}>
              {t('dns.loadOlder')}
            </Button>
          </div>
        </div>
      )}
    </>
  );
}
