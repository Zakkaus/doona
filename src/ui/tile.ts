import type {CSSProperties} from 'react';

// A dashboard card's cell. Its data attributes are the grid's whole layout input, so the editor's cells, which carry
// the same attributes, keep every box the page has. `width` is the card's twelfths of the grid, `height` its height
// step, `hold` and `rows` the height it holds before it loads (dashboard.css). A cell with no `module` is a Skeleton's,
// which names no card. `phone` places the cell on a phone: hidden, or a negative order that leads the grid.
export type TileProps = {id: string; module?: string; size: string; width?: number; height?: string; hold?: string; rows?: number; phone?: number | 'hide'};
// A card two thirds of the grid or wider lists its charts' statistics (see dashboard.css).
export const isWide = (tile: Pick<TileProps, 'width'>) => (tile.width ?? 0) >= 8;
export const tileAttributes = ({id, module, size, width, height, hold, rows, phone}: TileProps) => ({
  'data-instance': id,
  'data-module': module,
  'data-size': size,
  'data-width': width,
  'data-height': height,
  'data-hold': hold,
  'data-wide': isWide({width}) || undefined,
  'data-phone': phone === undefined ? undefined : phone === 'hide' ? 'hide' : 'lead',
  style:
    rows === undefined && typeof phone !== 'number'
      ? undefined
      : ({...(rows !== undefined && {'--rp-list-rows': rows}), ...(typeof phone === 'number' && {'--rp-phone-order': phone})} as CSSProperties)
});
