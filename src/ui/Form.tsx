import type {ReactNode} from 'react';
import {Form as RForm, type FormProps as RFormProps} from 'react-aria-components';

// Labels stay above their fields. The caller still prevents the default submit and saves in `onSubmit`; React Aria's
// form passes `validationBehavior` to the fields itself.
export function Form(props: Pick<RFormProps, 'id' | 'onSubmit' | 'validationBehavior' | 'aria-label'> & {className?: string; children: ReactNode}) {
  return <RForm {...props} />;
}

// The mark after a required field's label, as S2's asterisk.
export function Necessity({isRequired}: {isRequired?: boolean}) {
  return isRequired ? <span aria-hidden="true"> *</span> : null;
}
