import {writeMode} from '../../dae/outboundMode';
import {scanConfig} from '../../dae/text';
import type {Key} from '../../i18n';
import type {ConfigSource} from '../model';
import {settingsSnippet} from './snippet';
import type {Engine, EngineReason} from './types';

// cmd/config_editor.go:123-147,163-170. A read-only configuration alone does not identify which gate failed.
function readOnlyNote(reason: string | undefined | null): Key | undefined {
  switch (reason) {
    case 'writes_disabled':
      return 'config.daeWritesDisabled';
    case 'layout_unmanaged':
      return 'config.daeLayout';
    case 'entry_source':
      return 'config.daeEntry';
    default:
      return undefined;
  }
}

// The lexer in go.mod:9 also skips /* ... */. doona's structural scanner only skips # comments and treats backslashes in pairs.
const readable = (text: string) => !text.includes('*/') && !/\\\\['"]/.test(text);

// cmd/config_layout.go:90-104 permits each section in one module, regardless of the basename.
export function daeSectionTarget(sources: ConfigSource[], section: 'group' | 'routing'): ConfigSource | null {
  let owner: ConfigSource | null = null;
  let fallback: ConfigSource | null = null;
  for (const source of sources) {
    if (source.kind !== 'main' && source.kind !== 'include') continue;
    if (!readable(source.content)) return null;
    const writable = source.kind === 'include' && source.writable;
    // cmd/config_groups.go:24,103-115 uses group.dae when no module declares the group.
    if (section === 'group' && writable && source.path === 'config.d/group.dae') fallback = source;
    for (const block of scanConfig(source.content).blocks) {
      if (block.name !== section) continue;
      if (owner || !writable) return null;
      owner = source;
    }
  }
  return owner ?? fallback;
}

export const dae: Engine = {
  id: 'dae',
  // component/nativeapi/handlers_probes.go:78-89: dae opens a fresh connection for each probe.
  warmProbes: false,
  // cmd/config_nodes.go:27,37-46,768-772: DELETE only edits node.dae.
  nodeModule: 'config.d/node.dae',
  reason(subject, {resources, unreported}): EngineReason | undefined {
    const config = resources.config as typeof resources.config & {'x-dae'?: {layout?: {reason?: string}}};
    switch (subject) {
      case 'config':
      case 'mode':
      case 'rule_edit':
      case 'group_edit': {
        if (!config.available || config.writable !== false) return undefined;
        const reason = config['x-dae']?.layout?.reason;
        const message = readOnlyNote(reason);
        return message
          ? {code: 'source-read-only', message, settings: reason === 'writes_disabled' ? [{key: 'api.config_write', value: 'true'}] : []}
          : undefined;
      }
      // component/nativeapi/handlers.go:117-126,243-248,330-333. Prefer a newer server's positive capability.
      case 'create':
        return config.available && config.create === false ? {code: 'no-switch'} : undefined;
      case 'geodata':
      case 'geodata_settings':
        return resources.geodata.available && resources.geodata.can_update === false ? {code: 'no-switch'} : undefined;
      case 'trace_live':
        return resources.routing_trace.resolve_modes?.includes('live') === false ? {code: 'no-switch'} : undefined;
      case 'runtime_settings':
        return unreported?.includes(subject) ? {code: 'build-lacks'} : undefined;
      default:
        return undefined;
    }
  },
  sourceReadOnlyNote: source => readOnlyNote(source.read_only_reason),
  // cmd/config_editor.go:743-749,776-788: even an api block without a secret belongs to the hidden listener file.
  holdsCredentials: source => scanConfig(source.content).blocks.some(block => block.name === 'api'),
  snippet: settingsSnippet,
  redactedSections: blocks => blocks.filter(block => block.name === 'api').map(block => ({block, name: 'api'})),
  daeText: false,
  groupSource: sources => daeSectionTarget(sources, 'group'),
  routing: {
    readable,
    templates: 'routing-only',
    readOnlyNote: 'config.daeRoutingReadOnly',
    modeSource: sources => daeSectionTarget(sources, 'routing') ?? undefined,
    // config/patch.go:71-95 reserves must_ for mandatory routing.
    acceptsTarget: name => !name.startsWith('must_'),
    writeMode: (text, next) => writeMode(text, next, true)
  },
  // cmd/config_nodes.go:69-102 constructs the dialer; component/outbound/outbound.go:9-32 imports the registrations
  // from the outbound revision pinned in go.mod:136. socks4/4a are commented out and naive+quic refuses construction.
  nodeLinkSchemes: [
    'http',
    'https',
    'socks',
    'socks5',
    'ss',
    'shadowsocks',
    'ssr',
    'vmess',
    'vless',
    'trojan',
    'trojan-go',
    'tuic',
    'juicity',
    'hysteria2',
    'hy2',
    'anytls',
    'naive+https',
    'shadowtls',
    'shadow-tls',
    'simpleobfs',
    'tls',
    'utls',
    'ws',
    'wss'
  ],
  // example.dae:76,87 uses quoted aggregate lists; common/utils.go:133 uses time.ParseDuration. The form supports neither grammar.
  globalSettings: null,
  restartOnly: [],
  restartCommand: 'systemctl restart dae.service',
  flowDemandGraceSeconds: null,
  uncheckedHooks: []
};
