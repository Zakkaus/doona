import {beforeEach, expect, it, vi} from 'vitest';
import {hookHarness} from '../../store/testHelpers';
import {usePolicies} from './usePolicies';
import {readGroupEntries} from '../../dae/groups';
import type {ConfigSource} from '../../api/model';
import {useGroupDialog} from './group/useGroupDialog';
import {nodeFixtures} from '../../../mock/fixtures';

const state = vi.hoisted(() => ({engine: 'dae', sources: [] as ConfigSource[], apply: vi.fn()}));
const runtime = vi.hoisted(() => ({
  useCapabilities: () => ({
    data: {resources: {config: {available: true, writable: true}, groups: {available: false}, nodes: {available: false}, providers: {available: false}}}
  }),
  useVersion: () => ({data: {engine: {name: state.engine}}})
}));
vi.mock('../../store/runtime', () => runtime);
vi.mock('../../store', () => ({
  ...runtime,
  poll: {live: 1},
  useGroups: () => ({}),
  useNodes: () => ({}),
  useProviders: () => ({}),
  useSteadyNodes: () => undefined
}));
vi.mock('../../store/config', () => ({
  useConfig: () => ({data: {sources: state.sources}}),
  useConfigEditor: () => ({busy: null, apply: state.apply}),
  useSourceComplete: () => true,
  useCompleteness: () => () => true
}));
vi.mock('react', async original => ({
  ...(await original<typeof import('react')>()),
  ...hookHarness.hooks,
  useEffectEvent: (callback: unknown) => callback
}));
vi.mock('../../ui/landing', () => ({useLanding: () => undefined}));
vi.mock('../../shell/draft', () => ({useDraftGuard: () => ({clear: vi.fn()}), useDialogSession: () => ({next: vi.fn(), start: () => () => true})}));
vi.mock('../../i18n', async original => {
  const i18n = await original<typeof import('../../i18n')>();
  return {
    ...i18n,
    useLang: () => 'en',
    useT: () => (key: string, params?: Record<string, string>) => (key === 'ui.aside' ? i18n.translate('en', key, params) : key)
  };
});

beforeEach(() => {
  hookHarness.reset();
  state.apply.mockReset();
});
it.each(['dae', 'honk'].flatMap(engine => ['', 'new=1&node=Tokyo'].map(query => ({engine, query}))))(
  'creates from $query on $engine in its writable source',
  ({engine, query}) => {
    state.engine = engine;
    const main = {id: 'entry', kind: 'main', writable: engine === 'honk', content: ''} as ConfigSource;
    const module = {
      id: 'module',
      path: query ? 'config.d/group.dae' : 'config.d/renamed.dae',
      kind: 'include',
      writable: true,
      content: query ? '' : 'group {\n}\n'
    } as ConfigSource;
    state.sources = [main, module];
    const read = () => hookHarness.render(() => usePolicies({query, go: vi.fn()}));
    const page = read();
    expect(page.createDisabled).toBe(false);
    if (query) hookHarness.runEffects();
    else page.create.show();
    read().create.name!.change('travel');
    if (engine === 'dae') {
      for (const name of ['1travel', '.travel', '-travel', 'must_travel']) {
        read().create.name!.change(name);
        expect(read().create.name!.error).toBe('group.daeNameStart');
        read().create.save(vi.fn());
        expect(state.apply).not.toHaveBeenCalled();
      }
      read().create.name!.change('travel');
      const editor = read().create;
      expect(editor.picker.items.map(item => item.id)).toEqual(['min_moving_avg', 'min_avg10', 'min', 'random', 'fixed', 'select']);
      expect(editor.picker.items.find(item => item.id === 'random')?.label).toBe('policy.kind.random (random)');
      editor.setPolicy('random');
      expect(read().create.index).toBeNull();
      expect(editor.nestedGroups).toBe(false);
      editor.includes.change('group', ['child']);
      for (const policy of ['fixed', 'select']) {
        read().create.setPolicy(policy);
        read().create.index!.change('1');
        if (query) {
          expect(read().create.invalid).toBe(true);
          read().create.save(vi.fn());
          expect(state.apply).not.toHaveBeenCalled();
        }
      }
      read().create.index!.change('0');
      expect(read().create.routes).toEqual([]);
    }
    read().create.save(vi.fn());
    const [[origin, transform]] = state.apply.mock.calls;
    expect(origin).toBe(engine === 'dae' ? module : main);
    expect(readGroupEntries(transform(origin.content))[0]).toMatchObject({
      name: 'travel',
      policy: engine === 'dae' ? 'select(0)' : 'score',
      filters: query ? ['name(Tokyo)'] : []
    });
  }
);

it.each(['fixed', 'select'])('checks %s against the current group members when editing', policy => {
  state.engine = 'dae';
  const g = nodeFixtures(0).groups[0];
  const content = 'group { g { policy: random } }';
  const origin = {content, writable: true, kind: 'include'} as ConfigSource;
  const read = () =>
    hookHarness.render(() =>
      useGroupDialog({
        mode: 'edit',
        name: 'g',
        source: {main: null, writable: true, busy: false, apply: state.apply, error: null, retry: vi.fn()},
        declaration: {owner: {entry: readGroupEntries(content)[0], origin}, complete: true, loaded: true, error: null},
        context: {g, members: [], outbounds: {groups: [], nodes: [], links: new Map()}}
      })
    );
  read().show();
  read().setPolicy(policy);
  read().index!.change(String(g.members.length));
  expect(read().invalid).toBe(true);
  read().save(vi.fn());
  expect(state.apply).not.toHaveBeenCalled();
  read().index!.change(String(g.members.length - 1));
  expect(read().invalid).toBe(false);
});
