import {useState, type ComponentProps} from 'react';
import {useT} from '../../i18n';
import {
  ContextualHelp,
  Badge,
  Button,
  DataTable,
  DialogSection,
  Diff,
  Disclosure,
  Empty,
  ErrorMessage,
  Form,
  InlineAlert,
  Kv,
  ModalDialog,
  SkeletonBody,
  TextField,
  TimeCell
} from '../../ui/ui';
import {errorText} from '../../api/error';
import Download from '../../ui/icons/Download';
import {useConfigHistory} from './useConfigHistory';
import {RevisionConfirm} from '../shared/RevisionConfirm';

const backupForm = 'config-backup-form';

export function ConfigHistory() {
  const t = useT();
  const h = useConfigHistory();
  return (
    <>
      <div className="rp-cluster">
        {h.canBackUp && <Button onPress={h.startBackup}>{t('config.backup.create')}</Button>}
        {h.management.export && (
          <Button onPress={() => void h.export()} isPending={h.exporting}>
            <Download />
            {t('config.backup.export')}
          </Button>
        )}
        {h.management.import && <Button onPress={() => h.show(null)}>{t('config.backup.import')}</Button>}
        {(h.management.export || h.list.data) && (
          <ContextualHelp
            title={t('config.tabHistory')}
            text={[
              ...(h.management.export ? [t('config.backup.exportHelp')] : []),
              ...(h.list.data ? [t('config.revisions.retention', {n: h.list.data.max_revisions})] : [])
            ]}
          />
        )}
      </div>
      <ErrorMessage error={h.exportError} message={error => t('config.backup.exportFailed', {error})} />
      {h.view.unrecorded && <InlineAlert tone="informative">{t('config.revisions.unrecorded')}</InlineAlert>}
      {h.management.revisions && (
        <>
          <ErrorMessage error={h.list.error} onRetry={h.list.refetch} />
          {/* The first read draws the table's own Skeleton rows. */}
          {(h.list.data || h.list.loading) && (
            <>
              {h.view.rows.length || !h.list.data ? (
                <DataTable
                  label={t('config.tabHistory')}
                  rows={h.view.rows}
                  fit
                  loading={h.list.loading}
                  selected={h.selected}
                  onSelect={h.setSelected}
                  rowDetail
                  cols={[
                    {
                      id: 'revision',
                      label: t('config.revisions.revision'),
                      minWidth: 160,
                      isRowHeader: true,
                      render: row => (
                        <span className="rp-cluster">
                          {row.number}
                          {row.badge && <Badge>{row.badge}</Badge>}
                        </span>
                      )
                    },
                    ...(h.view.named ? [{id: 'name', label: t('ui.name'), minWidth: 220, render: (row: (typeof h.view.rows)[number]) => row.name ?? '—'}] : []),
                    {id: 'created', label: t('config.revisions.createdAt'), minWidth: 150, render: row => <TimeCell at={row.created_at} />},
                    {id: 'origin', label: t('config.revisions.origin'), minWidth: 110, render: row => row.originText},
                    {id: 'size', label: t('config.revisions.bytes'), minWidth: 100, render: row => row.size},
                    ...(h.management.canActivate
                      ? [
                          {
                            id: 'actions',
                            actions: true,
                            label: t('ui.actions'),
                            hideLabel: true,
                            minWidth: h.view.named ? 190 : 136,
                            grow: 0,
                            render: (row: (typeof h.view.rows)[number]) => (
                              <>
                                {row.name !== undefined && (
                                  <Button small quiet onPress={() => h.startRename(row.revision, row.name ?? '')}>
                                    {t('config.revisions.rename')}
                                  </Button>
                                )}
                                {row.canRestore && (
                                  <Button small quiet onPress={() => h.show(row.revision)}>
                                    {t('config.revisions.restore')}
                                  </Button>
                                )}
                              </>
                            )
                          }
                        ]
                      : [])
                  ]}
                />
              ) : (
                <Empty>{t('config.revisions.empty')}</Empty>
              )}
            </>
          )}
        </>
      )}
      <ModalDialog
        title={t('config.revisions.details')}
        size={h.compared ? 'large' : undefined}
        locked={h.rename.busy}
        isOpen={!!h.detail}
        onOpenChange={open => {
          if (!open) h.setSelected(null);
        }}
        scrollBody
        footer={close => (
          <>
            <Button onPress={close} isDisabled={h.rename.busy}>
              {t('ui.close')}
            </Button>
            {h.management.canActivate && (
              <Button
                isDisabled={!h.detail?.canRestore || h.rename.busy}
                onPress={() => {
                  h.show(h.detail!.revision);
                  h.setSelected(null);
                }}
              >
                {t('config.revisions.restore')}
              </Button>
            )}
          </>
        )}
      >
        {h.detail && (
          <>
            <Kv items={[...h.detail.metadata, [t('config.revisions.origin'), h.detail.originText]]} />
            {h.canRename && <RevisionName key={h.detail.id} name={h.detail.name ?? ''} rename={h.rename} />}
            {h.compared && (
              <DialogSection title={t('config.revisions.changes')}>
                <ErrorMessage error={h.changesError} onRetry={h.retryChanges} />
                {!h.changes && !h.changesError && <SkeletonBody shape="block" height={144} typical />}
                {h.changes?.length === 0 && <p>{t('config.revisions.same')}</p>}
                {h.changes?.map(file => (
                  <Disclosure key={file.title} flush title={file.title} defaultExpanded>
                    <Diff rows={file.rows} label={file.title} />
                  </Disclosure>
                ))}
              </DialogSection>
            )}
            <DialogSection title={t('config.revisions.sources')}>
              {h.detail.sources.map((source, index) => (
                <Kv
                  key={index}
                  items={[
                    [t('config.source'), source.path],
                    [t('config.revisions.hash'), source.sha256]
                  ]}
                />
              ))}
            </DialogSection>
          </>
        )}
      </ModalDialog>
      <ModalDialog
        title={t(h.backup?.renames ? 'config.revisions.rename' : 'config.backup.create')}
        narrow
        isOpen={!!h.backup}
        locked={h.rename.busy}
        onOpenChange={open => {
          if (!open) h.closeBackup();
        }}
        footer={close => (
          <>
            <Button onPress={close} isDisabled={h.rename.busy}>
              {t('ui.cancel')}
            </Button>
            <Button accent type="submit" form={backupForm} isDisabled={!h.backup?.renames && !h.backup?.name.trim()} isPending={h.rename.busy}>
              {t('settings.save')}
            </Button>
          </>
        )}
      >
        <NameForm id={backupForm} value={h.backup?.name ?? ''} onChange={h.nameBackup} error={h.rename.error} onSubmit={() => void h.saveBackup()} />
      </ModalDialog>
      <RevisionConfirm h={h} />
    </>
  );
}

function RevisionName({name, rename}: {name: string; rename: ReturnType<typeof useConfigHistory>['rename']}) {
  const t = useT();
  const [value, setValue] = useState(name);
  return (
    <NameForm
      value={value}
      onChange={setValue}
      error={rename.error}
      onSubmit={() => void rename.run(value)}
      action={
        <Button type="submit" isDisabled={value.trim() === name} isPending={rename.busy}>
          {t('settings.save')}
        </Button>
      }
    />
  );
}

function NameForm({
  id,
  error,
  onSubmit,
  ...field
}: {id?: string; error: Error | null; onSubmit: () => void} & Pick<ComponentProps<typeof TextField>, 'value' | 'onChange' | 'action'>) {
  const t = useT();
  return (
    <Form
      id={id}
      className="rp-contents"
      onSubmit={event => {
        event.preventDefault();
        onSubmit();
      }}
    >
      <TextField label={t('ui.name')} error={error ? errorText(error, t) : undefined} {...field} />
    </Form>
  );
}
