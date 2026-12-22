import type {ReactNode} from 'react';
import {useLang, useT} from '../../i18n';
import {useCapabilities, useRuntimeSettings, useVersion} from '../../store';
import {DaeCode} from '../../ui/DaeCode';
import InfoCircle from '../../ui/icons/InfoCircle';
import SettingsIcon from '../../ui/icons/Settings';
import {Button, Empty, InlineAlert, Link, PopoverDialog, TextLink} from '../../ui/ui';
import type {LimitHelp} from './limitHint';
import {isLimited, isRecorder, missingData, type Missing} from './missing';
import {useDismissed, type Notice} from './useDismissed';

// After S2's ContextualHelp, with its label beside the icon: a popover with the cause, the settings that lift it and a link.
export function LimitHelpButton({help, quiet = true}: {help: LimitHelp; quiet?: boolean}) {
  return (
    <PopoverDialog
      title={help.label}
      placement="bottom end"
      trigger={
        <Button quiet={quiet}>
          <InfoCircle />
          {help.label}
        </Button>
      }
    >
      {() => (
        <>
          <p className="rp-limit-help">{help.text}</p>
          {help.snippet && <DaeCode as="pre" className="rp-limit-snippet" text={help.snippet} />}
          {help.links.map(link => (
            <TextLink key={link.href} link={link} />
          ))}
        </>
      )}
    </PopoverDialog>
  );
}

// Why the resource has no data, once `empty` says there is none to show. Only a recorder the backend offers needs the
// runtime settings, which tell its Off mode from a list with nothing in it yet.
export function useMissing(id: string | null, empty = true, label?: string | null): Missing | undefined {
  const t = useT();
  const lang = useLang();
  const capabilities = useCapabilities().data;
  const version = useVersion().data;
  const asked = empty && id !== null && isLimited(id) ? id : null;
  const resources = capabilities?.resources;
  const recorded = asked !== null && isRecorder(asked) && resources?.[asked].available === true && resources.runtime_settings.available;
  const recording = useRuntimeSettings(recorded).data?.recording;
  return asked && capabilities ? missingData(asked, {capabilities, version, recording, label}, t, lang) : undefined;
}

// The line and its one action: centred where the data would be, with `inline` as a row inside other content, or with
// `alert` as a notice above content that lacks it, whose action is a button whatever it leads to.
export function MissingLine({missing, inline, alert, onClose}: {missing: Missing; inline?: boolean; alert?: boolean; onClose?: () => void}) {
  if (alert)
    return (
      <InlineAlert
        tone="notice"
        onClose={onClose}
        action={
          missing.help ? (
            <LimitHelpButton help={missing.help} quiet={false} />
          ) : (
            missing.link && (
              <Link appearance="button" href={missing.link.href} external={missing.link.external}>
                {missing.link.external ? <InfoCircle /> : <SettingsIcon />}
                {missing.link.text}
              </Link>
            )
          )
        }
      >
        <strong>{missing.text}</strong>
      </InlineAlert>
    );
  const action = missing.help ? <LimitHelpButton help={missing.help} /> : missing.link && <TextLink link={missing.link} />;
  return inline ? (
    <div className="rp-cluster">
      <span className="rp-note">{missing.text}</span>
      {action}
    </div>
  ) : (
    <Empty>
      {missing.text}
      {action && <div className="rp-cluster">{action}</div>}
    </Empty>
  );
}

// The `alert` notice with a close button. Closed, it leaves nothing, or with `keepLine` the inline row, for content that
// would otherwise not say why it lacks data.
export function MissingNotice({notice, missing, keepLine}: {notice: Notice; missing: Missing; keepLine?: boolean}) {
  const [closed, close] = useDismissed(notice, missing.cause);
  if (!closed) return <MissingLine alert missing={missing} onClose={close} />;
  return keepLine ? <MissingLine inline missing={missing} /> : null;
}

// `children` is the page's own text, which stays when the reason is not known. `titled` sits under a title that names
// the feature already.
export function MissingData({id, inline, titled, children}: {id: string | null; inline?: boolean; titled?: boolean; children?: ReactNode}) {
  const missing = useMissing(id, true, titled ? null : undefined);
  return missing ? <MissingLine missing={missing} inline={inline} /> : children;
}
