import {useRef} from 'react';
import {Button as RButton, Select, SelectValue, ListBox, ListBoxItem, Label, Text, type Key} from 'react-aria-components';
import ChevronDown from './icons/ChevronDown';
import {Check} from './Check';
import {ItemLabel, ItemText, type Item} from './ItemText';
import {cx} from './cx';
import {Popover} from './Popover';
import {useControlSize, type ControlSize} from './controlSize';
import {Necessity, useFormProps, type FormFieldProps} from './Form';

export function LabeledSelect({
  label,
  items,
  value,
  onChange,
  isDisabled,
  side,
  bare,
  cut,
  takeFocus,
  size,
  description
}: {
  label: string;
  items: Item[];
  value: string;
  onChange: (k: string) => void;
  isDisabled?: boolean;
  side?: boolean;
  bare?: boolean;
  // Path values truncate the directory while reserving the basename and revealing the full path.
  cut?: 'start' | 'path';
  takeFocus?: boolean;
  description?: string;
  size?: ControlSize;
}) {
  const layout = bare ? undefined : side ? 'side' : 'field';
  const controlSize = useControlSize(size);
  const form = useFormProps<FormFieldProps>({isDisabled});
  const trigger = useRef<HTMLButtonElement>(null);
  // With a layout the label is visible and a real Label, so pressing it opens the picker; without one it only names it.
  return (
    <Select
      aria-label={layout ? undefined : label}
      className={cx('rp-picker', layout === 'field' && 'rp-field', layout === 'side' && 'rp-cluster')}
      selectedKey={value}
      onSelectionChange={(k: Key | null) => {
        if (k != null) onChange(String(k));
        // The list closing drops focus to the body, and React Aria's two restores (the popover's and the enclosing
        // dialog's) race for it; the dialog's can win and park focus on the dialog. Putting it back here, ahead of
        // both, keeps a keyboard user on the control they just changed.
        requestAnimationFrame(() => {
          const at = document.activeElement;
          if (!at || at === document.body || at.closest('.rp-popover')) trigger.current?.focus({preventScroll: true});
        });
      }}
      isDisabled={form.isDisabled}
      isRequired={form.isRequired}
    >
      {layout && (
        <Label className={layout === 'field' ? 'lbl' : 'rp-label'}>
          {label}
          <Necessity isRequired={form.isRequired} necessityIndicator={form.necessityIndicator} />
        </Label>
      )}
      {/* eslint-disable-next-line jsx-a11y/no-autofocus -- An explicit jump focuses the requested field. */}
      <RButton ref={trigger} className="rp-selectbtn" data-size={controlSize} autoFocus={takeFocus}>
        <SelectValue>{({selectedItem}) => (selectedItem ? <ItemLabel i={selectedItem as Item} cut={cut} /> : value)}</SelectValue>
        <ChevronDown />
      </RButton>
      {description && (
        <Text slot="description" className="rp-label">
          {description}
        </Text>
      )}
      <Popover>
        <ListBox items={items}>
          {i => (
            <ListBoxItem id={i.id} className="rp-item" textValue={i.label}>
              <Check />
              <ItemText i={i} />
            </ListBoxItem>
          )}
        </ListBox>
      </Popover>
    </Select>
  );
}
