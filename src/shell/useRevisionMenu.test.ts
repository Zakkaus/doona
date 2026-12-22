import {afterEach, beforeEach, expect, it, vi, type MockInstance} from 'vitest';
import * as apiSelection from '../api';
import type {Api} from '../api/api';
import {ApiError} from '../api/error';
import {configOf} from '../api/engines';
import type {ConfigRevisionList, EffectiveConfig} from '../api/model';
import {createMockApi} from '../../mock';
import {capabilities, version} from '../../mock/fixtures';
import {hookHarness} from '../store/testHelpers';
import {sharedControl} from '../store/sharedControl';
import {toast, toastFailure} from '../ui/ui';
import * as draft from './draft';
import {useRevisionMenu} from './useRevisionMenu';

vi.mock('react', async original => ({
  ...(await original<typeof import('react')>()),
  ...hookHarness.hooks,
  useContext: () => ({setDirty: () => {}}),
  useSyncExternalStore: (_subscribe: unknown, read: () => unknown) => read()
}));
vi.mock('../store', () => ({useCapabilities: () => ({data: capabilities}), useConfig: () => ({data: config}), useVersion: () => ({data: version})}));
vi.mock('../store/config', async original => ({...(await original<typeof import('../store/config')>()), useConfigRevisions: () => list}));
vi.mock('../ui/ui', () => ({toast: vi.fn(), toastFailure: vi.fn()}));
vi.mock('../i18n', async original => {
  const actual = await original<typeof import('../i18n')>();
  return {
    ...actual,
    useLang: () => 'en',
    useT: () => (key: Parameters<typeof actual.translate>[1], params: Parameters<typeof actual.translate>[2]) => actual.translate('en', key, params)
  };
});

const extension = configOf(version)!;
let api: Api;
let config: EffectiveConfig;
let list: {data: ConfigRevisionList | undefined; error: Error | null; refetch: () => Promise<void>};
let activating: MockInstance<Api['activateConfigRevision']>;
// Effects run after each render, so a toast's action sees the latest one.
const read = () => {
  const menu = hookHarness.render(useRevisionMenu)!;
  hookHarness.runEffects();
  return menu;
};
const reload = async () => {
  config = await api.config();
  list = {data: await api.configRevisions(extension), error: null, refetch: reload};
};
const write = async (text: string) => {
  const source = (await api.config()).sources.find(source => source.kind === 'main')!;
  await api.pollOperation(await api.replaceConfigSource(source.id, source.content + text, `"${source.content_sha256}"`));
};
const lastAction = () => vi.mocked(toast).mock.lastCall![2]!.action!;
// Everything a switch started has settled once the shared action is idle again and its answer is handled.
const idle = async (calls: number) => {
  await vi.waitFor(() => expect(vi.mocked(toast).mock.calls.length + (read().restore.confirmation ? 1 : 0)).toBe(calls), {timeout: 5000});
  expect(read().restore.busy).toBe(false);
};

beforeEach(async () => {
  hookHarness.reset();
  vi.mocked(toast).mockClear();
  vi.mocked(toastFailure).mockClear();
  api = createMockApi();
  await write('\n# second\n');
  await reload();
  vi.spyOn(apiSelection, 'getApi').mockReturnValue(api);
  activating = vi.spyOn(api, 'activateConfigRevision');
});
afterEach(() => {
  hookHarness.unmount();
  vi.restoreAllMocks();
});

it('switches at once, starts no second switch meanwhile, and offers the way back each time', async () => {
  read().menu.onAction('1');
  expect(read().restore.busy).toBe(true);
  read().menu.onAction('1');
  await idle(1);
  expect(activating.mock.calls.map(call => call[1])).toEqual([1]);
  expect(vi.mocked(toast).mock.lastCall).toMatchObject(['positive', 'Switched to backup 1', {action: {label: 'Switch back to backup 2'}}]);
  await reload();
  read();
  lastAction().onAction();
  await idle(2);
  expect(activating.mock.calls.map(call => call[1])).toEqual([1, 2]);
  expect(vi.mocked(toast).mock.lastCall).toMatchObject(['positive', 'Switched to backup 2', {action: {label: 'Switch back to backup 3'}}]);
});

it.each([
  ['Home', 'Switch back to backup Home'],
  ['A name too long for a button', 'Switch back to backup 2']
])('names the way back after the backup when it is short (%s)', async (name, label) => {
  await api.renameConfigRevision(extension, 2, name);
  await reload();
  read().menu.onAction('1');
  await idle(1);
  expect(lastAction().label).toBe(label);
});

it.each<[string, () => void]>([
  ['unsaved edits', () => vi.spyOn(draft, 'draftLabels').mockReturnValue(['config.draftConfig'])],
  ['an unrecorded running configuration', () => vi.spyOn(extension, 'store').mockReturnValue({recorded: false, revision: 2})],
  ['an unread running configuration', () => vi.spyOn(extension, 'store').mockReturnValue(undefined)],
  ['an unread list', () => (list.error = new ApiError(503, 'service_unavailable', 'Unavailable'))]
])('asks first with %s', (_reason, arrange) => {
  arrange();
  read().menu.onAction('1');
  expect(read().restore.confirmation).toMatchObject({revision: 1, head: 2});
  expect(activating).not.toHaveBeenCalled();
});

it('opens the dialog on an unknown outcome, and again instead of another switch', async () => {
  vi.spyOn(api, 'pollOperation').mockRejectedValue(new ApiError(503, 'service_unavailable', 'Unavailable'));
  read().menu.onAction('1');
  await idle(1);
  expect(read().restore.confirmation).toMatchObject({revision: 1, head: 2, operation: {operation_id: expect.any(String)}});
  read().restore.close();
  expect(read().restore.confirmation).toBeNull();
  read().menu.onAction('1');
  expect(read().restore.confirmation?.operation).toBeDefined();
  expect(activating).toHaveBeenCalledTimes(1);
});

it.each([
  ['invalid_config', 'Unknown key', 'Revision validation failed'],
  ['restart-required', 'Listener changed', 'restart']
])('opens the dialog with the diagnostics of a refused switch (%s)', async (code, message, problem) => {
  activating.mockRejectedValue(
    new ApiError(422, 'unsupported_value', 'Revision validation failed', null, {
      diagnostics: [{level: 'error', code, message, source_id: null, line: null, column: null, span: null}]
    })
  );
  read().menu.onAction('1');
  await idle(1);
  const {confirmation, diagnostics, problem: shown} = read().restore;
  expect(confirmation).toMatchObject({revision: 1, head: 2});
  expect(diagnostics).toHaveLength(1);
  expect(shown?.text).toContain(problem);
  expect(activating).toHaveBeenCalledTimes(1);
  expect(toast).not.toHaveBeenCalled();
});

it('opens the dialog when the head has moved since the list was read', async () => {
  await write('\n# third\n');
  read().menu.onAction('1');
  await idle(1);
  expect(read().restore.confirmation).toMatchObject({revision: 1, head: 3});
  expect(read().restore.problem?.text).toContain('The latest backup changed');
  expect(activating).not.toHaveBeenCalled();
});

it.each([true, false])('opens the dialog instead of switching back once the head has moved (list read again=%s)', async again => {
  read().menu.onAction('1');
  await idle(1);
  await reload();
  await write('\n# after the switch\n');
  if (again) await reload();
  read();
  lastAction().onAction();
  await idle(2);
  expect(read().restore.confirmation).toMatchObject({revision: 2, head: 4});
  expect(activating).toHaveBeenCalledTimes(1);
});

const names = async () => Object.fromEntries((await api.configRevisions(extension)).revisions.map(row => [row.revision, row.name]));

it('moves the save to its newest revision before a switch, marks it, and leads back to it', async () => {
  await api.renameConfigRevision(extension, 1, 'Office');
  await api.renameConfigRevision(extension, 2, 'Home');
  await write('\n# edited\n');
  await reload();
  // No effect has run yet, so the name still sits on the revision before the edit.
  const menu = hookHarness.render(useRevisionMenu)!;
  expect(menu.menu.sections[0].value).toBe('2');
  menu.menu.onAction('1');
  await idle(1);
  await vi.waitFor(async () => {
    await reload();
    read();
    expect(await names()).toEqual({4: 'Office', 3: 'Home', 2: null, 1: null});
  });
  expect(read().menu.sections[0].value).toBe('4');
  expect(lastAction().label).toBe('Switch back to backup Home');
  lastAction().onAction();
  await idle(2);
  expect(activating.mock.calls.map(call => call[1])).toEqual([1, 3]);
  await vi.waitFor(async () => {
    await reload();
    read();
    expect(await names()).toMatchObject({5: 'Home', 4: 'Office', 3: null});
  });
  expect((await api.config()).sources.find(source => source.kind === 'main')!.content).toContain('# edited');
});

it('reads the list again for a changed configuration only, and leaves a failed move to the next change', async () => {
  await api.renameConfigRevision(extension, 2, 'Home');
  await reload();
  const refetch = vi.spyOn(list, 'refetch').mockResolvedValue();
  const rename = vi.spyOn(api, 'renameConfigRevision').mockRejectedValueOnce(new ApiError(503, 'service_unavailable', 'Unavailable'));
  const seen = sharedControl<EffectiveConfig | undefined>(api, 'config-read', undefined);
  seen.set(await api.config());
  read();
  expect(refetch).not.toHaveBeenCalled();
  await write('\n# edited\n');
  seen.set(await api.config());
  read();
  expect(refetch).toHaveBeenCalledOnce();
  await reload();
  read();
  await vi.waitFor(() => expect(rename).toHaveBeenCalledOnce());
  expect(await names()).toMatchObject({3: null, 2: 'Home'});
  read();
  await vi.waitFor(async () => expect(await names()).toMatchObject({3: 'Home', 2: null}));
});
