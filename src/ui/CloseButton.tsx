import {Button as RButton, type ButtonProps} from 'react-aria-components';
import {useT} from '../i18n';
import Close from './icons/Close';

// The one that closes a notice, a panel or a toast; `slot` is for a React Aria part that closes itself.
export function CloseButton(props: Pick<ButtonProps, 'onPress' | 'slot'>) {
  const t = useT();
  return (
    <RButton {...props} className="rp-btn quiet icon close" aria-label={t('ui.close')}>
      <Close />
    </RButton>
  );
}
