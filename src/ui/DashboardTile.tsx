import {createContext, useLayoutEffect, useRef, useState, type ReactNode, type Ref, type RefObject} from 'react';
import {packSection} from './packing';
import {HeldCard} from './Card';
import {isWide, tileAttributes, type TileProps} from './tile';

export {isWide, tileAttributes, type TileProps};

// A section packs as it mounts, before its first paint, and keeps packing until it unmounts.
export function usePacking(ref: RefObject<HTMLElement | null>) {
  useLayoutEffect(() => {
    const section = ref.current;
    return section ? packSection(section) : undefined;
  }, [ref]);
}

// Whether the card's cell is wide (isWide), so its renderer draws the statistics its width has room for.
export const WideCell = createContext(false);

// A card's cell on the page, the one viewport gate: its preview holds the card's height (`tile.hold`) off screen until
// the card first comes on screen and loads; a card seen once keeps its own height, so leaving the screen moves nothing.
export function DashboardTile({tile, visible, targetRef, children}: {tile: TileProps; visible: boolean; targetRef: Ref<HTMLDivElement>; children: ReactNode}) {
  const [seen, setSeen] = useState(visible);
  if (visible && !seen) setSeen(true);
  return (
    <div ref={targetRef} className="rp-dashboard-cell" data-visible={visible} {...tileAttributes(tile)}>
      <WideCell value={isWide(tile)}>
        <HeldCard value={seen ? undefined : tile.hold}>{children}</HeldCard>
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
// The dashboard's grid, which packing stacks shorter cards in beside a tall one.
export function DashboardSection({children}: {children: ReactNode}) {
  const ref = useRef<HTMLDivElement>(null);
  usePacking(ref);
  return (
    <div ref={ref} className="rp-dash-section">
      {children}
    </div>
  );
}
