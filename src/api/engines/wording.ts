import type {Rewording} from '../../i18n';

// The setting that lets a page of another origin call honk; a connection that failed cannot name its engine.
export const pageOrigin = {section: 'experimental.native_api', key: 'allow_origins'};

// These recovery steps are specific to honk even when another engine sends the same refusal code.
const honkWords: Rewording = {
  'config.readOnlyHelp': 'config.readOnlyHelpHonk',
  'ui.refusal.listenerSecretInContent': 'ui.refusal.listenerSecretInContentHonk',
  'ui.refusal.writesDisabled': 'ui.refusal.writesDisabledHonk'
};

export function engineWords(backendName: string | undefined): Rewording | undefined {
  return backendName === 'honk' ? honkWords : undefined;
}
