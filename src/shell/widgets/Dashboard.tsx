import {lazy, Suspense, useState} from 'react';
import type {PageProps} from '../routes';
import {useT} from '../../i18n';
import {Button, Card, PageSkeleton, toast, useNearViewport} from '../../ui/ui';
import {PageActions} from '../../ui/PageActions';
import {DashboardSection, DashboardTile} from '../../ui/DashboardTile';
import {useCapabilities} from '../../store';
import {ResourcePreview} from '../../store/preview';
import {useDashboardLayout, saveDashboard} from './dashboardSettings';
import {dashboardItems, mapWidgets, tileOf, type DashboardLayout, type LayoutPreset} from './dashboardLayout';
import {instanceId, replaceWidget, type Widget} from './layout';
import {GettingStarted, useGettingStarted} from '../../features/activity/widgets';
import {CardJump} from './CardJump';
import {WidgetCard} from './WidgetCard';
import '../../ui/styles/dashboard.css';
import {savedCards} from './DashboardSkeleton';
const DashboardEditor = lazy(() => import('./Editors').then(module => ({default: module.DashboardEditor})));
const DashboardActions = lazy(() => import('./Editors').then(module => ({default: module.DashboardActions})));
export function Activity({query}: PageProps) {
  const t = useT();
  const setup = useGettingStarted();
  const layout = useDashboardLayout();
  const [draft, setDraft] = useState<DashboardLayout | null>(null);
  // The saved layout the draft started from, which Done refuses to overwrite once another tab changed it.
  const [base, setBase] = useState<DashboardLayout | null>(null);
  const capabilities = useCapabilities();
  const card = new URLSearchParams(query).get('card');
  const editing = draft !== null;
  const close = () => setDraft(null);
  if (!capabilities.data && capabilities.error) return null;
  // The saved layout's cards stand in their places at their usual heights (the registry's Skeleton) until the
  // capabilities decide what the page shows; the getting-started card joins above them once its reads are in.
  if (!capabilities.data) return <PageSkeleton shape={savedCards} />;
  // A card's own choices, such as its group, save at once outside the editor.
  const update = (item: Widget) => {
    if (saveDashboard(previous => mapWidgets(previous, replaceWidget(item))) === 'failed') toast('warning', t('dashboard.saveFailed'));
  };
  return (
    <>
      <PageActions>
        {editing ? (
          <Suspense>
            <DashboardActions draft={draft} saved={layout} base={base ?? layout} setDraft={setDraft} onClose={close} />
          </Suspense>
        ) : (
          <Button
            onPress={() => {
              setBase(layout);
              setDraft(layout);
            }}
          >
            {t('dashboard.edit')}
          </Button>
        )}
      </PageActions>
      {card && <CardJump card={card} layout={layout} />}
      <GettingStarted model={setup} />
      <div className="rp-dashboard" data-editing={editing || undefined}>
        {editing ? (
          <Suspense>
            <ResourcePreview value>
              <DashboardEditor draft={draft} setDraft={setDraft} render={item => <WidgetCard item={item} />} />
            </ResourcePreview>
          </Suspense>
        ) : (
          layout.items.length > 0 && (
            <DashboardSection>
              {layout.items.map(item => (
                <DashboardModule key={instanceId(item)} item={item} preset={layout.preset} onChange={update} />
              ))}
            </DashboardSection>
          )
        )}
        {!dashboardItems(draft ?? layout).length && (
          <Card>
            <span className="rp-label">{t('widgets.empty')}</span>
          </Card>
        )}
      </div>
    </>
  );
}
function DashboardModule({item, preset, onChange}: {item: Widget; preset: LayoutPreset; onChange: (item: Widget) => void}) {
  const [ref, visible] = useNearViewport(undefined, 0);
  return (
    <DashboardTile tile={tileOf(item, preset)} visible={visible} targetRef={ref}>
      <ResourcePreview value={!visible}>
        <WidgetCard item={item} onChange={onChange} />
      </ResourcePreview>
    </DashboardTile>
  );
}
