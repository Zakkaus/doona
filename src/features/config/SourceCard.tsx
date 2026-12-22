import {Suspense, useEffect, useLayoutEffect, useMemo, useRef, type ComponentProps} from 'react';
import {useLang, useT} from '../../i18n';
import {
  Badge,
  Button,
  Card,
  ConfirmDialog,
  DataTable,
  Diff,
  Disclosure,
  HelpRow,
  Light,
  Link,
  PageSkeleton,
  Toolbar,
  type Action,
  type PageShape,
  type TableColumn
} from '../../ui/ui';
import FileText from '../../ui/icons/FileText';
import LinkOut from '../../ui/icons/LinkOut';
import type {DiagnosticRow} from '../shared/diagnosticRows';
import {docsHref} from '../shared/docs';
import {preloadable} from '../../ui/preloadable';
import type {CodeEditor} from '../../ui/code/CodeEditor';
import {ChangedOnDisk} from './ChangedOnDisk';
import {RestartNotice} from './RestartNotice';
import {useSourceCard, type SourceCardProps} from './useConfigPage';
import {locatedForms} from './sourceForms';
// CodeMirror loads with the editor, not with the page; the source tab starts it while the file is still being read.
const editor = preloadable<ComponentProps<typeof CodeEditor>>(() => import('../../ui/code/CodeEditor').then(module => ({default: module.CodeEditor})));
export const preloadEditor = () => editor.preload().catch(() => undefined);
// The editor's height follows the file, so its block is a typical file's.
export const editorBlock: PageShape = [{block: 560}];
export function SourceCard(props: SourceCardProps) {
  const {canValidate} = props;
  const t = useT();
  const lang = useLang();
  const {
    writable,
    links,
    diagnostics: d,
    note,
    refused,
    restart,
    restartCommand,
    marks,
    text,
    names,
    focus,
    focusKey,
    dirty,
    conflict,
    keep,
    validate,
    requestSave,
    review,
    cancel,
    change,
    view,
    busy,
    validating,
    saving,
    saveButton,
    validateDisabled,
    reason
  } = useSourceCard(props);
  // The diagnostics are the editor's banner, which mounts after the request while the editor is still loading;
  // the focus then waits for the editor's own effects, as it does when the editor is already there.
  const panel = useRef<HTMLDivElement>(null);
  const focusPending = useRef(false);
  const focusPanel = () => {
    if (!focusPending.current || !panel.current) return;
    focusPending.current = false;
    panel.current.focus();
    // The pinned toolbar would cover it at the top edge.
    panel.current.scrollIntoView({block: 'center'});
  };
  useEffect(() => {
    focusPending.current = !!props.focusDiagnostics;
    focusPanel();
  }, [props.focusDiagnostics, props.focusLine, props.source.id]);
  const located = locatedForms(links, focus, text);
  const jumps = located.length ? located : links;
  const formLinks = (
    <Toolbar aria-label={t('config.forms')}>
      {jumps.map(link => (
        <Link key={link.from} appearance="button" href={link.href}>
          {link.label}
        </Link>
      ))}
    </Toolbar>
  );
  // `go` is a new function each render; a ref keeps the columns, and so the rows, stable.
  const go = useRef(d.go);
  useLayoutEffect(() => {
    go.current = d.go;
  });
  // Another file's rows name it beside the line.
  const sourceId = props.source.id;
  const elsewhere = d.rows.some(row => row.sourceId !== sourceId);
  const offline = d.rows.some(row => row.offline);
  // The minima share a 393px phone's card without scrolling sideways.
  const columns = useMemo(
    (): TableColumn<DiagnosticRow>[] => [
      {
        id: 'level',
        label: t('config.level'),
        minWidth: 80,
        grow: 0,
        render: row => (
          <Light small tone={row.tone}>
            {row.levelText}
          </Light>
        )
      },
      {
        id: 'line',
        label: t('nodes.preview.line'),
        minWidth: elsewhere ? 116 : 48,
        grow: 0,
        render: row => (row.sourceId === sourceId ? (row.line ?? '—') : row.where)
      },
      {
        id: 'message',
        label: t('log.message'),
        minWidth: 140,
        isRowHeader: true,
        text: 'wrap',
        render: row => (
          <div>
            {row.message}
            {row.backend && !row.message.includes(row.backend) && <div className="rp-label">{row.backend}</div>}
          </div>
        )
      },
      {
        id: 'actions',
        actions: true,
        label: t('ui.actions'),
        minWidth: offline ? 96 : 72,
        grow: 0,
        render: row => (
          <span className="rp-chain">
            <span className="rp-action-slot">
              {row.action && (
                <Button
                  small
                  quiet
                  icon
                  label={row.action === 'jump' ? t('config.jumpToLine', {line: row.line!}) : t('config.openSourceAt', {where: row.where})}
                  onPress={() => go.current(row)}
                >
                  <FileText />
                </Button>
              )}
            </span>
            {row.offline && (
              <Link
                appearance="button"
                small
                quiet
                icon
                external
                label={t('ov.lim.docsOffline')}
                tip={t('ov.lim.docsOffline')}
                href={docsHref(lang, 'offline-dependency')}
              >
                <LinkOut />
              </Link>
            )}
          </span>
        )
      }
    ],
    [t, lang, sourceId, elsewhere, offline]
  );
  const banner = (
    <div ref={panel} tabIndex={-1} role="region" aria-label={t('config.diagnostics')} className="rp-col">
      <HelpRow help={d.captionHelp}>
        <span className="rp-label">{d.caption}</span>
      </HelpRow>
      {d.rows.length > 0 && <DataTable label={t('config.diagnostics')} rows={d.rows} cols={columns} height={264} fit />}
    </div>
  );
  const actions: Action[] = [
    ...(canValidate
      ? [
          {
            id: 'validate',
            label: t('config.validate'),
            isPending: validating,
            isDisabled: validateDisabled,
            reason: reason ?? undefined,
            onAction: () => void validate()
          }
        ]
      : []),
    ...(dirty
      ? [
          {id: 'cancel', label: t('ui.cancel'), isDisabled: busy, onAction: cancel},
          {
            id: 'save',
            label: t('config.save'),
            accent: true,
            isPending: saving,
            isDisabled: saveButton.disabled,
            reason: saveButton.tip ?? reason ?? undefined,
            onAction: requestSave
          }
        ]
      : [])
  ];
  return (
    <Card
      title={t('config.editor')}
      className="rp-source-card"
      aria-label={view.label}
      help={writable ? {title: t('config.editor'), text: t('config.writeHelp')} : undefined}
      reason={reason}
    >
      <div className="rp-row rp-source-note">
        <span className="rp-cluster">
          {dirty ? (
            <>
              <Badge tone="warn">{t('config.unsaved')}</Badge>
              <span className="rp-label">{t('config.unsavedHint')}</span>
            </>
          ) : (
            <span className="rp-label">{note}</span>
          )}
        </span>
      </div>
      {conflict && <ChangedOnDisk message={conflict} busy={busy} keep={keep} />}
      {restart.length > 0 && <RestartNotice settings={restart} sources={props.sources} command={restartCommand} />}
      {located.length ? formLinks : links.length > 0 && <Disclosure title={t('config.forms')}>{formLinks}</Disclosure>}
      <Suspense fallback={<PageSkeleton panel shape={editorBlock} />}>
        <editor.Component
          actions={actions}
          label={view.label}
          value={text}
          readOnly={!writable || busy}
          onChange={change}
          onReadOnlyAttempt={refused}
          marks={marks}
          focusLine={focus}
          focusKey={focusKey}
          banner={banner}
          names={names}
          onSave={dirty && !busy ? requestSave : undefined}
        />
        <AfterMount run={focusPanel} />
      </Suspense>
      <ConfirmDialog
        title={t('rule.template.changes', {file: view.label})}
        tone="accent"
        confirmLabel={t('config.save')}
        isOpen={review.isOpen}
        isDisabled={saveButton.disabled}
        reason={saveButton.disabled ? saveButton.tip : null}
        onCancel={review.onCancel}
        onConfirm={review.onConfirm}
        scrollBody
      >
        <Diff rows={review.rows} label={t('rule.template.changes', {file: view.label})} />
      </ConfirmDialog>
    </Card>
  );
}

// Runs after the effects of the siblings before it, once they have mounted.
function AfterMount({run}: {run: () => void}) {
  const first = useRef(run);
  useEffect(() => first.current(), []);
  return null;
}
