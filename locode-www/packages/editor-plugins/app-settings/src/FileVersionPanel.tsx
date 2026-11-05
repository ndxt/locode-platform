import { isMarkdownDocType } from '@shenbi/editor-core';
import { useDisplayMessageState } from '@shenbi/i18n';
import { createDisplayError } from '@shenbi/i18n/core';
import { useCurrentLocale } from '@shenbi/i18n';
import { i18n } from './i18n';
import React from 'react';
import { Alert, Button, Empty, Form, Input, Modal, Select, Space, Spin, Tabs, Tag } from 'antd';
import {
  getPluginCommandAccess,
  type BottomPanelTabRenderContext,
} from '@shenbi/editor-plugin-api';
import { FileVersionPreview } from './FileVersionPreview';
import {
  FILE_VERSION_COMMANDS as COMMANDS,
  downloadFileVersion,
  fileVersionJson,
  type FileVersionDocument,
} from './file-version-commands';
import {
  PROJECT_VERSION_COMMANDS,
  versionRecord,
  versionRows,
  versionString,
  type VersionRecord,
} from './version-commands';
import './version-style.css';
type Replacement = {
  target: string;
  fileId: string;
  fileName: string;
  docType: string;
  expectedContent: string;
  content: string;
  document: unknown;
  source: string | (() => string);
};
class PreviewBoundary extends React.Component<
  {
    children: React.ReactNode;
  },
  {
    error: Error | null;
  }
> {
  state: { error: Error | null } = { error: null };
  static getDerivedStateFromError(failure: Error) {
    return { error: failure };
  }
  render() {
    return this.state.error ? (
      <Alert
        type="warning"
        title={i18n.t('fileVersion.previewUnavailable', { ns: 'pluginAppSettings' })}
        description={this.state.error.message}
      />
    ) : (
      this.props.children
    );
  }
}
function currentDocument(value: unknown): FileVersionDocument {
  const row = versionRecord(value);
  if (typeof row.content !== 'string')
    throw createDisplayError(() =>
      i18n.t('fileVersion.invalidContent', { ns: 'pluginAppSettings' }),
    );
  if (!isMarkdownDocType(row.docType)) fileVersionJson(row.content);
  return row as unknown as FileVersionDocument;
}
function getFlowDefinitionHelp() {
  return i18n.t('fileVersion.flowDefinitionHelp', { ns: 'pluginAppSettings' });
}
const versionDocTypes = new Set([
  'page',
  'mobile',
  'api',
  'flow',
  'requirement',
  'tableDesign',
  'ontology',
  'ontoCandidate',
  'plan',
]);
function preparedContent(preview: VersionRecord, docType: string): string {
  if (typeof preview.content !== 'string')
    throw createDisplayError(() =>
      i18n.t('fileVersion.contentUnavailable', { ns: 'pluginAppSettings' }),
    );
  if (!isMarkdownDocType(docType)) fileVersionJson(preview.content);
  return preview.content;
}
export function FileVersionPanel({ context }: { context: BottomPanelTabRenderContext }) {
  useCurrentLocale();
  const pluginContext = context.environment?.pluginContext;
  const commandAccess = React.useMemo(
    () => (pluginContext ? getPluginCommandAccess(pluginContext) : undefined),
    [pluginContext],
  );
  const fileId = context.file?.id;
  const docType = context.file?.type ?? '';
  const supportsFileVersion = versionDocTypes.has(docType);
  const target = `${pluginContext?.backend?.applicationId ?? ''}:${fileId ?? ''}`;
  const activeTarget = React.useRef(target);
  activeTarget.current = target;
  const [historyData, setHistory] = React.useState<{
    target: string;
    rows: VersionRecord[];
    defaultNote?: string;
  }>({
    target,
    rows: [],
  });
  const history = historyData.target === target ? historyData.rows : [];
  const [selected, setSelected] = React.useState<string>();
  const [historicalData, setHistorical] = React.useState<{
    target: string;
    content: string;
    document: unknown;
  }>();
  const historical = historicalData?.target === target ? historicalData : undefined;
  const [branch, setBranch] = React.useState('');
  const [pendingCommit, setPendingCommit] = React.useState(false);
  const [canDismissFailedCommit, setCanDismissFailedCommit] = React.useState(false);
  const [loading, setLoading] = React.useState(false);
  const [reading, setReading] = React.useState(false);
  const [busy, setBusy] = React.useState(false);
  const [error, setError] = useDisplayMessageState();
  const [notice, setNotice] = useDisplayMessageState();
  const [replacement, setReplacement] = React.useState<Replacement>();
  const [commitDialog, setCommitDialog] = React.useState<{ target: string; note: string }>();
  const fileInput = React.useRef<HTMLInputElement>(null);
  const mounted = React.useRef(true);
  const readRevision = React.useRef(0);
  const historyRevision = React.useRef(0);
  const isCurrentTarget = React.useCallback(
    (expectedTarget: string) => mounted.current && activeTarget.current === expectedTarget,
    [],
  );
  React.useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      readRevision.current += 1;
      historyRevision.current += 1;
    };
  }, []);
  React.useEffect(() => {
    setBusy(false);
    setNotice(() => '');
    setError(() => '');
    setReplacement(undefined);
    setCommitDialog(undefined);
    setPendingCommit(false);
    setCanDismissFailedCommit(false);
  }, [target]);
  const invoke = React.useCallback(
    async (command: string, payload?: unknown) => {
      if (!commandAccess?.canExecute())
        throw createDisplayError(() =>
          i18n.t('fileVersion.hostUnavailable', { ns: 'pluginAppSettings' }),
        );
      return commandAccess.execute(command, payload);
    },
    [commandAccess],
  );
  const refresh = React.useCallback(async () => {
    if (!fileId || !supportsFileVersion) return;
    const revision = ++historyRevision.current;
    const requestedTarget = target;
    setLoading(true);
    setError(() => '');
    try {
      const value = versionRecord(await invoke(COMMANDS.history, { fileId, limit: 100 }));
      if (
        !mounted.current ||
        activeTarget.current !== requestedTarget ||
        historyRevision.current !== revision
      )
        return;
      const commits = versionRows(value.commits ?? []);
      setHistory({
        target: requestedTarget,
        rows: commits,
        defaultNote: `Commit ${versionString(value.kind)}: ${versionString(value.sourceId)}`,
      });
      setPendingCommit(value.pendingCommit === true);
      setCanDismissFailedCommit(value.canDismissFailedCommit === true);
      setBranch(versionString(value.branch));
      setSelected((previous) =>
        commits.some((row) => row.commitId === previous)
          ? previous
          : versionString(commits[0]?.commitId) || undefined,
      );
    } catch (failure) {
      if (
        mounted.current &&
        activeTarget.current === requestedTarget &&
        historyRevision.current === revision
      )
        setError(() =>
          failure instanceof Error
            ? failure.message
            : i18n.t('fileVersion.historyFailed', { ns: 'pluginAppSettings' }),
        );
    } finally {
      if (
        mounted.current &&
        activeTarget.current === requestedTarget &&
        historyRevision.current === revision
      )
        setLoading(false);
    }
  }, [fileId, invoke, target, supportsFileVersion]);
  React.useEffect(() => {
    void refresh();
  }, [refresh]);
  const entry = history.find((row) => row.commitId === selected);
  React.useEffect(() => {
    const revision = ++readRevision.current;
    const requestedTarget = target;
    setHistorical(undefined);
    if (!entry || !fileId || !supportsFileVersion) {
      setReading(false);
      return;
    }
    setReading(true);
    void (async () => {
      try {
        const row = versionRecord(
          await invoke(PROJECT_VERSION_COMMANDS.file, {
            commitId: entry.commitId,
            path: entry.path,
          }),
        );
        const content = versionString(row.text);
        fileVersionJson(content);
        if (
          docType !== 'flow' &&
          !isMarkdownDocType(docType) &&
          isCurrentTarget(requestedTarget) &&
          readRevision.current === revision
        )
          setHistorical({ target: requestedTarget, content, document: undefined });
        if (!isCurrentTarget(requestedTarget) || readRevision.current !== revision) return;
        const preview = versionRecord(
          await invoke(COMMANDS.preview, { fileId, content, format: 'native' }),
        );
        if (isCurrentTarget(requestedTarget) && readRevision.current === revision) {
          setHistorical({
            target: requestedTarget,
            content: preparedContent(preview, docType),
            document: preview.document,
          });
          setError(() => '');
        }
      } catch (failure) {
        if (isCurrentTarget(requestedTarget) && readRevision.current === revision)
          setError(() =>
            failure instanceof Error
              ? failure.message
              : i18n.t('fileVersion.versionFailed', { ns: 'pluginAppSettings' }),
          );
      } finally {
        if (isCurrentTarget(requestedTarget) && readRevision.current === revision)
          setReading(false);
      }
    })();
  }, [entry, fileId, docType, invoke, target, isCurrentTarget, supportsFileVersion]);
  const request = async (action: () => Promise<void>) => {
    const requestedTarget = target;
    setBusy(true);
    setError(() => '');
    setNotice(() => '');
    try {
      await action();
    } catch (failure) {
      if (isCurrentTarget(requestedTarget))
        setError(() =>
          failure instanceof Error
            ? failure.message
            : i18n.t('feedback.operationFailed', { ns: 'pluginAppSettings' }),
        );
    } finally {
      if (isCurrentTarget(requestedTarget)) setBusy(false);
    }
  };
  const prepare = async (
    content: string,
    source: string | (() => string),
    requestedTarget = target,
  ) => {
    if (!fileId || !isCurrentTarget(requestedTarget)) return;
    const format = isMarkdownDocType(docType) ? 'markdown' : 'native';
    if (!isMarkdownDocType(docType)) fileVersionJson(content);
    const current = currentDocument(await invoke(COMMANDS.current, { fileId }));
    if (!isCurrentTarget(requestedTarget)) return;
    const preview = versionRecord(
      await invoke(COMMANDS.preview, {
        fileId,
        content,
        format,
        forReplacement: true,
      }),
    );
    if (!isCurrentTarget(requestedTarget)) return;
    setReplacement({
      target: requestedTarget,
      fileId,
      fileName: current.fileName,
      docType: current.docType,
      expectedContent: current.content,
      content: preparedContent(preview, current.docType),
      document: preview.document,
      source,
    });
  };
  const commitVersion = (note?: string) =>
    request(async () => {
      let value: unknown;
      try {
        value = await invoke(COMMANDS.commit, { fileId, ...(note === undefined ? {} : { note }) });
      } finally {
        if (isCurrentTarget(target)) await refresh();
      }
      if (!isCurrentTarget(target)) return;
      const result = versionRecord(value);
      const incomplete = result.state !== 'SUCCEEDED';
      setPendingCommit(incomplete);
      setNotice(() =>
        i18n.t(
          incomplete
            ? 'fileVersion.commitPending'
            : result.syncStatus === 'REMOTE_VERIFIED'
              ? 'fileVersion.committedAndPushed'
              : 'fileVersion.committed',
          { ns: 'pluginAppSettings', commit: versionString(result.commitId).slice(0, 8) },
        ),
      );
      if (result.error && typeof result.error === 'object') {
        const detail = versionString(versionRecord(result.error).detail);
        if (detail) setError(() => detail);
      }
    });
  if (!fileId)
    return (
      <Empty
        description={i18n.t('fileVersion.openDesignFile', { ns: 'pluginAppSettings' })}
        image={Empty.PRESENTED_IMAGE_SIMPLE}
      />
    );
  if (!supportsFileVersion)
    return (
      <Empty
        description={i18n.t('fileVersion.unsupportedType', { ns: 'pluginAppSettings' })}
        image={Empty.PRESENTED_IMAGE_SIMPLE}
      />
    );
  return (
    <div className="file-version-panel">
      <div className="file-version-panel__toolbar">
        <Space wrap>
          <strong>{context.file?.name}</strong>
          {branch && historyData.target === target ? (
            <Tag>
              {i18n.t('git.developmentBranchPrefix', { ns: 'pluginAppSettings' })}
              {branch}
            </Tag>
          ) : null}
          <Button
            size="small"
            type="primary"
            loading={loading}
            disabled={busy}
            onClick={() => void refresh()}
          >
            {i18n.t('fileVersion.refreshHistory', { ns: 'pluginAppSettings' })}
          </Button>
          {canDismissFailedCommit ? (
            <Button
              size="small"
              disabled={busy || loading}
              title={i18n.t('fileVersion.dismissFailureHelp', { ns: 'pluginAppSettings' })}
              onClick={() =>
                void request(async () => {
                  const result = versionRecord(
                    await invoke(COMMANDS.dismissCommit, { fileId, confirmed: true }),
                  );
                  if (!isCurrentTarget(target)) return;
                  if (result.dismissed !== true)
                    throw createDisplayError(() =>
                      i18n.t('fileVersion.dismissFailureFailed', { ns: 'pluginAppSettings' }),
                    );
                  await refresh();
                  if (isCurrentTarget(target))
                    setNotice(() =>
                      i18n.t('fileVersion.dismissedFailure', { ns: 'pluginAppSettings' }),
                    );
                })
              }
            >
              {i18n.t('fileVersion.dismissFailure', { ns: 'pluginAppSettings' })}
            </Button>
          ) : null}
          <Button
            size="small"
            disabled={busy || loading || Boolean(replacement)}
            onClick={() => {
              if (pendingCommit) void commitVersion();
              else
                setCommitDialog({
                  target,
                  note: historyData.target === target ? (historyData.defaultNote ?? '') : '',
                });
            }}
          >
            {i18n.t(pendingCommit ? 'fileVersion.retryCommit' : 'fileVersion.commit', {
              ns: 'pluginAppSettings',
            })}
          </Button>
          <Button
            size="small"
            disabled={busy}
            onClick={() =>
              void request(async () => {
                const current = currentDocument(await invoke(COMMANDS.current, { fileId }));
                if (!isCurrentTarget(target)) return;
                downloadFileVersion(current.content, current.fileName, current.docType);
              })
            }
          >
            {i18n.t('fileVersion.exportCurrent', { ns: 'pluginAppSettings' })}
          </Button>
          <Button size="small" disabled={busy} onClick={() => fileInput.current?.click()}>
            {isMarkdownDocType(docType)
              ? i18n.t('fileVersion.importMarkdown', { ns: 'pluginAppSettings' })
              : i18n.t('fileVersion.importJson', { ns: 'pluginAppSettings' })}
          </Button>
          <input
            ref={fileInput}
            type="file"
            accept={isMarkdownDocType(docType) ? '.md,text/markdown' : '.json,application/json'}
            hidden
            aria-label={
              isMarkdownDocType(docType)
                ? i18n.t('fileVersion.importMarkdownDocument', { ns: 'pluginAppSettings' })
                : i18n.t('fileVersion.importObjectJson', { ns: 'pluginAppSettings' })
            }
            onChange={(event) => {
              const file = event.target.files?.[0];
              event.target.value = '';
              if (!file) return;
              void request(async () => {
                if ((!isMarkdownDocType(docType) && !file.size) || file.size > 16 * 1024 * 1024)
                  throw createDisplayError(() =>
                    i18n.t('fileVersion.importSizeLimit', { ns: 'pluginAppSettings' }),
                  );
                const content = await file.text();
                if (!isCurrentTarget(target)) return;
                await prepare(
                  content,
                  () =>
                    i18n.t('fileVersion.importSource', {
                      ns: 'pluginAppSettings',
                      format: isMarkdownDocType(docType) ? 'Markdown' : 'JSON',
                      name: file.name,
                    }),
                  target,
                );
              });
            }}
          />
        </Space>
        <p className="version-help">
          {i18n.t('fileVersion.exchangeHelp', { ns: 'pluginAppSettings' })}
        </p>
      </div>
      {docType === 'flow' ? <Alert type="info" showIcon title={getFlowDefinitionHelp()} /> : null}
      {error ? <Alert type="error" showIcon title={error} /> : null}
      {notice ? (
        <Alert type={pendingCommit ? 'warning' : 'success'} showIcon title={notice} />
      ) : null}
      <div className="file-version-panel__selection">
        <Select
          aria-label={i18n.t('fileVersion.selectHistory', { ns: 'pluginAppSettings' })}
          value={historyData.target === target ? selected : undefined}
          loading={loading}
          placeholder={i18n.t('fileVersion.noHistory', { ns: 'pluginAppSettings' })}
          style={{ minWidth: 240, flex: 1 }}
          disabled={busy}
          onChange={setSelected}
          options={history.map((row) => ({
            value: versionString(row.commitId),
            label: `${versionString(row.commitId).slice(0, 8)} · ${versionString(row.message) || i18n.t('fileVersion.historicalVersion', { ns: 'pluginAppSettings' })}${row.commitTime ? ` · ${String(row.commitTime)}` : ''}`,
          }))}
        />
        <Button
          size="small"
          disabled={!historical || busy || reading}
          onClick={() => {
            if (historical)
              downloadFileVersion(
                historical.content,
                `${(context.file?.name ?? 'object').replace(/\.(md|json)$/i, '')}-${selected?.slice(0, 8)}`,
                docType,
              );
          }}
        >
          {i18n.t('fileVersion.downloadSelected', { ns: 'pluginAppSettings' })}
        </Button>
        <Button
          size="small"
          disabled={!historical || busy || reading}
          onClick={() =>
            void request(async () => {
              if (historical)
                await prepare(historical.content, () =>
                  i18n.t('git.commitSource', { ns: 'pluginAppSettings', commit: selected }),
                );
            })
          }
        >
          {i18n.t('fileVersion.restoreSelected', { ns: 'pluginAppSettings' })}
        </Button>
      </div>
      <Spin
        spinning={reading}
        classNames={{
          root: 'file-version-panel__loading',
          container: 'file-version-panel__loading-content',
        }}
      >
        {historical ? (
          <Tabs
            className="file-version-tabs"
            size="small"
            items={[
              {
                key: 'preview',
                get label() {
                  return i18n.t('fileVersion.readOnlyPreview', { ns: 'pluginAppSettings' });
                },
                children: (
                  <PreviewBoundary key={selected}>
                    {historical.document !== undefined ? (
                      <FileVersionPreview document={historical.document} docType={docType} />
                    ) : (
                      <Alert
                        type="info"
                        title={i18n.t('fileVersion.downloadWithoutPreview', {
                          ns: 'pluginAppSettings',
                        })}
                      />
                    )}
                  </PreviewBoundary>
                ),
              },
              {
                key: 'json',
                label: isMarkdownDocType(docType)
                  ? i18n.t('fileVersion.markdownSource', { ns: 'pluginAppSettings' })
                  : docType === 'flow'
                    ? i18n.t('fileVersion.flowDefinitionJson', { ns: 'pluginAppSettings' })
                    : i18n.t('fileVersion.nativeJson', { ns: 'pluginAppSettings' }),
                children: <pre className="version-file-text">{historical.content}</pre>,
              },
            ]}
          />
        ) : !loading && !reading && !error ? (
          <Empty
            description={i18n.t('fileVersion.noHistoryHelp', { ns: 'pluginAppSettings' })}
            image={Empty.PRESENTED_IMAGE_SIMPLE}
          />
        ) : null}
      </Spin>
      <Modal
        open={commitDialog?.target === target}
        title={i18n.t('fileVersion.commit', { ns: 'pluginAppSettings' })}
        okText={i18n.t('fileVersion.confirmCommit', { ns: 'pluginAppSettings' })}
        cancelText={i18n.t('cancel', { ns: 'common' })}
        mask={{ closable: false }}
        onCancel={() => setCommitDialog(undefined)}
        onOk={() => {
          if (!commitDialog || !isCurrentTarget(commitDialog.target) || busy) return;
          setCommitDialog(undefined);
          void commitVersion(commitDialog.note);
        }}
      >
        <Form layout="vertical" component="div">
          <Form.Item
            label={i18n.t('fileVersion.commitNote', { ns: 'pluginAppSettings' })}
            htmlFor="file-version-commit-note"
          >
            <Input.TextArea
              id="file-version-commit-note"
              value={commitDialog?.note ?? ''}
              onChange={(event) => setCommitDialog({ target, note: event.target.value })}
              maxLength={2000}
              rows={4}
              showCount
            />
          </Form.Item>
        </Form>
      </Modal>
      <Modal
        open={Boolean(replacement?.target === target)}
        width="min(960px, 90vw)"
        title={i18n.t('fileVersion.replaceTitle', {
          ns: 'pluginAppSettings',
          name: replacement?.fileName ?? '',
        })}
        okText={i18n.t('fileVersion.confirmReplace', { ns: 'pluginAppSettings' })}
        cancelText={i18n.t('cancel', { ns: 'common' })}
        confirmLoading={busy}
        onCancel={() => {
          if (!busy) setReplacement(undefined);
        }}
        onOk={() =>
          void request(async () => {
            if (!replacement || !isCurrentTarget(replacement.target)) return;
            await invoke(COMMANDS.replace, {
              fileId: replacement.fileId,
              expectedContent: replacement.expectedContent,
              content: replacement.content,
              format: isMarkdownDocType(replacement.docType) ? 'markdown' : 'native',
              confirmed: true,
            });
            if (isCurrentTarget(replacement.target)) {
              setReplacement(undefined);
              setNotice(() => i18n.t('fileVersion.replacedNotice', { ns: 'pluginAppSettings' }));
            }
          })
        }
      >
        {replacement ? (
          <div className="file-version-replacement">
            <Alert
              type="warning"
              showIcon
              title={i18n.t('fileVersion.replacementWarning', {
                ns: 'pluginAppSettings',
                source:
                  typeof replacement.source === 'function'
                    ? replacement.source()
                    : replacement.source,
              })}
              description={i18n.t('fileVersion.replacementHelp', { ns: 'pluginAppSettings' })}
            />
            {replacement.docType === 'flow' ? (
              <Alert type="info" showIcon title={getFlowDefinitionHelp()} />
            ) : null}
            <Tabs
              className="file-version-tabs"
              items={[
                {
                  key: 'preview',
                  get label() {
                    return i18n.t('fileVersion.importedPreview', { ns: 'pluginAppSettings' });
                  },
                  children: (
                    <PreviewBoundary key={replacement.content}>
                      <FileVersionPreview
                        document={replacement.document}
                        docType={replacement.docType}
                      />
                    </PreviewBoundary>
                  ),
                },
                {
                  key: 'incoming',
                  get label() {
                    return i18n.t('fileVersion.proposedContent', { ns: 'pluginAppSettings' });
                  },
                  children: <pre className="version-file-text">{replacement.content}</pre>,
                },
                {
                  key: 'current',
                  get label() {
                    return i18n.t('fileVersion.latestContent', { ns: 'pluginAppSettings' });
                  },
                  children: <pre className="version-file-text">{replacement.expectedContent}</pre>,
                },
              ]}
            />
          </div>
        ) : null}
      </Modal>
    </div>
  );
}
