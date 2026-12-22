import {Suspense, type ReactNode} from 'react';
import {withCatalogue} from '../i18n';
import {LoadBoundary} from '../ui/LoadBoundary';
import {preloadable} from '../ui/preloadable';

// The explanations load only once something is missing, so startup does not carry them; `children`, the plain text,
// shows until then and if the load fails.
const page = preloadable<{path: string; children: ReactNode}>(withCatalogue('rest', () => import('./PageMissing').then(m => ({default: m.PageMissing}))));
const data = preloadable<{id: string | null; inline?: boolean; children?: ReactNode}>(
  withCatalogue('rest', () => import('../features/shared/MissingData').then(m => ({default: m.MissingData})))
);

export const LazyPageMissing = ({path, children}: {path: string; children: ReactNode}) => (
  <LoadBoundary fallback={children}>
    <Suspense fallback={children}>
      <page.Component path={path}>{children}</page.Component>
    </Suspense>
  </LoadBoundary>
);
export const LazyMissingData = ({id, children = null}: {id: string | null; children?: ReactNode}) => (
  <LoadBoundary fallback={children}>
    <Suspense fallback={children}>
      <data.Component id={id} inline>
        {children}
      </data.Component>
    </Suspense>
  </LoadBoundary>
);
