import {ProbeOptionsDialog} from '../shared/ProbeOptionsDialog';
import Edit from '../../ui/icons/Edit';
import AddCircle from '../../ui/icons/AddCircle';
import {FilterSummary} from './group/FilterSummary';
import {
  createContext,
  Fragment,
  memo,
  useCallback,
  use,
  useEffect,
  useEffectEvent,
  useLayoutEffect,
  useMemo,
  useReducer,
  useRef,
  useState,
  type ReactNode
} from 'react';
import {useT} from '../../i18n';
import {
  ActionHelp,
  Badge,
  Button,
  Card,
  ConfirmDialog,
  HelpRow,
  Disclosure,
  ErrorMessage,
  IconTip,
  Light,
  Lights,
  Segmented,
  PageSkeleton,
  SkeletonBar,
  SkeletonGroup,
  Empty,
  Tag,
  Tags,
  LinkTag,
  TextTooltip,
  MoreMenu,
  Toolbar
} from '../../ui/ui';
import {policyCards} from './skeleton';
import Lock from '../../ui/icons/Lock';
import {NodeName} from '../../ui/NodeName';
import {NodeText} from './group/NodeText';
import {NodeGrid} from './Nodes';
import {GroupTraffic, ScoreFacts} from './GroupFacts';
import {SelectionBasis} from './SelectionBasis';
import {GroupDialog} from './group/GroupDialog';
import {RenameGroup} from './group/RenameGroup';
import {CheckEdit} from './CheckEdit';
import type {PageProps} from '../../shell/routes';
import {usePolicies, usePolicyVisibility} from './usePolicies';
import {usePolicyGroup, type PolicyGroupInput} from './usePolicyGroup';
import {readFold} from './folds';
import {useGroupDialog, type PolicyDeclaration} from './group/useGroupDialog';
import type {MainSourceEdit} from '../../store/mainSource';
import type {OutboundCatalogue} from '../shared/groupText';
import {isWritableName, quoteName} from '../../dae/groups';

// The kind filter's width, drawn as a bar while the groups it counts load, so the toolbar wraps on a phone as it will.
const kindsWidth = 260;
// The loaded tile's and scroll panel's heights (`.rp-node`, `.rp-nodegrid` in nodes.css).
const nodeTileHeight = 56;
const nodeGridHeight = 376;
// Holds roughly the loaded card's height, so cards below do not move when the details arrive. A folded group holds its
// summary line alone. With a `label` the drawing reads one loading status; without, it is a stand-in
// inside a card that is not loading yet, which a list-wide Skeleton already announces.
function PolicyWait({heading, members, label, collapsed}: {heading: ReactNode; members: number; label?: string; collapsed?: boolean}) {
  const bars = collapsed ? (
    <SkeletonBar />
  ) : (
    <>
      <SkeletonBar />
      <div className="rp-form">
        {members > 12 ? (
          <>
            <SkeletonBar />
            <SkeletonBar height={nodeGridHeight} />
          </>
        ) : (
          <div className="rp-nodes">
            {Array.from({length: Math.max(members, 1)}, (_, i) => (
              <SkeletonBar key={i} height={nodeTileHeight} />
            ))}
          </div>
        )}
      </div>
    </>
  );
  return (
    <>
      <div className="rp-row">{heading}</div>
      {label ? <SkeletonGroup label={label}>{bars}</SkeletonGroup> : bars}
    </>
  );
}
// The cards that open on screen when the list first shows hold it back until their group's read arrives. A card's
// heading, toolbar and tiles depend on the group's capabilities and its members' health, which the groups list does
// not carry, so no placeholder can know the loaded card's height; the list is laid out hidden behind generic Skeleton
// cards instead, and shown once. Cards reached later by scrolling open off screen behind a placeholder.
// Generic group cards: an open manual group's, then automatic groups folded to their summary.
type FirstShowGate = {hold: (id: string) => void; release: (id: string) => void};
const FirstShow = createContext<FirstShowGate>({hold() {}, release() {}});
function PolicyList({loading, children}: {loading: boolean; children: ReactNode}) {
  const waiting = useRef(new Set<string>());
  const [shown, setShown] = useState(false);
  const [checks, recheck] = useReducer((n: number) => n + 1, 0);
  const gate = useMemo<FirstShowGate>(
    () => ({
      hold: id => void waiting.current.add(id),
      release: id => {
        if (waiting.current.delete(id) && !waiting.current.size) recheck();
      }
    }),
    []
  );
  // A parent's layout effect runs after its cards' refs and layout effects in the same commit, so every card that
  // opened on screen has already asked to be waited for.
  useLayoutEffect(() => {
    if (!shown && !loading && !waiting.current.size) setShown(true);
  }, [shown, loading, checks]);
  useEffect(() => {
    if (shown || loading) return;
    const timeout = setTimeout(() => setShown(true), 3000);
    return () => clearTimeout(timeout);
  }, [shown, loading]);
  return (
    <FirstShow value={gate}>
      <div className="rp-policy-list" data-wait={shown ? undefined : ''}>
        {!shown && <PageSkeleton shape={policyCards} />}
        {children}
      </div>
    </FirstShow>
  );
}
function PolicyDetail(props: PolicyGroupInput) {
  const t = useT();
  const m = usePolicyGroup(props);
  const g = m.card;
  const gate = use(FirstShow);
  const {id, paused} = props;
  // A card scrolled away stops reading its group, so it no longer holds the list.
  useLayoutEffect(() => {
    if (!m.loading || paused) {
      gate.release(id);
      return;
    }
    gate.hold(id);
    return () => gate.release(id);
  }, [gate, id, m.loading, paused]);
  const network = g?.showNetwork && (
    <Segmented
      label={g.networkLabel}
      value={m.network}
      onChange={m.setNetwork}
      items={[
        ['both', t('policy.both')],
        ['tcp', t('ui.tcp')],
        ['udp', t('ui.udp')]
      ]}
    />
  );
  const grid = g && <NodeGrid nodes={m.members} selected={g.selected} cur={g.selected} marks={g.marks} isDisabled={m.busy} onSelect={m.select} />;
  return (
    <>
      <ErrorMessage error={m.error} onRetry={m.retry} />
      {m.loading && (
        <PolicyWait
          heading={
            <h2 className="rp-h3" tabIndex={-1}>
              {props.name}
            </h2>
          }
          members={props.members}
          label={paused ? undefined : m.loadingText}
          collapsed={!m.expanded && !props.focused}
        />
      )}
      {g && (
        <>
          {/* A long name gives way, truncating, so the More menu keeps its place on the title row. */}
          <ActionHelp reason={!m.edit.editable || m.edit.disabled ? m.edit.tip : null}>
            <div className="rp-row nowrap">
              <span className="rp-cluster rp-grow">
                <h2 className="rp-h3" tabIndex={-1}>
                  <TextTooltip>{g.name}</TextTooltip>
                </h2>
                {m.actionsReason && (
                  <IconTip label={t('policy.lockHelp', {name: g.name})} text={m.actionsReason} link={m.actionsLink}>
                    <Lock />
                  </IconTip>
                )}
                <Badge tip={g.policy.id}>{g.policy.label}</Badge>
                <Light small tone="ok">
                  {g.healthy}
                </Light>
                {g.down && (
                  <Light small tone="err">
                    {g.down}
                  </Light>
                )}
                {g.untested && (
                  <HelpRow help={m.untestedHelp}>
                    <Light small tone="neutral">
                      {g.untested}
                    </Light>
                  </HelpRow>
                )}
                {g.pinned && (
                  <Light small tone="neutral">
                    {t('policy.overridden')}
                  </Light>
                )}
              </span>
              <Button quiet icon small label={t('policy.edit')} isDisabled={!m.edit.editable || m.edit.disabled} onPress={() => m.edit.show()}>
                <Edit />
              </Button>
              <GroupDialog model={m.edit} details={m.details} />
              <CheckEdit model={m.check} />
              <RenameGroup model={m.rename} />
              {m.probeOptions && <ProbeOptionsDialog model={m.probeOptions} />}
              <MoreMenu
                actions={[
                  ...(!m.edit.editable ? [{id: 'config', label: t('policy.viewConfig'), onAction: m.edit.view}] : []),
                  ...(m.rename.available ? [{id: 'rename', label: t('config.revisions.rename'), isDisabled: m.rename.busy, onAction: m.rename.show}] : []),
                  ...(m.check.available ? [{id: 'check', label: t('policy.checkEdit'), isDisabled: m.check.busy, onAction: m.check.show}] : []),
                  {id: 'probe', label: m.probeText, isPending: m.probing, isDisabled: m.probeDisabled, reason: m.probeTip, onAction: m.probe},
                  ...(m.canProbeOptions ? [{id: 'probe-options', label: t('probe.options'), isDisabled: m.probeDisabled, onAction: m.openProbeOptions}] : []),
                  ...(g.pinned ? [{id: 'release', label: t('policy.releaseOverride'), isPending: m.releasing, isDisabled: m.busy, onAction: m.release}] : []),
                  ...(m.remove.available ? [{id: 'delete', label: t('policy.delete'), negative: true, isDisabled: m.busy, onAction: m.remove.show}] : [])
                ]}
              />
              <ConfirmDialog
                title={t('policy.deleteTitle', {name: g.name})}
                isOpen={m.remove.open}
                onCancel={m.remove.cancel}
                confirmLabel={t('policy.delete')}
                isPending={m.remove.pending}
                error={m.remove.problem}
                onConfirm={m.remove.confirm}
              >
                <p className="rp-label">{t('policy.deleteHelp')}</p>
              </ConfirmDialog>
            </div>
          </ActionHelp>
          {m.switched && <Lights tone="info" lines={m.switched} />}
          {/* The group's counters and a Score group's runtime facts stay folded until opened. */}
          <Disclosure flush title={t('obs.stats')}>
            <GroupTraffic name={g.name} paused={paused} />
            {m.group?.runtime.score && <ScoreFacts score={m.group.runtime.score} />}
          </Disclosure>
          {/* Members and what the group includes fold under a one-line summary of the current one; a pinned member shows
              its light with the health lights on the title row, so the summary keeps its line to itself. */}
          <Disclosure
            flush
            title={
              'text' in m.summary ? (
                <NodeText text={m.summary.text} names={m.members} />
              ) : (
                <span className="rp-split-summary">
                  {t('policy.current')}
                  <span className="rp-split-net">{t('ui.tcp')}</span>
                  <span>
                    <NodeText text={m.summary.tcp} names={m.members} />
                  </span>
                  <span className="rp-split-net">{t('ui.udp')}</span>
                  <span>
                    <NodeText text={m.summary.udp} names={m.members} />
                  </span>
                </span>
              )
            }
            isExpanded={m.expanded}
            onExpandedChange={m.setExpanded}
          >
            {m.includes.tags.length > 0 && (
              <Tags label={t('policy.includes')}>
                {m.includes.tags.map(tag => (
                  <Fragment key={tag.id}>
                    {tag.href ? <LinkTag href={tag.href}>{tag.label}</LinkTag> : <Tag>{tag.nodeName ? <NodeName name={tag.label} /> : tag.label}</Tag>}
                  </Fragment>
                ))}
              </Tags>
            )}
            {m.includes.filters && <FilterSummary filters={m.includes.filters} />}
            {network && <Toolbar>{network}</Toolbar>}
            {grid}
            {m.group && <SelectionBasis g={m.group} />}
          </Disclosure>
        </>
      )}
    </>
  );
}
type PolicyCardProps = Omit<PolicyGroupInput, 'paused'> & {domId: string};
const PolicyCard = memo(function PolicyCard({domId, ...props}: PolicyCardProps) {
  const gate = use(FirstShow);
  const {id} = props;
  // Opening on screen happens in the card's ref, before its details mount and hold the list themselves.
  const hold = useCallback(() => gate.hold(id), [gate, id]);
  // A card removed before its details mount does not hold the list.
  useLayoutEffect(() => () => gate.release(id), [gate, id]);
  const {focused} = props;
  const {ref, active, visible, expand} = usePolicyVisibility(focused, hold);
  return (
    <Card ref={ref} id={domId} aria-label={props.name} tabIndex={-1}>
      {active ? (
        <PolicyDetail {...props} paused={!visible} />
      ) : (
        <PolicyWait
          heading={
            <Button quiet onPress={expand}>
              {props.name}
            </Button>
          }
          members={props.members}
          collapsed={!focused && !readFold(id, props.kind === 'auto')}
        />
      )}
    </Card>
  );
});

function DeclaredPolicy({
  name,
  declaration,
  source,
  outbounds,
  editRequested,
  seedNode,
  editorOpened
}: {
  name: string;
  declaration: PolicyDeclaration;
  source: MainSourceEdit;
  outbounds: OutboundCatalogue;
  editRequested: boolean;
  seedNode?: string;
  editorOpened: () => void;
}) {
  const t = useT();
  const edit = useGroupDialog({mode: 'edit', name, source, declaration, context: {g: undefined, members: [], outbounds}});
  const openRequested = useEffectEvent(() => {
    edit.show(seedNode && isWritableName(seedNode) ? [`name(${quoteName(seedNode)})`] : []);
    editorOpened();
  });
  useEffect(() => {
    if (editRequested && edit.editable && !edit.open) openRequested();
  }, [editRequested, edit.editable, edit.open]);
  return (
    <Card aria-label={name}>
      <ActionHelp reason={!edit.editable || edit.disabled ? edit.tip : null}>
        <div className="rp-row nowrap">
          <h2 className="rp-h3 rp-grow">{name}</h2>
          <Button quiet icon small label={t('policy.edit')} isDisabled={!edit.editable || edit.disabled} onPress={() => edit.show()}>
            <Edit />
          </Button>
        </div>
      </ActionHelp>
      <GroupDialog model={edit} details={null} />
    </Card>
  );
}
export function Policies(props: PageProps) {
  const t = useT();
  const m = usePolicies(props);
  const groups = (
    <>
      <p className="rp-note">{t('policy.note')}</p>
      <ErrorMessage error={m.error} onRetry={m.reload} />
      {m.empty && <Empty>{t('policy.empty')}</Empty>}
      {m.kindEmpty && <Empty>{m.kindEmpty}</Empty>}
      <PolicyList loading={m.loading}>
        <div className="rp-col">
          {m.cards.map(card => (
            <PolicyCard
              key={card.id}
              {...card}
              focused={m.focus === card.id}
              nodes={m.nodes}
              providers={m.providers}
              groups={m.groups}
              memberSources={m.memberSources}
              editRequested={m.focus === card.id && m.editRequested}
              seedNode={m.seedNode}
              editorOpened={m.editorOpened}
              health={m.health}
              outbounds={m.outbounds}
              source={m.source}
              refreshGroups={m.refreshGroups}
              refreshNodes={m.refreshNodes}
              onEditing={m.onEditing}
              onRenamed={m.onRenamed}
            />
          ))}
          {m.declarations.map(group => (
            <DeclaredPolicy
              key={group.name}
              {...group}
              source={m.source}
              outbounds={m.outbounds}
              editRequested={m.focus === group.name && m.editRequested}
              seedNode={m.seedNode}
              editorOpened={m.editorOpened}
            />
          ))}
        </div>
      </PolicyList>
    </>
  );
  return (
    <div className="rp-page">
      <ActionHelp reason={m.createDisabled ? m.create.tip : null}>
        <Toolbar page>
          {m.showKinds ? (
            <Segmented label={m.kindLabel} value={m.kind} onChange={m.setKind} items={m.kindItems} />
          ) : (
            m.loading && (
              <SkeletonGroup quiet>
                <SkeletonBar width={kindsWidth} />
              </SkeletonGroup>
            )
          )}
          <span className="rp-grow" />
          <Button secondary isDisabled={m.createDisabled} onPress={() => m.create.show()}>
            <AddCircle />
            {t('group.newGroup')}
          </Button>
        </Toolbar>
      </ActionHelp>
      <GroupDialog model={m.create} details={null} />
      {groups}
    </div>
  );
}
