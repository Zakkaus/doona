import {useCallback, useEffect, useEffectEvent, useRef, useState, useSyncExternalStore, type PointerEvent} from 'react';
import {createPortal} from 'react-dom';
import {pointerPosition} from './interaction';
import {useContentSize} from '../hooks';
import {NodeName} from '../NodeName';

type TipTable = {head: string[]; rows: Array<{swatch: string; cells: string[]}>};
const sameTable = (a?: TipTable, b?: TipTable) => a === b || (!!a && !!b && JSON.stringify(a) === JSON.stringify(b));
type Tip = {
  x: number;
  y: number;
  width: number;
  lines: string[];
  nodeName?: boolean;
  label?: string;
  // In place of the lines, a table: a header row whose first cell is the time, then a row per series, its name and
  // swatch first.
  table?: TipTable;
  bounds?: {x: number; y: number; width: number; height: number};
  // The chart's place in the viewport, for a tip drawn over the page rather than inside its card.
  origin?: {x: number; y: number};
};

const same = (a: Tip | null, b: Tip | null) =>
  a === b ||
  (!!a &&
    !!b &&
    a.x === b.x &&
    a.y === b.y &&
    a.width === b.width &&
    a.label === b.label &&
    a.nodeName === b.nodeName &&
    a.bounds?.x === b.bounds?.x &&
    a.bounds?.y === b.bounds?.y &&
    a.bounds?.height === b.bounds?.height &&
    a.bounds?.width === b.bounds?.width &&
    a.origin?.x === b.origin?.x &&
    a.origin?.y === b.origin?.y &&
    sameTable(a.table, b.table) &&
    a.lines.length === b.lines.length &&
    a.lines.every((line, i) => line === b.lines[i]));

// The tip's state lives outside the chart and only `ChartTip` subscribes to it, so a pointer move re-renders the tip
// and not the chart that holds it.
function tipStore() {
  let current: Tip | null = null;
  const listeners = new Set<() => void>();
  return {
    get: () => current,
    set(next: Tip | null) {
      if (same(current, next)) return;
      current = next;
      listeners.forEach(listener => listener());
    },
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => void listeners.delete(listener);
    }
  };
}
type TipStore = ReturnType<typeof tipStore>;

// The box the tip must stay inside, relative to the chart: the padding box of its card or of the nearest ancestor that
// clips, within the viewport.
export function tipBounds(own: HTMLElement) {
  let clip = own.parentElement;
  while (clip && !clip.classList.contains('rp-card') && getComputedStyle(clip).overflow === 'visible') clip = clip.parentElement;
  const at = own.getBoundingClientRect();
  const {clientWidth, clientHeight} = document.documentElement;
  const box = clip?.getBoundingClientRect();
  const [left, top] = box ? [Math.max(0, box.left + clip!.clientLeft), Math.max(0, box.top + clip!.clientTop)] : [0, 0];
  const [right, bottom] = box
    ? [Math.min(clientWidth, box.left + clip!.clientLeft + clip!.clientWidth), Math.min(clientHeight, box.top + clip!.clientTop + clip!.clientHeight)]
    : [clientWidth, clientHeight];
  return {x: left - at.left, y: top - at.top, width: Math.max(0, right - left), height: Math.max(0, bottom - top)};
}

// The viewport, relative to the chart, and the chart's place in it: a tip over the page is never cut off by the card
// that clips the chart, and does not cover the card's header in a short plot.
export function tipOverlay(own: HTMLElement) {
  const at = own.getBoundingClientRect();
  return {
    bounds: {x: -at.left, y: -at.top, width: document.documentElement.clientWidth, height: document.documentElement.clientHeight},
    origin: {x: at.left, y: at.top}
  };
}

export function useChartTip<E extends HTMLElement = HTMLDivElement>() {
  const ref = useRef<E>(null);
  const [tip] = useState(tipStore);
  // The first line names the item, the rest give its figures.
  const at = useCallback(
    (position: {x: number; y: number; width: number}, [label, ...lines]: string[], nodeName?: boolean) => {
      if (ref.current) tip.set({...position, label, lines, nodeName, bounds: tipBounds(ref.current)});
    },
    [tip]
  );
  const show = useCallback(
    (event: PointerEvent, lines: string[], nodeName?: boolean) => {
      if (ref.current) at(pointerPosition(event, ref.current), lines, nodeName);
    },
    [at]
  );
  // A keyboard selection: the tip opens at the item's centre.
  const showFor = useCallback(
    (item: Element | undefined, lines: string[], nodeName?: boolean) => {
      const own = ref.current?.getBoundingClientRect();
      const box = item?.getBoundingClientRect();
      if (own && box) at({x: box.left + box.width / 2 - own.left, y: box.top + box.height / 2 - own.top, width: own.width}, lines, nodeName);
    },
    [at]
  );
  const hide = useCallback(() => tip.set(null), [tip]);
  return {ref, tip, show, showFor, showAt: tip.set, hide};
}

// The hover tip of every chart, in the look of the activity charts' tooltips: it shows the hovered or selected item in
// words beside it, on whichever side has room, wrapped to stay inside its card and the viewport, and announces it.
export function ChartTip({tip: store}: {tip: TipStore}) {
  const tip = useSyncExternalStore(store.subscribe, store.get);
  return tip?.bounds ? <BoundedTip tip={tip} bounds={tip.bounds} /> : null;
}

const exactSize = (value: number) => value;
function BoundedTip({tip, bounds}: {tip: Tip; bounds: NonNullable<Tip['bounds']>}) {
  const [ref, size] = useContentSize<HTMLDivElement>(exactSize);
  const [dismissed, setDismissed] = useState<{x: number; y: number} | null>(null);
  const shown = !(dismissed?.x === tip.x && dismissed?.y === tip.y);
  // Escape closes the tip first, and only the tip: a dialog around the chart stays open. In a chart that takes keys the
  // chart's own selection closes it, with the tip, so one Escape ends both and the next reaches the dialog.
  const keydown = useEffectEvent((event: KeyboardEvent) => {
    if (event.key !== 'Escape' || !shown || (event.target as Element | null)?.closest?.('[data-chart-keys]')) return;
    event.stopPropagation();
    setDismissed({x: tip.x, y: tip.y});
  });
  useEffect(() => {
    document.addEventListener('keydown', keydown, true);
    return () => document.removeEventListener('keydown', keydown, true);
  }, []);
  if (dismissed && (dismissed.x !== tip.x || dismissed.y !== tip.y)) setDismissed(null);
  // Open after the point across and above it, or on the other side where that runs out of room; then keep the whole
  // tip inside the bounds, since with a tall tip in a short card neither side may fit.
  const place = (coordinate: number, dimension: number, start: number, length: number, before: boolean) => {
    const [early, late] = [coordinate - dimension - 10, coordinate + 10];
    const open = before ? (early < start ? late : early) : late + dimension > start + length ? early : late;
    return Math.max(start, Math.min(open, start + length - dimension));
  };
  const x = place(tip.x, size?.width ?? 0, bounds.x, bounds.width, false) + (tip.origin?.x ?? 0);
  const y = place(tip.y, size?.height ?? 0, bounds.y, bounds.height, true) + (tip.origin?.y ?? 0);
  const box = (
    <div
      ref={ref}
      className="rp-charttip-bounded"
      style={{
        visibility: size && shown ? 'visible' : 'hidden',
        pointerEvents: 'none',
        position: tip.origin ? 'fixed' : 'absolute',
        zIndex: 'var(--rp-z-tooltip)',
        top: 0,
        left: 0,
        transform: `translate(${x}px, ${y}px)`
      }}
    >
      {/* Never wider than the bounds, so a narrow card wraps it instead of cutting it off. */}
      <div role="status" aria-live="polite" className="rp-boundedtip" style={{maxInlineSize: bounds.width}}>
        {tip.table ? (
          <table>
            <thead>
              <tr>
                {tip.table.head.map((cell, index) => (
                  <th key={index} scope="col">
                    {cell}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {tip.table.rows.map(({swatch, cells: [name, ...values]}) => (
                <tr key={name}>
                  <th scope="row">
                    <span className="sw" style={{background: swatch}} />
                    {name}
                  </th>
                  {values.map((value, index) => (
                    <td key={index}>{value}</td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        ) : (
          <>
            <p>{tip.nodeName && tip.label ? <NodeName name={tip.label} /> : tip.label}</p>
            <ul>
              {tip.lines.map((line, index) => (
                <li key={index}>{line}</li>
              ))}
            </ul>
          </>
        )}
      </div>
    </div>
  );
  return tip.origin ? createPortal(box, document.body) : box;
}
