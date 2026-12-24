import type {
  ConfigExport,
  ConfigRevision,
  ConfigRevisionDetail,
  ConfigRevisionList,
  ConfigSection,
  Version,
  Capabilities,
  Runtime,
  RuntimeOutbounds,
  TrafficHistory,
  TrafficHistoryQuery,
  MemoryHistory,
  MemoryHistoryQuery,
  HonkDnsStats,
  HonkDnsUpstreams,
  HonkNodeLinkPreview,
  HonkUsage,
  HonkUsageQuery,
  Datapath,
  DatapathDetail,
  RuntimeMemory,
  NodeList,
  NodeQuery,
  Group,
  GroupConfigDocument,
  GroupCreate,
  GroupSummary,
  GroupSelectionRequest,
  GroupOverrideCleared,
  GroupSelectionResult,
  JsonPatch,
  ProbeRequest,
  ConnectionList,
  ConnectionQuery,
  BulkCloseQuery,
  BulkCloseResult,
  FlowList,
  FlowDetail,
  FlowQuery,
  DnsCacheList,
  DnsLogList,
  DnsLogQuery,
  DnsCacheQuery,
  DnsQueryResponse,
  DnsRecordType,
  DeleteCount,
  DeleteMatchingCount,
  OperationAccepted,
  OperationState,
  EventOptions,
  RuntimeSettings,
  RuntimeSettingsPatch,
  ProviderList,
  ProviderQuery,
  Provider,
  Node,
  NodeDetail,
  ProviderCreate,
  NodeCreate,
  GeoData,
  RuleList,
  DnsRuleList,
  LogOptions,
  EffectiveConfig,
  ConfigValidationRequest,
  ConfigValidationResult
} from './model';
import type {HonkExitIpRequest, HonkExitIpResult, HonkRuntimeMode, HonkRuntimeModeWrite, RoutingTraceRequest, RoutingTraceResponse} from './model';
import type {components} from './types';
import type {EngineConfig} from './engines';

export interface Api {
  // The engine's configuration extension, through the routes `config` names.
  exportConfig(config: EngineConfig, signal?: AbortSignal): Promise<ConfigExport>;
  importConfig(config: EngineConfig, replace: boolean, signal?: AbortSignal): Promise<OperationAccepted>;
  configRevisions(config: EngineConfig, signal?: AbortSignal): Promise<ConfigRevisionList>;
  configRevision(config: EngineConfig, revision: number, signal?: AbortSignal): Promise<ConfigRevisionDetail>;
  renameConfigRevision(config: EngineConfig, revision: number, name: string | null, signal?: AbortSignal): Promise<ConfigRevision>;
  // Refused with 412 when `head` is given and is no longer the active revision; a honk that predates the check ignores it.
  activateConfigRevision(config: EngineConfig, revision: number, signal?: AbortSignal, head?: number | null): Promise<OperationAccepted>;
  discovery(signal?: AbortSignal): Promise<components['schemas']['Discovery']>;
  version(signal?: AbortSignal): Promise<Version>;
  capabilities(signal?: AbortSignal): Promise<Capabilities>;
  runtime(signal?: AbortSignal): Promise<Runtime>;
  runtimeOutbounds(signal?: AbortSignal): Promise<RuntimeOutbounds>;
  runtimeMode(signal?: AbortSignal): Promise<HonkRuntimeMode>;
  setRuntimeMode(body: HonkRuntimeModeWrite, signal?: AbortSignal): Promise<HonkRuntimeMode>;
  trafficHistory(query?: TrafficHistoryQuery, signal?: AbortSignal): Promise<TrafficHistory>;
  memoryHistory(query?: MemoryHistoryQuery, signal?: AbortSignal): Promise<MemoryHistory>;
  usage(query: HonkUsageQuery, signal?: AbortSignal): Promise<HonkUsage>;
  /** embed-v2: the public address a node's or a group's TCP traffic leaves by; temporary until the contract carries it. */
  exitIp(request: HonkExitIpRequest, signal?: AbortSignal): Promise<HonkExitIpResult>;
  /** embed-v2: which lines of pasted share links would import and which are skipped, without importing or connecting. */
  previewNodeLinks(text: string, signal?: AbortSignal): Promise<HonkNodeLinkPreview>;
  nodeShareLink(id: string, signal?: AbortSignal): Promise<{link: string}>;
  /** embed-v2: the DNS event counters since the API instance started. */
  dnsStats(signal?: AbortSignal): Promise<HonkDnsStats>;
  /** embed-v2: the DNS upstreams in effect, in name order. */
  dnsUpstreams(signal?: AbortSignal): Promise<HonkDnsUpstreams>;
  datapath(detail?: DatapathDetail, signal?: AbortSignal): Promise<Datapath>;
  runtimeMemory(signal?: AbortSignal): Promise<RuntimeMemory>;
  nodes(query?: NodeQuery, signal?: AbortSignal): Promise<NodeList>;
  node(id: string, signal?: AbortSignal): Promise<NodeDetail>;
  groups(signal?: AbortSignal): Promise<GroupSummary[]>;
  group(id: string, signal?: AbortSignal): Promise<Group>;
  selectGroup(groupId: string, selection: GroupSelectionRequest, signal?: AbortSignal): Promise<GroupSelectionResult>;
  clearGroupOverride(groupId: string, network: GroupSelectionRequest['network'], signal?: AbortSignal): Promise<GroupOverrideCleared>;
  patchGroup(groupId: string, ops: JsonPatch, ifMatch: string, signal?: AbortSignal): Promise<GroupConfigDocument | OperationAccepted>;
  /** Creates a group in the main source from direct member ids; answers once it is active. */
  createGroup(request: GroupCreate, signal?: AbortSignal): Promise<Group>;
  startProbe(request: ProbeRequest, signal?: AbortSignal): Promise<OperationAccepted>;
  connections(query?: ConnectionQuery, signal?: AbortSignal): Promise<ConnectionList>;
  flows(query?: FlowQuery, signal?: AbortSignal): Promise<FlowList>;
  flow(id: string, signal?: AbortSignal): Promise<FlowDetail>;
  dnsCache(query?: DnsCacheQuery, signal?: AbortSignal): Promise<DnsCacheList>;
  dnsLog(query?: DnsLogQuery, signal?: AbortSignal): Promise<DnsLogList>;
  dnsQuery(
    domain: string,
    types: DnsRecordType[],
    signal?: AbortSignal,
    cacheMode?: DnsQueryResponse['cache_mode'],
    // A name from the configuration's dns.upstream; without one dns.routing picks the upstream.
    upstream?: string
  ): Promise<DnsQueryResponse>;
  closeConnection(connectionId: string, signal?: AbortSignal): Promise<void>;
  /** Closes every closable connection the filters select; unfiltered needs all=true. */
  closeConnections(query: BulkCloseQuery, signal?: AbortSignal): Promise<BulkCloseResult>;
  runtimeSettings(signal?: AbortSignal): Promise<RuntimeSettings>;
  providers(query?: ProviderQuery, signal?: AbortSignal): Promise<ProviderList>;
  refreshProvider(providerId: string, signal?: AbortSignal): Promise<OperationAccepted>;
  createProvider(request: ProviderCreate, signal?: AbortSignal): Promise<Provider | OperationAccepted>;
  deleteProvider(providerId: string, signal?: AbortSignal): Promise<DeleteCount | OperationAccepted>;
  createNode(request: NodeCreate, signal?: AbortSignal): Promise<Node | OperationAccepted>;
  deleteNode(nodeId: string, signal?: AbortSignal): Promise<DeleteCount | OperationAccepted>;
  deleteGroup(groupId: string, signal?: AbortSignal): Promise<DeleteCount | OperationAccepted>;
  geodata(signal?: AbortSignal): Promise<GeoData>;
  /** The running generation's rule dictionary; ids match routing trace and flow evidence. */
  rules(signal?: AbortSignal): Promise<RuleList>;
  /** The running generation's DNS request and response rules, each list ending with its fallback. */
  dnsRules(signal?: AbortSignal): Promise<DnsRuleList>;
  updateGeodata(signal?: AbortSignal): Promise<OperationAccepted>;
  config(signal?: AbortSignal): Promise<EffectiveConfig>;
  validateConfig(request: ConfigValidationRequest, signal?: AbortSignal): Promise<ConfigValidationResult>;
  replaceConfigSource(sourceId: string, content: string, ifMatch: string, signal?: AbortSignal): Promise<OperationAccepted>;
  /** Replaces one top-level section of a source, also where a listener secret keeps the source itself read-only. */
  replaceConfigSection(sourceId: string, section: ConfigSection, content: string, ifMatch: string, signal?: AbortSignal): Promise<OperationAccepted>;
  /** A new source file at a path relative to the main source's directory that an include pattern matches. */
  createConfigSource(path: string, content: string, signal?: AbortSignal): Promise<OperationAccepted>;
  patchRuntimeSettings(patch: RuntimeSettingsPatch, signal?: AbortSignal): Promise<RuntimeSettings>;
  deleteDnsEntry(entryId: string, signal?: AbortSignal): Promise<DeleteCount>;
  deleteDnsCacheByName(query: {name: string; type?: DnsRecordType[]}, signal?: AbortSignal): Promise<DeleteMatchingCount>;
  flushDnsCache(signal?: AbortSignal): Promise<DeleteMatchingCount>;
  routingTrace(request: RoutingTraceRequest, signal?: AbortSignal): Promise<RoutingTraceResponse>;
  startReload(signal?: AbortSignal): Promise<OperationAccepted>;
  startSuspend(signal?: AbortSignal): Promise<OperationAccepted>;
  startResume(signal?: AbortSignal): Promise<OperationAccepted>;
  pollOperation(accepted: OperationAccepted, signal?: AbortSignal): Promise<OperationState>;
  /** Resolves when the stream ends or the signal aborts; reconnects on its own until then. */
  subscribeEvents(options: EventOptions): Promise<void>;
  subscribeLogs(options: LogOptions): Promise<void>;
}
