import {Fragment, useId} from 'react';
import {useT, type Key} from '../../i18n';
import {
  Button,
  Card,
  Checkbox,
  ConfirmDialog,
  ContextualHelp,
  DialogForm,
  DialogSection,
  Diff,
  Disclosure,
  Form,
  InlineAlert,
  Light,
  Radio,
  RadioGroup,
  Switch,
  TextLink,
  Toolbar
} from '../../ui/ui';
import type {RuleTemplate} from '../../dae/templates';
import {templateOptionKeys, templateOptionText, type TemplateChoice} from './template';
import type {RuleTemplatesModel} from './useRuleTemplates';
import type {OfflineFix} from '../shared/useOfflineFix';
import {BackendText} from '../../ui/BackendText';
import '../../ui/styles/impact.css';

// The simple view of the routing list: the routing modes as one choice, the detected one selected, and Apply to write
// another.
export function RuleTemplates({model}: {model: RuleTemplatesModel}) {
  const t = useT();
  const headingId = useId();
  const confirmFormId = useId();
  const optionsNoteId = useId();
  const {current, dialog} = model;
  const summaries: Partial<Record<RuleTemplate, Key>> = {
    single: 'rule.template.singleSummary',
    services: 'rule.template.servicesSummary',
    regions: 'rule.template.regionsSummary',
    homebound: 'rule.template.homeboundSummary'
  };
  const radios = (choices: TemplateChoice[]) =>
    choices.map(choice => {
      const summary = summaries[choice.id];
      return (
        <Radio
          key={choice.id}
          value={choice.id}
          label={choice.name}
          description={summary ? t(summary) : choice.help}
          help={summary ? {title: choice.name, text: choice.help} : undefined}
        />
      );
    });
  return (
    <div className="rp-col">
      <Card title={t('rule.template.mode')} titleId={headingId} reason={model.refusal}>
        {!current && <InlineAlert tone="informative">{t('rule.template.customNote', {file: model.file ?? ''})}</InlineAlert>}
        <Form
          className="rp-contents"
          onSubmit={event => {
            event.preventDefault();
            if (model.canApply) model.open();
          }}
        >
          <RadioGroup
            aria-labelledby={headingId}
            description={t('rule.template.common')}
            value={model.selected}
            onChange={id => model.select(id as RuleTemplate)}
          >
            {radios(model.primary)}
            <Disclosure flush title={t('rule.template.more')} defaultExpanded={model.more.some(choice => choice.id === model.selected)}>
              {radios(model.more)}
            </Disclosure>
          </RadioGroup>
          <div className="rp-col">
            {!model.selected && (
              <p id={optionsNoteId} className="rp-note">
                {t('rule.template.optionsNeedMode')}
              </p>
            )}
            {templateOptionKeys.map(option => (
              <Switch
                key={option}
                isSelected={model[option]}
                onChange={enabled => model.setOption(option, enabled)}
                // The options are written with a mode, so without one there is nothing for Apply to write.
                isDisabled={model.applying || !model.selected}
                aria-describedby={model.selected ? undefined : optionsNoteId}
                description={t(templateOptionText[option].help)}
              >
                {t(templateOptionText[option].label)}
              </Switch>
            ))}
          </div>
          <Toolbar>
            <Button accent type="submit" isDisabled={!model.canApply}>
              {t('rule.template.apply')}
            </Button>
            {model.refusal && <ContextualHelp title={t('rule.template.apply')} text={model.refusal} link={model.refusalLink} />}
          </Toolbar>
        </Form>
      </Card>
      <ConfirmDialog
        title={dialog ? t('rule.template.confirmTitle', {name: dialog.choice.name}) : ''}
        isOpen={!!dialog}
        tone="accent"
        confirmLabel={t('rule.template.apply')}
        isPending={model.applying}
        scrollBody
        onCancel={model.close}
        form={confirmFormId}
      >
        {dialog && (
          <DialogForm
            id={confirmFormId}
            onSubmit={event => {
              event.preventDefault();
              if (!model.applying) void model.confirm();
            }}
          >
            {dialog.invalid && (
              <InlineAlert
                key={dialog.invalid.id}
                title={t('ui.writeInvalid', {n: dialog.invalid.errors.length})}
                takeFocus
                action={dialog.invalid.fix && <OfflineAction fix={dialog.invalid.fix} />}
              >
                {dialog.invalid.errors.map((text, index) => (
                  <Fragment key={index}>
                    {index > 0 && <br />}
                    {text}
                  </Fragment>
                ))}
                <BackendText texts={dialog.invalid.backend} />
              </InlineAlert>
            )}
            <DialogSection>
              <p>{t('rule.template.scope', {file: dialog.file})}</p>
              {dialog.optionImpact.map(text => (
                <p key={text}>{text}</p>
              ))}
            </DialogSection>
            <ImpactList
              title={t('rule.template.created')}
              columns
              empty={t('rule.template.createdNone')}
              rows={dialog.impact.created.map(group => ({
                name: group.name,
                label: group.label,
                warning: dialog.impact.collisions.includes(group.name) ? t('rule.template.collision', {name: group.name}) : null
              }))}
            />
            {dialog.impact.reused.length > 0 && (
              <ImpactList
                title={t('rule.template.reused')}
                columns
                rows={dialog.impact.reused.map(group => ({name: group.name, label: null, warning: group.pinned ? t('rule.template.pinnedHelp') : null}))}
              />
            )}
            {dialog.impact.removedIncludes.length > 0 && (
              <ImpactList
                title={t('rule.template.removedIncludes')}
                description={t('rule.template.removedIncludesHelp')}
                rows={dialog.impact.removedIncludes.map(name => ({name, label: null, warning: null}))}
              />
            )}
            {dialog.impact.keptScope.length > 0 && (
              <ImpactList title={t('rule.template.keptScope')} rows={dialog.impact.keptScope.map(name => ({name, label: null, warning: null}))} />
            )}
            {dialog.dns !== null && (
              <Checkbox
                label={t('rule.template.addDns')}
                description={t('rule.template.addDnsHelp')}
                isSelected={dialog.dns}
                onChange={model.setDns}
                isDisabled={model.applying}
              />
            )}
            <Disclosure flush title={t('rule.template.changes', {file: dialog.file})}>
              <Diff rows={dialog.diff} label={t('rule.template.changes', {file: dialog.file})} />
            </Disclosure>
          </DialogForm>
        )}
      </ConfirmDialog>
    </div>
  );
}

type ImpactRow = {name: string; label: string | null; warning: string | null};
// The way out of a missing offline file: repair the loaded geodata in place, or read how to install it or the file.
function OfflineAction({fix}: {fix: OfflineFix}) {
  const t = useT();
  return fix.kind === 'download' ? (
    <Button isPending={fix.busy} onPress={() => void fix.run()}>
      {t('config.diagnostic.downloadGeodata')}
    </Button>
  ) : (
    <TextLink link={{href: fix.href, text: t(fix.geodata ? 'config.diagnostic.geodataDocs' : 'ov.lim.docsOffline'), external: true}} />
  );
}

// A titled list of groups in the apply dialog: each name with its label, and a warning light under it. `columns` lays
// a long list out in as many columns as fit.
function ImpactList({title, description, empty, columns, rows}: {title: string; description?: string; empty?: string; columns?: boolean; rows: ImpactRow[]}) {
  const headingId = useId();
  return (
    <section className="rp-impact-section" aria-labelledby={headingId}>
      <h3 className="rp-h3" id={headingId}>
        {title}
      </h3>
      {description && <p className="rp-note">{description}</p>}
      {rows.length ? (
        <ul className={columns ? 'rp-impact grid' : 'rp-impact'}>
          {rows.map(row => (
            <li key={row.name}>
              <span className="rp-cluster">
                <code className="rp-code">{row.name}</code>
                {row.label && <span className="rp-note">{row.label}</span>}
              </span>
              {row.warning && (
                <Light small tone="warn">
                  {row.warning}
                </Light>
              )}
            </li>
          ))}
        </ul>
      ) : (
        <p className="rp-note">{empty}</p>
      )}
    </section>
  );
}
