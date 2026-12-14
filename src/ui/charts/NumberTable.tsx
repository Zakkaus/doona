// A chart's figures as a table: one period or item a row, its name first and its figures in the columns after it. The
// header stays at the top while the rows scroll within the height the card holds, so the table never grows the card.
export type NumberRow = {id: string; cells: string[]};
export function NumberTable({label, columns, rows}: {label: string; columns: string[]; rows: NumberRow[]}) {
  return (
    // eslint-disable-next-line jsx-a11y/no-noninteractive-tabindex -- The named region supports keyboard scrolling.
    <div className="rp-numtable" role="region" aria-label={label} tabIndex={0}>
      <table aria-label={label}>
        <thead>
          <tr>
            {columns.map(column => (
              <th key={column} scope="col">
                {column}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map(row => (
            <tr key={row.id}>
              {row.cells.map((cell, i) =>
                i === 0 ? (
                  <th key={i} scope="row">
                    {cell}
                  </th>
                ) : (
                  <td key={i}>{cell}</td>
                )
              )}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
