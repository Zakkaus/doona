import type {Translator} from '../../i18n';
import {contentLimit, heights, registry, rowChoices, widthsFor, type DashboardHeight, type DashboardWidth, type Widget} from './layout';

// A dashboard card's size. Width is its twelfths of the grid; height sets the chart area of a charted card or the row
// count of a list, never the type.
const heightLabels = {short: 'dashboard.height.short', standard: 'dashboard.height.standard', tall: 'dashboard.height.tall'} as const;
// A chart's height at each step, as a multiple of its standard height.
const heightScale = {short: 0.75, standard: 1, tall: 2} as const satisfies Record<DashboardHeight, number>;

export const fraction = (width: DashboardWidth) => width / 12;
const divisor = (a: number, b: number): number => (b ? divisor(b, a % b) : a);
// A width's name: a fraction in lowest terms, as 1/4 or 5/12, or full width.
export const widthLabel = (width: DashboardWidth, t: Translator) =>
  width === 12 ? t('dashboard.wide') : `${width / divisor(width, 12)}/${12 / divisor(width, 12)}`;
// What a card's height adjusts: a chart's height, a value tile's line included, or a list's row count.
export function heightKind(item: Widget): 'chart' | 'rows' | undefined {
  // A dot chart without a row count, as DNS latency's, scales like an area chart.
  if (
    item.form === 'tile' ||
    item.form === 'area' ||
    item.form === 'sparkline' ||
    item.form === 'line' ||
    item.form === 'bars' ||
    item.form === 'table' ||
    (item.form === 'dots' && !registry[item.id].rows)
  )
    return 'chart';
  return registry[item.id].rows && item.form !== 'donut' && item.form !== 'waffle' ? 'rows' : undefined;
}
// The rows a list shows until its height is set: its size's limit. The source lists have none and show every row.
export function legacyRows(item: Widget): number | undefined {
  if (item.id === 'subscriptions') return undefined;
  if (item.id === 'nodeLatency') return contentLimit(item.size, [3, 6, 12]);
  return item.id === 'ranking' ? Math.min(5, contentLimit(item.size)) : contentLimit(item.size);
}
// A chosen width on a small card gives it a medium card's content: small means the panel's compact content.
export const withWidth = (item: Widget, width: DashboardWidth): Widget => ({...item, width, ...(item.size === 'small' ? {size: 'medium' as const} : {})});
export const scaleOf = (item: Pick<Widget, 'height'>) => heightScale[item.height ?? 'standard'];

// A card's width and height choices, for its settings and its edge handles alike. A width carries its fraction.
export type SizeChoice = {value: string; label: string; fraction?: number};
export type SizeAxis = {label: string; value: string; options: SizeChoice[]; set: (value: string) => Widget};
export function sizeAxes(item: Widget, t: Translator): {width: SizeAxis; height?: SizeAxis} {
  const width: SizeAxis = {
    label: t('dashboard.width'),
    value: String(item.width ?? widthsFor(item.id)[0]),
    options: widthsFor(item.id).map(value => ({value: String(value), label: widthLabel(value, t), fraction: fraction(value)})),
    set: value => withWidth(item, Number(value) as DashboardWidth)
  };
  const kind = heightKind(item);
  if (kind === 'chart')
    return {
      width,
      height: {
        label: t('dashboard.height'),
        value: item.height ?? 'standard',
        options: heights.map(value => ({value, label: t(heightLabels[value])})),
        set: value => ({...item, height: value as DashboardHeight})
      }
    };
  if (kind !== 'rows') return {width};
  // The three steps, and the list's own earlier count as Auto (absent rows) when it is none of them: a number, or every
  // row for a list that had no limit. Auto stays on offer whatever the current choice.
  const legacy = legacyRows(item);
  const auto = legacy === undefined || !(rowChoices as readonly number[]).includes(legacy);
  const steps: Array<SizeChoice & {n: number}> = rowChoices.map(n => ({value: String(n), label: t('dashboard.rows', {n}), n}));
  if (auto) steps.push({value: 'auto', label: legacy === undefined ? t('dashboard.allRows') : t('dashboard.rows', {n: legacy}), n: legacy ?? Infinity});
  const rows = item.rows ?? legacy;
  return {
    width,
    height: {
      label: t('dashboard.height'),
      value: item.rows === undefined && auto ? 'auto' : String(rows),
      options: steps.sort((a, b) => a.n - b.n).map(({value, label}) => ({value, label})),
      set: value => ({...item, rows: value === 'auto' ? undefined : Number(value)})
    }
  };
}

// A size the gallery offers a new card: a width, and for a card with a height its tall step.
export type Preset = {width: DashboardWidth; height?: DashboardHeight; rows?: number};
// A preset sets the card's whole size, so one without a height or row count gives the standard one.
export const withPreset = (item: Widget, preset: Preset): Widget => ({...withWidth(item, preset.width), height: preset.height, rows: preset.rows});
// The gallery's sizes for a card in its form: its narrowest width, a half and full width, then a half at its tallest
// height, when it has one. A card narrower than half a row offers its narrowest and widest widths. A quarter of a row
// is a value tile's alone, so a value tile card in another form starts at a third.
export function presetsFor(item: Widget): Preset[] {
  const allowed = widthsFor(item.id).filter(width => width > 3 || item.form === 'tile' || !registry[item.id].tile);
  const usual = [allowed[0], 6 as const, 12 as const].filter(width => allowed.includes(width));
  const presets: Preset[] = [...new Set(usual.length > 1 ? usual : [allowed[0], allowed.at(-1)!])].map(width => ({width}));
  const kind = heightKind(item);
  if (kind === 'chart') presets.push({width: 6, height: 'tall'});
  if (kind === 'rows') presets.push({width: 6, rows: rowChoices.at(-1)});
  return presets;
}
export const presetLabel = (preset: Preset, t: Translator) => {
  const width = widthLabel(preset.width, t);
  if (preset.height) return t('dashboard.preset', {width, height: t(heightLabels[preset.height])});
  return preset.rows ? t('dashboard.preset', {width, height: t('dashboard.rows', {n: preset.rows})}) : width;
};
