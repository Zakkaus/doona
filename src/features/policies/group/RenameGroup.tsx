import {useId} from 'react';
import {useT} from '../../../i18n';
import {Button, DialogForm, DialogSection, ModalDialog, ProblemAlert, TextField} from '../../../ui/ui';
import type {GroupRenameView} from './useGroupRename';

export function RenameGroup({model: m}: {model: GroupRenameView}) {
  const t = useT();
  const form = useId();
  return (
    <ModalDialog
      title={m.title}
      narrow
      isOpen={m.open}
      locked={m.busy}
      onOpenChange={open => {
        if (!open) m.close();
      }}
      footer={close => (
        <>
          <Button secondary onPress={close} isDisabled={m.busy}>
            {t('ui.cancel')}
          </Button>
          <Button accent type="submit" form={form} isPending={m.busy}>
            {t('policy.save')}
          </Button>
        </>
      )}
    >
      <DialogForm
        id={form}
        onSubmit={event => {
          event.preventDefault();
          m.save();
        }}
      >
        <DialogSection>
          {m.problem && <ProblemAlert key={m.problem.id} problem={m.problem} />}
          <TextField
            label={t('group.groupName')}
            isRequired
            validationBehavior="aria"
            value={m.value}
            onChange={m.change}
            description={t('group.groupNameHint')}
            error={m.error ?? undefined}
            spellCheck={false}
            isDisabled={m.busy}
          />
        </DialogSection>
      </DialogForm>
    </ModalDialog>
  );
}
