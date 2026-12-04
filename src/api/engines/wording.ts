import type {Rewording} from '../../i18n';

// These recovery steps are specific to honk even when another engine sends the same refusal code.
const honkWords: Rewording = {
  'config.readOnlyHelp': 'config.readOnlyHelpHonk',
  'ui.refusal.listenerSecretInContent': 'ui.refusal.listenerSecretInContentHonk',
  'ui.refusal.writesDisabled': 'ui.refusal.writesDisabledHonk'
};

export function engineWords(backendName: string | undefined): Rewording | undefined {
  return backendName === 'honk' ? honkWords : undefined;
}
