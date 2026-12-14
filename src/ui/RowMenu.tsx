import {useCallback, useEffect, useRef, useState, type ReactNode} from 'react';
import {Menu} from 'react-aria-components';
import {Popover} from './Popover';
import {ActionItem, type ChoiceAction} from './Menu';

// What a row's menu offers: its name, and the actions for one row, by the row's id. A table whose row press opens a
// detail passes `open`, which opens that row's.
export type RowMenuActions = {label: string; actions: (id: string, open?: () => void) => ChoiceAction[]};

const holdMs = 500;
const rowOf = (target: EventTarget | null) => (target as Element | null)?.closest?.<HTMLElement>('[role="row"][data-key]') ?? null;

// A row's own menu, a second way to the actions its page already offers: right-click, the ContextMenu key, Shift+F10 or
// a touch held for half a second on a row of `host` opens it beside the row. Every action is bound to the row it opened
// on, never to the selected one. A long press cancels the row's own press, as React Aria's useLongPress does, so it
// opens no detail. Closing returns focus to the row, or to the list when the row has gone. `host` takes the element
// holding the rows; the menu is rendered beside it.
export function useRowMenu(menu: RowMenuActions | undefined): {host: (element: HTMLElement | null) => void; menu: ReactNode} {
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
    const context = (e: MouseEvent) => {
      if (show(e.target)) e.preventDefault();
    };
    const key = (e: KeyboardEvent) => {
      if ((e.key === 'ContextMenu' || (e.key === 'F10' && e.shiftKey)) && show(e.target, true)) {
        e.preventDefault();
        e.stopPropagation();
      }
    };
    let timer = 0;
    let start = {x: 0, y: 0};
    const cancel = () => {
      clearTimeout(timer);
      timer = 0;
    };
    const down = (e: PointerEvent) => {
      cancel();
      if (e.pointerType !== 'touch') return;
      start = {x: e.clientX, y: e.clientY};
      const {target, pointerId} = e;
      timer = window.setTimeout(() => {
        timer = 0;
        if (show(target)) target?.dispatchEvent(new PointerEvent('pointercancel', {bubbles: true, pointerId, pointerType: 'touch'}));
      }, holdMs);
    };
    const move = (e: PointerEvent) => {
      if (timer && Math.hypot(e.clientX - start.x, e.clientY - start.y) > 10) cancel();
    };
    const listeners = [
      ['contextmenu', context],
      ['keydown', key],
      ['pointerdown', down],
      ['pointermove', move],
      ['pointerup', cancel],
      ['pointercancel', cancel],
      ['scroll', cancel]
    ] as const;
    for (const [type, listener] of listeners) el.addEventListener(type, listener as EventListener, true);
    return () => {
      cancel();
      for (const [type, listener] of listeners) el.removeEventListener(type, listener as EventListener, true);
    };
  }, [el, on]);
  if (!open || !menu) return {host, menu: null};
  const close = () => {
    const row = el?.querySelector<HTMLElement>(`[role="row"][data-key="${CSS.escape(open.id)}"]`);
    (row ?? el?.querySelector<HTMLElement>('[role="grid"], [role="treegrid"]'))?.focus({preventScroll: true});
    setOpen(null);
  };
  return {
    host,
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
