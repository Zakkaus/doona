import {afterEach, beforeEach, expect, it, vi} from 'vitest';
import {createMockApi} from '../../mock';
import type {Api} from '../api/api';
import {ApiError} from '../api/error';
import {actionCell} from './action';
import {useNodeProbe} from './nodes';
import type {Capabilities} from '../api/model';
import {capabilities} from '../../mock/fixtures';
import {deferred} from './testHelpers';

const state = vi.hoisted(() => ({
  engine: 'honk',
  api: null as unknown as Api,
  cell: null as unknown as ReturnType<typeof actionCell>,
  capabilities: null as unknown as Capabilities
}));
vi.mock('react', async original => ({...(await original<typeof import('react')>()), useCallback: (callback: unknown) => callback}));
vi.mock('../api/index', () => ({getApi: () => state.api}));
vi.mock('./runtime', () => ({useCapabilities: () => ({data: state.capabilities}), useVersion: () => ({data: {engine: {name: state.engine}}})}));
vi.mock('./probeOptions', async original => ({
  ...(await original<typeof import('./probeOptions')>()),
  useProbeOptions: () => ({choice: 'dns_udp', family: 'ipv6', cold: true, leaves: true})
}));
vi.mock('./action', async original => ({
  ...(await original<typeof import('./action')>()),
  useAction: () => ({
    ...state.cell.snapshot(),
    cancel: state.cell.cancel,
    run: <T>(kind: string, action: (signal: AbortSignal) => Promise<T>) => state.cell.run(kind, action, true)
  })
}));
beforeEach(() => {
  vi.useFakeTimers();
  state.engine = 'honk';
  // A backend that takes one node per job; the batch test lists `nodes` again.
  state.capabilities = structuredClone(capabilities);
  state.capabilities.resources.probes.targets = ['node', 'group'];
  state.api = createMockApi();
  state.cell = actionCell(state.api);
});
afterEach(() => vi.useRealTimers());

it('tests all nodes with default options and no more than four operations in flight, including failures', async () => {
  const nodes = (await state.api.nodes({limit: 10})).nodes;
  const start = state.api.startProbe;
  const poll = state.api.pollOperation;
  let active = 0,
    maximum = 0;
  state.api.startProbe = vi.fn(async (request, signal) => {
    expect(request).toMatchObject({kind: 'http', warmth: 'warm', ip_version: 'any'});
    if (request.target.type === 'node' && request.target.node_id === nodes[4].id) throw new Error('refused');
    active++;
    maximum = Math.max(maximum, active);
    return start(request, signal);
  });
  state.api.pollOperation = async (accepted, signal) => {
    const result = await poll(accepted, signal);
    active--;
    return result;
  };
  const progress = vi.fn();
  const probe = useNodeProbe(vi.fn());
  const sent = probe.probeMany(nodes, progress);
  expect(state.api.startProbe).toHaveBeenCalledTimes(4);
  expect(await probe.probe(nodes[0])).toBeUndefined();
  await vi.runAllTimersAsync();
  const result = await sent;
  expect(result?.tested).toBe(nodes.length);
  expect(result?.unavailable).toBeGreaterThanOrEqual(1);
  expect(maximum).toBe(4);
  expect(active).toBe(0);
  expect(progress.mock.calls.map(([done]) => done)).toEqual(nodes.map((_, index) => index + 1));
  expect(state.api.startProbe).toHaveBeenCalledTimes(nodes.length);
});
it('cancels active requests and never starts another node or publishes stale progress', async () => {
  const nodes = (await state.api.nodes({limit: 10})).nodes;
  const blocked = deferred<never>();
  const signals: AbortSignal[] = [];
  state.api.startProbe = vi.fn((_request, signal) => {
    signals.push(signal!);
    return blocked.promise;
  });
  const progress = vi.fn();
  const probe = useNodeProbe(vi.fn());
  const sent = probe.probeMany(nodes, progress);
  expect(signals).toHaveLength(4);
  probe.cancel();
  expect(signals.every(signal => signal.aborted)).toBe(true);
  blocked.reject(new Error('aborted'));
  expect(await sent).toBeUndefined();
  expect(state.api.startProbe).toHaveBeenCalledTimes(4);
  expect(progress).not.toHaveBeenCalled();
});

it('sends cold single and batch probes for dae HTTP and SSR nodes even when warm is requested', async () => {
  state.engine = 'dae';
  const {nodes} = await state.api.nodes({limit: 2});
  const targets = nodes.map((node, i) => ({...node, protocol: i ? 'ssr' : 'http'}));
  const start = vi.spyOn(state.api, 'startProbe');
  const probe = useNodeProbe(vi.fn());
  const single = probe.probe(targets[0], {choice: 'dns_udp', family: 'ipv6', cold: false, leaves: false});
  await vi.runAllTimersAsync();
  await single;
  const batch = probe.probeMany(targets, vi.fn());
  await vi.runAllTimersAsync();
  await batch;
  expect(start.mock.calls.map(([{kind, warmth, transport}]) => [kind, warmth, transport])).toEqual([
    ['dns', 'cold', ['udp']],
    ['http', 'cold', ['tcp']],
    ['http', 'cold', ['tcp']]
  ]);
});

it('sends many nodes in one job, up to the result limit, where the backend takes them', async () => {
  state.capabilities = structuredClone(capabilities);
  // Two address families per node, so three nodes fit in a job.
  state.capabilities.resources.probes.limits!.max_results_per_job = 7;
  const nodes = (await state.api.nodes({limit: 100})).nodes.filter(node => node.protocol !== 'block').slice(0, 8);
  const start = vi.spyOn(state.api, 'startProbe');
  const progress = vi.fn();
  const sent = useNodeProbe(vi.fn()).probeMany(nodes, progress);
  await vi.runAllTimersAsync();
  const ids = nodes.map(node => node.id);
  expect(start.mock.calls.map(([request]) => request.target)).toEqual([
    {type: 'nodes', node_ids: ids.slice(0, 3)},
    {type: 'nodes', node_ids: ids.slice(3, 6)},
    {type: 'nodes', node_ids: ids.slice(6)}
  ]);
  expect(progress.mock.calls.map(([done]) => done)).toEqual([3, 6, 8]);
  const down = nodes.filter(node => !node.health.some(row => row.transport === 'tcp' && row.state === 'healthy'));
  expect(await sent).toEqual({tested: 8, unavailable: down.length});
});

it('still tests the other nodes of a job refused for one that is gone', async () => {
  state.capabilities = structuredClone(capabilities);
  const healthy = (await state.api.nodes({limit: 100})).nodes
    .filter(node => node.health.some(row => row.transport === 'tcp' && row.state === 'healthy'))
    .slice(0, 4);
  const nodes = [...healthy.slice(0, 2), {...healthy[0], id: 'gone'}, ...healthy.slice(2)];
  const progress = vi.fn();
  const sent = useNodeProbe(vi.fn()).probeMany(nodes, progress);
  await vi.runAllTimersAsync();
  expect(await sent).toEqual({tested: 5, unavailable: 1});
  expect(progress).toHaveBeenLastCalledWith(5);
});

it('still tests the other nodes of a job refused for one that another probe is testing', async () => {
  state.capabilities = structuredClone(capabilities);
  const nodes = (await state.api.nodes({limit: 100})).nodes
    .filter(node => node.health.some(row => row.transport === 'tcp' && row.state === 'healthy'))
    .slice(0, 4);
  const start = state.api.startProbe;
  state.api.startProbe = vi.fn(async (request, signal) => {
    if (JSON.stringify(request.target).includes(nodes[1].id)) throw new ApiError(429, 'rate_limited', 'busy', null, null, 1);
    return start(request, signal);
  });
  const sent = useNodeProbe(vi.fn()).probeMany(nodes, vi.fn());
  await vi.runAllTimersAsync();
  expect(await sent).toEqual({tested: 4, unavailable: 1});
});
