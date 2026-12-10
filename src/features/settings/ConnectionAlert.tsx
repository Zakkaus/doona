import {pageOrigin} from '../../api/engines';
import {useT} from '../../i18n';
import {Button, InlineAlert, TextLink, toast} from '../../ui/ui';
import {copyText} from '../shared/copy';
import type {profileView} from './view';

// A failed connection, with what to do when an HTTPS page could not reach an HTTP backend.
export function ConnectionAlert({result}: {result: NonNullable<ReturnType<typeof profileView>['result']>}) {
  const t = useT();
  const line = `${pageOrigin.key}: '${location.origin}'`;
  const copy = async () => {
    const copied = await copyText(line);
    toast(copied ? 'positive' : 'negative', t(copied ? 'settings.lineCopied' : 'settings.lineCopyFailed'));
  };
  return (
    <InlineAlert
      takeFocus
      action={
        <>
          {result.request && <span className="rp-code">{result.request}</span>}
          {result.steps && (
            <>
              <span>{t('settings.corsStepOrigin', {section: pageOrigin.section})}</span>
              <span className="rp-cluster">
                <code className="rp-code rp-limit-snippet">{line}</code>
                <Button small onPress={() => void copy()}>
                  {t('config.restart.copy')}
                </Button>
              </span>
              <span>{t('settings.corsStepBrowser')}</span>
            </>
          )}
          {result.link && <TextLink link={result.link} />}
        </>
      }
    >
      {result.text}
    </InlineAlert>
  );
}
