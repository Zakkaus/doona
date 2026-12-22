import type {Api} from '../src/api/api';
import type {Capabilities, ConfigRevision, ConfigSource} from '../src/api/model';
import {honkConfig} from '../src/api/engines/honkConfig';
import {ApiError} from '../src/api/error';
import {sha256} from '../src/api/hash';
import type {MockLifecycle} from './lifecycle';

type Sources = ConfigSource[];
export function createRevisions(
  capabilities: Capabilities,
  enqueue: MockLifecycle['enqueue'],
  load: () => Promise<Sources>,
  activate: (sources: Sources) => string
) {
  const management = honkConfig.management(capabilities);
  const max = management.maxRevisions ?? 50;
  let entries: Array<{metadata: ConfigRevision; sources: Sources}> = [];
  let sequence = 0;
  let server: Sources = [];
  async function prepare(sources: Sources, origin: string, restored_from: number | null = null) {
    const snapshot = structuredClone(sources);
    const content = snapshot.map(source => source.content).join('\n');
    const content_sha256 = await sha256(content);
    return () => {
      const metadata: ConfigRevision = {
        revision: ++sequence,
        parent: entries[0]?.metadata.revision ?? null,
        name: null,
        restored_from,
        created_at: new Date().toISOString(),
        principal: 'demo',
        origin,
        content_sha256,
        bytes: new TextEncoder().encode(content).length,
        sources: snapshot.map(source => ({path: source.path, sha256: source.content_sha256}))
      };
      const all = [{metadata, sources: snapshot}, ...entries];
      // Named and unnamed revisions each have the limit to themselves; a link to a pruned one becomes null.
      const tier = (named: boolean) => all.filter(entry => (entry.metadata.name !== null) === named).slice(0, max);
      const kept = new Set([...tier(true), ...tier(false)].map(entry => entry.metadata.revision));
      entries = all.filter(entry => kept.has(entry.metadata.revision));
      for (const {metadata} of entries) {
        if (!kept.has(metadata.parent!)) metadata.parent = null;
        if (!kept.has(metadata.restored_from!)) metadata.restored_from = null;
      }
    };
  }
  const requireCapability = (available: boolean) => {
    if (!available) throw new ApiError(404, 'capability_not_supported', 'Configuration management is unavailable');
  };
  const find = (revision: number) => {
    const entry = entries.find(entry => entry.metadata.revision === revision);
    if (!entry) throw new ApiError(404, 'resource_not_found', 'Revision not found');
    return entry;
  };
  const api: Pick<Api, 'exportConfig' | 'importConfig' | 'configRevisions' | 'configRevision' | 'renameConfigRevision' | 'activateConfigRevision'> = {
    exportConfig: async (_config, signal) => {
      signal?.throwIfAborted();
      requireCapability(management.export);
      await load();
      // Fixed export fixture: the include is inlined and the listener secret omitted; this is not a dae parser.
      return {
        content:
          '# listener secrets omitted\nglobal {\n  tproxy_port: 12345\n}\n# included rules.dae\nrouting {\n  domain(example.org) -> direct\n  fallback: direct\n}\n',
        filename: `honk-r${sequence}.dae`,
        contentType: 'text/plain; charset=utf-8'
      };
    },
    configRevisions: async (_config, signal) => {
      signal?.throwIfAborted();
      requireCapability(management.revisions);
      await load();
      return structuredClone({active: entries[0]?.metadata.revision ?? null, max_revisions: max, revisions: entries.map(entry => entry.metadata)});
    },
    configRevision: async (_config, revision, signal) => {
      signal?.throwIfAborted();
      requireCapability(management.revisions);
      await load();
      const {metadata, sources} = find(revision);
      const main = sources.findIndex(source => source.kind === 'main');
      return structuredClone({
        ...metadata,
        files: sources.map((source, index) => ({
          path: source.path,
          parent: index === main ? null : main,
          sha256: source.content_sha256,
          content: source.content ?? ''
        }))
      });
    },
    renameConfigRevision: async (_config, revision, name, signal) => {
      signal?.throwIfAborted();
      requireCapability(management.revisions);
      if (!management.canActivate) throw new ApiError(403, 'permission_denied', 'Configuration is not writable');
      if (name !== null && !/^\P{Cc}{1,128}$/u.test(name))
        throw new ApiError(422, 'unsupported_value', 'Revision names require 1 to 128 characters without control characters');
      await load();
      const {metadata} = find(revision);
      metadata.name = name;
      return structuredClone(metadata);
    },
    importConfig: async (_config, replace, signal) => {
      signal?.throwIfAborted();
      requireCapability(management.import);
      await load();
      if (!replace && entries.length) throw new ApiError(409, 'state_conflict', 'Replacing the database requires confirmation');
      const record = await prepare(server, 'import');
      return enqueue('reload', () => {
        const generation = activate(structuredClone(server));
        record();
        return {active_generation_id: generation, datapath_generation_id: null};
      });
    },
    activateConfigRevision: async (_config, revision, signal) => {
      signal?.throwIfAborted();
      requireCapability(management.canActivate);
      await load();
      const entry = find(revision);
      const record = await prepare(entry.sources, 'activate', revision);
      return enqueue('reload', () => {
        if (entries[0]?.metadata.revision === revision) return {active_generation_id: null, datapath_generation_id: null};
        const generation = activate(structuredClone(entry.sources));
        record();
        return {active_generation_id: generation, datapath_generation_id: null};
      });
    }
  };
  return {
    api,
    prepare,
    initialize: async (sources: Sources) => {
      server = structuredClone(sources);
      (await prepare(sources, 'import'))();
    },
    store: () => ({kind: 'db' as const, revision: entries[0]?.metadata.revision ?? null, parent: entries[0]?.metadata.parent ?? null, recorded: true})
  };
}
