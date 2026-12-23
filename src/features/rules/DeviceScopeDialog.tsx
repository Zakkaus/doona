import {useT} from '../../i18n';
import {BackendText} from '../../ui/BackendText';
import {CheckboxSet} from '../../ui/CheckboxSet';
import {Button, DialogForm, DialogSection, ErrorMessage, InlineAlert, Link, ModalDialog, Radio, RadioGroup, TextField} from '../../ui/ui';
import type {PageProps} from '../../shell/routes';
import {useDeviceScope} from './useDeviceScope';

export function DeviceScopeDialog(props: PageProps) {
  const t = useT();
  const m = useDeviceScope(props);
  const locked = m.busy || !m.mode;
  return (
    <ModalDialog
      title={t('rule.scope.title')}
      isOpen
      onOpenChange={open => !open && m.close()}
      scrollBody
      reason={m.reason}
      footer={() => (
        <>
          <Button onPress={m.close}>{t('ui.cancel')}</Button>
          <Button accent isDisabled={m.disabled} isPending={m.busy} onPress={m.apply}>
            {t('rule.addApply')}
          </Button>
        </>
      )}
    >
      {/* Enter in the device field adds the device; only the footer writes. */}
      <DialogForm
        onSubmit={event => {
          event.preventDefault();
          if (!locked) m.add();
        }}
      >
        <ErrorMessage error={m.loadError} onRetry={m.retry} />
        {m.refusal && (
          <InlineAlert
            action={
              <Link appearance="link" href={m.sourceHref}>
                {t('rule.openSource')}
              </Link>
            }
          >
            {m.refusal}
          </InlineAlert>
        )}
        {m.failure && !m.refusal && (
          <InlineAlert key={m.failure.id} title={m.failure.text} takeFocus>
            {m.failure.lines.map((line, index) => (
              <p key={index}>{line}</p>
            ))}
            <BackendText texts={m.failure.backend ?? []} />
          </InlineAlert>
        )}
        <RadioGroup label={t('rule.scope.mode')} description={t('rule.scope.modeHelp')} value={m.mode} onChange={m.setMode} isDisabled={locked}>
          <Radio value="all" label={t('rule.scope.all')} />
          <Radio value="only" label={t('rule.scope.only')} description={t('rule.scope.onlyHelp')} />
          <Radio value="except" label={t('rule.scope.except')} description={t('rule.scope.exceptHelp')} />
        </RadioGroup>
        {m.mode && m.mode !== 'all' && (
          <>
            {m.noneSeen && <p className="rp-note">{t('rule.scope.none')}</p>}
            {m.devices.length > 0 && (
              <CheckboxSet label={t('rule.scope.devices')} items={m.devices} value={m.chosen} onChange={m.setChosen} isDisabled={locked} />
            )}
            <TextField
              label={t('rule.scope.add')}
              description={t('rule.scope.addHelp')}
              value={m.entry}
              onChange={m.setEntry}
              error={m.entryError}
              isDisabled={locked}
              autoComplete="off"
              spellCheck={false}
              action={
                <Button type="submit" isDisabled={locked || !m.entry.trim()}>
                  {t('rule.scope.addAction')}
                </Button>
              }
            />
            <DialogSection>
              {m.ipv4Note && <p className="rp-note">{t('rule.scope.ipv4Note')}</p>}
              <p className="rp-note">{t('rule.scope.dnsNote')}</p>
            </DialogSection>
          </>
        )}
      </DialogForm>
    </ModalDialog>
  );
}
