// How many tracks each card takes on beyond its own span so its row fills the grid: a row's cards, those whose tops
// meet, span up to `tracks`, and the last of a row that leaves tracks free grows into them, so no row ends short.
export function rowFill(cells: ReadonlyArray<{top: number; span: number}>, tracks: number): number[] {
  const extra = cells.map(() => 0);
  const rows = new Map<number, number[]>();
  cells.forEach((cell, i) => rows.set(Math.round(cell.top), [...(rows.get(Math.round(cell.top)) ?? []), i]));
  for (const row of rows.values()) {
    const free = tracks - row.reduce((sum, i) => sum + cells[i].span, 0);
    if (free > 0) extra[row.at(-1)!] = free;
  }
  return extra;
}

// Value tiles of one height step in one row share one layout: when any of them stacks its value and sparkline, every
// such tile stacks them, so tiles of one height never mix the two. A short tile is always one line and never stacks.
export const tileLayouts = (tiles: ReadonlyArray<{top: number; stacks: boolean; band?: string}>) => {
  const key = (tile: {top: number; band?: string}) => `${Math.round(tile.top)} ${tile.band}`;
  const stacked = new Set(tiles.filter(tile => tile.stacks).map(key));
  return tiles.map(tile => (tile.band !== 'short' && stacked.has(key(tile)) ? 'stacked' : 'inline'));
};
// A card's height step; a card without one is standard.
const band = (cell: HTMLElement) => cell.dataset.height ?? 'standard';
// A tile stacks when it is too narrow for its value and sparkline on one line, which its tile container query tells
// (see cards-dashboard.css), or when its height is tall, which gives the sparkline the card's full width. A short tile,
// one cell high, keeps them on one line with a narrower sparkline (see dashboard.css).
// The part packing reads is marked by the cards with `data-pack`: a value tile's body.
const valueTile = '[data-pack="tile"]';
const stacks = (cell: HTMLElement) =>
  band(cell) !== 'short' && (band(cell) === 'tall' || getComputedStyle(cell.querySelector(valueTile)!).getPropertyValue('--rp-tile-stack').trim() === '1');

// The span the grid gives a cell at the section's width, from its column rule (dashboard.css).
const spanOf = (cell: HTMLElement) => {
  const {gridColumnStart, gridColumnEnd} = getComputedStyle(cell);
  return Number.parseInt((gridColumnStart.startsWith('span') ? gridColumnStart : gridColumnEnd).replace('span', ''), 10) || 12;
};
const tracksOf = (section: HTMLElement) => getComputedStyle(section).gridTemplateColumns.split(' ').length;

// Row packing for a section grid: cards flow into rows by their widths, each row as tall as its tallest card, which
// every card of the row stretches to, so tiles in a row share one height. Value tiles of a row share one layout
// (tileLayouts). With `fill`, the last card of a row that leaves tracks free grows into them (rowFill); the editor
// keeps a card's chosen width and shows the free space instead (DashboardGaps). A phone's grid (--rp-dash-snap: none,
// dashboard.css) has no chosen widths to keep, so it always fills, in the editor too. Returns the function that stops
// packing.
export function packSection(section: HTMLElement, fill = false): () => void {
  const cells = () =>
    [...section.children].filter((child): child is HTMLElement => child instanceof HTMLElement && child.classList.contains('rp-dashboard-cell'));
  let frame = 0;
  const tops = (list: HTMLElement[]) => list.map(cell => cell.getBoundingClientRect().top);
  const pack = () => {
    const list = cells();
    for (const cell of list) cell.style.removeProperty('grid-column');
    // Rows follow the cards' spans alone, so a row's free tracks are known before any tile's layout.
    if (fill || getComputedStyle(section).getPropertyValue('--rp-dash-snap').trim() === 'none') {
      const top = tops(list);
      const spans = list.map(spanOf);
      rowFill(
        list.map((_, i) => ({top: top[i], span: spans[i]})),
        tracksOf(section)
      ).forEach((extra, i) => {
        if (extra) list[i].style.setProperty('grid-column', `span ${spans[i] + extra}`);
      });
    }
    // Columns are then final, so whether a tile stacks is known before its row's tiles share a layout.
    const tiles = list.filter(cell => cell.querySelector(valueTile));
    const own = tiles.map(stacks);
    tiles.forEach((cell, i) => (cell.dataset.tile = own[i] ? 'stacked' : 'inline'));
    const top = tops(list);
    const layouts = tileLayouts(tiles.map((cell, i) => ({top: top[list.indexOf(cell)], stacks: own[i], band: band(cell)})));
    tiles.forEach((cell, i) => (cell.dataset.tile = layouts[i]));
    // The editor's row hints read the packed boxes.
    section.dispatchEvent(new Event('rp-packed'));
  };
  const later = () => {
    frame ||= requestAnimationFrame(() => {
      frame = 0;
      pack();
    });
  };
  // A new width packs again in the next frame, which keeps the observer out of a loop.
  const sizes = new ResizeObserver(later);
  sizes.observe(section);
  // Cards added, removed, moved or resized, and content that changes shape inside a card, such as a chart replacing its
  // placeholder, pack before the next paint, so a card is never drawn at a stale size.
  const changes = new MutationObserver(pack);
  changes.observe(section, {childList: true, subtree: true, attributes: true, attributeFilter: ['data-size', 'data-width', 'data-height']});
  // A web font that arrives after the first pack can wrap a card's line, so the section packs again before fonts.ready
  // resolves and a reader waiting on it sees the final layout.
  document.fonts?.addEventListener('loadingdone', pack);
  pack();
  return () => {
    cancelAnimationFrame(frame);
    document.fonts?.removeEventListener('loadingdone', pack);
    sizes.disconnect();
    changes.disconnect();
    for (const cell of cells()) cell.style.removeProperty('grid-column');
  };
}
