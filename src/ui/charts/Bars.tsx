import {useChartDescription} from './description';
import {ChartTip, useChartTip} from './tip';

// One column per period, its parts stacked from the baseline in their series' colours, against the busiest period's
// total. A period with nothing recorded keeps its place, and its title says so; the axis marks the first, middle and
// last period.
export type BarColumn = {id: string; values: number[]; title: string[]};
export function Bars({label, columns, colors, marks}: {label: string; columns: BarColumn[]; colors: readonly string[]; marks: string[]}) {
  const describedBy = useChartDescription();
  const {ref, tip, show, hide} = useChartTip();
  const peak = Math.max(0, ...columns.map(column => column.values.reduce((sum, value) => sum + value, 0)));
  return (
    <div className="rp-bars rp-chart-hover" ref={ref} onPointerLeave={hide} role="group" aria-label={label} aria-describedby={describedBy}>
      <div className="plot">
        {columns.map(column => (
          <span key={column.id} className="column" role="img" aria-label={column.title.join(', ')} onPointerMove={event => show(event, column.title)}>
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
