import {useT} from '../../../i18n';
import {useGroupControl} from '../../../store';
import {useMode} from '../../../features/shared/useMode';
import {GlobalTarget, ModeSwitch, NoticeList, useNotices} from '../../../features/activity/widgets';
import {selectMember} from '../../../features/shared/selectMember';
import {href} from '../../route';
import {Button, ChoiceMenu, Divider, Empty, ErrorMessage, Kv, Link, Segmented, WidestLabel} from '../../../ui/ui';
import {ModuleState, readState, type ReadState} from '../../../ui/ModuleState';
import {WidgetRow} from '../../../ui/WidgetPanel';
import Filter from '../../../ui/icons/Filter';
import Shuffle from '../../../ui/icons/Shuffle';
import {contentLimit} from '../layout';
import {body, type ViewProps} from '../module';
import {useGroupsRead} from '../reads';

// A control's state: it is drawn at once, and a failed read of what it edits shows above it.
const control = (error: Error | null, retry: () => unknown): ReadState => ({loading: false, error, retry, stale: false, unavailable: false});

// The outbound mode and the Global target share one draft: the dashboard draws each as a control card, the panel as
// the mode's choice with the target under it while Global is chosen.
type Mode = ReturnType<typeof useMode>;
const useModeRead = () => {
  const m = useMode();
  return {state: control(m.error, m.retry), data: m};
};
export const mode = body<Mode>({
  use: useModeRead,
  views: {kv: ({surface, data}) => (surface === 'panel' ? <ModePanel m={data} targetOnly={false} /> : null)},
  head: ({data, surface}) =>
    surface === 'dashboard' ? {tile: {icon: <Shuffle />, tint: 3, kind: 'control'}, aside: <ModeSwitch model={data} />, reason: data.reasons.mode} : {}
});
export const global = body<Mode>({
  use: useModeRead,
  views: {kv: ({surface, data}) => (surface === 'panel' ? <ModePanel m={data} targetOnly /> : null)},
  head: ({data, surface}) =>
    surface === 'dashboard' ? {tile: {icon: <Filter />, tint: 2, kind: 'control'}, aside: <GlobalTarget model={data} />, reason: data.reasons.global} : {}
});
// In the panel the choice fills the width and Apply takes its own row below it, on every host.
function ModePanel({m, targetOnly}: {m: Mode; targetOnly: boolean}) {
  const t = useT();
  return (
    <>
      {!targetOnly && <ModeSwitch model={m} fill />}
      {(targetOnly || m.mode === 'global') && (
        <WidgetRow label={t('act.global')}>
          {targetOnly ? (
            <GlobalTarget model={m} />
          ) : (
            <span className="rp-cluster">
              <ChoiceMenu
                quiet
                label={t('act.global')}
                value={m.target}
                onChange={m.pickTarget}
                isDisabled={m.busy || !m.writable}
                items={m.targets}
                searchLabel={t('ui.filterOutbounds')}
              >
                <WidestLabel labels={m.targets.map(target => target.label)}>{m.targetText}</WidestLabel>
              </ChoiceMenu>
            </span>
          )}
        </WidgetRow>
      )}
      {m.incomplete && <span className="rp-label">{t('act.globalMissing')}</span>}
    </>
  );
}

// Works without setup: the first manual group until the card picks another; with none, one jump to create a group.
export const cardGroup = <G extends {id: string; policy: {kind: string}}>(groups: readonly G[] | undefined, chosen: string | undefined) =>
  groups?.find(group => group.id === chosen) ?? groups?.find(group => group.policy.kind === 'selector');
type Groups = ReturnType<typeof useGroupsRead>;
export const group = body<Groups>({
  use: () => {
    const groups = useGroupsRead();
    return {state: groups.state, data: groups};
  },
  views: {kv: GroupView}
});
function GroupView({item, data: groups, change}: ViewProps<Groups>) {
  const t = useT();
  const selected = cardGroup(groups.data, item.group);
  return selected ? (
    <>
      <ChoiceMenu
        quiet
        label={t('ui.group')}
        value={selected.id}
        items={(groups.data ?? []).map(group => ({id: group.id, label: group.name}))}
        onChange={group => change({...item, group})}
        searchLabel={t('ui.filterGroups')}
      >
        {selected.name}
      </ChoiceMenu>
      <GroupControl id={selected.id} refresh={groups.refetch} />
    </>
  ) : (
    <Empty>
      {t('widgets.noManualGroup')}
      <Link appearance="button" small href={href('policies', {new: '1'})}>
        {t('group.newGroup')}
      </Link>
    </Empty>
  );
}
// The chosen group's member, per network, and the override it may carry: a read of its own, the group's detail.
function GroupControl({id, refresh}: {id: string; refresh: () => unknown}) {
  const t = useT();
  const control = useGroupControl(id, refresh, () => {});
  const g = control.data;
  const network = control.network;
  const selection = g?.runtime.selection;
  const selected =
    network === 'both' ? (selection?.tcp?.member_id === selection?.udp?.member_id ? selection?.tcp?.member_id : '') : selection?.[network]?.member_id;
  const canSelect = !!g && (g.capabilities.can_select || g.capabilities.can_override);
  const overridden = network === 'both' ? [selection?.tcp, selection?.udp].some(s => s?.source === 'override') : selection?.[network]?.source === 'override';
  const name = (member: string | undefined) => g?.members.find(m => m.id === member)?.name ?? '—';
  return (
    <ModuleState state={readState(control)}>
      <ErrorMessage error={control.actionError} />
      <Segmented
        label={t('widgets.network')}
        value={network}
        onChange={value => control.setNetwork(value as typeof network)}
        isDisabled={!!control.busy}
        items={[
          ['both', t('policy.both')],
          ['tcp', 'TCP'],
          ['udp', 'UDP']
        ]}
      />
      {/* With both networks on different members, the member row has no single value, so each network shows its own. */}
      {selected === '' && (
        <Kv
          compact
          row
          items={[
            ['TCP', name(selection?.tcp?.member_id)],
            ['UDP', name(selection?.udp?.member_id)]
          ]}
        />
      )}
      <WidgetRow label={t('widgets.member')}>
        <ChoiceMenu
          quiet
          searchLabel={t('ui.filterMembers')}
          label={t('widgets.member')}
          value={selected ?? ''}
          isDisabled={!!control.busy || !canSelect}
          items={(g?.members ?? []).map(m => ({id: m.id, label: m.name}))}
          onChange={member => selectMember(control.select, member, selected, g?.name, name, t)}
        >
          {name(selected)}
        </ChoiceMenu>
      </WidgetRow>
      {g?.capabilities.can_override && overridden && (
        <Button small isPending={control.busy === 'selection'} onPress={() => void control.clearOverride()}>
          {t('policy.releaseOverride')}
        </Button>
      )}
      {!canSelect && <span className="rp-label">{t('widgets.readOnly')}</span>}
    </ModuleState>
  );
}

// What needs attention: the setup the backend still lacks, then the notable events, identical ones folded into one
// row. The count is the same on every surface: the rows before folding into the card's limit.
type Notices = ReturnType<typeof useNotices>;
export const notices = body<Notices>({
  use: () => {
    const vm = useNotices();
    return {
      state: {loading: vm.loading, error: vm.error, retry: vm.retry, stale: false, unavailable: false, empty: vm.rows.length ? null : vm.empty},
      data: vm
    };
  },
  views: {kv: NoticesView},
  head: ({data, surface, t}) =>
    surface === 'dashboard'
      ? {
          aside: (
            <span className="rp-cluster nowrap">
              {data.total > 0 && <span className="rp-label">{data.total}</span>}
              <Link appearance="button" quiet small href={href('events')}>
                {t('act.viewAll')}
              </Link>
            </span>
          )
        }
      : {},
  lines: 4
});
function NoticesView({item, surface, data}: ViewProps<Notices>) {
  const t = useT();
  return (
    <>
      <NoticeList rows={surface === 'panel' ? data.rows.slice(0, contentLimit(item.size)) : data.rows} label={t('act.issues')} />
      {surface === 'panel' && (
        <Link appearance="link" href={href('events')}>
          {t('widgets.noticeCount', {n: data.total})}
        </Link>
      )}
    </>
  );
}

// The panel's rule between its groups of widgets.
export const divider = body<null>({
  use: () => ({state: control(null, () => {}), data: null}),
  views: {kv: () => <Divider orientation="horizontal" />}
});
