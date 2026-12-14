import {useEffectEvent, useLayoutEffect} from 'react';
import {useChartDescription} from './description';
import {ChartTip, useChartTip} from './tip';
import {usePin, useSelection} from './interaction';

// One column per period, its parts stacked from the baseline in their series' colours, against the busiest period's
// total. A period with nothing recorded keeps its place, and its title says so; the axis marks the first, middle and
// last period. With `compare`, a press or Enter pins a column and the tip of another compares the two, its lines from
// `compare(pinned, other)`, until Escape or a press on the pinned column.
export type BarColumn = {id: string; values: number[]; title: string[]};
export function Bars({
  label,
  columns,
  colors,
  marks,
  compare
}: {
  label: string;
  columns: BarColumn[];
  colors: readonly string[];
  marks: string[];
  compare?: (pinned: number, other: number) => string[];
}) {
  const describedBy = useChartDescription();
  const {ref, tip, show, showFor, hide} = useChartTip();
  const pin = usePin(columns.map(column => column.id));
  const pinned = compare ? pin.pinned : null;
  const linesOf = (i: number) => (pinned !== null && i !== pinned ? compare!(pinned, i) : columns[i].title);
  const columnAt = (i: number) => ref.current?.querySelectorAll('.column')[i];
  // While a column is pinned the tip stays: on the last column pressed, or on the pin, when the pointer or focus leaves.
  const showPinned = () => {
    if (pinned === null) return hide();
    const at = pin.marked ?? pinned;
    showFor(columnAt(at), linesOf(at));
  };
  const placePinned = useEffectEvent(showPinned);
  useLayoutEffect(() => {
    if (pinned === null) return;
    placePinned();
    return () => hide();
  }, [pinned, pin.marked, hide]);
  const selection = useSelection(columns.length, i => showFor(columnAt(i), linesOf(i)), showPinned, tip, compare && pin.keys);
  const peak = Math.max(0, ...columns.map(column => column.values.reduce((sum, value) => sum + value, 0)));
  return (
    // eslint-disable-next-line jsx-a11y/no-noninteractive-tabindex -- the arrow keys read the columns one at a time
    <div className="rp-bars rp-chart-hover" ref={ref} {...selection} tabIndex={0} role="group" aria-label={label} aria-describedby={describedBy}>
      <div className="plot">
        {columns.map((column, index) => (
          // eslint-disable-next-line jsx-a11y/click-events-have-key-events, jsx-a11y/no-noninteractive-element-interactions -- the chart's Enter pins the keyed column as a press does
          <span
            key={column.id}
            className="column"
            role="img"
            aria-label={column.title.join(', ')}
            data-pinned={index === pinned || undefined}
            onPointerMove={event => show(event, linesOf(index))}
            onClick={compare && (() => pin.press(index))}
          >
            {column.values.map((value, i) => (
              <span key={i} className="part" style={{['--part' as string]: peak ? value / peak : 0, ['--tone' as string]: colors[i % colors.length]}} />
            ))}
          </span>
        ))}
      </div>
      {marks.length > 0 && (
        <div className="marks" aria-hidden="true">
          {marks.map((mark, i) => (
            <span key={i}>{mark}</span>
          ))}
        </div>
      )}
      <ChartTip tip={tip} />
    </div>
  );
}
