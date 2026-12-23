import {daeSectionTarget} from './dae';

import {describe, expect, it} from 'vitest';
import {normalizeCapabilities} from '../capabilities';
import {capabilities, version} from '../../../mock/fixtures';
import type {Capabilities, ConfigSource, ReportedCapabilities} from '../model';
import {scanConfig} from '../../dae/text';
import {configManagement, configOf, engineOf, type EngineSubject} from '.';

type Resources = Capabilities['resources'];
const patched = (patch: {[K in keyof Resources]?: Partial<Resources[K]>}): Capabilities => ({
  ...capabilities,
  resources: Object.fromEntries(
    Object.entries(capabilities.resources).map(([id, resource]) => [id, {...resource, ...patch[id as keyof Resources]}])
  ) as Resources
});
const honk = engineOf(version);
const other = engineOf({...version, engine: {...version.engine, name: 'other'}});
const listener = "experimental {\n  native_api { listen: '127.0.0.1:9090'\n    secret: '<redacted>' }\n}";

describe('engineOf', () => {
  it('knows honk by its engine name and nothing else', () => {
    expect(honk.id).toBe('honk');
    expect(honk.flowDemandGraceSeconds).toBe(60);
    expect(other.flowDemandGraceSeconds).toBeNull();
    expect(other.id).toBe('unknown');
    expect(engineOf(undefined).id).toBe('unknown');
    expect(engineOf({engine: {name: 'constructor', version: '1'}}).id).toBe('unknown');
  });

  it.each([
    ['honk', version, 'systemctl restart honk-core', true],
    ['an unknown engine', {...version, engine: {...version.engine, name: 'other'}}, null, false],
    ['no engine yet', undefined, null, false]
  ])('gives %s its restart command and configuration extension', (_name, reported, command, managed) => {
    const engine = engineOf(reported);
    expect(engine.restartCommand).toBe(command);
    expect(engine.restartOnly.includes('log_level')).toBe(managed);
    const config = configOf(reported);
    expect(config !== null).toBe(managed);
    // An engine without the extension offers none of it and reports none of it off.
    const extension = {'x-honk': {config_export: {available: true}, config_import: {available: false}, config_revisions: {available: true}}};
    const management = configManagement(config, {...capabilities, extensions: extension});
    expect([management.export, management.revisions, management.off.import]).toEqual([managed, managed, managed]);
  });
});

describe('dae', () => {
  const engine = engineOf({engine: {name: 'dae', version: 'test'}});
  const source = (kind: 'include' | 'main', content: string): ConfigSource => ({
    kind,
    id: kind,
    parent_source_id: kind === 'main' ? null : 'main',
    path: kind === 'main' ? 'config.dae' : 'config.d/policy.dae',
    writable: kind === 'include',
    content,
    content_sha256: '',
    bytes: content.length,
    line_count: content.split('\n').length,
    loaded_at: ''
  });

  it('uses the default group module only in the absence of a section owner', () => {
    const fallback = {...source('include', ''), path: 'config.d/group.dae'};
    const owner = source('include', 'group {}');
    expect(daeSectionTarget([], 'group')).toBeNull();
    expect(daeSectionTarget([fallback], 'group')).toBe(fallback);
    expect(daeSectionTarget([{...fallback, writable: false}], 'group')).toBeNull();
    expect(daeSectionTarget([fallback, owner], 'group')).toBe(owner);
    expect(daeSectionTarget([fallback, {...owner, writable: false}], 'group')).toBeNull();
    expect(daeSectionTarget([fallback, owner, owner], 'group')).toBeNull();
    expect(daeSectionTarget([fallback, source('include', '/* group {} */')], 'group')).toBeNull();
  });

  it('uses the top-level api section rather than honk listener settings', () => {
    expect(engine.id).toBe('dae');
    const content = "api { listen: '127.0.0.1:9527'\n secret: '<redacted>' }";
    expect(engine.holdsCredentials({content})).toBe(true);
    expect(engine.redactedSections(scanConfig(content).blocks).map(section => section.name)).toEqual(['api']);
    expect(engine.holdsCredentials({content: "# api {\nnode { example: 'socks5://localhost:1080' }"})).toBe(false);
    expect(engine.snippet([{key: 'api.config_write', value: 'true'}])).toBe('api {\n  config_write: true\n}');
    expect(engine.globalSettings).toBeNull(); // example.dae:76,87: the form cannot round-trip quoted comma lists.
    expect(engine.nodeLinkSchemes).toEqual(expect.arrayContaining(['http', 'ssr', 'shadowtls', 'socks5', 'naive+https']));
    expect(engine.nodeLinkSchemes).not.toContain('socks4');
  });

  it('distinguishes the reported layout and write switch without guessing from writable alone', () => {
    const readOnly = (reason?: string) => {
      const config = {writable: false, 'x-dae': {layout: {reason}}};
      return patched({config});
    };
    expect(engine.reason('config', readOnly('writes_disabled'))).toMatchObject({settings: [{key: 'api.config_write', value: 'true'}]});
    expect(engine.reason('mode', readOnly('layout_unmanaged'))).toMatchObject({message: 'config.daeLayout', settings: []});
    expect(engine.reason('config', readOnly())).toBeUndefined();
    expect(engine.reason('create', patched({config: {create: false}}))).toEqual({code: 'no-switch'});
    expect(engine.reason('create', patched({config: {create: true}}))).toBeUndefined();
    expect(engine.reason('flows', capabilities)).toBeUndefined();
  });

  it('edits only the routing owner and preserves dae mandatory outbounds and other modules', () => {
    const entry = source('main', 'include { config.d/*.dae api.dae }');
    const dns = source('include', 'dns { routing { request { fallback: asis } } }');
    const content =
      'routing {\n  pname(mosdns) -> must_rules\n  pname(naiveproxy) -> must_direct\n  dip(geoip:private) -> direct(mark: 0x800, must)\n  fallback: my_group\n}';
    const route = source('include', content);
    const routing = engine.routing!;
    expect(routing.modeSource([entry, dns, route])).toBe(route);
    expect(routing.modeSource([entry, dns])).toBeUndefined();
    expect(routing.modeSource([{...route, writable: false}])).toBeUndefined();
    expect(routing.modeSource([{...route, kind: 'main'}])).toBeUndefined();
    expect(routing.modeSource([entry, route, source('include', 'routing { fallback: direct }')])).toBeUndefined();
    expect(routing.modeSource([source('include', '/* routing { fallback: direct } */\n' + content)])).toBeUndefined();
    const global = routing.writeMode(content, {mode: 'global', target: 'my_group'});
    expect(global).toContain(
      "direct(mark: 0x800, must)\n  l4proto(tcp, udp) && !dip(geoip:private) && !dip(224.0.0.0/3, 'ff00::/8') -> my_group # doona: outbound mode\n  fallback: my_group"
    );
    expect(routing.writeMode(global, {mode: 'rule'})).toBe(content);
    expect(() => routing.writeMode('routing {\n  dport(80) -> direct\n  pname(mosdns) -> must_rules\n}', {mode: 'direct'})).toThrow('act.modeInterleaved');
  });
});

describe('honk', () => {
  it('names the recorder setting for each recorder that is off', () => {
    const off = patched({traffic_history: {available: false}, memory_history: {available: false}, logs: {available: false}, dns_log: {available: false}});
    const reasons = (['traffic_history', 'memory_history', 'logs', 'dns_log'] as const).map(id => honk.reason(id, off));
    expect(reasons).toEqual(
      ['record_traffic', 'record_memory', 'record_logs', 'record_dns_log'].map(key => ({
        code: 'recorder-off',
        settings: [{key: `experimental.native_api.${key}`, value: 'true'}]
      }))
    );
  });

  it('tells flows recorded on demand from the Off mode and from record_flows forbidding them', () => {
    const forbidden = {code: 'recorder-off', settings: [{key: 'experimental.native_api.record_flows', value: 'true'}]};
    expect(honk.reason('flows', patched({flows: {recording: 'auto'}}))).toEqual({code: 'recorded-on-demand'});
    // max_flows is offered while record_flows allows recording, so `off` is the mode.
    expect(honk.reason('flows', patched({flows: {recording: 'off'}}))).toEqual({code: 'mode-off'});
    const allowedOff = {flows: {allowed: true, active: false, mode: 'off' as const}};
    const disallowed = patched({flows: {recording: 'off'}, runtime_settings: {fields: ['record_flows', 'log.level']}});
    expect(honk.reason('flows', disallowed, allowedOff)).toEqual({code: 'mode-off'});
    expect(honk.reason('flows', disallowed)).toEqual(forbidden);
    expect(honk.reason('flows', patched({flows: {recording: 'off'}}), {flows: {allowed: false, active: false, mode: 'auto'}})).toEqual(forbidden);
    expect(honk.reason('flows', patched({flows: {available: false}}))).toEqual({code: 'build-lacks'});
    // A build that does not report the policy is not told it is Off, even when it offers max_flows.
    expect(honk.reason('flows', patched({flows: {recording: undefined}}))).toBeUndefined();
  });

  it('explains the configuration, the main file, services and geodata', () => {
    expect(honk.reason('config', patched({config: {available: false}}))).toEqual({code: 'config-unloaded'});
    expect(honk.reason('config', patched({config: {writable: false}}))).toEqual({
      code: 'writes-off',
      settings: [{key: 'experimental.native_api.config_write', value: 'true'}]
    });
    expect(honk.reason('manage', capabilities)).toEqual({code: 'main-file-read-only'});
    expect(honk.reason('probes', capabilities)).toEqual({code: 'starting-or-stopping'});
    expect(honk.reason('subscriptions', capabilities)).toEqual({code: 'starting-or-stopping'});
    expect(honk.reason('geodata', patched({geodata: {available: false}}))).toEqual({code: 'geodata-mismatch'});
    expect(honk.reason('geodata', patched({geodata: {configurable_sources: true}}))).toBeUndefined();
    const noDb = honk.reason('geodata', patched({geodata: {configurable_sources: undefined}}));
    expect(noDb?.code).toBe('no-download-urls');
    // The standard assets.geodata keys, not the legacy experimental.native_api ones.
    expect(noDb && 'settings' in noDb && noDb.settings.map(setting => setting.key)).toEqual(['assets.geodata.geosite', 'assets.geodata.geoip']);
    expect(noDb && 'settings' in noDb && honk.snippet(noDb.settings)).toMatch(/^assets \{\n {2}geodata \{\n {4}geosite: '.+'\n {4}geoip: '.+'\n {2}\}\n\}$/);
    expect(noDb && 'settings' in noDb && honk.snippet(noDb.settings)).not.toContain('native_api');
    for (const subject of ['events', 'rules', 'close'] satisfies EngineSubject[]) expect(honk.reason(subject, capabilities)).toEqual({code: 'build-lacks'});
  });

  it('gives an older build that leaves resources or fields out no reason beyond lacking them', () => {
    const {logs: _logs, probes: _probes, geodata: _geodata, ...kept} = capabilities.resources;
    const older = normalizeCapabilities({
      ...capabilities,
      resources: {
        ...kept,
        config: {available: true, create: false},
        flows: {...kept.flows, recording: 'off'},
        runtime_settings: {available: true}
      } as unknown as ReportedCapabilities['resources']
    });
    for (const subject of ['logs', 'probes', 'geodata'] satisfies EngineSubject[]) expect(honk.reason(subject, older)).toEqual({code: 'build-lacks'});
    // A build that does not report the write switch is not told to turn it on.
    expect(honk.reason('config', older)).toBeUndefined();
    // Without its field list, flows that are off are not put down to the Off mode or to record_flows.
    expect(honk.reason('flows', older)).toBeUndefined();
  });

  it("holds credentials only where an experimental listener holds a secret or a nested block, as honk's parser says", () => {
    expect(honk.holdsCredentials({content: listener})).toBe(true);
    expect(honk.holdsCredentials({content: "experimental { clash_api { tls { cert: '/etc/honk/api.pem' } } }"})).toBe(true);
    expect(honk.holdsCredentials({content: "experimental {\n  native_api { listen: '127.0.0.1:9090' }\n}"})).toBe(false);
    expect(honk.holdsCredentials({content: "clash_api { secret: '<redacted>' }"})).toBe(false);
    expect(honk.holdsCredentials({content: "experimental { native_api { listen: x } }\nglobal { secret: '<redacted>' }"})).toBe(false);
    expect(honk.holdsCredentials({content: '# native_api is off\nglobal { log_level: info }'})).toBe(false);
  });

  it('nests each setting in its section', () => {
    expect(
      honk.snippet([
        {key: 'experimental.native_api.record_logs', value: 'true'},
        {key: 'experimental.native_api.record_dns_log', value: 'true'}
      ])
    ).toBe('experimental {\n  native_api {\n    record_logs: true\n    record_dns_log: true\n  }\n}');
  });
  it('names the native_api section as redacted, and only inside experimental', () => {
    const blocks = scanConfig(`${listener}\nnative_api { listen: '127.0.0.1:9091' }\nexperimental { dns_cache: true }`).blocks;
    expect(honk.redactedSections(blocks).map(({block, name}) => [block.from, name])).toEqual([[0, 'experimental.native_api']]);
  });
});

describe('honk actions', () => {
  const readOnly = patched({config: {writable: false}});
  const store = (caps: Capabilities, db: boolean): Capabilities => ({...caps, extensions: {'x-honk': {config_revisions: {available: db}}}});

  it('puts every write behind the configuration write switch', () => {
    for (const subject of ['create', 'global_settings', 'mode', 'rule_edit', 'group_edit', 'restore'] satisfies EngineSubject[]) {
      expect(honk.reason(subject, readOnly)).toEqual(honk.reason('config', readOnly));
      expect(honk.reason(subject, capabilities)).toBeUndefined();
    }
  });

  it('asks for the database store for import and revisions, and the loaded sources for export', () => {
    const startFlag = {
      code: 'start-flag',
      flag: '--store db',
      settings: [
        {key: 'experimental.native_api.enabled', value: 'true'},
        {key: 'experimental.native_api.config_write', value: 'true'}
      ],
      credentials: ['password_auth: true', 'secret']
    };
    expect(honk.reason('import', store(capabilities, false))).toEqual(startFlag);
    expect(honk.reason('revisions', store(capabilities, false))).toEqual(startFlag);
    expect(honk.reason('import', store(readOnly, true))).toEqual(honk.reason('config', readOnly));
    expect(honk.reason('revisions', store(capabilities, true))).toBeUndefined();
    const unloaded = store(patched({config: {available: false}}), false);
    for (const subject of ['export', 'import', 'revisions'] satisfies EngineSubject[])
      expect(honk.reason(subject, unloaded)).toEqual({code: 'config-unloaded'});
  });

  it('names the state database, the running engine, and what no setting turns on', () => {
    expect(honk.reason('geodata_settings', capabilities)).toEqual({code: 'state-db-closed', writeSwitch: 'experimental.native_api.config_write'});
    // Validation and reload follow honk's `running`: the loaded sources, then the engine itself.
    for (const subject of ['config_validate', 'reload'] satisfies EngineSubject[]) {
      expect(honk.reason(subject, capabilities)).toEqual({code: 'starting-or-stopping'});
      expect(honk.reason(subject, patched({config: {available: false}}))).toEqual({code: 'config-unloaded'});
      expect(honk.reason(subject, patched({config: {available: false}}))).not.toEqual({code: 'starting-or-stopping'});
    }
    for (const subject of ['suspend', 'resume', 'trace_live'] satisfies EngineSubject[])
      expect(honk.reason(subject, capabilities)).toEqual({code: 'no-switch'});
    // honk always offers these, so a build without them is not explained.
    for (const subject of ['validate_full', 'selection', 'dns_cache_read', 'dns_cache_delete', 'dns_cache_flush'] satisfies EngineSubject[])
      expect(honk.reason(subject, capabilities)).toBeUndefined();
    const {reload: _reload, ...kept} = capabilities.resources;
    expect(honk.reason('reload', normalizeCapabilities({...capabilities, resources: kept} as unknown as ReportedCapabilities))).toEqual({code: 'build-lacks'});
  });
});

describe('an unknown engine', () => {
  it('gives no reason for any action', () => {
    const subjects = [
      'create',
      'validate_full',
      'global_settings',
      'mode',
      'rule_edit',
      'export',
      'import',
      'revisions',
      'restore',
      'group_edit',
      'selection',
      'trace_live'
    ];
    for (const subject of [...subjects, 'dns_cache_read', 'dns_cache_flush', 'geodata_settings', 'reload', 'suspend'] as EngineSubject[])
      expect(other.reason(subject, patched({config: {writable: false}}))).toBeUndefined();
  });

  it('gives no reasons and names no credentials', () => {
    const off = patched({logs: {available: false}, probes: {available: false}, geodata: {available: false}, config: {writable: false}});
    for (const subject of ['logs', 'probes', 'geodata', 'config', 'manage', 'subscriptions', 'close'] satisfies EngineSubject[])
      expect(other.reason(subject, off)).toBeUndefined();
    expect(other.holdsCredentials({content: listener})).toBe(false);
    expect(other.redactedSections(scanConfig(listener).blocks)).toEqual([]);
    expect(other.daeText).toBe(false);
  });
});

it('limits known honk share-link schemes without guessing for other engines', () => {
  // The schemes honk's share-link parser names in its unknown-protocol error.
  expect(new Set(honk.nodeLinkSchemes)).toEqual(
    new Set(['socks5', 'socks4', 'socks4a', 'ss', 'trojan', 'anytls', 'vmess', 'vless', 'hysteria2', 'hysteria', 'hy2', 'tuic', 'juicity', 'wireguard', 'wg'])
  );
  expect(honk.nodeLinkSchemes).not.toContain('garbage');
  expect(other.nodeLinkSchemes).toBeNull();
});
