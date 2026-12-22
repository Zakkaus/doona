import {useEffect, useState} from 'react';
import {useT, type Key} from '../../i18n';
import {useCapabilities, useGroups} from '../../store';
import {Button, ChoiceMenu, Segmented, Switch, toast} from '../../ui/ui';
import {isChunkLoadError} from '../../ui/staleChunk';
import {WidgetGalleryTile} from '../../ui/WidgetGalleryTile';
import {WideCell, isWide, tileAttributes} from '../../ui/DashboardTile';
import {EditorOption} from '../../ui/EditorOption';
import {ResourcePreview} from '../../store/preview';
import {Loading} from '../../ui/Empty';
import {SamplePreview} from './SamplePreview';
import {loadedSamples, loadSamples} from './samples';
import {dashboardDefaults, galleryCard, tileOf} from './dashboardLayout';
import {PanelWidget, WidgetCard} from './WidgetCard';
import {presetLabel, presetsFor, sizeAxes, withPreset, type Preset, type SizeAxis} from './dashboardSizing';
import {
  canonicalForm,
  defaultWidget,
  fixesForm,
  formsFor,
  instanceId,
  maxInstances,
  onlyPanel,
  panelForm,
  registry,
  sizesFor,
  type ModuleForm,
  type ModuleSize,
  type Surface,
  type Widget,
  type WidgetId
} from './layout';

// The gallery offers each module once, as its view and size choices make it; `add` takes the card so chosen. The
// previews draw from the samples, whose code arrives late, so the gallery waits for them (one loading state for the
// whole list, not one per tile) and then draws every tile at its final height. A load that fails shows the tiles with
// their previews empty; when the samples' code is gone, only a reload brings it back, so a toast offers one.
export function ModuleGallery({items, add, surface = 'panel'}: {items: Widget[]; add: (item: Widget) => void; surface?: Surface}) {
  const t = useT();
  const [settled, setSettled] = useState(() => loadedSamples() !== undefined);
  useEffect(() => {
    let active = true;
    const done = () => {
      if (active) setSettled(true);
    };
    loadSamples().then(done, error => {
      done();
      if (active && isChunkLoadError(error)) toast('warning', t('ui.staleBuild'), {action: {label: t('ui.reloadPage'), onAction: () => location.reload()}});
    });
    return () => {
      active = false;
    };
  }, [t]);
  if (!settled) return <Loading />;
  const cards = surface === 'dashboard' ? dashboardDefaults().items : [];
  return (Object.keys(registry) as WidgetId[])
    .filter(id => surface === 'panel' || !onlyPanel(id))
    .map(id => (
      <GalleryEntry
        key={id}
        card={surface === 'dashboard' ? galleryCard(id, cards) : defaultWidget(id)}
        placed={items.filter(item => item.id === id).length}
        surface={surface}
        add={add}
      />
    ));
}
const presetKey = (preset: Preset) => [preset.width, preset.height, preset.rows].join(':');
// An entry starts at the card as a new one is added: the default layout's, else its definition's. Its view and size are
// separate choices; a size the chosen view does not offer falls back to the view's first.
function GalleryEntry({card, placed, surface, add}: {card: Widget; placed: number; surface: Surface; add: (item: Widget) => void}) {
  const t = useT();
  const id = card.id;
  const forms = formsFor(id, surface);
  const [form, setForm] = useState(() => canonicalForm(card, surface));
  const [size, setSize] = useState<string>();
  const shaped: Widget = {...card, form};
  let item: Widget;
  let sizes: Array<[string, string]>;
  let chosen: string;
  if (surface === 'dashboard') {
    const presets = presetsFor(shaped);
    const preset =
      presets.find(preset => presetKey(preset) === size) ?? presets.find(preset => preset.width === card.width && !preset.height && !preset.rows) ?? presets[0];
    item = withPreset(shaped, preset);
    sizes = presets.map(preset => [presetKey(preset), presetLabel(preset, t)]);
    chosen = presetKey(preset);
  } else {
    const offered = sizesFor(id, form, surface);
    chosen = offered.find(value => value === size) ?? (offered.includes('medium') ? 'medium' : offered[0]);
    item = {...shaped, form: panelForm(id, form, chosen as ModuleSize), size: chosen as ModuleSize};
    sizes = offered.map(value => [value, t(sizeLabels[value])]);
  }
  // A size that fixes the form, as the panel's small one, offers no view choice, as in the inspector.
  const formFixed = surface === 'panel' && fixesForm(id, chosen as ModuleSize);
  const label = t(registry[id].label);
  return (
    <WidgetGalleryTile
      id={id}
      label={label}
      added={placed >= maxInstances}
      addLabel={t('widgets.add')}
      count={t('widgets.placedCount', {n: placed, max: maxInstances})}
      addedNote={t('widgets.addedName', {name: label, n: placed, max: maxInstances})}
      onAdd={() => add(item)}
      options={
        <>
          {forms.length > 1 && !formFixed && (
            <EditorOption label={t('widgets.form')}>
              <Segmented
                label={`${label} ${t('widgets.form')}`}
                value={form}
                onChange={value => setForm(value as ModuleForm)}
                items={forms.map(value => [value, t(formLabels[value])])}
              />
            </EditorOption>
          )}
          {sizes.length > 1 && (
            <EditorOption label={t('widgets.size')}>
              <Segmented label={`${label} ${t('widgets.size')}`} value={chosen} onChange={setSize} items={sizes} />
            </EditorOption>
          )}
        </>
      }
    >
      {surface === 'dashboard' ? (
        <SamplePreview id={id}>
          <ResourcePreview value>
            <div className="rp-dashboard-cell" {...tileAttributes(tileOf(item))} data-tile={item.height === 'tall' ? 'stacked' : undefined}>
              <WideCell value={isWide(tileOf(item))}>
                <WidgetCard item={item} />
              </WideCell>
            </div>
          </ResourcePreview>
        </SamplePreview>
      ) : (
        <SamplePreview id={id}>
          <PanelWidget item={item} preview sample />
        </SamplePreview>
      )}
    </WidgetGalleryTile>
  );
}
const formLabels = {
  tile: 'dashboard.form.tile',
  area: 'dashboard.form.area',
  sparkline: 'dashboard.form.sparkline',
  line: 'dashboard.form.line',
  donut: 'dashboard.form.donut',
  waffle: 'dashboard.form.waffle',
  dots: 'dashboard.form.dots',
  ranked: 'dashboard.form.ranked',
  list: 'dashboard.form.list',
  kv: 'dashboard.form.kv',
  facts: 'dashboard.form.facts',
  bars: 'dashboard.form.bars',
  heatmap: 'dashboard.form.heatmap',
  table: 'dashboard.form.table'
} as const;
const sizeLabels = {small: 'widgets.small', medium: 'widgets.medium', large: 'widgets.large', wide: 'dashboard.wide'} as const;
export function ModuleInspector({
  active,
  items,
  sizes = [],
  surface,
  update,
  move,
  remove
}: {
  active?: Widget;
  items: Widget[];
  sizes?: readonly ModuleSize[];
  surface: Surface;
  update: (item: Widget) => void;
  move: (delta: -1 | 1) => void;
  remove: () => void;
}) {
  const t = useT();
  if (!active) return <p className="rp-label">{t('widgets.select')}</p>;
  const groupChoice = registry[active.id].groupChoice;
  return (
    <>
      {surface === 'dashboard' &&
        Object.values(sizeAxes(active, t)).map(
          (axis: SizeAxis | undefined) =>
            axis && (
              <EditorOption key={axis.label} label={axis.label}>
                <Segmented
                  label={axis.label}
                  value={axis.value}
                  onChange={value => update(axis.set(value))}
                  items={axis.options.map(option => [option.value, option.label])}
                />
              </EditorOption>
            )
        )}
      {sizes.length > 1 && (
        <EditorOption label={t('widgets.size')}>
          <Segmented
            label={t('widgets.size')}
            value={active.size}
            onChange={size =>
              update({
                ...active,
                size: size as ModuleSize,
                form: surface === 'panel' ? panelForm(active.id, canonicalForm(active, surface), size as ModuleSize) : active.form
              })
            }
            items={sizes.map(size => [size, t(sizeLabels[size])])}
          />
        </EditorOption>
      )}
      {formsFor(active.id, surface).length > 1 && !(surface === 'panel' && fixesForm(active.id, active.size)) && (
        <EditorOption label={t('widgets.form')}>
          <Segmented
            label={t('widgets.form')}
            value={canonicalForm(active, surface)}
            onChange={form =>
              update({
                ...active,
                form: form as ModuleForm,
                size: active.size === 'large' && !sizesFor(active.id, form as ModuleForm, surface).includes('large') ? 'medium' : active.size
              })
            }
            items={formsFor(active.id, surface).map(form => [form, t(formLabels[form])])}
          />
        </EditorOption>
      )}
      {active.id === 'ranking' && (
        <EditorOption label={t('widgets.rankBy')}>
          <Segmented
            label={t('widgets.rankBy')}
            value={active.by ?? 'dev'}
            onChange={by => update({...active, by: by === 'domain' ? 'domain' : 'dev'})}
            items={[
              ['dev', t('act.devices')],
              ['domain', t('act.domains')]
            ]}
          />
        </EditorOption>
      )}
      {active.id === 'speed' && active.size !== 'small' && canonicalForm(active, surface) === 'sparkline' && (
        <Switch isSelected={!active.split} onChange={combine => update({...active, split: combine ? undefined : true})}>
          {t('widgets.combineRates')}
        </Switch>
      )}
      {groupChoice && <GroupOption item={active} automatic={groupChoice} update={update} />}
      <div className="rp-cluster rp-module-actions">
        <Button isDisabled={instanceId(items[0]) === instanceId(active)} onPress={() => move(-1)}>
          {t('widgets.up')}
        </Button>
        <Button isDisabled={instanceId(items.at(-1)!) === instanceId(active)} onPress={() => move(1)}>
          {t('widgets.down')}
        </Button>
        <Button negative onPress={remove}>
          {t('widgets.remove')}
        </Button>
      </div>
    </>
  );
}
function GroupOption({item, automatic: key, update}: {item: Widget; automatic: Key; update: (item: Widget) => void}) {
  const capabilities = useCapabilities();
  const groups = useGroups(capabilities.data?.resources.groups.available === true);
  const t = useT();
  const automatic = t(key);
  return (
    <EditorOption label={t('ui.group')}>
      <ChoiceMenu
        label={t('ui.group')}
        value={item.group ?? ''}
        items={[{id: '', label: automatic}, ...(groups.data ?? []).map(group => ({id: group.id, label: group.name}))]}
        onChange={group => update({...item, group})}
      >
        {groups.data?.find(group => group.id === item.group)?.name ?? automatic}
      </ChoiceMenu>
    </EditorOption>
  );
}
