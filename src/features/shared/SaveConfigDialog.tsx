import {useState, type ComponentProps} from 'react';
import {errorText} from '../../api/error';
import {configOf} from '../../api/engines';
import {useVersion} from '../../store';
import {useConfigNaming} from '../../store/config';
import {useT} from '../../i18n';
import {Button, Form, ModalDialog, TextField, toast} from '../../ui/ui';

const saveForm = 'config-save-form';

// Saves the running configuration under a name, for the top bar's menu and the Backups tab.
export function SaveConfigDialog({onClose}: {onClose: () => void}) {
  const t = useT();
  const {busy, error, save} = useConfigNaming(configOf(useVersion().data));
  const [value, setValue] = useState('');
  const name = value.trim();
  const submit = async () => {
    if (!name || !(await save(name))) return;
    toast('positive', t('config.backup.created'));
    onClose();
  };
  return (
    <ModalDialog
      title={t('config.revisions.saveTitle')}
      narrow
      isOpen
      locked={busy}
      onOpenChange={open => {
        if (!open) onClose();
      }}
      footer={close => (
        <>
          <Button onPress={close} isDisabled={busy}>
            {t('ui.cancel')}
          </Button>
          <Button accent type="submit" form={saveForm} isDisabled={!name} isPending={busy}>
            {t('settings.save')}
          </Button>
        </>
      )}
    >
      <NameForm id={saveForm} value={value} onChange={setValue} error={error} onSubmit={() => void submit()} />
    </ModalDialog>
  );
}

export function NameForm({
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
