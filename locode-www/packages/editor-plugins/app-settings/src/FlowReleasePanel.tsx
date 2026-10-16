import React from 'react';
import { Alert, Button, Empty, Modal, Space, Table, Tabs, Tag } from 'antd';
import {
  getPluginCommandAccess,
  getPluginWorkspaceAccess,
  type BottomPanelTabRenderContext,
} from '@shenbi/editor-plugin-api';
import { useCurrentLocale, useDisplayMessageState } from '@shenbi/i18n';
import { createDisplayError } from '@shenbi/i18n/core';
import { FileVersionPreview } from './FileVersionPreview';
import { FILE_VERSION_COMMANDS, fileVersionJson } from './file-version-commands';
import {
  FLOW_RELEASE_COMMANDS,
  type FlowReleaseDefinition,
  type FlowReleaseHistory,
  type FlowReleaseVersion,
} from './flow-release-commands';
import { i18n } from './i18n';
import { versionRecord, versionRows } from './version-commands';
import './version-style.css';

type Scope = { target: string };
type Snapshot = FlowReleaseDefinition & { scope: Scope };
type Replacement = {
  scope: Scope;
  flowVersion: number;
  fileName: string;
  expectedContent: string;
  content: string;
  document: unknown;
};

const flowStateLabels: Record<string, () => string> = {
  A: () => i18n.t('flowRelease.states.A', { ns: 'pluginAppSettings' }),
  B: () => i18n.t('flowRelease.states.B', { ns: 'pluginAppSettings' }),
  C: () => i18n.t('flowRelease.states.C', { ns: 'pluginAppSettings' }),
  D: () => i18n.t('flowRelease.states.D', { ns: 'pluginAppSettings' }),
  E: () => i18n.t('flowRelease.states.E', { ns: 'pluginAppSettings' }),
};

const flowStateColors: Record<string, string> = {
  A: 'default',
  B: 'success',
  C: 'error',
  D: 'error',
  E: 'blue',
};

function invalidResponse(): never {
  throw createDisplayError(() =>
    i18n.t('flowRelease.invalidResponse', { ns: 'pluginAppSettings' }),
  );
}

function positiveVersion(value: unknown): value is number {
  return typeof value === 'number' && Number.isInteger(value) && value > 0;
}

function readHistory(value: unknown, fileId: string): FlowReleaseHistory {
  const result = versionRecord(value);
  if (result.fileId !== fileId || (result.flowCode !== null && typeof result.flowCode !== 'string'))
    invalidResponse();
  const versions = versionRows(result.versions).map((row) => {
    if (!positiveVersion(row.flowVersion) || typeof row.flowState !== 'string') invalidResponse();
    if (row.lastUpdator != null && typeof row.lastUpdator !== 'string') invalidResponse();
    if (row.lastUpdatorLabel != null && typeof row.lastUpdatorLabel !== 'string') invalidResponse();
    return row as unknown as FlowReleaseVersion;
  });
  if (new Set(versions.map((row) => row.flowVersion)).size !== versions.length) invalidResponse();
  return {
    fileId,
    flowCode: result.flowCode as string | null,
    versions: versions.sort((left, right) => right.flowVersion - left.flowVersion),
  };
}

class FlowPreviewBoundary extends React.Component<
  { children: React.ReactNode },
  { error: Error | null }
> {
  state: { error: Error | null } = { error: null };
  static getDerivedStateFromError(error: Error) {
    return { error };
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

function DefinitionPreview({ document }: { document: unknown }) {
  return (
    <FlowPreviewBoundary>
      <FileVersionPreview document={document} fileType="flow" />
    </FlowPreviewBoundary>
  );
}

export function FlowReleasePanel({ context }: { context: BottomPanelTabRenderContext }) {
  useCurrentLocale();
  const pluginContext = context.environment?.pluginContext;
  const access = React.useMemo(
    () => (pluginContext ? getPluginCommandAccess(pluginContext) : undefined),
    [pluginContext],
  );
  // Editor selection and document changes rebuild the context; commands must still use its latest host.
  const commandAccess = React.useRef(access);
  commandAccess.current = access;
  const hasCommandHost = access?.canExecute() ?? false;
  const fileId = context.file?.id;
  const supportsRelease = context.file?.type === 'flow';
  const workspaceId = pluginContext
    ? getPluginWorkspaceAccess(pluginContext).getWorkspaceId()
    : undefined;
  const target = JSON.stringify([
    pluginContext?.backend?.topUnit,
    pluginContext?.backend?.applicationId,
    pluginContext?.backend?.userCode,
    workspaceId,
    fileId,
    supportsRelease,
    hasCommandHost,
  ]);
  // A → B → A must invalidate old A requests just like a normal file switch.
  const scope = React.useMemo<Scope>(() => ({ target }), [target]);
  const activeScope = React.useRef(scope);
  activeScope.current = scope;
  const mounted = React.useRef(true);
  const operation = React.useRef<Scope | undefined>(undefined);
  const historyRevision = React.useRef(0);
  const [historyState, setHistory] = React.useState<{
    scope: Scope;
    history: FlowReleaseHistory;
  }>();
  const [loadingScope, setLoading] = React.useState<Scope>();
  const [busyState, setBusy] = React.useState<{ scope: Scope; publishing: boolean }>();
  const [previewState, setPreview] = React.useState<Snapshot>();
  const [replacementState, setReplacement] = React.useState<Replacement>();
  const [error, setError] = useDisplayMessageState();
  const [notice, setNotice] = useDisplayMessageState();
  const history = historyState?.scope === scope ? historyState.history : undefined;
  const preview = previewState?.scope === scope ? previewState : undefined;
  const replacement = replacementState?.scope === scope ? replacementState : undefined;
  const loading = loadingScope === scope;
  const busy = busyState?.scope === scope;
  const publishing = busy && busyState.publishing;
  const isCurrent = React.useCallback(
    (captured: Scope) => mounted.current && activeScope.current === captured,
    [],
  );

  React.useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      historyRevision.current += 1;
    };
  }, []);

  React.useEffect(() => {
    setError(() => '');
    setNotice(() => '');
    setPreview(undefined);
    setReplacement(undefined);
  }, [scope]);

  const invoke = React.useCallback(async (command: string, payload: unknown) => {
    const current = commandAccess.current;
    if (!current?.canExecute())
      throw createDisplayError(() =>
        i18n.t('flowRelease.hostUnavailable', { ns: 'pluginAppSettings' }),
      );
    return current.execute(command, payload);
  }, []);

  const refresh = React.useCallback(async () => {
    if (!fileId || !supportsRelease) return;
    const captured = scope;
    const revision = ++historyRevision.current;
    setLoading(captured);
    setError(() => '');
    try {
      const next = readHistory(await invoke(FLOW_RELEASE_COMMANDS.history, { fileId }), fileId);
      if (isCurrent(captured) && historyRevision.current === revision)
        setHistory({ scope: captured, history: next });
    } catch (failure) {
      if (isCurrent(captured) && historyRevision.current === revision)
        setError(() =>
          failure instanceof Error
            ? failure.message
            : i18n.t('flowRelease.historyFailed', { ns: 'pluginAppSettings' }),
        );
    } finally {
      if (isCurrent(captured) && historyRevision.current === revision) setLoading(undefined);
    }
  }, [fileId, invoke, isCurrent, scope, supportsRelease]);

  React.useEffect(() => {
    void refresh();
  }, [refresh]);

  const run = async (action: (captured: Scope) => Promise<void>, publishing = false) => {
    const captured = scope;
    if (!isCurrent(captured) || operation.current === captured) return;
    operation.current = captured;
    setBusy({ scope: captured, publishing });
    setError(() => '');
    setNotice(() => '');
    try {
      await action(captured);
    } catch (failure) {
      if (isCurrent(captured))
        setError(() =>
          failure instanceof Error
            ? failure.message
            : i18n.t('flowRelease.operationFailed', { ns: 'pluginAppSettings' }),
        );
    } finally {
      if (operation.current === captured) operation.current = undefined;
      if (isCurrent(captured)) setBusy(undefined);
    }
  };

  const readDefinition = async (flowVersion: number, captured: Scope) => {
    const result = versionRecord(
      await invoke(FLOW_RELEASE_COMMANDS.definition, { fileId, flowVersion }),
    );
    if (!isCurrent(captured)) return undefined;
    if (
      result.fileId !== fileId ||
      result.flowVersion !== flowVersion ||
      typeof result.flowCode !== 'string' ||
      (history?.flowCode && result.flowCode !== history.flowCode) ||
      typeof result.content !== 'string' ||
      result.document === undefined
    )
      invalidResponse();
    fileVersionJson(result.content);
    return result as unknown as FlowReleaseDefinition;
  };

  const prepareImport = async (flowVersion: number, captured: Scope) => {
    const definition = await readDefinition(flowVersion, captured);
    if (!definition || !isCurrent(captured)) return;
    const current = versionRecord(await invoke(FILE_VERSION_COMMANDS.current, { fileId }));
    if (!isCurrent(captured)) return;
    if (
      current.fileId !== fileId ||
      current.fileType !== 'flow' ||
      typeof current.content !== 'string' ||
      typeof current.fileName !== 'string'
    )
      invalidResponse();
    fileVersionJson(current.content);
    const prepared = versionRecord(
      await invoke(FILE_VERSION_COMMANDS.preview, {
        fileId,
        content: definition.content,
        format: 'native',
        forReplacement: true,
      }),
    );
    if (!isCurrent(captured)) return;
    if (typeof prepared.content !== 'string' || prepared.document === undefined) invalidResponse();
    fileVersionJson(prepared.content);
    setPreview(undefined);
    setReplacement({
      scope: captured,
      flowVersion,
      fileName: current.fileName,
      expectedContent: current.content,
      content: prepared.content,
      document: prepared.document,
    });
  };

  if (!fileId || !supportsRelease)
    return (
      <Empty
        image={Empty.PRESENTED_IMAGE_SIMPLE}
        description={i18n.t('flowRelease.openFlow', { ns: 'pluginAppSettings' })}
      />
    );

  return (
    <div className="file-version-panel flow-release-panel">
      <div className="file-version-panel__toolbar">
        <Space wrap>
          <strong>{context.file?.name}</strong>
          <Button
            size="small"
            type="primary"
            loading={publishing}
            disabled={loading || busy}
            onClick={() =>
              void run(async (captured) => {
                const result = versionRecord(
                  await invoke(FLOW_RELEASE_COMMANDS.publish, { fileId }),
                );
                if (!isCurrent(captured)) return;
                if (
                  result.fileId !== fileId ||
                  typeof result.flowCode !== 'string' ||
                  !positiveVersion(result.flowVersion) ||
                  typeof result.unchanged !== 'boolean'
                )
                  invalidResponse();
                const flowVersion = result.flowVersion;
                setNotice(() =>
                  i18n.t(result.unchanged ? 'flowRelease.unchanged' : 'flowRelease.published', {
                    ns: 'pluginAppSettings',
                    flowVersion,
                  }),
                );
                await refresh();
              }, true)
            }
          >
            {i18n.t('flowRelease.publish', { ns: 'pluginAppSettings' })}
          </Button>
          <Button size="small" loading={loading} disabled={busy} onClick={() => void refresh()}>
            {i18n.t('flowRelease.refresh', { ns: 'pluginAppSettings' })}
          </Button>
        </Space>
        <p className="version-help">
          {i18n.t('flowRelease.publishHelp', { ns: 'pluginAppSettings' })}
        </p>
      </div>
      {error ? <Alert type="error" showIcon title={error} /> : null}
      {notice ? <Alert type="success" showIcon title={notice} /> : null}
      <Table<FlowReleaseVersion>
        size="small"
        rowKey="flowVersion"
        loading={loading}
        dataSource={history?.versions ?? []}
        pagination={false}
        scroll={{ x: 'max-content' }}
        locale={{ emptyText: i18n.t('flowRelease.emptyHistory', { ns: 'pluginAppSettings' }) }}
        columns={[
          {
            key: 'version',
            width: 100,
            minWidth: 100,
            title: i18n.t('flowRelease.version', { ns: 'pluginAppSettings' }),
            render: (_, row) =>
              i18n.t('flowRelease.versionNumber', {
                ns: 'pluginAppSettings',
                flowVersion: row.flowVersion,
              }),
          },
          {
            key: 'state',
            width: 96,
            minWidth: 96,
            title: i18n.t('flowRelease.state', { ns: 'pluginAppSettings' }),
            render: (_, row) => (
              <Tag color={flowStateColors[row.flowState] ?? 'default'}>
                {flowStateLabels[row.flowState]?.() ?? row.flowState}
              </Tag>
            ),
          },
          {
            key: 'time',
            width: 200,
            minWidth: 200,
            title: i18n.t('flowRelease.publishedAt', { ns: 'pluginAppSettings' }),
            render: (_, row) =>
              typeof row.flowPublishTime === 'number'
                ? new Date(row.flowPublishTime).toLocaleString(i18n.language)
                : row.flowPublishTime || '—',
          },
          {
            dataIndex: 'lastUpdator',
            width: 220,
            minWidth: 220,
            title: i18n.t('flowRelease.updatedBy', { ns: 'pluginAppSettings' }),
            render: (_, row) => (
              <span className="flow-release-author">
                {row.lastUpdator?.trim() ? row.lastUpdatorLabel?.trim() || row.lastUpdator : '—'}
              </span>
            ),
          },
          {
            key: 'actions',
            width: 160,
            minWidth: 160,
            title: i18n.t('flowRelease.actions', { ns: 'pluginAppSettings' }),
            render: (_, row) => (
              <Space>
                <Button
                  size="small"
                  disabled={busy}
                  onClick={() =>
                    void run(async (captured) => {
                      const definition = await readDefinition(row.flowVersion, captured);
                      if (definition && isCurrent(captured))
                        setPreview({ ...definition, scope: captured });
                    })
                  }
                >
                  {i18n.t('flowRelease.preview', { ns: 'pluginAppSettings' })}
                </Button>
                <Button
                  size="small"
                  disabled={busy}
                  onClick={() => void run((captured) => prepareImport(row.flowVersion, captured))}
                >
                  {i18n.t('flowRelease.import', { ns: 'pluginAppSettings' })}
                </Button>
              </Space>
            ),
          },
        ]}
      />
      <Modal
        open={Boolean(preview)}
        width={1300}
        title={i18n.t('flowRelease.previewTitle', {
          ns: 'pluginAppSettings',
          flowVersion: preview?.flowVersion ?? '',
        })}
        footer={null}
        onCancel={() => setPreview(undefined)}
      >
        {preview ? (
          <div className="file-version-replacement">
            <Tabs
              className="file-version-tabs"
              items={[
                {
                  key: 'preview',
                  label: i18n.t('flowRelease.readOnlyPreview', { ns: 'pluginAppSettings' }),
                  children: <DefinitionPreview key={preview.content} document={preview.document} />,
                },
                {
                  key: 'json',
                  label: i18n.t('flowRelease.definitionJson', { ns: 'pluginAppSettings' }),
                  children: <pre className="version-file-text">{preview.content}</pre>,
                },
              ]}
            />
          </div>
        ) : null}
      </Modal>
      <Modal
        open={Boolean(replacement)}
        width="min(960px, 90vw)"
        title={i18n.t('flowRelease.importTitle', {
          ns: 'pluginAppSettings',
          flowVersion: replacement?.flowVersion ?? '',
          name: replacement?.fileName ?? '',
        })}
        okText={i18n.t('flowRelease.confirmImport', { ns: 'pluginAppSettings' })}
        cancelText={i18n.t('cancel', { ns: 'common' })}
        confirmLoading={busy}
        onCancel={() => {
          if (!busy) setReplacement(undefined);
        }}
        onOk={() =>
          void run(async (captured) => {
            if (!replacement || replacement.scope !== captured) return;
            await invoke(FILE_VERSION_COMMANDS.replace, {
              fileId,
              expectedContent: replacement.expectedContent,
              content: replacement.content,
              format: 'native',
              confirmed: true,
            });
            if (isCurrent(captured)) {
              setReplacement(undefined);
              setNotice(() => i18n.t('flowRelease.imported', { ns: 'pluginAppSettings' }));
            }
          })
        }
      >
        {replacement ? (
          <div className="file-version-replacement">
            <Alert
              type="warning"
              showIcon
              title={i18n.t('flowRelease.importWarning', {
                ns: 'pluginAppSettings',
                flowVersion: replacement.flowVersion,
              })}
              description={i18n.t('flowRelease.importHelp', { ns: 'pluginAppSettings' })}
            />
            <Tabs
              className="file-version-tabs"
              items={[
                {
                  key: 'preview',
                  label: i18n.t('flowRelease.importPreview', { ns: 'pluginAppSettings' }),
                  children: (
                    <DefinitionPreview key={replacement.content} document={replacement.document} />
                  ),
                },
                {
                  key: 'incoming',
                  label: i18n.t('flowRelease.proposedContent', { ns: 'pluginAppSettings' }),
                  children: <pre className="version-file-text">{replacement.content}</pre>,
                },
                {
                  key: 'current',
                  label: i18n.t('flowRelease.currentContent', { ns: 'pluginAppSettings' }),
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
