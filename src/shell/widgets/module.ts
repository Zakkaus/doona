import {createElement, type ComponentType, type ReactNode} from 'react';
import {useT, type Translator} from '../../i18n';
import type {Help} from '../../ui/ContextualHelp';
import type {TileHeader} from '../../ui/Card';
import type {ChoiceAction, ChoiceSection} from '../../ui/Menu';
import type {ReadState} from '../../ui/ModuleState';
import type {ModuleForm, Surface, Widget} from './layout';

// What a module's view draws from: its card as stored, the form it draws, the module's read, and where it sits.
// `change` stores a choice the view offers, such as a group; `wide` is a dashboard card two thirds of its row or wider.
export type ViewProps<D> = {item: Widget; form: ModuleForm; data: D; surface: Surface; wide: boolean; change: (item: Widget) => void};

// A module's body, beside its registry entry (layout.ts), which names its label, resource, forms and sizes. `use` is the
// module's one read: the same whatever the form, so a form changes only how the data is drawn, never what is read,
// over which window, or how loading and failure show. `views` draws each form the registry lists for the module.
// `head` names the card's header on the dashboard: an icon tile, a control beside the title, help, or why a control
// is disabled, and the card's menu of its choices and where it is detailed; it reads nothing, so it is a plain function
// of the view's props. `lines` and `chart` size the body's
// first-load Skeleton.
export type Body<D> = {
  use: (item: Widget, change: (item: Widget) => void, surface: Surface) => {state: ReadState; data: D};
  views: Partial<Record<ModuleForm, ComponentType<ViewProps<D>>>>;
  head?: (props: ViewProps<D> & {t: Translator}) => Head;
  lines?: number;
  chart?: number;
};
export type Head = {
  tile?: TileHeader;
  aside?: ReactNode;
  menu?: {sections?: ChoiceSection[]; actions: ChoiceAction[]};
  help?: Help;
  reason?: string | null;
  className?: string;
};
// Ties a body's views to its read's data type.
export const body = <D>(module: Body<D>) => module;
// A view drawn by one of the shared chart views (ui/charts/views.tsx) from the card's data, which `pick` maps onto the
// view's shape: `views: {area: view(SeriesArea, series), line: view(SeriesLine, series)}`.
export function view<D, P extends object>(Shared: ComponentType<P>, pick: (props: ViewProps<D>, t: Translator) => P) {
  return function CardView(props: ViewProps<D>) {
    return createElement(Shared, pick(props, useT()));
  };
}
