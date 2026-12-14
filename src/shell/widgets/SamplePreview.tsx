import {useEffect, useMemo, useState, type ReactNode} from 'react';
import {ResourceSamples} from '../../store/preview';
import {loadedSamples, loadSamples, type PreviewSamples} from './samples';
import type {WidgetId} from './layout';
import {hasModulePreviewData} from './preview';

export function SamplePreview({children, id}: {children: ReactNode; id: WidgetId}) {
  // The gallery mounts its previews once the samples have loaded (ModuleGallery), so they draw with them on first paint.
  const [samples, setSamples] = useState<PreviewSamples | undefined>(loadedSamples);
  useEffect(() => {
    let active = true;
    loadSamples().then(
      value => {
        if (active) setSamples(value);
      },
      () => undefined
    );
    return () => {
      active = false;
    };
  }, []);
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
