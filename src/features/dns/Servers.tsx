import {useId, useLayoutEffect, useMemo, useRef, type FormEvent} from 'react';
import {useT} from '../../i18n';
import type {PageProps} from '../../shell/routes';
import {DaeCode} from '../../ui/DaeCode';
import Close from '../../ui/icons/Close';
import Edit from '../../ui/icons/Edit';
import FileText from '../../ui/icons/FileText';
import {
  ActionHelp,
  Button,
  ConfirmDialog,
  DataTable,
  DialogForm,
  DialogSection,
  DialogSections,
  ErrorMessage,
  InlineAlert,
  LabeledSelect,
  TextField,
  Toolbar,
  type TableColumn
} from '../../ui/ui';
import type {DnsServerRow} from './serverRows';
import {useDnsServers} from './useDnsServers';

type Model = ReturnType<typeof useDnsServers>;

// The upstream servers the configuration declares, with their add, edit and remove dialogs.
export function DnsServers(props: PageProps) {
  const t = useT();
  const vm = useDnsServers(props);
  // The row actions are new functions each render; a ref keeps the columns, and so the rows, stable.
  const latest = useRef(vm);
  useLayoutEffect(() => {
    latest.current = vm;
  });
  const {busy} = vm;
  const columns = useMemo(
    (): TableColumn<DnsServerRow>[] => [
      {id: 'name', label: t('ui.name'), text: 'wrap', minWidth: 128, isRowHeader: true, render: row => row.name},
      {id: 'address', label: t('rule.address'), text: 'wrap', minWidth: 240, grow: 3, render: row => <span className="rp-code">{row.address}</span>},
      {id: 'where', label: t('rule.where'), minWidth: 128, grow: 0, drop: 1, render: row => row.where},
      {
        id: 'actions',
        actions: true,
        label: t('ui.actions'),
        minWidth: 136,
        grow: 0,
        render: row => (
          <span className="rp-cluster nowrap">
            <Button small quiet icon label={t('rule.openSource')} onPress={() => latest.current.openSource(row.id)}>
              <FileText />
            </Button>
            <Button
              small
              quiet
              icon
              isDisabled={busy || row.reason !== null}
              tip={row.reason ?? undefined}
              label={t('dns.server.edit')}
              onPress={() => latest.current.openRow('edit', row.id)}
            >
              <Edit />
            </Button>
            <Button
              small
              quiet
              icon
              isDisabled={busy || row.reason !== null}
              tip={row.reason ?? undefined}
              label={t('dns.server.remove')}
              onPress={() => latest.current.openRow('remove', row.id)}
            >
              <Close />
            </Button>
          </span>
        )
      }
    ],
    [t, busy]
  );
  // The row's menu offers the actions its buttons do, for that row.
  const rowMenu = useMemo(
    () => ({
      label: t('ui.actions'),
      actions: (id: string) => {
        const row = latest.current.rows.find(row => row.id === id);
        if (!row) return [];
        const editable = !busy && row.reason === null;
        return [
          ...(editable ? [{label: t('dns.server.edit'), onAction: () => latest.current.openRow('edit', id)}] : []),
          {label: t('rule.openSource'), onAction: () => latest.current.openSource(id)},
          ...(editable ? [{label: t('dns.server.remove'), onAction: () => latest.current.openRow('remove', id)}] : [])
        ];
      }
    }),
    [t, busy]
  );
  return (
    <>
      <ActionHelp reason={vm.addReason}>
        <Toolbar page>
          <span className="rp-grow" />
          <Button isDisabled={vm.addDisabled} onPress={vm.openAdd}>
            {t('dns.server.add')}
          </Button>
        </Toolbar>
      </ActionHelp>
      <ErrorMessage error={vm.error} onRetry={vm.retry} />
      <DataTable
        label={t('dns.tab.servers')}
        loading={vm.loading}
        rows={vm.rows}
        height={442}
        fit
        empty={t('dns.server.empty')}
        cols={columns}
        rowMenu={rowMenu}
      />
      <ServerDialog vm={vm} />
    </>
  );
}

function ServerDialog({vm}: {vm: Model}) {
  const t = useT();
  const formId = useId();
  const {dialog, form, problems, uses, refusal} = vm;
  const used = refusal !== null;
  const inUse = used && (
    <>
      <InlineAlert>{refusal}</InlineAlert>
      {uses.length > 0 && (
        <DialogSection>
          {uses.map(use => (
            <div key={use.id} className="rp-cluster">
              <DaeCode text={use.statement} />
              <span className="rp-label">{use.where}</span>
            </div>
          ))}
        </DialogSection>
      )}
    </>
  );
  if (dialog.kind === 'remove')
    return (
      <ConfirmDialog
        scrollBody
        title={t('dns.server.removeTitle', {name: dialog.row.name})}
        isOpen={vm.isOpen}
        onCancel={vm.close}
        confirmLabel={t('dns.server.remove')}
        dismissOnly={used}
        isPending={vm.busy}
        onConfirm={vm.submit}
      >
        <DialogSections>
          {inUse || (
            <DialogSection>
              <span className="rp-label">{dialog.row.where}</span>
              <span className="rp-code">{dialog.row.address}</span>
            </DialogSection>
          )}
        </DialogSections>
      </ConfirmDialog>
    );
  // Enter in a field submits, as the action button does, and is refused while the button is disabled.
  const onSubmit = (event: FormEvent) => {
    event.preventDefault();
    vm.submit();
  };
  return (
    <ConfirmDialog
      scrollBody
      title={t(dialog.kind === 'edit' ? 'dns.server.edit' : 'dns.server.add')}
      isOpen={vm.isOpen}
      onCancel={vm.close}
      tone="accent"
      confirmLabel={t(dialog.kind === 'edit' ? 'settings.save' : 'dns.server.add')}
      isDisabled={problems.reason !== null || used}
      reason={problems.reason ?? refusal}
      isPending={vm.busy}
      form={formId}
    >
      <DialogForm id={formId} validationBehavior="aria" onSubmit={onSubmit}>
        <DialogSection>
          {dialog.kind === 'add' && (
            <LabeledSelect isDisabled={vm.busy} label={t('dns.server.preset')} value={vm.preset} onChange={vm.setPreset} items={vm.presets} />
          )}
          <TextField
            isDisabled={vm.busy}
            label={t('ui.name')}
            value={form.name}
            error={problems.name}
            spellCheck={false}
            onChange={name => vm.setForm({...form, name})}
          />
          <TextField
            isDisabled={vm.busy}
            label={t('rule.address')}
            value={form.address}
            description={t('dns.server.addressHelp')}
            error={problems.address}
            spellCheck={false}
            onChange={address => vm.setForm({...form, address})}
          />
        </DialogSection>
        {inUse}
      </DialogForm>
    </ConfirmDialog>
  );
}
