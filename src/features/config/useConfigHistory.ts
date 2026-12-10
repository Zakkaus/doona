import {useState} from 'react';
import {getApi} from '../../api';
import {configOf} from '../../api/engines';
import {useCapabilities, useConfig, useVersion} from '../../store';
import {useAction} from '../../store/action';
import {downloadFile} from '../../ui/ui';
import {useRevisionRestore} from '../shared/useRevisionRestore';

export function useConfigHistory() {
  const api = getApi();
  const extension = configOf(useVersion().data);
  const config = useConfig(useCapabilities().data?.resources.config.available === true);
  const restore = useRevisionRestore(true, extension?.store(config.data));
  const exporting = useAction<'export'>();
  const [selected, setSelected] = useState<string | null>(null);
  return {
    ...restore,
    detail: restore.view.rows.find(row => row.id === selected),
    selected,
    setSelected,
    exporting: !!exporting.busy,
    exportError: exporting.error,
    export: async () => {
      if (!extension) return;
      const result = await exporting.run('export', signal => api.exportConfig(extension, signal));
      if (result && getApi() === api) downloadFile(result.filename, result.content, result.contentType);
    }
  };
}
