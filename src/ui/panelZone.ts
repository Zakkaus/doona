// Where the floating panel lies in the viewport and which edge it keeps, so the toasts can give way to it; null while
// no panel shows.
export type PanelZone = {left: number; right: number; top: number; bottom: number; edge: 'top' | 'bottom'};
let zone: PanelZone | null = null;
const listeners = new Set<() => void>();
export const panelZone = {
  get: () => zone,
  set(next: PanelZone | null) {
    zone = next;
    listeners.forEach(listener => listener());
  },
  subscribe(listener: () => void) {
    listeners.add(listener);
    return () => void listeners.delete(listener);
  }
};
