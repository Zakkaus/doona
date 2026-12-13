import {useEffect, useLayoutEffect, useRef, type PointerEvent} from 'react';
import {useFocusRing, useMove} from 'react-aria';

// One of a card's sizes: a width carries its fraction of the section.
type ResizeOption = {value: string; label: string; fraction?: number};
export type ResizeAxis = {label: string; value: string; options: ResizeOption[]; onChange: (option: ResizeOption) => void};

// A dashboard card's edge handles in edit mode: the inline-end edge sets the width, the bottom edge the height step.
// A drag snaps to the nearest step and applies it at once, so the card and its neighbours reflow under the pointer;
// a focused handle steps with the arrow keys, mirrored for right-to-left. Phones have no width handle: their cards take
// the full width, or half for a value tile.
export function DashboardResize({width, height}: {width: ResizeAxis; height?: ResizeAxis}) {
  return (
    <>
      <Handle axis={width} edge="width" />
      {height && <Handle axis={height} edge="height" />}
    </>
  );
}

// The geometry of a width step: a fraction of the grid's visible width and one gap less, snapped to sixths below the
// twelve-column width (see dashboard.css).
function widthsOf(cell: HTMLElement, options: ResizeOption[]) {
  const section = cell.closest<HTMLElement>('.rp-dash-section')!;
  const style = getComputedStyle(section);
  const snap = Number.parseFloat(style.getPropertyValue('--rp-dash-snap')) || 12;
  const gap = Number.parseFloat(style.getPropertyValue('--rp-dash-gap')) || 0;
  const visible = section.getBoundingClientRect().width + Math.min(0, Number.parseFloat(style.marginInlineStart) || 0);
  return options.map(option => {
    const fraction = option.fraction ?? 1;
    const share = snap >= 12 ? fraction : Math.ceil(fraction * snap - 1e-6) / snap;
    return share * (visible + gap) - gap;
  });
}
// The step whose width is nearest `target`; the narrower wins a tie, as two widths that snap to one do.
const nearest = (sizes: number[], target: number) =>
  sizes.reduce((best, size, at) => (Math.abs(size - target) < Math.abs(sizes[best] - target) - 0.5 ? at : best), 0);

// One keydown listener serves every handle on the page. The card's grid row takes arrow keys before its children
// do, so it listens ahead of the row, at the window in the capture phase, and hands a key to the focused handle.
const handlers = new Map<EventTarget, (event: KeyboardEvent) => void>();
const onKey = (event: KeyboardEvent) => event.target && handlers.get(event.target)?.(event);
function listen(node: HTMLElement, handler: (event: KeyboardEvent) => void) {
  if (!handlers.size) addEventListener('keydown', onKey, true);
  handlers.set(node, handler);
  return () => {
    handlers.delete(node);
    if (!handlers.size) removeEventListener('keydown', onKey, true);
  };
}

// A handle is a slider over the axis's steps in their order. Its value text names the step.
function Handle({axis, edge}: {axis: ResizeAxis; edge: 'width' | 'height'}) {
  const ref = useRef<HTMLDivElement>(null);
  const drag = useRef<{start: number; size: number; travel: number; sizes: number[]; step: number; index: number} | null>(null);
  const {focusProps, isFocusVisible} = useFocusRing();
  const cell = () => ref.current!.closest<HTMLElement>('.rp-dashboard-cell')!;
  const rtl = () => getComputedStyle(ref.current!).direction === 'rtl';
  const current = Math.max(
    0,
    axis.options.findIndex(option => option.value === axis.value)
  );
  const next = (forward: boolean) => Math.max(0, Math.min(axis.options.length - 1, current + (forward ? 1 : -1)));
  const choose = (index: number) => {
    if (drag.current) drag.current.index = index;
    if (axis.options[index].value !== axis.value) axis.onChange(axis.options[index]);
  };
  const {moveProps} = useMove({
    onMoveStart: () => {
      const box = cell().getBoundingClientRect();
      // A height step has no size to aim at before it renders, so the pointer moves one step per --rp-space-16.
      const step = Number.parseFloat(getComputedStyle(cell()).getPropertyValue('--rp-space-16')) || 1;
      const sizes = edge === 'width' ? widthsOf(cell(), axis.options) : [];
      drag.current = {start: current, size: edge === 'width' ? box.width : box.height, travel: 0, sizes, step, index: current};
      cell().dataset.resizing = '';
    },
    onMove: ({deltaX, deltaY, pointerType}) => {
      const d = drag.current;
      if (!d || pointerType === 'keyboard') return;
      d.travel += edge === 'width' ? deltaX * (rtl() ? -1 : 1) : deltaY;
      const index =
        edge === 'width' ? nearest(d.sizes, d.size + d.travel) : Math.max(0, Math.min(axis.options.length - 1, d.start + Math.round(d.travel / d.step)));
      if (index !== d.index) choose(index);
    },
    onMoveEnd: () => {
      drag.current = null;
      delete cell().dataset.resizing;
    }
  });
  const keys = useRef((_: KeyboardEvent) => {});
  useLayoutEffect(() => {
    keys.current = event => {
      const forward = edge === 'width' ? (rtl() ? 'ArrowLeft' : 'ArrowRight') : 'ArrowDown';
      const back = edge === 'width' ? (rtl() ? 'ArrowRight' : 'ArrowLeft') : 'ArrowUp';
      if (event.key !== forward && event.key !== back) return;
      event.preventDefault();
      event.stopPropagation();
      choose(next(event.key === forward));
    };
  });
  useEffect(() => listen(ref.current!, event => keys.current(event)), []);
  return (
    <div
      ref={ref}
      role="slider"
      tabIndex={0}
      {...focusProps}
      {...moveProps}
      // The card's row is draggable; a press here starts a resize, never a move or a selection.
      onPointerDown={(event: PointerEvent<HTMLDivElement>) => {
        event.preventDefault();
        event.stopPropagation();
        moveProps.onPointerDown?.(event);
      }}
      className="rp-dashboard-resize rp-grip"
      data-edge={edge}
      data-focus-visible={isFocusVisible || undefined}
      aria-label={axis.label}
      aria-orientation={edge === 'width' ? 'horizontal' : 'vertical'}
      aria-valuemin={0}
      aria-valuemax={axis.options.length - 1}
      aria-valuenow={current}
      aria-valuetext={axis.options[current]?.label}
    />
  );
}
