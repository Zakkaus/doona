import type {ApiEvent, Capabilities, EventKind} from '../../api/model';
import {eventKey} from '../../api/eventKey';
import {enumLabel} from '../../i18n/enum';
import {eventKindLabels, eventSummary} from '../../api/selectors';
import {localTime} from '../../i18n/format';
import type {Key, Translator as LabelFn} from '../../i18n';
import type {Help} from '../../ui/ui';
import {href} from '../../shell/route';
import {recordingSettingsHref} from '../shared/link';

type EventLink = {id: string; label: string; href: string};
type EventRow = {
  id: string;
  timestamp: string;
  iso: string;
  kind: ApiEvent['event'];
  kindText: string;
  summary: string;
  help?: Help;
  links: EventLink[];
  event: ApiEvent;
};
// The gaps that lose flow records under load are explained: whether anything needs doing depends on the reason.
const gapHelp: Record<string, [Key, Key]> = {
  buffer_overflow: ['event.gap.overflow', 'event.gapHelp.overflow'],
  evicted: ['event.gap.evicted', 'event.gapHelp.evicted']
};
export function eventHelp(event: ApiEvent, t: LabelFn): Help | undefined {
  const keys = event.event === 'flow.gap' && Object.hasOwn(gapHelp, event.data.reason) ? gapHelp[event.data.reason] : undefined;
  return keys && {title: t(keys[0]), text: t(keys[1])};
}
// Where an event's subject is shown: the flow record it names, the configuration a new generation was loaded from,
// and, for a gap in the flow records, the settings that decide what is recorded and kept. The settings and configuration
// links appear only once capabilities say the backend offers those pages.
type Resources = Capabilities['resources'] | undefined;
export function eventLinks(event: ApiEvent, t: LabelFn, resources: Resources): EventLink[] {
  const flow = (id: string | null): EventLink[] => (id ? [{id: 'flow', label: t('event.viewFlow'), href: href('flows', {tab: 'records', id})}] : []);
  switch (event.event) {
    case 'flow.updated':
      return flow(event.data.resource_id);
    case 'flow.gap':
      return [
        ...flow(event.data.resource_id),
        ...(resources?.runtime_settings.available ? [{id: 'recording', label: t('ui.recordingSettings'), href: recordingSettingsHref}] : [])
      ];
    case 'generation.changed':
      return resources?.config.available ? [{id: 'config', label: t('event.viewConfig'), href: href('config')}] : [];
    default:
      return [];
  }
}
// An event never changes once received, so its row is built once per translator (a palette can reword it) and set of resources, and the table sees the same object.
const rows = new WeakMap<ApiEvent, {t: LabelFn; locale: string; resources: Resources; row: EventRow}>();
function eventRow(event: ApiEvent, locale: string, t: LabelFn, lost: boolean, resources: Resources): EventRow {
  const hit = rows.get(event);
  if (hit && hit.t === t && hit.locale === locale && hit.resources === resources) return hit.row;
  const summary = lost ? {key: 'event.lostHistory' as const} : eventSummary(event, t);
  const row = {
    id: eventKey(event),
    timestamp: localTime(event.data.observed_at, locale),
    iso: event.data.observed_at,
    kind: event.event,
    kindText: enumLabel(eventKindLabels, event.event, t),
    summary: t(summary.key, summary.params),
    help: eventHelp(event, t),
    links: eventLinks(event, t, resources),
    event
  };
  rows.set(event, {t, locale, resources, row});
  return row;
}

export function eventsView(
  events: ApiEvent[],
  selected: string,
  connected: boolean,
  available: boolean | null,
  limit: number,
  locale: string,
  t: LabelFn,
  advertised: EventKind[],
  failed = false,
  lost: (event: ApiEvent) => boolean = () => false,
  resources?: Resources,
  // Whether the buffer takes runtime heartbeats; when it does not, their count would read as a false zero.
  withRuntime = true
) {
  const kind = selected === 'without-runtime' || advertised.includes(selected as EventKind) ? selected : 'all';
  const shown = events
    .filter(event => kind === 'all' || (kind === 'without-runtime' ? event.event !== 'runtime.updated' : event.event === kind))
    .slice(0, limit);
  // What the buffer holds now, per kind, shown in the filter's options.
  const counts = new Map<string, number>();
  for (const event of events) counts.set(event.event, (counts.get(event.event) ?? 0) + 1);
  const counted = (label: string, n: number) => t('event.kindCount', {label, n});
  const heartbeats = counts.get('runtime.updated') ?? 0;
  return {
    kind,
    rows: shown.map(event => eventRow(event, locale, t, lost(event), resources)),
    kinds: [
      {id: 'without-runtime', label: counted(t('event.withoutRuntime'), events.length - heartbeats)},
      {id: 'all', label: withRuntime ? counted(t('event.allKinds'), events.length) : t('event.allKinds')},
      ...advertised.map(id => {
        const label = enumLabel(eventKindLabels, id, t);
        return {id, label: id !== 'runtime.updated' || withRuntime ? counted(label, counts.get(id) ?? 0) : label};
      })
    ],
    // Before capabilities answer nothing has failed yet; a warning only fits a stream that was expected. A failed
    // stream waits for a retry, so it is not reconnecting.
    status:
      failed && available !== false
        ? {tone: 'err' as const, text: t('event.disconnected')}
        : {
            tone: connected ? ('ok' as const) : available === null ? ('muted' as const) : ('warn' as const),
            text: t(available === false ? 'event.unavailable' : connected ? 'event.connected' : available === null ? 'ui.loading' : 'event.reconnecting')
          },
    limitText: t('event.limit', {n: limit}),
    shown
  };
}

export function eventsExport(events: ApiEvent[]) {
  return JSON.stringify(events, null, 2) + '\n';
}
// One event as the export writes it, without the array around it.
export const eventText = (event: ApiEvent) => JSON.stringify(event, null, 2);
