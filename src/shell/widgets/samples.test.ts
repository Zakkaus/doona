import {expect, it, vi} from 'vitest';
import {loadSamples} from './samples';
import {hasModulePreviewData, hasPreviewData} from './preview';
it('derives reusable preview snapshots without browser storage, network calls or timers', async () => {
  const storage = {getItem: vi.fn(() => '100000'), setItem: vi.fn(), removeItem: vi.fn()};
  vi.stubGlobal('localStorage', storage);
  const fetch = vi.spyOn(globalThis, 'fetch');
  const interval = vi.spyOn(globalThis, 'setInterval');
  try {
    const pending = loadSamples();
    expect(loadSamples()).toBe(pending);
    const samples = await pending;
    for (const [name, value] of Object.entries(samples)) expect(hasPreviewData(value), name).toBe(true);
    expect(samples.nodes).toHaveLength(8);
    for (const id of ['outbounds', 'dnsLatency'] as const)
      expect(
        hasModulePreviewData(id === 'dnsLatency' ? 'dnsLog' : 'runtimeOutbounds', id === 'dnsLatency' ? samples.dnsLog : samples.runtimeOutbounds, id),
        id
      ).toBe(true);
    expect(storage.getItem).not.toHaveBeenCalled();
    expect(storage.setItem).not.toHaveBeenCalled();
    expect(fetch).not.toHaveBeenCalled();
    expect(interval).not.toHaveBeenCalled();
  } finally {
    fetch.mockRestore();
    interval.mockRestore();
    vi.unstubAllGlobals();
  }
});
it('loads again after a load that failed', async () => {
  vi.resetModules();
  const {createMockApi} = await vi.importActual<typeof import('../../../mock')>('../../../mock');
  const create = vi.fn(createMockApi).mockImplementationOnce(() => {
    throw new Error('offline');
  });
  vi.doMock('../../../mock', () => ({createMockApi: create}));
  try {
    const samples = await import('./samples');
    await expect(samples.loadSamples()).rejects.toThrow('offline');
    expect(await samples.loadSamples()).toBe(samples.loadedSamples());
  } finally {
    vi.doUnmock('../../../mock');
  }
});
