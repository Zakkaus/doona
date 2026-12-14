import {useChartDescription} from './description';
import {useLayoutEffect, useRef, useState, type ReactNode} from 'react';
import {heatTone} from './layout';
import {ChartTip, useChartTip} from './tip';
import {useSelection} from './interaction';

type HeatRow = {id: string; label: ReactNode; color: string; counts: number[]; titles: string[]};

// Rows by category, columns by time: a cell's tone says how busy that row was then, against the row's own busiest
// moment, so three errors stand out beside a thousand info records; its title gives the count in words. With `shared`
// every row is measured against the busiest cell of all, as the hours of one quantity are.
export function Heatmap({label, rows, columns, shared = false}: {label: string; rows: HeatRow[]; columns: string[]; shared?: boolean}) {
  const describedBy = useChartDescription();
  const {ref: tipRef, tip: tipState, show: showTip, showFor, hide: hideTip} = useChartTip();
  // The arrow keys read the cells row by row.
  const selection = useSelection(
    rows.length * columns.length,
    i => {
      const row = rows[Math.floor(i / columns.length)];
      showFor(tipRef.current?.querySelectorAll('.cells .cell')[i], [row.titles[i % columns.length]]);
    },
    hideTip,
    tipState
  );
  // Three marks keep 16px between them; where a longer time, such as one with AM or PM, leaves less, the middle mark
  // gives way, and every cell's title still tells its time.
  const ends = useRef<HTMLDivElement>(null);
  const [crowded, setCrowded] = useState(false);
  useLayoutEffect(() => {
    const element = ends.current;
    if (!element) return;
    const measure = () => {
      const [first, middle, last] = [...element.children].map(mark => mark.getBoundingClientRect());
      setCrowded(last !== undefined && (middle!.left - first!.right < 16 || last.left - middle!.right < 16));
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    return () => observer.disconnect();
  }, [columns]);
  return (
    <div
      className="rp-heatmap rp-chart-hover"
      ref={tipRef}
      {...selection}
      // eslint-disable-next-line jsx-a11y/no-noninteractive-tabindex -- the arrow keys read the cells one at a time
      tabIndex={0}
      role="group"
      aria-label={label}
      aria-describedby={describedBy}
      style={{['--cols' as string]: columns.length, ['--rows' as string]: rows.length}}
    >
      {rows.map(row => {
        const peak = shared ? Math.max(...rows.flatMap(other => other.counts)) : Math.max(...row.counts);
        return (
          <div key={row.id} className="row">
            <div className="head">{row.label}</div>
            <div className="cells">
              {row.counts.map((count, i) => (
                <span
                  key={i}
                  className={'cell t' + heatTone(count, peak)}
                  style={{['--tone' as string]: row.color}}
                  onPointerMove={event => showTip(event, [row.titles[i]])}
                  role="img"
                  aria-label={row.titles[i]}
                />
              ))}
            </div>
          </div>
        );
      })}
      {columns.length > 0 && (
        <div className="row times" aria-hidden="true">
          <div className="head" />
          <div className="ends" ref={ends}>
            <span>{columns[0]}</span>
            {columns.length > 2 && <span className={crowded ? 'gone' : undefined}>{columns[Math.floor(columns.length / 2)]}</span>}
            {columns.length > 1 && <span>{columns[columns.length - 1]}</span>}
          </div>
        </div>
      )}
      <ChartTip tip={tipState} />
    </div>
  );
}
