import {useContext} from 'react';
import {useT} from '../../i18n';
import {useCapabilities} from '../../store';
import {ResourcePreview} from '../../store/preview';
import {Card, useNearViewport} from '../../ui/ui';
import {ModuleState} from '../../ui/ModuleState';
import {WidgetSection} from '../../ui/WidgetPanel';
import {WideCell} from '../../ui/DashboardTile';
import {SamplePreview} from './SamplePreview';
import {modules} from './modules';
import {canonicalForm, registry, WidgetSurface, type Surface, type Widget} from './layout';
import '../../ui/styles/widget-content.css';

const ignore = () => {};
// A module's read and the props of the view its form draws, the same on the dashboard and in the panel.
function useModule(item: Widget, surface: Surface, onChange: ((item: Widget) => void) | undefined, wide: boolean) {
  const body = modules[item.id];
  const change = onChange ?? ignore;
  const read = body.use(item, change);
  const form = canonicalForm(item, surface);
  return {body, state: read.state, View: body.views[form], props: {item: {...item, form}, form, data: read.data, surface, wide, change}};
}

// The dashboard's one card renderer: every module is a Card with its title and header, its body in its read's state.
// The form changes the view only, so a card keeps its read, window, loading and errors whatever it is drawn as.
// Only the inert previews render it without `onChange`, so their choices go nowhere.
export function WidgetCard({item, onChange}: {item: Widget; onChange?: (item: Widget) => void}) {
  const t = useT();
  const quiet = useContext(ResourcePreview);
  const {body, state, View, props} = useModule(item, 'dashboard', onChange, useContext(WideCell));
  const head = body.head?.({...props, t}) ?? {};
  const title = t(registry[item.id].label);
  const header = head.tile ? {tile: head.tile, title, 'aria-label': title} : {title};
  return (
    <WidgetSurface value="dashboard">
      <Card {...header} aside={head.aside} help={head.help} reason={head.reason} className={head.className}>
        <ModuleState state={state} quiet={quiet} lines={body.lines} chart={body.chart}>
          {View && <View {...props} />}
        </ModuleState>
      </Card>
    </WidgetSurface>
  );
}

// A panel widget: the module's view under its label, reading only while near the viewport. `preview` and `sample` draw
// it inert, a sample from the gallery's sample data.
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
  return (
    <div ref={ref} className="rp-module-content" data-size={item.size} inert={preview || inherited || sample}>
      <ResourcePreview value={preview || inherited || !visible}>
        {sample ? (
          <SamplePreview id={item.id}>
            <PanelBody item={item} sample />
          </SamplePreview>
        ) : (
          <PanelBody item={item} onChange={onChange} />
        )}
      </ResourcePreview>
    </div>
  );
}
function PanelBody({item, sample = false, onChange}: {item: Widget; sample?: boolean; onChange?: (item: Widget) => void}) {
  const t = useT();
  const quiet = useContext(ResourcePreview);
  const metrics = useCapabilities().data?.resources.runtime_memory?.metrics ?? [];
  const singleMemory = item.id === 'memory' && metrics.filter(metric => metric === 'process.rss_bytes' || metric === 'cgroup.current_bytes').length === 1;
  const {body, state, View, props} = useModule(item, 'panel', onChange, false);
  return (
    <WidgetSection
      label={t(registry[item.id].label)}
      hideLabel={item.size === 'small' || singleMemory || registry[item.id].untitled || (item.id === 'divider' && !sample)}
    >
      <ModuleState state={state} quiet={quiet && !sample} lines={item.rows ?? body.lines} chart={item.size !== 'small' ? body.chart && 48 : undefined}>
        {View && <View {...props} />}
      </ModuleState>
    </WidgetSection>
  );
}
