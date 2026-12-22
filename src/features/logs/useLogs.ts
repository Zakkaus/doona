import {useCallback, useMemo, useState} from 'react';
import {LOG_FEED_LIMIT, useCapabilities, useLogFeed, useRuntimeSettings, useVersion} from '../../store';
import type {LogLevel} from '../../api/model';
import {useT, useLang, LOCALE} from '../../i18n';
import {downloadFile, exportName, useDebounced} from '../../ui/ui';
import {logEmpty, logLevel, logStatus, logsExport, logView} from './view';
import {useMissing} from '../shared/MissingData';
import {recordingSettingsQuery} from '../shared/link';
import type {PageProps} from '../../shell/routes';

// One array while no levels are advertised, so the heatmap's memo holds between renders.
const noLevels: LogLevel[] = [];

export function useLogs({go}: Pick<PageProps, 'go'>) {
  const t = useT();
  const locale = LOCALE[useLang()];
  const capabilities = useCapabilities();
  const version = useVersion();
  const [requestedLevel, setRequestedLevel] = useState<LogLevel>('info');
  const setLevel = useCallback((value: string) => setRequestedLevel(value as LogLevel), []);
  const [target, setTarget] = useState('');
  const [clearing, setClearing] = useState(false);
  const [paused, setPaused] = useState(false);
  const resource = capabilities.data?.resources.logs;
  // The backend lists `target` among its filters only when it applies one, and refuses a filter it does not list.
  const filtersTarget = resource?.filters?.includes('target') ?? false;
  const targetFilter = useDebounced(filtersTarget ? target.trim() : '');
  const level = logLevel(requestedLevel, resource?.levels);
  const feed = useLogFeed({level, target: targetFilter, paused});
  const runtime = useRuntimeSettings(capabilities.data?.resources.runtime_settings.available ?? false);
  const settings = runtime.data;
  const recorded = settings?.log?.level;
  const view = useMemo(
    () => logView(feed.records, resource?.levels ?? [], version.data?.engine.name, locale, t, feed.gaps, recorded),
    [feed.records, feed.gaps, resource, version.data, locale, t, recorded]
  );
  const loading = !capabilities.error && !feed.error && !feed.connected && !feed.records.length;
  const missing = useMissing('logs', !loading && !feed.error && !feed.records.length && requestedLevel === 'info' && !target);
  return {
    ...view,
    missing,
    // The recorded level is a read of its own, and its line shows once it arrives.
    recordedPending: runtime.loading && !settings,
    empty: logEmpty(settings?.recording?.logs, !!targetFilter, t),
    status: logStatus(feed.connected, !!feed.error, paused, feed.pending, LOG_FEED_LIMIT, t),
    // The records the list shows, and the levels the backend offers, for the activity heatmap.
    records: feed.records,
    offered: resource?.levels ?? noLevels,
    limit: LOG_FEED_LIMIT,
    replay: settings?.log?.buffered_records,
    level: level ?? '',
    setLevel,
    filtersTarget,
    target,
    setTarget,
    paused,
    setPaused,
    // The shell reports a failed capabilities read above every page; this page reports only its stream.
    error: feed.error,
    loading,
    clear: () => setClearing(true),
    confirmClear: {
      isOpen: clearing,
      onCancel: () => setClearing(false),
      onConfirm: () => {
        feed.clear();
        setClearing(false);
      }
    },
    // The level and recording the list is limited by are set in Settings.
    openRecording: capabilities.data?.resources.runtime_settings.available ? () => go('settings', recordingSettingsQuery) : null,
    retry: feed.retry,
    export: () => downloadFile(exportName(view.exportBase, 'txt'), logsExport(feed.records, feed.gaps, t), 'text/plain;charset=utf-8')
  };
}
