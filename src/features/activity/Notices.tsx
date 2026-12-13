import {columns, Light, Link} from '../../ui/ui';
import type {NoticeRow} from './view';

export function NoticeList({rows, label}: {rows: NoticeRow[]; label: string}) {
  return (
    <div className="rp-list rp-list-labeled rp-columns" role="list" aria-label={label} style={columns(rows.length)}>
      {rows.map(row => (
        <div key={row.id} role="listitem" className="rp-row">
          <Light small tone={row.tone}>
            {row.kindText}
          </Light>
          {row.action ? (
            /* The action ends the summary's line, so the row keeps the list's two columns. */
            <span className="rp-cluster nowrap">
              <span className="rp-note rp-grow">{row.summaryText}</span>
              <Link appearance="button" quiet small href={row.action.href}>
                {row.action.label}
              </Link>
            </span>
          ) : (
            <span className="rp-note rp-grow">{row.summaryText}</span>
          )}
        </div>
      ))}
    </div>
  );
}
