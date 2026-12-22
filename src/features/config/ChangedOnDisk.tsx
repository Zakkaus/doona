import {useT} from '../../i18n';
import {Button, InlineAlert, PrimaryActions, Toolbar} from '../../ui/ui';

// A draft whose file changed on disk while it was being edited. Saving waits until the person keeps the draft over
// the new text or discards it with the editor's own Cancel or Discard. `keep` is null when there is nothing to keep
// the draft over, such as a section removed on disk.
export function ChangedOnDisk({message, busy, keep}: {message: string; busy: boolean; keep: (() => void) | null}) {
  const t = useT();
  return (
    <InlineAlert
      action={
        keep && (
          <Toolbar>
            <PrimaryActions>
              <Button isDisabled={busy} onPress={keep}>
                {t('config.keepChanges')}
              </Button>
            </PrimaryActions>
          </Toolbar>
        )
      }
    >
      {message}
    </InlineAlert>
  );
}
