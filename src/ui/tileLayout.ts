import type {CSSProperties} from 'react';

// A dashboard card's cell. Its data attributes are the grid's whole layout input, so the editor's cells, which carry
// the same attributes, keep every box the page has. `width` is the card's twelfths of the grid, `height` its height
// step, `hold` and `rows` the height it holds before it loads (dashboard.css). A cell with no `module` is a Skeleton's,
// which names no card.
export type TileProps = {id: string; module?: string; size: string; width?: number; height?: string; hold?: string; rows?: number};
// A card two thirds of the grid or wider lists its charts' statistics (see dashboard.css).
export const isWide = (tile: Pick<TileProps, 'width'>) => (tile.width ?? 0) >= 8;
export const tileAttributes = ({id, module, size, width, height, hold, rows}: TileProps) => ({
  'data-instance': id,
  'data-module': module,
  'data-size': size,
  'data-width': width,
  'data-height': height,
  'data-hold': hold,
  'data-wide': isWide({width}) || undefined,
  style: rows === undefined ? undefined : ({'--rp-list-rows': rows} as CSSProperties)
});
