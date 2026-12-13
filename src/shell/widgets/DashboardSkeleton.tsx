import {SkeletonDashboard, type PageShape} from '../../ui/PageSkeleton';
import {useDashboardLayout} from './dashboardSettings';
import {tileOf} from './dashboardLayout';

// The saved layout's cards, each in its cell at the height its hold gives it: the page's Skeleton until the
// capabilities arrive, inside the PageSkeleton the registry draws it in.
function DashboardSkeleton() {
  const layout = useDashboardLayout();
  return <SkeletonDashboard tiles={layout.items.map(item => tileOf(item, layout.preset))} />;
}

// The page's Skeleton shape: the saved layout's cards, which the page's code draws in place of the registry's default.
export const savedCards: PageShape = [{draw: DashboardSkeleton}];
