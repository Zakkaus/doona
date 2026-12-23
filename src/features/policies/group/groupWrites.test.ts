import {beforeEach, expect, it, vi} from 'vitest';
import {hookHarness} from '../../../store/testHelpers';
import {nodeFixtures} from '../../../../mock/fixtures';
import {ApiError} from '../../../api/error';
import type {ConfigSource, Group} from '../../../api/model';
import type {GroupDialogView, PolicyDeclaration} from './useGroupDialog';
import {useGroupPatch} from './useGroupPatch';
import {useGroupRename} from './useGroupRename';

vi.mock('react', async original => ({
  ...(await original<typeof import('react')>()),
  ...(await import('../../../store/testHelpers')).hookHarness.hooks
}));
vi.mock('../../../shell/draft', () => ({useDraftGuard: () => ({clear: vi.fn()}), useDialogSession: () => ({next: vi.fn(), start: () => () => true})}));
vi.mock('../../../i18n', async original => ({...(await original<typeof import('../../../i18n')>()), useT: () => (key: string) => key}));
vi.mock('../../../ui/ui', async original => ({...(await original<typeof import('../../../ui/ui')>()), toast: vi.fn()}));

const fixture = nodeFixtures(0).groups[0];
const group = (mutable_config: Group['capabilities']['mutable_config']): Group => ({
  ...fixture,
  policy: {kind: 'score', native: 'score'},
  config: {...fixture.config, interrupt_connections: null},
  capabilities: {...fixture.capabilities, mutable_config}
});
const origin = {writable: false, read_only_reason: 'listener_secret_in_content'} as ConfigSource;
const declaration = {owner: {entry: {}, origin}} as unknown as PolicyDeclaration;
const declared = {editing: false, editable: false} as GroupDialogView;
const write = vi.fn();
beforeEach(() => {
  hookHarness.reset();
  write.mockReset().mockResolvedValue({kind: 'ok'});
});

it('sends only the changed fields of a group whose file holds a listener secret', async () => {
  const g = group(['policy', 'interrupt_connections']);
  const read = () => hookHarness.render(() => useGroupPatch(declared, {g, declaration, busy: false, write}));
  read().show();
  expect(read().picker.items.map(item => item.id)).toEqual(['score', 'urltest', 'fallback', 'loadbalance', 'selector']);
  read().setPolicy('urltest');
  const refusal = new ApiError(409, 'state_conflict', 'The group changed');
  write.mockResolvedValueOnce({kind: 'failed', error: refusal});
  read().save(vi.fn());
  expect(write).toHaveBeenLastCalledWith([{op: 'replace', path: '/policy', value: {kind: 'urltest', native: 'urltest'}}]);
  await vi.waitFor(() => expect(read().problem).not.toBeNull());
  expect(read().editing).toBe(true);
  read().setPolicy('score');
  read().setInterrupt(true);
  read().save(vi.fn());
  expect(write).toHaveBeenLastCalledWith([{op: 'replace', path: '/config/interrupt_connections', value: true}]);
  await vi.waitFor(() => expect(read().open).toBe(false));
});

it('does not replace a policy another client set after the user chose one', () => {
  let g = group(['policy']);
  const read = () => hookHarness.render(() => useGroupPatch(declared, {g, declaration, busy: false, write}));
  read().show();
  read().setPolicy('fallback');
  g = {...g, policy: {kind: 'urltest', native: 'urltest'}};
  read().save(vi.fn());
  expect(write).not.toHaveBeenCalled();
  expect(read().problem).toMatchObject({text: 'policy.editReopen'});
});

it('leaves a group the backend does not change as it was', () => {
  expect(hookHarness.render(() => useGroupPatch(declared, {g: group([]), declaration, busy: false, write}))).toBe(declared);
});

it('renames a group to a free name and follows it', async () => {
  const onRenamed = vi.fn();
  const outbounds = {groups: [fixture.name, 'other'], nodes: [], links: new Map()};
  const read = () => hookHarness.render(() => useGroupRename({g: group(['name']), outbounds, busy: false, write, onRenamed}));
  expect(read().available).toBe(true);
  read().show();
  read().change('other');
  read().save();
  expect(read().error).toBe('group.takenName');
  expect(write).not.toHaveBeenCalled();
  read().change(' travel ');
  read().save();
  expect(write).toHaveBeenCalledExactlyOnceWith([{op: 'replace', path: '/name', value: 'travel'}]);
  await vi.waitFor(() => expect(onRenamed).toHaveBeenCalledExactlyOnceWith('travel'));
  expect(read().open).toBe(false);
});
