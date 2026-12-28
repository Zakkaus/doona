import {useState} from 'react';
import {LOCALE, useLang, useT} from '../../i18n';
import {useCapabilities, useRuntimeSettings} from '../../store';
import {Field, LabeledSelect, SkeletonBar, SkeletonGroup, toast, toastFailure, Toolbar} from '../../ui/ui';
import {sessionLifetimeItems} from './view';

// How long the backend's next password sessions last. The backend offers the field only in password mode.
export function SessionSettings() {
  const t = useT();
  const lang = useLang();
  const fields = useCapabilities().data?.resources.runtime_settings.fields ?? [];
  const settings = useRuntimeSettings(fields.includes('auth.session_lifetime_seconds'));
  // The choice being saved shows until the settings come back, and is dropped on failure.
  const [pending, setPending] = useState<number | null>(null);
  const stored = settings.data?.auth?.session_lifetime_seconds;
  if (stored === undefined)
    return settings.loading ? (
      <SkeletonGroup>
        <Toolbar>
          <Field label={t('settings.sessionLifetime')}>
            <SkeletonBar />
            <span className="rp-label">{t('settings.sessionLifetimeHelp')}</span>
          </Field>
        </Toolbar>
      </SkeletonGroup>
    ) : null;
  const seconds = pending ?? stored;
  // The select stays enabled while saving, since disabling it would drop the focus; a second pick is ignored.
  const save = (value: string) => {
    const next = Number(value);
    if (settings.busy || next === stored) return;
    setPending(next);
    void settings
      .save({auth: {session_lifetime_seconds: next}})
      .then(
        result => {
          if (result !== undefined) toast('positive', t('settings.runtimeSaved'));
        },
        (error: unknown) => toastFailure(error, t, t('settings.runtimeFailed'))
      )
      .finally(() => setPending(null));
  };
  return (
    <Toolbar>
      <div className="rp-contents" data-setting="sessionLifetime">
        <LabeledSelect
          label={t('settings.sessionLifetime')}
          value={String(seconds)}
          items={sessionLifetimeItems(seconds, LOCALE[lang], t)}
          onChange={save}
          description={t('settings.sessionLifetimeHelp')}
        />
      </div>
    </Toolbar>
  );
}
