import type {components, operations} from './types';

type Schema = components['schemas'];
export type Version = Schema['Version'];
// `unreported` lists the resources the backend left out, which the client fills in as unavailable; a resource the
// backend reports as unavailable is off for a reason of its own, while an unreported one it does not know at all.
// The contract makes every resource but runtime optional; normalizeCapabilities fills the absent ones, so the rest of
// the app reads each key as present.
export type ReportedCapabilities = Schema['Capabilities'];
// What the client receives: the contract's other members, and resources read only as a keyed record. The generated
// `resources` is an intersection with the x-<engine> index signature, which the response type does not keep.
export type CapabilitiesResponse = Omit<ReportedCapabilities, 'resources'> & {resources: Record<string, unknown>};
// Engine extensions are retained separately from the declared resource keys.
type Resources = {
  [K in keyof ReportedCapabilities['resources'] as string extends K ? never : K extends `x-${string}` ? never : K]-?: NonNullable<
    ReportedCapabilities['resources'][K]
  >;
};
export type Capabilities = Omit<ReportedCapabilities, 'resources'> & {
  resources: Resources;
  extensions?: Record<string, unknown>;
  unreported?: ReadonlyArray<keyof Resources>;
};
export type Runtime = Schema['Runtime'];
// honk's published outbound mode and pinned Global target, and the write that changes both.
export type HonkRuntimeMode = components['responses']['HonkRuntimeMode']['content']['application/json'];
export type HonkRuntimeModeWrite = operations['setHonkRuntimeMode']['requestBody']['content']['application/json'];
// honk's own resources, which normalizeCapabilities keeps among the extensions under `x-honk`.
export type HonkResources = NonNullable<ReportedCapabilities['resources']['x-honk']>;
export type RuntimeOutbounds = Schema['RuntimeOutbounds'];
export type TrafficHistory = Schema['TrafficHistory'];
export type TrafficHistoryQuery = operations['getTrafficHistory']['parameters']['query'];
export type MemoryHistory = Schema['MemoryHistory'];
// honk's traffic by UTC hour, summed by local hour or day.
// `connections`, the ones opened in the bucket, is not in the contract yet.
export type HonkUsage = Omit<Schema['HonkUsage'], 'buckets'> & {buckets: Array<Schema['HonkUsage']['buckets'][number] & {connections?: string}>};
export type HonkExitIpRequest = operations['queryHonkExitIp']['requestBody']['content']['application/json'];
export type HonkExitIpRow = Schema['HonkExitIpRow'];
export type HonkExitIpResult = Schema['HonkExitIpResult'];
// honk's pasted-link preview, its DNS counters and its effective DNS upstreams (embed-v2).
export type HonkNodeLinkPreview = Schema['HonkNodeLinkPreview'];
export type HonkDnsStats = Schema['HonkDnsStats'];
export type HonkDnsUpstreams = Schema['HonkDnsUpstreams'];
export type HonkUsageQuery = NonNullable<operations['getHonkTrafficUsage']['parameters']['query']>;
export type MemoryHistoryQuery = operations['getMemoryHistory']['parameters']['query'];
export type Datapath = Schema['Datapath'];
// The part of honk's XDP diagnostics (`x-honk.xdp` of the datapath) that is shown. The contract leaves the object open,
// and counters are decimal strings.
export type HonkXdp = {
  state?: string;
  queue_count?: number;
  direct_attach_fallback_failed?: string;
  dns_projection_state?: string;
};
export type DatapathDetail = components['parameters']['Detail'];
export type RuntimeMemory = Schema['RuntimeMemory'];
export type Node = Schema['Node'];
// GET /nodes/{node_id}: the node with its health rows' recent latency samples.
export type NodeDetail = Schema['NodeDetail'];
export type NodeList = Schema['NodeList'];
export type HealthObservation = Schema['HealthObservation'];
// GroupConfig's x-<engine> members generate an index signature that every declared option fails; retain the declared options.
type GroupConfig = {[K in keyof Schema['GroupConfig'] as string extends K ? never : K]: Schema['GroupConfig'][K]};
export type Group = Omit<Schema['Group'], 'config'> & {config: GroupConfig};
export type GroupConfigDocument = Omit<Schema['GroupConfigDocument'], 'config'> & {config: GroupConfig};
export type GroupSummary = Schema['GroupSummary'];
export type GroupSelectionRequest = Schema['GroupSelectionRequest'];
export type GroupSelectionResult = Schema['GroupSelectionResult'];
export type GroupOverrideCleared = Schema['GroupOverrideCleared'];
export type JsonPatch = Schema['JsonPatch'];
export type GroupCreate = Schema['HonkGroupCreate'];
export type ProbeRequest = Omit<Schema['ProbeRequest'], 'members'> & {members?: Schema['ProbeRequest']['members']};
export type ProbeResult = Schema['ProbeResult'];
export type Connection = Schema['Connection'];
export type ConnectionList = Schema['ConnectionList'];
export type FlowSummary = Schema['FlowSummary'];
export type FlowDetail = Schema['FlowDetail'];
export type FlowList = Schema['FlowList'];
export type FlowStep = Schema['FlowStep'];
export type DnsCacheList = Schema['DnsCacheList'];
export type DnsQueryResponse = Schema['DnsQueryResponse'];
export type DnsRecordType = Schema['DnsRecordType'];
export type DeleteCount = Schema['DeleteCount'];
// The generator flattens RoutingTraceInput.anyOf; retain its required common fields.
export type RoutingTraceInput = Extract<Schema['RoutingTraceInput'], {network: unknown}> & ({domain: string} | {dst_ip: string});
export type RoutingTraceRequest = Omit<Schema['RoutingTraceRequest'], 'input'> & {input: RoutingTraceInput};
export type RoutingTraceResponse = Schema['RoutingTraceResponse'];
export type DeleteMatchingCount = Schema['DeleteMatchingCount'];
type ErrorDetails = Record<string, unknown> & {reason?: string};
export type ErrorResponse = Omit<Schema['ErrorResponse'], 'error'> & {
  error: Omit<Schema['ErrorResponse']['error'], 'details'> & {details?: ErrorDetails | null};
};
export type OperationAccepted = Schema['OperationAccepted'] & {retryAfter: number};
// The generator narrows the open OperationCommon.result object to Record<string, never>.
type SucceededOperation<K extends Schema['OperationKind'], R> = Omit<Schema['OperationCommon'], 'kind' | 'status' | 'result' | 'error'> & {
  kind: K;
  status: 'succeeded';
  result: R;
  error: null;
};
export type Operation =
  | Schema['QueuedOperation']
  | Schema['RunningOperation']
  | Schema['FailedOperation']
  | SucceededOperation<'reload', Schema['ReloadResult']>
  | SucceededOperation<'probe', Schema['ProbeResult']>
  | SucceededOperation<'group_update', Schema['GroupUpdateResult']>
  | SucceededOperation<'provider_refresh', Schema['Provider']>
  | SucceededOperation<'geodata_update', Schema['GeoData']>
  | SucceededOperation<'suspend', NonNullable<Schema['SuspendSucceededOperation']['result']>>
  | SucceededOperation<'resume', NonNullable<Schema['ResumeSucceededOperation']['result']>>
  | SucceededOperation<'node_create', Schema['Node']>
  | SucceededOperation<'node_delete', Schema['DeleteCount']>
  | SucceededOperation<'group_delete', Schema['DeleteCount']>
  | SucceededOperation<'provider_create', Schema['Provider']>
  | SucceededOperation<'provider_delete', Schema['DeleteCount']>;
export type OperationState = Operation & {retryAfter?: number};
// The statuses an operation ends in; it never changes after reaching one.
export const operationDone = (status: Operation['status']) => status === 'succeeded' || status === 'failed';
export type NodeQuery = operations['listNodes']['parameters']['query'];
export type ConnectionQuery = operations['listConnections']['parameters']['query'];
export type BulkCloseQuery = operations['closeConnections']['parameters']['query'];
export type BulkCloseResult = Schema['BulkCloseResult'];
export type FlowQuery = operations['listFlows']['parameters']['query'];
export type DnsCacheQuery = operations['listDnsCache']['parameters']['query'];
export type DnsLogList = Schema['DnsLogList'];
export type DnsLogRecord = Schema['DnsLogRecord'];
export type DnsLogQuery = operations['listDnsLog']['parameters']['query'];
export type RuntimeSettings = Schema['RuntimeSettings'];
export type Provider = Schema['Provider'];
export type ProviderList = Schema['ProviderList'];
export type ProviderQuery = operations['listProviders']['parameters']['query'];
export type ProviderCreate = Schema['ProviderCreate'];
// The contract takes a share link or a hop list; the add dialog creates from a link only.
export type NodeCreate = Omit<Schema['NodeCreate'], 'link' | 'hops'> & {link: string};
export type GeoData = Schema['GeoData'];
export type GeoAssetKind = Schema['GeoAssetKind'];
export type GeoDataSettings = Schema['GeoDataSettings'];
export type GeoDataSettingsPatch = Schema['GeoDataSettingsPatch'];
export type GeoDataDownload = Schema['GeoDataDownload'];
export type RuleList = Schema['RuleList'];
export type DnsRuleList = Schema['DnsRuleList'];
export type DnsRoutingRule = Schema['DnsRoutingRule'];
export type RuleSource = NonNullable<Schema['RuleSource']>;
export type RoutingRule = Schema['RoutingRule'];
export type RoutingEvaluation = Schema['RoutingEvaluation'];
export type EffectiveConfig = Schema['EffectiveConfig'];
export type ConfigExport = {content: string; filename: string; contentType: string};
export type ConfigRevision = {
  revision: number;
  parent: number | null;
  created_at: string;
  principal: string;
  origin: string;
  content_sha256: string;
  bytes: number;
  sources: {path: string; sha256: string}[];
  // Null until it is named. An engine that neither names revisions nor serves their files leaves it out.
  name?: string | null;
  // The revision an activation restored. Null once that one is pruned; older rows and ordinary writes have none.
  restored_from?: number | null;
};
// `parent` of a file is the index of the file that includes it, null for the main file.
export type ConfigRevisionDetail = ConfigRevision & {files: {path: string; parent: number | null; sha256: string; content: string}[]};
export type ConfigRevisionList = {active: number | null; max_revisions: number; revisions: ConfigRevision[]};
// `sectionsOnly` is doona's own mark, set by `sectionSources`: the backend takes such a source one section at a time.
export type ConfigSource = Schema['ConfigSource'] & {sectionsOnly?: true};
export type ConfigSection = operations['replaceHonkConfigSection']['parameters']['path']['section'];
// The demo's own validation sends the values its words name as params; honk sends none.
export type ConfigDiagnostic = Schema['ConfigDiagnostic'] & {params?: Record<string, string>};
export type ConfigValidationRequest = Schema['ConfigValidationRequest'];
export type ConfigValidationResult = Omit<Schema['ConfigValidationResult'], 'diagnostics'> & {diagnostics: ConfigDiagnostic[]};
export type RuntimeSettingsPatch = Schema['RuntimeSettingsPatch'];
export type RuntimeSettingField = Schema['RuntimeSettingField'];
export type RecorderState = Schema['RecorderState'];
export type EventKind = Schema['EventKind'];
type EventData = {
  'stream.ready': Schema['StreamReadyEvent'];
  'runtime.updated': Schema['RuntimeUpdatedEvent'];
  'flow.updated': Schema['FlowUpdatedEvent'];
  'flow.gap': Schema['FlowGapEvent'];
  'operation.updated': Schema['OperationUpdatedEvent'];
  'generation.changed': Schema['GenerationChangedEvent'];
};
export type ApiEvent = {[K in EventKind]: {id: string; event: K; data: EventData[K]}}[EventKind];
export type LogRecord = Schema['LogRecord'];
export type LogLevel = Schema['LogLevel'];
export type LogOptions = {
  level?: LogLevel;
  target?: string;
  lastEventId?: string;
  signal?: AbortSignal;
  onRecord: (record: LogRecord & {id: string}) => void;
  onConnectionChange?: (connected: boolean) => void;
  /** The backend no longer held the resume cursor; what it sent meanwhile is lost and the stream restarts at the head. */
  onCursorExpired?: () => void;
};
export type EventOptions = {
  kinds?: EventKind[];
  lastEventId?: string;
  /** `resources.events.heartbeat_seconds`; the contract ceiling of 15 applies when absent. */
  heartbeatSeconds?: number;
  signal?: AbortSignal;
  onEvent: (event: ApiEvent) => void;
  onConnectionChange?: (connected: boolean) => void;
  /** The backend no longer held the resume cursor; what it sent meanwhile is lost and the stream restarts at the head. */
  onCursorExpired?: () => void;
};
