import {pageOrigin} from '../../api/engines';
import {useT} from '../../i18n';
import {InlineAlert, TextLink} from '../../ui/ui';
import {CopyLine} from '../shared/CopyLine';
import type {profileView} from './view';

// A failed connection, with what to do when an HTTPS page could not reach an HTTP backend.
export function ConnectionAlert({result}: {result: NonNullable<ReturnType<typeof profileView>['result']>}) {
  const t = useT();
  const line = `${pageOrigin.key}: '${location.origin}'`;
  return (
    <InlineAlert
      takeFocus
      action={
        <>
          {result.request && <span className="rp-code">{result.request}</span>}
          {result.steps && (
            <>
              <span>{t('settings.corsStepOrigin', {section: pageOrigin.section})}</span>
              <CopyLine text={line} copied="settings.lineCopied" failed="settings.lineCopyFailed" />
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
