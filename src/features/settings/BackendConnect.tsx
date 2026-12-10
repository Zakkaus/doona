import {useLang, useT} from '../../i18n';
import {Button, Form, TextField} from '../../ui/ui';
import {suggestedBackendUrl} from '../../api/profiles';
import {ConnectionAlert} from './ConnectionAlert';
import {useBackendForm} from './useBackendForm';
import {apiPlaceholder, profileView} from './view';

// The sign-in page's form for leaving the demo: a backend's address, whose own sign-in follows once it answers.
export function BackendConnect() {
  const t = useT();
  const lang = useLang();
  const form = useBackendForm('', undefined, suggestedBackendUrl());
  const {result} = profileView([], form.result, t, lang);
  return (
    <Form
      className="rp-login"
      validationBehavior="aria"
      onSubmit={event => {
        event.preventDefault();
        void form.connect();
      }}
    >
      {result && <ConnectionAlert result={result} />}
      <TextField
        label={t('ui.backendUrl')}
        name="api"
        value={form.api}
        placeholder={apiPlaceholder}
        autoComplete="url"
        spellCheck={false}
        error={form.invalid ? t('settings.invalidUrl') : undefined}
        onChange={form.changeApi}
      />
      <Button accent className="rp-login-submit" type="submit" isDisabled={!form.api.trim()} isPending={form.pending || form.saving}>
        {t('login.submit')}
      </Button>
    </Form>
  );
}
