import {useState, type KeyboardEvent, type PointerEvent} from 'react';

export function pointerPosition(event: PointerEvent, target: Element, viewport?: {width: number; height: number}) {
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

export function useSelection(count: number, select: (index: number, y?: number) => void, hide: () => void) {
  const [keyboardIndex, setKeyboardIndex] = useState<number | null>(null);
  const [focused, setFocused] = useState(false);
  const [active, setActive] = useState(false);
  // A poll can leave fewer samples than the stored index; the keys then start over as if nothing were chosen.
  const current = keyboardIndex !== null && keyboardIndex < count ? keyboardIndex : null;
  return {
    'data-chart-keys': '',
    onFocus: () => {
      setFocused(true);
      if (current === null && count) {
        setKeyboardIndex(0);
        setActive(true);
        select(0);
      }
    },
    onBlur: () => {
      setFocused(false);
      setActive(false);
      hide();
    },
    onPointerLeave: () => {
      if (!focused) hide();
    },
    onKeyDown: (event: KeyboardEvent<Element>) => {
      // A shown value takes the Escape; with none shown it passes on, as to a dialog around the chart.
      if (!['ArrowRight', 'ArrowLeft', 'Enter', 'Escape'].includes(event.key) || (event.key === 'Escape' && !active)) return;
      event.preventDefault();
      if (event.key === 'Escape') {
        event.stopPropagation();
        setActive(false);
        hide();
        return;
      }
      if (event.key === 'Enter') {
        if (current === null) return;
        if (active) hide();
        else select(current);
        setActive(!active);
        return;
      }
      const next = current === null ? (event.key === 'ArrowRight' ? 0 : count - 1) : current + (event.key === 'ArrowRight' ? 1 : -1);
      if (next < 0 || next >= count) return;
      setKeyboardIndex(next);
      setActive(true);
      select(next);
    }
  };
}
