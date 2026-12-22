import {ApiError, LocalError, type OperationRef} from './error';
import {pinnedProfile} from './profiles';

// The last API failures and unknown operation outcomes, kept in memory only so a person can copy them into a bug report
// without opening the browser console. Request bodies and configuration text are never stored.
export type Diagnostic = {
  time: string;
  request: {method: string; path: string} | null;
  headers: Record<string, string> | null;
  attempts: number;
  status: number | null;
  code: string | null;
  message: string;
  details: unknown;
  requestId: string | null;
  operation: OperationRef | null;
};

export const DIAGNOSTICS_LIMIT = 20;
let ring: Diagnostic[] = [];
const listeners = new Set<() => void>();

export const diagnostics = {
  snapshot: () => ring,
  subscribe(listener: () => void) {
    listeners.add(listener);
    return () => void listeners.delete(listener);
  },
  clear() {
    ring = [];
    listeners.forEach(listener => listener());
  }
};

const SECRET_KEY = /secret|token|password|passwd|authorization|credential|cookie|api[_-]?key|private/i;
// Keys that carry what the person wrote or the backend echoed back, not what went wrong.
const BODY_KEY = /^(content|body|text|source_text|config|candidate)$/i;
const MAX_TEXT = 300;
const MAX_ITEMS = 20;
const MAX_DEPTH = 4;

// A URL's host and port, after any user info, and its path.
const URL_PARTS = /^(?:[^/?#]*@)?((?:\[[^\]]*\]|[^:@/?#]+)(?::\d+)?)(?![^/?#])([^?#]*)/;
// A URL cut to its scheme and host; a request to the backend's own API keeps its path. Outside http(s), user info or a
// host that is no address marks a share link, whose payload goes as a whole.
function scrubUrl(scheme: string, rest: string, api: string | undefined): string {
  const [, host, path] = URL_PARTS.exec(rest) ?? [];
  const web = /^https?:/i.test(scheme);
  if (!host || (!web && (rest.includes('@') || !/[.:]/.test(host)))) return scheme + '[redacted]';
  return scheme + host + (web && api && `${scheme}${host}${path}/`.startsWith(`${api}/api/`) ? path : '');
}

// A string without a bearer token and with its URLs cut to what a bug report needs, cut to a readable length.
export function scrubText(text: string, api = pinnedProfile()?.api): string {
  const clean = text
    .replace(/(\bbearer\s+)[\w.~+/=-]+/gi, '$1[redacted]')
    .replace(/\b([a-z][a-z0-9+.-]*:\/\/)([^\s"<>]*[^\s"<>.,:;)'])/gi, (_, scheme: string, rest: string) => scrubUrl(scheme, rest, api));
  return clean.length > MAX_TEXT ? clean.slice(0, MAX_TEXT) + '…' : clean;
}

// A value as the API returned it, with secrets and bodies replaced and the size bounded.
export function redact(value: unknown, depth = 0): unknown {
  if (typeof value === 'string') return scrubText(value);
  if (value === null || typeof value !== 'object') return value;
  if (depth >= MAX_DEPTH) return '[omitted]';
  if (Array.isArray(value)) return value.slice(0, MAX_ITEMS).map(item => redact(item, depth + 1));
  return Object.fromEntries(
    Object.entries(value)
      .slice(0, MAX_ITEMS)
      .map(([key, item]) => [key, SECRET_KEY.test(key) ? '[redacted]' : BODY_KEY.test(key) ? '[omitted]' : redact(item, depth + 1)])
  );
}

export function diagnosticOf(error: unknown, now = new Date()): Diagnostic {
  const cause = error instanceof Error && error.cause instanceof Error ? error.cause : null;
  const source = error instanceof ApiError || error instanceof LocalError ? error : cause instanceof ApiError || cause instanceof LocalError ? cause : error;
  const base = {time: now.toISOString(), request: null, headers: null, attempts: 1, status: null, code: null, details: null, requestId: null, operation: null};
  if (source instanceof ApiError)
    return {
      ...base,
      request: source.request,
      headers: source.headers,
      attempts: source.attempts,
      status: source.status,
      code: source.code || null,
      message: scrubText(source.message),
      details: redact(source.details),
      requestId: source.requestId
    };
  if (source instanceof LocalError)
    return {...base, code: source.code, message: scrubText(source.detail ?? source.key), details: redact(source.details), operation: source.operation};
  return {...base, message: scrubText(source instanceof Error ? source.message : String(source))};
}

// Records a failure and returns its entry, the newest last; the oldest beyond the limit goes.
export function recordDiagnostic(error: unknown): Diagnostic {
  const entry = diagnosticOf(error);
  ring = [...ring, entry].slice(-DIAGNOSTICS_LIMIT);
  listeners.forEach(listener => listener());
  return entry;
}

// This session's last notifications, every kind, kept in memory beside the failures and under the same limit, so the
// backend popover can list what scrolled away. A failure's entry carries its diagnostic, which can be copied from there.
export type NoticeKind = 'positive' | 'negative' | 'neutral' | 'info' | 'warning';
export type Notice = {key: number; about: string; time: string; kind: NoticeKind; text: string; detail?: string; diagnostic?: Diagnostic};
let notices: Notice[] = [];
let noticeKey = 0;
const noticeListeners = new Set<() => void>();

export const noticeLog = {
  snapshot: () => notices,
  subscribe(listener: () => void) {
    noticeListeners.add(listener);
    return () => void noticeListeners.delete(listener);
  },
  clear() {
    notices = [];
    noticeListeners.forEach(listener => listener());
  }
};

// Records a notification, the newest last; one about the same thing as an earlier one replaces it, as its toast does.
export function recordNotice(notice: Omit<Notice, 'key' | 'time'>, now = new Date()): Notice {
  const entry = {...notice, key: ++noticeKey, time: now.toISOString()};
  notices = [...notices.filter(earlier => earlier.about !== notice.about), entry].slice(-DIAGNOSTICS_LIMIT);
  noticeListeners.forEach(listener => listener());
  return entry;
}

type DiagnosticsHeader = {doona: string; engine?: string; route: string};

// Plain text for a bug report: the versions and the page first, then one block per entry.
export function formatDiagnostics(entries: Diagnostic[], {doona, engine, route}: DiagnosticsHeader): string {
  const head = [`doona ${doona}`, engine && `engine ${engine}`, `page ${route}`].filter(Boolean).join('\n');
  const blocks = entries.map(({time, request, headers, attempts, status, code, message, details, requestId, operation}) =>
    [
      `[${time}]${request ? ` ${request.method} ${request.path}` : ''}`,
      status !== null && `status: ${status}`,
      code && `code: ${code}`,
      `message: ${message}`,
      attempts > 1 && `attempts: ${attempts}`,
      headers &&
        Object.keys(headers).length > 0 &&
        `headers: ${Object.entries(headers)
          .map(([name, value]) => `${name}: ${value}`)
          .join(', ')}`,
      requestId && `request_id: ${requestId}`,
      operation && `operation: ${operation.id} ${operation.kind} ${operation.status}`,
      details !== null && `details: ${JSON.stringify(details)}`
    ]
      .filter(Boolean)
      .join('\n')
  );
  return [head, ...blocks].join('\n\n');
}
