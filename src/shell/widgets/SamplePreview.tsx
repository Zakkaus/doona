import {useMemo, type ReactNode} from 'react';
import {ResourceSamples} from '../../store/preview';
import {loadedSamples, type PreviewSamples} from './samples';
import type {WidgetId} from './layout';
import {hasModulePreviewData} from './preview';

export function SamplePreview({children, id}: {children: ReactNode; id: WidgetId}) {
  // The gallery mounts its previews once the samples have loaded (ModuleGallery), so they draw with them on first paint.
  const samples = loadedSamples();
  const value = useMemo(
    () => ({
      get: (name: string, data: unknown) => {
        const usable = hasModulePreviewData(name, data, id);
        return usable ? undefined : samples?.[name as keyof PreviewSamples];
      }
    }),
    [id, samples]
  );
  return <ResourceSamples value={value}>{children}</ResourceSamples>;
}
