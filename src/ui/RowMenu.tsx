import {useCallback, useEffect, useRef, useState, type ReactNode} from 'react';
import {Menu} from 'react-aria-components';
import {useT} from '../i18n';
import {Popover} from './Popover';
import {ActionItem, type ChoiceAction} from './Menu';
import {Button} from './Button';
import MoreHorizontal from './icons/MoreHorizontal';

// What a row's menu offers: its name, and the actions for one row, by the row's id. A table whose row press opens a
// detail passes `open`, which opens that row's. With `button` every row also shows the menu's own button, at the end of
// its actions column or its phone card, so the menu is found without knowing the right-click or the long press.
export type RowMenuActions = {label: string; actions: (id: string, open?: () => void) => ChoiceAction[]; button?: boolean};

const holdMs = 500;
const rowOf = (target: EventTarget | null) => (target as Element | null)?.closest?.<HTMLElement>('[role="row"][data-key]') ?? null;

// A row's own menu, a second way to the actions its page already offers: right-click, the ContextMenu key, Shift+F10 or
// a touch held for half a second on a row of `host` opens it beside the row. Every action is bound to the row it opened
// on, never to the selected one. A long press, held by the timer or reported by the browser's own contextmenu, opens the
// menu once per touch and cancels the row's own press, as React Aria's useLongPress does, so it opens no detail. Once
// the menu has gone, focus returns to the row while it is in view, otherwise to the list. `host` takes the element
// holding the rows; the menu is rendered beside it.
export function useRowMenu(menu: RowMenuActions | undefined): {
  host: (element: HTMLElement | null) => void;
  menu: ReactNode;
  trigger: ((id: string) => ReactNode) | null;
} {
  const [el, setEl] = useState<HTMLElement | null>(null);
  // A ref callback runs again with every render that recreates it; keeping the last element ends that loop.
  const host = useCallback((element: HTMLElement | null) => {
    if (element) setEl(element);
  }, []);
  const [open, setOpen] = useState<{id: string; at: Element; items: ChoiceAction[]; keyboard?: boolean} | null>(null);
  const latest = useRef(menu);
  useEffect(() => {
    latest.current = menu;
  });
  const on = !!menu;
  // The row's ⋯ button: it opens the same menu beside itself.
  const trigger = useCallback(
    (id: string) => (
      <RowMenuButton
        onOpen={at => {
          const items = latest.current?.actions(id) ?? [];
          if (items.length) setOpen({id, at, items});
        }}
      />
    ),
    []
  );
  useEffect(() => {
    if (!el || !on) return;
    const show = (target: EventTarget | null, keyboard?: boolean) => {
      const row = rowOf(target);
      const id = row?.dataset.key;
      const items = id ? (latest.current?.actions(id) ?? []) : [];
      if (!row || !items.length) return false;
      setOpen({id: id!, at: (target as Element).closest('[role="gridcell"], [role="rowheader"]') ?? row, items, keyboard});
      return true;
    };
    // The touch in progress: where it started, and whether its long press has opened the menu.
    let timer = 0;
    let touch: {x: number; y: number; target: EventTarget | null; pointerId: number; held: boolean} | null = null;
    const cancel = () => {
      clearTimeout(timer);
      timer = 0;
    };
    const hold = () => {
      cancel();
      if (!touch || touch.held) return !!touch;
      touch.held = true;
      if (!show(touch.target)) return false;
      touch.target?.dispatchEvent(new PointerEvent('pointercancel', {bubbles: true, pointerId: touch.pointerId, pointerType: 'touch'}));
      return true;
    };
    const context = (e: MouseEvent) => {
      if (touch ? hold() : show(e.target)) e.preventDefault();
    };
    const key = (e: KeyboardEvent) => {
      if ((e.key === 'ContextMenu' || (e.key === 'F10' && e.shiftKey)) && show(e.target, true)) {
        e.preventDefault();
        e.stopPropagation();
      }
    };
    const down = (e: PointerEvent) => {
      cancel();
      touch = e.pointerType === 'touch' ? {x: e.clientX, y: e.clientY, target: e.target, pointerId: e.pointerId, held: false} : null;
      if (touch) timer = window.setTimeout(hold, holdMs);
    };
    const move = (e: PointerEvent) => {
      if (touch && !touch.held && Math.hypot(e.clientX - touch.x, e.clientY - touch.y) > 10) {
        cancel();
        touch = null;
      }
    };
    // The touch ends with the browser's own pointerup or pointercancel, not with the one `hold` sends.
    const end = (e: PointerEvent) => {
      if (!e.isTrusted) return;
      cancel();
      touch = null;
    };
    const listeners = [
      ['contextmenu', context],
      ['keydown', key],
      ['pointerdown', down],
      ['pointermove', move],
      ['pointerup', end],
      ['pointercancel', end],
      ['scroll', cancel]
    ] as const;
    for (const [type, listener] of listeners) el.addEventListener(type, listener as EventListener, true);
    return () => {
      cancel();
      for (const [type, listener] of listeners) el.removeEventListener(type, listener as EventListener, true);
    };
  }, [el, on]);
  // The row the closed menu belongs to: focus goes back once the menu has unmounted and React Aria has lifted `inert`.
  const closed = useRef<string | null>(null);
  useEffect(() => {
    const id = closed.current;
    if (id === null || open || !el) return;
    closed.current = null;
    // An action that moved focus on, as into a dialog it opened, keeps it there.
    const active = document.activeElement;
    if (active && active !== document.body && !el.contains(active)) return;
    const list = el.matches('[role="grid"], [role="treegrid"]') ? el : el.querySelector<HTMLElement>('[role="grid"], [role="treegrid"]');
    const row = el.querySelector<HTMLElement>(`[role="row"][data-key="${CSS.escape(id)}"]`);
    const at = row?.getBoundingClientRect();
    const box = (list ?? el).getBoundingClientRect();
    (at && at.bottom > box.top && at.top < box.bottom ? row : list)?.focus({preventScroll: true});
  }, [open, el]);
  const button = menu?.button ? trigger : null;
  if (!open || !menu) return {host, menu: null, trigger: button};
  const close = () => {
    closed.current = open.id;
    setOpen(null);
  };
  return {
    host,
    trigger: button,
    menu: (
      <Popover className="rp-list-popover" triggerRef={{current: open.at}} isOpen onOpenChange={isOpen => !isOpen && close()}>
        {/* eslint-disable-next-line jsx-a11y/no-autofocus -- the menu takes focus; opened from the keyboard, on its first action */}
        <Menu aria-label={menu.label} autoFocus={open.keyboard ? 'first' : true} onClose={close}>
          {open.items.map(action => (
            <ActionItem key={action.label} {...action} />
          ))}
        </Menu>
      </Popover>
    )
  };
}

// A row's ⋯ button, with its name as its tip; the menu opens beside it.
function RowMenuButton({onOpen}: {onOpen: (at: Element) => void}) {
  const t = useT();
  const ref = useRef<HTMLSpanElement>(null);
  return (
    <span ref={ref} className="rp-row-menu">
      <Button small quiet icon label={t('ui.moreActions')} onPress={() => ref.current && onOpen(ref.current.querySelector('button') ?? ref.current)}>
        <MoreHorizontal />
      </Button>
    </span>
  );
}
