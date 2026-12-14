import {useEffect, useId, useRef, useState, type KeyboardEvent, type ReactNode} from 'react';
import {
  type PopoverProps,
  Button as RButton,
  Header,
  Menu,
  MenuItem,
  MenuSection,
  MenuTrigger,
  Modal,
  ModalOverlay,
  SubmenuTrigger,
  useLocale,
  TooltipTrigger,
  Focusable,
  Text,
  type Key
} from 'react-aria-components';
import ChevronDown from './icons/ChevronDown';
import LinkOut from './icons/LinkOut';
import {Tip, TextTooltip, useTapTip} from './Tooltip';
import {buttonClass, useActionReason} from './Button';
import {Check} from './Check';
import {phoneQuery, smallQuery, useMediaQuery} from './hooks';
import {Popover} from './Popover';
import {LazySearchList, preloadSearchList} from './LazySearchList';
import {longList} from './longList';
import {useT, type Translator} from '../i18n';
import {ItemText, type Item} from './ItemText';
import {useControlSize, type ControlSize} from './controlSize';
import {Divider} from './Divider';

export const pickMenuKey = (on: (k: string) => void) => (k: 'all' | Set<Key>) => {
  if (k === 'all') return;
  const v = [...k][0];
  if (v != null) on(String(v));
};
function MenuChoice({item, children, onAction}: {item: Item; children?: ReactNode; onAction?: () => void}) {
  return (
    <MenuItem id={item.id} className="rp-item" textValue={item.label} onAction={onAction}>
      <Check />
      <ItemText i={item}>{children}</ItemText>
    </MenuItem>
  );
}

type MenuButtonProps = {
  children: ReactNode;
  content: ReactNode;
  label: string;
  quiet?: boolean;
  size?: ControlSize;
  small?: boolean;
  chevron?: boolean;
  isDisabled?: boolean;
  appearance?: 'select';
  placement?: PopoverProps['placement'];
  // How many of the menu's choices are in force, as S2 badges an ActionButton; zero shows none. The label must say
  // it too, since the badge is hidden from assistive technology.
  count?: number;
  // Runs when the trigger is hovered, focused or, on touch, pressed, such as to load what the menu will need.
  onIntent?: () => void;
  // Asked as the menu opens on a phone: whether it is a long list with search, which rises as a bottom sheet instead
  // of hanging from its trigger.
  sheet?: () => boolean;
};
export function MenuButton({
  children,
  content,
  label,
  quiet,
  small,
  size,
  chevron = true,
  isDisabled,
  appearance,
  placement = 'bottom end',
  count,
  onIntent,
  sheet
}: MenuButtonProps) {
  const badge = count ? (
    <span className="rp-count" aria-hidden="true">
      {count}
    </span>
  ) : null;
  const reason = useActionReason(isDisabled);
  const [tipOpen, setTipOpen] = useState(false);
  const wrap = useRef<HTMLSpanElement>(null);
  const tap = useTapTip(wrap, setTipOpen);
  const controlSize = useControlSize(size);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const phone = useMediaQuery(phoneQuery);
  // Chosen as it opens and kept until it closes, so the container never changes under an open menu.
  const [asSheet, setAsSheet] = useState(false);
  const trigger = (
    <RButton
      ref={triggerRef}
      className={appearance ? 'rp-select' : buttonClass({quiet, small, icon: !chevron})}
      data-size={controlSize}
      aria-label={label}
      aria-describedby={reason?.id}
      isDisabled={isDisabled}
      onHoverStart={onIntent}
      onFocus={onIntent}
      onPressStart={onIntent}
    >
      {children}
      {badge}
      {chevron && <ChevronDown className="rp-chev" />}
    </RButton>
  );
  return (
    <MenuTrigger
      onOpenChange={open => {
        if (open) setAsSheet(phone && !!sheet?.());
      }}
    >
      {chevron && !reason ? (
        trigger
      ) : (
        <TooltipTrigger delay={400} isOpen={tipOpen} onOpenChange={setTipOpen}>
          <Focusable>
            <span
              className="rp-tipwrap"
              // eslint-disable-next-line jsx-a11y/no-noninteractive-tabindex -- a disabled menu's reason remains keyboard accessible
              tabIndex={isDisabled ? 0 : -1}
              data-passive={isDisabled ? undefined : ''}
              ref={wrap}
              onPointerDown={event => {
                if (isDisabled && event.pointerType === 'touch') tap(!tipOpen);
              }}
            >
              {trigger}
            </span>
          </Focusable>
          <Tip triggerRef={triggerRef}>{reason?.text ?? label}</Tip>
        </TooltipTrigger>
      )}
      {asSheet ? (
        <ModalOverlay className="rp-underlay" data-sheet="" isDismissable>
          <Modal className="rp-modal rp-menu-sheet">{content}</Modal>
        </ModalOverlay>
      ) : (
        <Popover className="rp-list-popover" placement={placement}>
          {content}
        </Popover>
      )}
    </MenuTrigger>
  );
}

// `plain` marks a section whose title only gathers its items, so a chosen item is not named with it.
export type ChoiceSection = {
  title: string;
  hideHeader?: boolean;
  plain?: boolean;
  items: Item[];
  value: string;
  selectionMode?: 'single' | 'none';
  // Its rows act rather than set a choice, so Space closes the menu as Enter and a press do.
  closeOnSelect?: boolean;
  onChange?: (key: string) => void;
};
// A row that opens its own menu of choices, showing the current one, after S2's ActionMenu with submenus.
// `searchLabel` names the filter field of a list long enough to get one, by what the submenu lists.
type ChoiceSubmenu = {
  label: string;
  icon?: ReactNode;
  sections: ChoiceSection[];
  searchLabel?: string;
  onAction?: (key: string) => void;
  actions?: ChoiceAction[];
};
// A command row closes the menu, including when interleaved with submenus; one with `href` opens that page instead.
export type ChoiceAction = {label: string; icon?: ReactNode} & ({onAction: () => void; href?: never} | {href: string; onAction?: never});
type SubmenuEntries = Array<ChoiceSubmenu | ChoiceAction>;

function SectionMenu({
  label,
  labelledBy,
  sections: source,
  headers = true,
  focusedByCaller,
  onAction,
  searchLabel,
  actions = []
}: {
  label: string;
  labelledBy?: string;
  actions?: ChoiceAction[];
  sections: ChoiceSection[] | (() => ChoiceSection[]);
  headers?: boolean;
  // The caller moves focus itself, so the menu does not take it to its first item as a trigger's menu does.
  focusedByCaller?: boolean;
  onAction?: (key: string) => void;
  searchLabel?: string;
}) {
  const sections = typeof source === 'function' ? source() : source;
  const long = !!searchLabel && longList(itemCount(sections));
  const menu = (
    <Menu
      aria-label={label}
      aria-labelledby={labelledBy ?? ''}
      className={long ? 'rp-menu-scroll' : undefined}
      // eslint-disable-next-line jsx-a11y/no-autofocus -- false only: the caller places focus instead of the trigger
      autoFocus={focusedByCaller ? false : undefined}
    >
      {sections.map(section => (
        <MenuSection
          key={section.title}
          aria-label={headers && !section.hideHeader ? undefined : section.title}
          selectionMode={section.selectionMode ?? 'single'}
          shouldCloseOnSelect={section.closeOnSelect}
          selectedKeys={[`/choice-${section.value}`]}
          onSelectionChange={section.onChange && pickMenuKey(key => section.onChange!(key.slice(8)))}
        >
          {headers && !section.hideHeader && <Header className="rp-sec-h">{section.title}</Header>}
          {section.items.map(item => (
            <MenuChoice key={item.id} item={{...item, id: `/choice-${item.id}`}} onAction={onAction && (() => onAction(item.id))} />
          ))}
        </MenuSection>
      ))}
      {sections.length > 0 && actions.length > 0 && <Divider orientation="horizontal" />}
      {actions.map(action => (
        <ActionItem key={action.label} {...action} />
      ))}
    </Menu>
  );
  return long ? <LazySearchList label={searchLabel}>{menu}</LazySearchList> : menu;
}
const itemCount = (sections: ChoiceSection[]) => sections.reduce((n, section) => n + section.items.length, 0);

// The chosen item, named with its section when the submenu has several and the item alone would not say which.
export function chosen(sections: ChoiceSection[], t: Translator) {
  for (const section of sections) {
    const item = section.items.find(i => i.id === section.value);
    if (item)
      return sections.length > 1 && !section.plain && item.label !== section.title
        ? t('ui.sectionChoice', {section: section.title, item: item.label})
        : item.label;
  }
  return '';
}

export const ActionItem = ({label, icon, onAction, href}: ChoiceAction) => (
  <MenuItem className="rp-item rp-subitem" textValue={label} onAction={onAction} href={href} shouldCloseOnSelect>
    <span className="ic">{icon}</span>
    <TextTooltip>{label}</TextTooltip>
  </MenuItem>
);

// A menu item of its label alone. With `href` it is a link to another site, which opens in a new tab and ends in the
// mark that says so.
export const PlainItem = ({id, label, href}: {id: string; label: string; href?: string}) => (
  <MenuItem id={id} className="rp-item plain" textValue={label} {...(href && {href, target: '_blank', rel: 'noreferrer'})}>
    <span className="rp-item-text">
      <Text slot="label">{label}</Text>
    </span>
    {href && <LinkOut />}
  </MenuItem>
);

const SubmenuItem = ({id, label, icon, sections}: ChoiceSubmenu & {id?: string}) => {
  const t = useT();
  return (
    <MenuItem id={id} className="rp-item rp-subitem" textValue={label}>
      <span className="ic">{icon}</span>
      <TextTooltip>{label}</TextTooltip>
      <span className="desc">
        {chosen(sections, t)}
        <ChevronDown className="rp-chev-end" />
      </span>
    </MenuItem>
  );
};

// On a phone a submenu beside its row would leave the screen, so the submenu replaces the menu in the same popover,
// with a back row on top, as S2's menus do on mobile. The arrow toward the line's end (right, or left in right-to-left
// text) or Enter opens a submenu; the other arrow or Escape goes back, as React Aria's own submenus do.
function SubmenuMenu({label, submenus: source, actions = []}: {label: string; submenus: SubmenuEntries | (() => SubmenuEntries); actions?: ChoiceAction[]}) {
  const submenus = typeof source === 'function' ? source() : source;
  const t = useT();
  const inline = useMediaQuery(smallQuery);
  const [into, back] = useLocale().direction === 'rtl' ? ['ArrowLeft', 'ArrowRight'] : ['ArrowRight', 'ArrowLeft'];
  // The open submenu, and the row just left, which takes focus back.
  const [{open, left}, setView] = useState<{open: string | null; left: string | null}>({open: null, left: null});
  const root = useRef<HTMLDivElement>(null);
  const title = useId();
  // The wrapper holds focus while one view replaces the other, so the popover does not see focus lost and move it.
  const go = (to: string | null) => {
    root.current?.focus();
    setView({open: to, left: to == null ? open : null});
  };
  // A submenu opens on its current choice; back on the list, focus returns to the row that opened the submenu. The
  // menu the trigger would focus on its first item is told not to, and its items render a pass after mounting, so the
  // focus waits a frame and gives way if a key has moved it since.
  useEffect(() => {
    const el = root.current;
    if (!el || (open == null && left == null)) return;
    const target = open == null ? `[data-key="${CSS.escape(`/submenu-${left!}`)}"]` : '[aria-checked="true"], [role="menuitem"]';
    const frame = requestAnimationFrame(() => {
      if (document.activeElement === el) el.querySelector<HTMLElement>(target)?.focus();
    });
    return () => cancelAnimationFrame(frame);
  }, [open, left]);
  if (!inline)
    return (
      <Menu aria-label={label} aria-labelledby="">
        {submenus.map(submenu =>
          'sections' in submenu ? (
            <SubmenuTrigger key={submenu.label}>
              <SubmenuItem id={`/submenu-${submenu.label}`} {...submenu} />
              <Popover className="rp-list-popover" placement="end top" offset={-4} crossOffset={-9}>
                <SectionMenu {...submenu} headers={submenu.sections.length > 1} />
              </Popover>
            </SubmenuTrigger>
          ) : (
            <ActionItem key={submenu.label} {...submenu} />
          )
        )}
        {actions.map(action => (
          <ActionItem key={action.label} {...action} />
        ))}
      </Menu>
    );
  const submenu = open == null ? null : submenus.find(submenu => submenu.label === open);
  if (submenu && 'sections' in submenu) {
    const leave = () => go(null);
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== back && e.key !== 'Escape') return;
      e.preventDefault();
      e.stopPropagation();
      leave();
    };
    return (
      <div ref={root} className="rp-drill" tabIndex={-1} onKeyDownCapture={onKey}>
        <RButton className="rp-item rp-drill-back" aria-label={t('ui.back')} onPress={leave}>
          <ChevronDown className="rp-chev-start" />
          <span id={title}>{submenu.label}</span>
        </RButton>
        {/* Named by its title, not by the menu button the trigger would name it after. */}
        <SectionMenu {...submenu} labelledBy={title} headers={submenu.sections.length > 1} focusedByCaller />
      </div>
    );
  }
  // An action row runs its own command rather than opening a submenu.
  const submenuKey = (key: string | undefined) => submenus.find(submenu => `/submenu-${submenu.label}` === key && 'sections' in submenu)?.label ?? null;
  const onKey = (e: KeyboardEvent) => {
    const key = submenuKey((e.target as HTMLElement).dataset.key);
    if (e.key !== into || key == null) return;
    e.preventDefault();
    go(key);
  };
  return (
    <div ref={root} className="rp-drill" tabIndex={-1} onKeyDownCapture={onKey}>
      <Menu
        aria-label={label}
        aria-labelledby=""
        // eslint-disable-next-line jsx-a11y/no-autofocus -- false only, on return: focus goes back to the row just left
        autoFocus={left == null ? undefined : false}
        shouldCloseOnSelect={false}
        onAction={key => {
          const open = submenuKey(String(key));
          if (open != null) go(open);
        }}
      >
        {submenus.map(submenu =>
          'sections' in submenu ? (
            <SubmenuItem key={submenu.label} id={`/submenu-${submenu.label}`} {...submenu} />
          ) : (
            <ActionItem key={submenu.label} {...submenu} />
          )
        )}
        {actions.map(action => (
          <ActionItem key={action.label} {...action} />
        ))}
      </Menu>
    </div>
  );
}

// The flat menu's items, read only once it opens: a table row's choices can cost a pass over the whole table.
type Items = Item[] | (() => Item[]);
function FlatMenu({
  label,
  items,
  selectionMode,
  value,
  onChange,
  onAction,
  searchLabel
}: {
  label: string;
  items: Items;
  selectionMode: 'none' | 'single' | 'multiple';
  value?: string | string[];
  onChange?: (key: string) => void;
  onAction?: (key: string) => void;
  searchLabel?: string;
}) {
  const list = typeof items === 'function' ? items() : items;
  const long = !!searchLabel && longList(list.length);
  const menu = (
    <Menu
      aria-label={label}
      aria-labelledby=""
      className={long ? 'rp-menu-scroll' : undefined}
      selectionMode={selectionMode}
      disallowEmptySelection={selectionMode === 'single'}
      selectedKeys={value == null ? undefined : typeof value === 'string' ? [value] : value}
      onSelectionChange={onChange && pickMenuKey(onChange)}
      // Several choices are picked one after another, so the menu stays open, as S2's does.
      shouldCloseOnSelect={selectionMode === 'multiple' ? false : undefined}
      onAction={onAction && (key => onAction(String(key)))}
    >
      {list.map(item => (
        <MenuChoice key={item.id} item={item} />
      ))}
    </Menu>
  );
  return long ? <LazySearchList label={searchLabel}>{menu}</LazySearchList> : menu;
}

type NotFlat = {items?: never; selectionMode?: never; value?: never; onChange?: never};
type NoActions = {actions?: never};
// Explicit menu names clear MenuTrigger's inherited aria-labelledby, so they can differ from the trigger.
// A menu of choices: flat, in titled sections each with its own selection, or as rows that each open a submenu of
// sections. A flat menu marks one choice (`selectionMode` single, the default) or several (`multiple`, each pick
// toggling one through `onAction`); with neither `value` nor `selectionMode` it is an action menu that only runs
// `onAction`. `onAction` hears every pick, including one of the already chosen item, for menus where picking it again
// clears it. With `searchLabel`, naming its filter field by what it filters (a submenu names its own), a list of
// user data longer than twelve items can be filtered, as the node menus are; a shorter list stays plain.
export function ChoiceMenu({
  items,
  selectionMode,
  value,
  onChange,
  sections,
  submenus,
  actions,
  onAction,
  searchLabel,
  triggerLabel,
  ...props
}: Omit<MenuButtonProps, 'content'> & {searchLabel?: string; triggerLabel?: string} & (
    | {
        items: Items;
        selectionMode?: 'single';
        value: string;
        onChange: (key: string) => void;
        onAction?: (key: string) => void;
        sections?: never;
        submenus?: never;
        actions?: never;
      }
    | (NoActions & {
        items: Items;
        selectionMode: 'multiple';
        value: string[];
        onAction: (key: string) => void;
        onChange?: never;
        sections?: never;
        submenus?: never;
      })
    | (NoActions & {items: Items; onAction: (key: string) => void; selectionMode?: never; value?: never; onChange?: never; sections?: never; submenus?: never})
    | (NotFlat & {sections: ChoiceSection[] | (() => ChoiceSection[]); actions?: ChoiceAction[]; onAction?: (key: string) => void; submenus?: never})
    | (NotFlat & {submenus: SubmenuEntries | (() => SubmenuEntries); actions?: ChoiceAction[]; onAction?: never; sections?: never})
  )) {
  // A list read only once the menu opens is not counted ahead; its search loads when it first opens long.
  const long = sections
    ? Array.isArray(sections) && longList(itemCount(sections))
    : submenus
      ? Array.isArray(submenus) && submenus.some(submenu => 'sections' in submenu && !!submenu.searchLabel && longList(itemCount(submenu.sections)))
      : Array.isArray(items) && longList(items.length);
  // Whether the menu opening now lists enough to get its search, read as it opens since a lazy list is not counted ahead.
  const sheet = () => {
    if (submenus)
      return (typeof submenus === 'function' ? submenus() : submenus).some(
        submenu => 'sections' in submenu && !!submenu.searchLabel && longList(itemCount(submenu.sections))
      );
    if (sections) return !!searchLabel && longList(itemCount(typeof sections === 'function' ? sections() : sections));
    return !!searchLabel && longList((typeof items === 'function' ? items() : (items ?? [])).length);
  };
  return (
    <MenuButton
      {...props}
      label={triggerLabel ?? props.label}
      sheet={props.sheet ?? sheet}
      onIntent={props.onIntent ?? (searchLabel && long ? preloadSearchList : undefined)}
      content={
        submenus ? (
          <SubmenuMenu label={props.label} submenus={submenus} actions={actions} />
        ) : sections ? (
          <SectionMenu label={props.label} sections={sections} onAction={onAction} searchLabel={searchLabel} actions={actions} />
        ) : (
          <FlatMenu
            label={props.label}
            items={items}
            selectionMode={selectionMode ?? (value == null ? 'none' : 'single')}
            value={value}
            onChange={onChange}
            onAction={onAction}
            searchLabel={searchLabel}
          />
        )
      }
    />
  );
}
