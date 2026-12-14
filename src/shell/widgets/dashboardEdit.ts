import {instanceId, maxInstances} from './layout';
import type {DashboardLayout} from './dashboardLayout';
// The editor's operations, loaded with the editor.
type Placement = {target?: string; after?: boolean};
// One transaction for every move: the card leaves its place and lands before or after the target, or at the end.
export function placeWidget(layout: DashboardLayout, id: string, place: Placement): DashboardLayout {
  const item = layout.items.find(old => instanceId(old) === id);
  if (!item || place.target === id) return layout;
  const items = layout.items.filter(old => old !== item);
  const at = place.target === undefined ? -1 : items.findIndex(old => instanceId(old) === place.target);
  items.splice(at < 0 ? items.length : at + (place.after ? 1 : 0), 0, item);
  return {...layout, items};
}
// Moves a card one place earlier or later on the page, and stops at the page's ends.
export function stepWidget(layout: DashboardLayout, id: string, delta: -1 | 1): DashboardLayout {
  const at = layout.items.findIndex(item => instanceId(item) === id);
  const neighbour = layout.items[at + delta];
  return at < 0 || !neighbour ? layout : placeWidget(layout, id, {target: instanceId(neighbour), after: delta > 0});
}
// Removes a card, and returns the function that puts it back at its place in the layout as it is by then, while
// `restorable` holds, that is unless the card is on the page again or its module has reached its instance limit since.
export function removeWidget(
  layout: DashboardLayout,
  id: string
): {layout: DashboardLayout; restore: (current: DashboardLayout) => DashboardLayout; restorable: (current: DashboardLayout) => boolean} {
  const at = layout.items.findIndex(item => instanceId(item) === id);
  if (at < 0) return {layout, restore: current => current, restorable: () => false};
  const item = layout.items[at];
  const restorable = (current: DashboardLayout) =>
    !current.items.some(old => instanceId(old) === id) && current.items.filter(old => old.id === item.id).length < maxInstances;
  return {
    layout: {...layout, items: layout.items.filter(old => old !== item)},
    restore: current => (restorable(current) ? {...current, items: [...current.items.slice(0, at), item, ...current.items.slice(at)]} : current),
    restorable
  };
}
