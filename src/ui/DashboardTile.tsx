import {createContext, useLayoutEffect, useRef, useState, type ReactNode, type Ref, type RefObject} from 'react';
import {packSection} from './packing';
import {HeldCard} from './Card';
import {isWide, tileAttributes, type TileProps} from './tileLayout';

export {isWide, tileAttributes, type TileProps};

// A section packs as it mounts, before its first paint, and keeps packing until it unmounts; with `fill` its rows
// close up to the section's end (packSection).
export function usePacking(ref: RefObject<HTMLElement | null>, fill = false) {
  useLayoutEffect(() => {
    const section = ref.current;
    return section ? packSection(section, fill) : undefined;
  }, [ref, fill]);
}

// Whether the card's cell is wide (isWide), so its renderer draws the statistics its width has room for.
export const WideCell = createContext(false);
// The height the cell's card holds (`tile.hold`), which it keeps while its first reads load.
export const CellHold = createContext<string | undefined>(undefined);

// A card's cell on the page, the one viewport gate: its preview holds the card's height (`tile.hold`) off screen until
// the card first comes on screen and loads, and the card holds it on screen until its reads answer (WidgetCard); a card
// seen once keeps its own height, so leaving the screen moves nothing.
export function DashboardTile({tile, visible, targetRef, children}: {tile: TileProps; visible: boolean; targetRef: Ref<HTMLDivElement>; children: ReactNode}) {
  const [seen, setSeen] = useState(visible);
  if (visible && !seen) setSeen(true);
  return (
    <div ref={targetRef} className="rp-dashboard-cell" data-visible={visible} {...tileAttributes(tile)}>
      <WideCell value={isWide(tile)}>
        <CellHold value={tile.hold}>
          <HeldCard value={seen ? undefined : tile.hold}>{children}</HeldCard>
        </CellHold>
      </WideCell>
    </div>
  );
}
// The editor's card body, inert.
export function DashboardBody({wide, children}: {wide: boolean; children: ReactNode}) {
  return (
    <div className="rp-dashboard-body" inert>
      <WideCell value={wide}>{children}</WideCell>
    </div>
  );
}
// The dashboard's grid, whose rows packing fills to the section's end.
export function DashboardSection({children}: {children: ReactNode}) {
  const ref = useRef<HTMLDivElement>(null);
  usePacking(ref, true);
  return (
    <div ref={ref} className="rp-dash-section">
      {children}
    </div>
  );
}
