import type {ReactNode} from 'react';
import {Button} from 'react-aria-components';
import {cx} from './cx';

// A button dressed as linked text, the trigger of a note or menu about the text it shows, such as an address or a rule.
export function LinkButton({children, className}: {children: ReactNode; className?: string}) {
  return (
    <Button className={cx('rp-link rp-link-button', className)} data-layout="inline">
      {children}
    </Button>
  );
}
