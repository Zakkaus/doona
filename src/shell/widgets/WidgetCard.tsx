import {useContext, type ComponentProps} from 'react';
import {useLang, useT, LOCALE} from '../../i18n';
import {ResourcePreview} from '../../store/preview';
import {Card, ChoiceMenu, useNearViewport} from '../../ui/ui';
import MoreHorizontal from '../../ui/icons/MoreHorizontal';
import {HeldCard} from '../../ui/Card';
import {freshnessText, missingText, ModuleState} from '../../ui/ModuleState';
import {WidgetSection} from '../../ui/WidgetPanel';
import {CellHold, WideCell} from '../../ui/DashboardTile';
import {modules} from './modules';
import {LazyMissingData} from '../missingLazy';
import {useCapabilities} from '../../store';
import {canonicalForm, registry, WidgetSurface, type Surface, type Widget} from './layout';
import '../../ui/styles/widget-content.css';

const ignore = () => {};
// A module's read and the props of the view its form draws, the same on the dashboard and in the panel.
function useModule(item: Widget, surface: Surface, onChange: ((item: Widget) => void) | undefined, wide: boolean) {
  const body = modules[item.id];
  const change = onChange ?? ignore;
  const read = body.use(item, change, surface);
  const form = canonicalForm(item, surface);
  return {body, state: read.state, View: body.views[form], props: {item: {...item, form}, form, data: read.data, surface, wide, change}};
}

// A chart over a span only the backend's history can fill; without it the chart starts with this page's own samples.
const historyOf = ({id, form, range}: Widget) =>
  id === 'history' && range && range !== 'live' ? 'traffic_history' : id === 'resources' && form !== 'kv' ? 'memory_history' : null;
// A module's body in its read's state; one with nothing to draw because its feature is off says why instead, and a chart
// without its history says so below, once it is drawn.
function WidgetBody({item, ...props}: ComponentProps<typeof ModuleState> & {item: Widget}) {
  const resources = useCapabilities().data?.resources;
  const {missing, empty, loading, error, stale} = props.state;
  const none = missing ? missing === 'unsupported' : !!empty && !loading && !error;
  const body = <ModuleState {...props} />;
  if (props.quiet) return body;
  if (none) return <LazyMissingData id={registry[item.id].resource}>{body}</LazyMissingData>;
  const history = !missing && !loading && (!error || stale) && historyOf(item);
  return (
    <>
      {body}
      {history && resources?.[history].available === false && <LazyMissingData id={history} />}
    </>
  );
}

// The dashboard's one card renderer: every module is a Card with its title and header, its body in its read's state.
// The form changes the view only, so a card keeps its read, window, loading and errors whatever it is drawn as.
// Only the inert previews render it without `onChange`, so their choices go nowhere. Until its first reads answer, the
// card holds its cell's height, as its Skeleton did, so the page keeps its shape while it loads.
export function WidgetCard({item, onChange}: {item: Widget; onChange?: (item: Widget) => void}) {
  const t = useT();
  const locale = LOCALE[useLang()];
  const quiet = useContext(ResourcePreview);
  const {body, state, View, props} = useModule(item, 'dashboard', onChange, useContext(WideCell));
  // The title's tooltip says when the card's data was read and how often, worked out as it opens. An inert preview
  // reads nothing, and a card drawn as a dash says why in the dash's own tooltip, so neither has one.
  const fresh = state.fresh;
  const titleTip =
    fresh && !quiet && !state.missing
      ? () => {
          const at = fresh();
          return at ? freshnessText(at, t, locale) : missingText('notQueried', t);
        }
      : undefined;
  const head = body.head?.({...props, t}) ?? {};
  const title = t(registry[item.id].label);
  const header = head.tile ? {tile: head.tile, title, 'aria-label': title} : {title};
  // The card's menu ends its header, after any control of its own.
  const menu = head.menu && (
    <ChoiceMenu quiet small chevron={false} label={t('ui.moreActionsFor', {name: title})} sections={head.menu.sections ?? []} actions={head.menu.actions}>
      <MoreHorizontal />
    </ChoiceMenu>
  );
  const hold = useContext(CellHold);
  const held = useContext(HeldCard) ?? (state.loading && !quiet ? hold : undefined);
  return (
    <WidgetSurface value="dashboard">
      <HeldCard value={held}>
        <Card
          {...header}
          aside={
            menu ? (
              head.aside ? (
                <span className="rp-cluster nowrap">
                  {head.aside}
                  {menu}
                </span>
              ) : (
                menu
              )
            ) : (
              head.aside
            )
          }
          help={head.help}
          titleTip={titleTip}
          reason={head.reason}
          className={head.className}
        >
          <WidgetBody item={props.item} state={state} quiet={quiet} held={!!held} lines={body.lines} chart={body.chart}>
            {View && <View {...props} />}
          </WidgetBody>
        </Card>
      </HeldCard>
    </WidgetSurface>
  );
}

// A panel widget: the module's view under its label, reading only while near the viewport. `preview` and `sample` draw
// it inert and never read, so only a live widget watches the viewport; `sample` draws the gallery's sample data, which
// the gallery provides (SamplePreview), so the page's cards never load the samples' code.
export function PanelWidget({
  item,
  preview = false,
  sample = false,
  onChange
}: {
  item: Widget;
  preview?: boolean;
  sample?: boolean;
  onChange?: (item: Widget) => void;
}) {
  const inherited = useContext(ResourcePreview);
  const [ref, visible] = useNearViewport(undefined, 0);
  const still = preview || inherited || sample;
  return (
    <div ref={still ? undefined : ref} className="rp-module-content" data-size={item.size} inert={still}>
      <ResourcePreview value={still || !visible}>{sample ? <PanelBody item={item} sample /> : <PanelBody item={item} onChange={onChange} />}</ResourcePreview>
    </div>
  );
}
function PanelBody({item, sample = false, onChange}: {item: Widget; sample?: boolean; onChange?: (item: Widget) => void}) {
  const t = useT();
  const quiet = useContext(ResourcePreview);
  const {body, state, View, props} = useModule(item, 'panel', onChange, false);
  return (
    <WidgetSection label={t(registry[item.id].label)} hideLabel={item.size === 'small' || registry[item.id].untitled || (item.id === 'divider' && !sample)}>
      <WidgetBody
        item={props.item}
        state={state}
        quiet={quiet && !sample}
        lines={item.rows ?? body.lines}
        chart={item.size !== 'small' ? body.chart && 48 : undefined}
      >
        {View && <View {...props} />}
      </WidgetBody>
    </WidgetSection>
  );
}
