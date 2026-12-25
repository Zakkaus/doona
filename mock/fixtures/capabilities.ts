import type {Capabilities, HonkResources} from '../../src/api/model';
import {observedAt} from './clock';
import {eventKinds, logLevels} from '../../src/api/selectors';
const compatibility = {compatibility: true, max_compatibility_items: 128} as const;
const extensions = {
  'x-honk': {
    config_export: {available: true},
    config_import: {available: true, replace_required: true},
    config_revisions: {available: true, can_activate: true, max_revisions: 50},
    config_section_edit: {available: true},
    node_share_link: {available: true},
    // The mock serves none of these yet; the contract requires each to be reported.
    config_revision: {available: false},
    provider_edit: {available: false},
    runtime_mode: {available: false, writable: false},
    runtime_usage: {available: true, retention_days: 90},
    // embed-v2 (honk feat/embed-v2).
    node_link_preview: {available: true, max_bytes: 65536, max_lines: 1024},
    dns_stats: {available: true},
    dns_upstreams: {available: true},
    exit_ip: {
      available: true,
      targets: ['node', 'group'],
      ip_versions: ['auto', 'ipv4', 'ipv6', 'both'],
      limits: {max_active: 4, timeout_ms: 8000, max_response_bytes: 4096, per_principal_requests_per_minute: 30, global_requests_per_minute: 30}
    }
  } satisfies HonkResources
};
export const capabilities: Capabilities = {
  extensions,
  observed_at: observedAt,
  profiles: ['base', 'full_transparency'],
  limits: {max_request_target_bytes: 4096, max_header_bytes: 16384, max_json_body_bytes: 65536},
  resources: {
    ...extensions,
    runtime: {available: true},
    runtime_memory: {
      available: true,
      metrics: [
        'process.rss_bytes',
        'cgroup.current_bytes',
        'cgroup.limit_bytes',
        'cgroup.events.high',
        'cgroup.events.oom',
        'cgroup.events.oom_kill',
        'kernel.ebpf_bytes'
      ]
    },
    datapath: {available: true, kinds: ['ebpf'], details: ['attachments', 'maps']},
    runtime_outbounds: {available: true},
    traffic_history: {available: true, max_window_seconds: 604800, max_points: 360},
    memory_history: {available: true, max_window_seconds: 604800, max_points: 720},
    nodes: {available: true, can_manage: true},
    providers: {
      available: true,
      can_refresh: true,
      can_manage: true,
      create_options: {update_interval: 86400, user_agent: 'honk/0.1.0', cache: true},
      max_page_size: 1000
    },
    geodata: {
      available: true,
      can_update: true,
      assets: ['geosite', 'geoip'],
      configurable_sources: true,
      checksum: 'sha256sum',
      max_urls: 4,
      interval_hours: {min: 1, max: 168, default: 24},
      lifecycle: {file_values: 'start', overrides_persist: true}
    },
    rules: {available: true, max_rules: 4096},
    // create is true because the demo's main source includes config.d/*.dae.
    config: {
      available: true,
      writable: true,
      create: true,
      max_bytes: 1048576,
      max_sources: 32,
      'x-honk': {section_edit: ['routing', 'dns'], ...compatibility}
    },
    config_validate: {available: true, modes: ['syntax', 'full'], max_bytes: 1048576, max_sources: 32, 'x-honk': compatibility},
    logs: {
      available: true,
      levels: [...logLevels],
      filters: ['level', 'target'],
      retention_seconds: 86400,
      min_buffered_records: 64,
      max_buffered_records: 4096
    },
    dns_log: {available: true, min_records: 64, max_records: 2048, max_page_size: 500},
    dns_rules: {available: true, max_rules: 1024},
    runtime_settings: {
      available: true,
      fields: [
        'log.level',
        'log.buffered_records',
        'dns_log.max_records',
        'flows.max_flows',
        'flows.retention_seconds',
        'record_flows',
        'record_logs',
        'record_dns_log',
        'geodata'
      ]
    },
    groups: {available: true, config_patch: true, selection: true, max_patch_operations: 32, can_delete: true, can_create: true},
    probes: {
      available: true,
      targets: ['node', 'nodes', 'group'],
      kinds: ['tcp_connect', 'http', 'dns'],
      transports: ['tcp', 'udp'],
      ip_versions: ['ipv4', 'ipv6'],
      limits: {
        max_members_per_job: 64,
        max_results_per_job: 256,
        max_active_jobs: 4,
        max_queued_jobs: 16,
        max_concurrent_per_target: 1,
        job_timeout_ms: 30000,
        per_principal_requests_per_minute: 60,
        global_requests_per_minute: 120
      }
    },
    connections: {available: true, can_close: true, max_bulk_close: 200},
    flows: {
      available: true,
      recording: 'auto',
      scopes: ['userspace_tcp', 'userspace_udp', 'kernel_direct', 'kernel_block', 'dns_intercept', 'kernel_bypass'],
      min_flows: 64,
      max_flows: 4096,
      max_steps_per_flow: 64,
      retention_seconds: 300,
      snapshot_ttl_seconds: 60,
      max_page_size: 1000
    },
    routing_trace: {
      available: true,
      resolve_modes: ['none', 'live'],
      max_addresses: 16,
      max_rule_steps: 128,
      timeout_ms: 5000,
      per_principal_requests_per_minute: 60,
      global_requests_per_minute: 120
    },
    events: {
      available: true,
      kinds: [...eventKinds],
      retention_seconds: 300,
      max_buffered_events: 1024,
      max_clients: 16,
      heartbeat_seconds: 15
    },
    dns_query: {
      available: true,
      record_types: ['A', 'AAAA', 'HTTPS'],
      limits: {
        max_types_per_request: 8,
        query_timeout_ms: 5000,
        max_response_bytes: 65536,
        per_principal_requests_per_minute: 60,
        global_requests_per_minute: 120
      }
    },
    dns_cache: {available: true, read: true, delete_entry: true, delete_name: true, flush: true, entry_kinds: ['positive', 'negative']},
    operations: {available: true, retention_seconds: 300},
    reload: {available: true},
    suspend: {available: true},
    resume: {available: true}
  }
};
const standardResources = {...capabilities.resources};
delete (standardResources as Record<string, unknown>)['x-honk'];
export const capabilitiesBase: Capabilities = {
  ...capabilities,
  extensions: {},
  profiles: ['base'],
  resources: {
    ...standardResources,
    groups: {...capabilities.resources.groups, config_patch: false, can_delete: false, can_create: false},
    runtime_outbounds: {available: false},
    traffic_history: {available: false},
    memory_history: {available: false},
    logs: {available: false},
    dns_log: {available: false},
    dns_rules: {available: false},
    runtime_settings: {available: false},
    geodata: {available: false},
    rules: {available: false},
    nodes: {available: true, can_manage: false},
    // The subscription service has not started, so the overview shows a service that is not running.
    providers: {available: true, can_refresh: false, can_manage: false, max_page_size: 1000},
    config: {available: false, create: false},
    config_validate: {available: false},
    flows: {...capabilities.resources.flows, available: false},
    routing_trace: {...capabilities.resources.routing_trace, available: false},
    events: {...capabilities.resources.events, available: false}
  }
};

// The M1 profile exposes runtime and userspace-observed connections only, without close support.
export const capabilitiesM1: Capabilities = {
  ...capabilities,
  extensions: {},
  profiles: ['base'],
  resources: {
    ...Object.fromEntries(Object.keys(standardResources).map(key => [key, {available: false}])),
    runtime: {available: true},
    connections: {available: true, can_close: false, max_bulk_close: 1000},
    config: {available: false, create: false}
  } as Capabilities['resources']
};
