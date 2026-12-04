import {useT} from '../../i18n';
import {ConfirmDialog} from '../../ui/ui';

// The overview and top bar use the same confirmation because reload rereads the backend's files.
export function ReloadConfirm({
  isOpen,
  onCancel,
  onConfirm,
  isPending,
  isDisabled
}: {
  isOpen: boolean;
  onCancel: () => void;
  onConfirm: () => void;
  isPending?: boolean;
  isDisabled?: boolean;
}) {
  const t = useT();
  return (
    <ConfirmDialog
      title={t('shell.reloadTitle')}
      tone="accent"
      isOpen={isOpen}
      onCancel={onCancel}
      confirmLabel={t('shell.reloadEngine')}
      isPending={isPending}
      isDisabled={isDisabled}
      reason={isDisabled || isPending ? t('ov.operationPending') : null}
      onConfirm={onConfirm}
    >
      <p className="rp-label">{t('shell.reloadHelp')}</p>
    </ConfirmDialog>
  );
}
