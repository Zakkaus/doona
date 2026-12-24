import {useEffect, useEffectEvent, useMemo, useRef, useState} from 'react';
import {offered} from '../../api/capabilities';
import {engineOf} from '../../api/engines';
import type {ConfigSource} from '../../api/model';
import {addDnsServer, dnsServerTarget, editDnsServer, removeDnsServer} from '../../dae/dnsServers';
import {useT} from '../../i18n';
import {useDraftGuard} from '../../shell/draft';
import type {PageProps} from '../../shell/routes';
import {useCapabilities, useSectionConfig, useConfigEditor, useVersion} from '../../store';
import {toast, toastFailure} from '../../ui/ui';
import {explainDiagnostic} from '../shared/offlineDependency';
import {
  dnsPresetForm,
  dnsServerPresets,
  dnsServerProblems,
  dnsServerRefusal,
  dnsServerRows,
  dnsServerUsedBy,
  needsDefaultServer,
  readOnlyReason,
  type DnsServerRow
} from './serverRows';

type Dialog = {kind: 'add'} | {kind: 'edit' | 'remove'; row: DnsServerRow};
const noSources: ConfigSource[] = [];

// The `dns { upstream { … } }` entries of every source. An edit splices one line into the source that holds the entry
// and replaces that source whole, as the rule lists do.
export function useDnsServers({go}: PageProps) {
  const t = useT();
  const resources = useCapabilities().data?.resources;
  const version = useVersion().data;
  const config = useSectionConfig(offered(resources, 'config', {whileLoading: false}));
  const sources = config.data?.sources ?? noSources;
  const editor = useConfigEditor(config.refetch);
  const report = useEffectEvent((error: Error) => toastFailure(error, t, t('ui.writeFailed')));
  useEffect(() => {
    if (editor.error) report(editor.error);
  }, [editor.error]);

  const blocked =
    version && !engineOf(version).daeText
      ? t('dns.server.engineReadOnly')
      : resources && !resources.config.writable
        ? readOnlyReason(
            sources.find(source => source.kind === 'main'),
            t
          )
        : null;
  const rows = useMemo(() => dnsServerRows(sources, blocked, t), [sources, blocked, t]);
  const target = useMemo(() => dnsServerTarget(sources), [sources]);
  const ready = !!version && !!config.data;
  const addReason = !ready
    ? null
    : (blocked ??
      (!target
        ? readOnlyReason(
            sources.find(source => source.kind === 'main'),
            t
          )
        : editor.busy
          ? t('ui.changeApplying')
          : null));

  // The last dialog stays set while it closes, so its content does not change on the way out.
  const [dialog, setDialog] = useState<Dialog>({kind: 'add'});
  const [isOpen, setOpen] = useState(false);
  const [form, setForm] = useState({name: '', address: ''});
  const [preset, setPreset] = useState('custom');
  const pending = useRef(false);
  const edited = dialog.kind === 'edit' ? dialog.row.server : null;
  const problems = useMemo(() => dnsServerProblems(form, edited, sources, t), [form, edited, sources, t]);
  const renaming = !!edited && form.name.trim() !== edited.name;
  const moved = dialog.kind === 'remove' ? dialog.row.name : renaming ? edited.name : null;
  const uses = useMemo(() => (moved === null ? [] : dnsServerUsedBy(sources, moved)), [sources, moved]);
  const refusal = moved === null ? null : dnsServerRefusal(sources, moved, uses, t);
  const drafted =
    isOpen && (dialog.kind === 'add' ? !!(form.name.trim() || form.address.trim()) : !!edited && (renaming || form.address.trim() !== edited.address));
  const guard = useDraftGuard(drafted, () => setOpen(false), 'config.draftOther');

  const open = (next: Dialog) => {
    if (pending.current) return;
    setForm(next.kind === 'edit' ? {name: next.row.name, address: next.row.server.address} : {name: '', address: ''});
    setPreset('custom');
    setDialog(next);
    setOpen(true);
  };
  const openRow = (kind: 'edit' | 'remove', id: string) => {
    const row = rows.find(row => row.id === id);
    if (row?.reason === null) open({kind, row});
  };
  // Cancel while a write is pending abandons it; the write may still land, so the sources are read again.
  const close = () => {
    if (pending.current) {
      editor.cancel();
      pending.current = false;
      config.refetch();
    }
    guard.clear();
    setOpen(false);
  };
  const submit = async () => {
    if (pending.current || !isOpen || refusal || (dialog.kind !== 'remove' && problems.reason)) return;
    if (dialog.kind === 'edit' && !drafted) return close();
    const name = form.name.trim();
    const address = form.address.trim();
    // The entry's line must still read as it did when the dialog opened, wherever it is now.
    const row =
      dialog.kind === 'add'
        ? null
        : rows.find(({source, server, reason}) => {
            const opened = dialog.row;
            return reason === null && source.id === opened.source.id && server.name === opened.name && server.written === opened.server.written;
          });
    const source = dialog.kind === 'add' ? target : row?.source;
    if (!source || row === undefined) {
      toast('negative', t('config.changedMeanwhile'));
      config.refetch();
      return;
    }
    pending.current = true;
    try {
      const result = await editor.apply(source, text =>
        !row ? addDnsServer(text, name, address) : dialog.kind === 'remove' ? removeDnsServer(text, row.server) : editDnsServer(text, row.server, name, address)
      );
      if (!result) return;
      if (result.diagnostics) {
        const errors = result.diagnostics.filter(item => item.level === 'error');
        toast('negative', t('ui.writeInvalid', {n: errors.length}), {detail: errors.map(item => explainDiagnostic(item, t).summary).join('\n')});
        return;
      }
      toast('positive', t('dns.server.saved'));
      pending.current = false;
      close();
    } finally {
      pending.current = false;
    }
  };
  return {
    rows,
    loading: config.loading && !config.data,
    error: config.error,
    retry: () => void config.refetch(),
    busy: !!editor.busy,
    addDisabled: !ready || addReason !== null,
    addReason,
    openAdd: () => open({kind: 'add'}),
    openRow,
    openSource: (id: string) => {
      const row = rows.find(row => row.id === id);
      if (row) go('config', row.sourceQuery);
    },
    dialog,
    isOpen,
    close,
    submit: () => void submit(),
    form,
    setForm: (next: typeof form) => {
      if (!pending.current) setForm(next);
    },
    presets: dnsServerPresets(t),
    preset,
    setPreset: (id: string) => {
      setPreset(id);
      setForm(
        dnsPresetForm(
          id,
          rows.map(row => row.name),
          needsDefaultServer(sources)
        )
      );
    },
    problems,
    uses,
    refusal
  };
}
