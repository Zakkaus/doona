import type {Key, Translator} from '../../i18n';
import {toast} from '../../ui/ui';
import {copyText} from './copy';

// Copies text and says whether it worked.
export async function copyAndToast(text: string, t: Translator, done: Key, failed: Key = 'ui.copyFailed') {
  const copied = await copyText(text);
  toast(copied ? 'positive' : 'negative', t(copied ? done : failed));
}
