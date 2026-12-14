import {useEffect, useState, type KeyboardEvent, type PointerEvent} from 'react';

// A click passes as well: React's mouse event carries no pointer type, so its coordinates keep their precision.
export function pointerPosition(
  event: Pick<PointerEvent, 'clientX' | 'clientY'> & {pointerType?: string},
  target: Element,
  viewport?: {width: number; height: number}
) {
  const box = target.getBoundingClientRect();
  // SVG charts preserve the previous integer mouse coordinates; HTML tips and touch retain precision.
  const clientX = viewport && event.pointerType === 'mouse' ? Math.floor(event.clientX) : event.clientX;
  const clientY = viewport && event.pointerType === 'mouse' ? Math.floor(event.clientY) : event.clientY;
  const x = clientX - box.left;
  const y = clientY - box.top;
  return viewport
    ? {x: Math.round((x * viewport.width) / box.width), y: Math.round((y * viewport.height) / box.height), width: viewport.width}
    : {x, y, width: box.width};
}

// What a chart that pins does with the keys: Enter pins the current item, or compares with or unpins it (`toggle`), and
// Escape unpins first, `clear` saying whether there was a pin to drop.
export type PinKeys = {toggle: (index: number) => void; clear: () => boolean};

// The keys read the items one at a time. Whether a value is shown is read from the tip itself, which the pointer moves
// too, so the keys and the pointer never disagree about what Escape closes. With `pin`, Enter pins in place of
// toggling the tip.
export function useSelection(count: number, select: (index: number, y?: number) => void, hide: () => void, tip: {get: () => unknown}, pin?: PinKeys) {
  const [keyboardIndex, setKeyboardIndex] = useState<number | null>(null);
  const [focused, setFocused] = useState(false);
  // A poll can leave fewer samples than the stored index; the keys then start over as if nothing were chosen.
  const current = keyboardIndex !== null && keyboardIndex < count ? keyboardIndex : null;
  return {
    'data-chart-keys': '',
    onFocus: () => {
      setFocused(true);
      if (current === null && count) {
        setKeyboardIndex(0);
        select(0);
      }
    },
    onBlur: () => {
      setFocused(false);
      hide();
    },
    onPointerLeave: () => {
      if (!focused) hide();
    },
    onKeyDown: (event: KeyboardEvent<Element>) => {
      // A shown value takes the Escape; with none shown it passes on, as to a dialog around the chart.
      const shown = tip.get() !== null;
      if (!['ArrowRight', 'ArrowLeft', 'Enter', 'Escape'].includes(event.key) || (event.key === 'Escape' && !shown)) return;
      event.preventDefault();
      if (event.key === 'Escape') {
        event.stopPropagation();
        if (!pin?.clear()) hide();
        return;
      }
      if (event.key === 'Enter') {
        if (current === null) return;
        if (pin) pin.toggle(current);
        else if (shown) hide();
        else select(current);
        return;
      }
      const next = current === null ? (event.key === 'ArrowRight' ? 0 : count - 1) : current + (event.key === 'ArrowRight' ? 1 : -1);
      if (next < 0 || next >= count) return;
      setKeyboardIndex(next);
      select(next);
    }
  };
}

// A pinned item and the one compared with it, kept by key (a sample's time, a column's id) so a poll that shifts the
// items leaves them on the same ones, and gone once the pinned item is. A press pins an item; with one pinned, a press on
// another compares with it and a press on the pinned one unpins. Escape unpins wherever focus is: in the chart its keys
// do it (`keys`), elsewhere a listener on the page, which keeps the key from a dialog around the chart.
export function usePin<K>(keys: K[]) {
  const [state, setState] = useState<{pin: K; mark: K | null} | null>(null);
  const pinAt = state ? keys.indexOf(state.pin) : -1;
  const markAt = state && state.mark !== null ? keys.indexOf(state.mark) : -1;
  const pinned = pinAt < 0 ? null : pinAt;
  const marked = pinned === null || markAt < 0 ? null : markAt;
  const press = (index: number) => {
    const key = keys[index];
    setState(state => (!state || !keys.includes(state.pin) ? {pin: key, mark: null} : state.pin === key ? null : {pin: state.pin, mark: key}));
  };
  const clear = () => {
    if (pinned === null) return false;
    setState(null);
    return true;
  };
  const on = pinned !== null;
  useEffect(() => {
    if (!on) return;
    const escape = (event: globalThis.KeyboardEvent) => {
      if (event.key !== 'Escape' || (event.target as Element | null)?.closest?.('[data-chart-keys]')) return;
      event.stopPropagation();
      setState(null);
    };
    document.addEventListener('keydown', escape, true);
    return () => document.removeEventListener('keydown', escape, true);
  }, [on]);
  return {pinned, marked, press, keys: {toggle: press, clear} satisfies PinKeys};
}

// The change from one value to another, signed, in the values' own format; a missing value has none.
export function changeText(from: number | null | undefined, to: number | null | undefined, fmt: (value: number) => string) {
  if (from == null || to == null) return '—';
  const change = to - from;
  return change === 0 ? fmt(0) : `${change > 0 ? '+' : '−'}${fmt(Math.abs(change))}`;
}
