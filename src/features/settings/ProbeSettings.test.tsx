import type {ReactNode} from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
import {expect, it, vi} from 'vitest';
import {capabilities} from '../../../mock/fixtures';
import {engineOf} from '../../api/engines';
import {LangContext} from '../../i18n';
import {optionsProbe, probeChoices, readProbeOptions, type ProbeOptions} from '../../store/probeOptions';
import {ProbeOptionsDialog} from '../shared/ProbeOptionsDialog';
import {ProbeSettingsCard} from './ProbeSettings';

const state = vi.hoisted(() => ({name: 'dae', submit: (_: {preventDefault(): void}) => {}}));
vi.mock('../../store/runtime', () => ({useVersion: () => ({data: {engine: {name: state.name}}}), useCapabilities: () => ({data: capabilities})}));
vi.mock('../../store/probeOptions', async original => ({
  ...(await original<typeof import('../../store/probeOptions')>()),
  useProbeOptions: () => readProbeOptions()
}));
// The dialog portal has no DOM on the server; render its controls and submit the form through its handler.
vi.mock('../../ui/ui', async original => ({
  ...(await original<typeof import('../../ui/ui')>()),
  ModalDialog: ({children}: {children: ReactNode}) => children,
  DialogForm: ({children, onSubmit}: {children: ReactNode; onSubmit: typeof state.submit}) => {
    state.submit = onSubmit;
    return children;
  }
}));

it('shows and submits cold on dae without replacing the warmth preference used on honk', () => {
  const storage = {getItem: () => '{"cold":false}', setItem: vi.fn()};
  vi.stubGlobal('localStorage', storage);
  try {
    for (const name of ['dae', 'honk']) {
      state.name = name;
      const cold = name === 'dae';
      const engine = engineOf({engine: {name, version: '1'}});
      const target = {type: 'node', node_id: 'n'} as const;
      const request = (options: ProbeOptions) => optionsProbe(capabilities, target, options, undefined, ['ss'], engine);
      const settings = renderToStaticMarkup(
        <LangContext.Provider value="en">
          <ProbeSettingsCard />
        </LangContext.Provider>
      );
      const field = settings.split('data-setting="probeWarmth"')[1].split('data-setting="probeMembers"')[0];
      expect(field).toContain(cold ? 'Cold (new connection)' : 'Warm (reuse connection)');
      expect(field.includes('disabled=""')).toBe(cold);
      expect(request(readProbeOptions())?.warmth).toBe(cold ? 'cold' : 'warm');
      const submit = vi.fn(request);
      const dialog = renderToStaticMarkup(
        <LangContext.Provider value="en">
          <ProbeOptionsDialog
            model={{name: 'n', group: false, choices: probeChoices(capabilities, 'node', undefined, undefined, engine), busy: false, close: vi.fn(), submit}}
          />
        </LangContext.Provider>
      );
      const checkbox = dialog.match(/<input[^>]*type="checkbox"[^>]*>/)?.[0];
      expect(checkbox).toBeDefined();
      expect(checkbox!.includes('checked=""')).toBe(cold);
      expect(checkbox!.includes('disabled=""')).toBe(cold);
      state.submit({preventDefault() {}});
      expect(submit.mock.calls[0][0].cold).toBe(cold);
      expect(submit.mock.results[0].value?.warmth).toBe(cold ? 'cold' : 'warm');
    }
    expect(storage.setItem).not.toHaveBeenCalled();
  } finally {
    vi.unstubAllGlobals();
  }
});
