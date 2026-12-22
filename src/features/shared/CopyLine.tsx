import {useT, type Key} from '../../i18n';
import {Button} from '../../ui/ui';
import {copyAndToast} from './copyAndToast';

// A line to paste elsewhere, such as a command or a setting, with its copy button.
export function CopyLine({text, copied, failed}: {text: string; copied: Key; failed: Key}) {
  const t = useT();
  return (
    <span className="rp-cluster">
      <code className="rp-code rp-limit-snippet">{text}</code>
      <Button small onPress={() => void copyAndToast(text, t, copied, failed)}>
        {t('ui.copy')}
      </Button>
    </span>
  );
}
