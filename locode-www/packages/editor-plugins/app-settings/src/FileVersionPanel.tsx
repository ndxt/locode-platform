import React from 'react';
import { Alert, Button, Empty, Modal, Select, Space, Spin, Tabs, Tag } from 'antd';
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
  fileType: string;
  expectedContent: string;
  content: string;
  document: unknown;
  source: string;
};

class PreviewBoundary extends React.Component<{ children: React.ReactNode }, { error: string }> {
  state = { error: '' };
  static getDerivedStateFromError(failure: Error) {
    return { error: failure.message };
  }
  render() {
    return this.state.error ? (
      <Alert type="warning" title="此版本无法生成预览，可查看正文" description={this.state.error} />
    ) : (
      this.props.children
    );
  }
}

function currentDocument(value: unknown): FileVersionDocument {
  const row = versionRecord(value);
  if (typeof row.content !== 'string') throw new Error('当前对象正文格式错误');
  if (row.fileType !== 'md') fileVersionJson(row.content);
  return row as unknown as FileVersionDocument;
}

const flowDefinitionHelp =
  '单文件仅交换流程定义，保留当前角色、变量、组织及阶段配置。需要迁移这些配置时，请在“版本与发布”中导入整个模块。';

const versionFileTypes = new Set([
  'page',
  'mobile',
  'api',
  'flow',
  'md',
  'db',
  'ontology',
  'document',
]);

function preparedContent(preview: VersionRecord, fileType: string): string {
  if (typeof preview.content !== 'string') throw new Error('版本正文暂不可用，无法下载或采用');
  if (fileType !== 'md') fileVersionJson(preview.content);
  return preview.content;
}

export function FileVersionPanel({ context }: { context: BottomPanelTabRenderContext }) {
  const pluginContext = context.environment?.pluginContext;
  const commandAccess = React.useMemo(
    () => (pluginContext ? getPluginCommandAccess(pluginContext) : undefined),
    [pluginContext],
  );
  const fileId = context.file?.id;
  const fileType = context.file?.type ?? '';
  const supportsFileVersion = versionFileTypes.has(fileType);
  const target = `${pluginContext?.backend?.applicationId ?? ''}:${fileId ?? ''}`;
  const activeTarget = React.useRef(target);
  activeTarget.current = target;
  const [historyData, setHistory] = React.useState<{ target: string; rows: VersionRecord[] }>({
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
  const [loading, setLoading] = React.useState(false);
  const [reading, setReading] = React.useState(false);
  const [busy, setBusy] = React.useState(false);
  const [error, setError] = React.useState('');
  const [notice, setNotice] = React.useState('');
  const [replacement, setReplacement] = React.useState<Replacement>();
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
    setNotice('');
    setError('');
    setReplacement(undefined);
  }, [target]);

  const invoke = React.useCallback(
    async (command: string, payload?: unknown) => {
      if (!commandAccess?.canExecute()) throw new Error('当前宿主尚未提供单文件版本能力');
      return commandAccess.execute(command, payload);
    },
    [commandAccess],
  );
  const refresh = React.useCallback(async () => {
    if (!fileId || !supportsFileVersion) return;
    const revision = ++historyRevision.current;
    const requestedTarget = target;
    setLoading(true);
    setError('');
    try {
      const value = versionRecord(await invoke(COMMANDS.history, { fileId, limit: 100 }));
      if (
        !mounted.current ||
        activeTarget.current !== requestedTarget ||
        historyRevision.current !== revision
      )
        return;
      const commits = versionRows(value.commits ?? []);
      setHistory({ target: requestedTarget, rows: commits });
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
        setError(failure instanceof Error ? failure.message : '读取历史失败');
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
          fileType !== 'flow' &&
          fileType !== 'md' &&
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
            content: preparedContent(preview, fileType),
            document: preview.document,
          });
          setError('');
        }
      } catch (failure) {
        if (isCurrentTarget(requestedTarget) && readRevision.current === revision)
          setError(failure instanceof Error ? failure.message : '读取版本失败');
      } finally {
        if (isCurrentTarget(requestedTarget) && readRevision.current === revision)
          setReading(false);
      }
    })();
  }, [entry, fileId, fileType, invoke, target, isCurrentTarget, supportsFileVersion]);

  const request = async (action: () => Promise<void>) => {
    const requestedTarget = target;
    setBusy(true);
    setError('');
    setNotice('');
    try {
      await action();
    } catch (failure) {
      if (isCurrentTarget(requestedTarget))
        setError(failure instanceof Error ? failure.message : '操作失败');
    } finally {
      if (isCurrentTarget(requestedTarget)) setBusy(false);
    }
  };
  const prepare = async (content: string, source: string, requestedTarget = target) => {
    if (!fileId || !isCurrentTarget(requestedTarget)) return;
    const format = fileType === 'md' ? 'markdown' : 'native';
    if (fileType !== 'md') fileVersionJson(content);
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
      fileType: current.fileType,
      expectedContent: current.content,
      content: preparedContent(preview, current.fileType),
      document: preview.document,
      source,
    });
  };

  if (!fileId)
    return (
      <Empty description="请打开需要管理版本的设计文件" image={Empty.PRESENTED_IMAGE_SIMPLE} />
    );
  if (!supportsFileVersion)
    return (
      <Empty
        description="当前文件类型暂不支持单文件版本操作"
        image={Empty.PRESENTED_IMAGE_SIMPLE}
      />
    );
  return (
    <div className="file-version-panel">
      <div className="file-version-panel__toolbar">
        <Space wrap>
          <strong>{context.file?.name}</strong>
          {branch && historyData.target === target ? <Tag>开发分支：{branch}</Tag> : null}
          <Button size="small" loading={loading} disabled={busy} onClick={() => void refresh()}>
            刷新历史
          </Button>
          <Button
            size="small"
            disabled={busy}
            onClick={() =>
              void request(async () => {
                const current = currentDocument(await invoke(COMMANDS.current, { fileId }));
                if (!isCurrentTarget(target)) return;
                downloadFileVersion(current.content, current.fileName, current.fileType);
              })
            }
          >
            导出当前内容
          </Button>
          <Button size="small" disabled={busy} onClick={() => fileInput.current?.click()}>
            {fileType === 'md' ? '导入 Markdown' : '从 JSON 导入'}
          </Button>
          <input
            ref={fileInput}
            type="file"
            accept={fileType === 'md' ? '.md,text/markdown' : '.json,application/json'}
            hidden
            aria-label={fileType === 'md' ? '导入 Markdown 文档' : '导入单个对象 JSON'}
            onChange={(event) => {
              const file = event.target.files?.[0];
              event.target.value = '';
              if (!file) return;
              void request(async () => {
                if ((fileType !== 'md' && !file.size) || file.size > 16 * 1024 * 1024)
                  throw new Error('单个文件不能超过 16 MiB，JSON 文件不能为空');
                const content = await file.text();
                if (!isCurrentTarget(target)) return;
                await prepare(
                  content,
                  `${fileType === 'md' ? 'Markdown' : 'JSON'} 文件 ${file.name}`,
                  target,
                );
              });
            }}
          />
        </Space>
        <p className="version-help">
          导出包含当前未保存的改动。导入或恢复仅替换工作副本，核对后请正常保存。历史来自项目 Git
          提交，普通保存不会自动新增历史。
        </p>
      </div>
      {fileType === 'flow' ? <Alert type="info" showIcon title={flowDefinitionHelp} /> : null}
      {error ? <Alert type="error" showIcon title={error} /> : null}
      {notice ? <Alert type="success" showIcon title={notice} /> : null}
      <div className="file-version-panel__selection">
        <Select
          aria-label="选择文件历史版本"
          value={historyData.target === target ? selected : undefined}
          loading={loading}
          placeholder="该对象暂无 Git 历史"
          style={{ minWidth: 240, flex: 1 }}
          disabled={busy}
          onChange={setSelected}
          options={history.map((row) => ({
            value: versionString(row.commitId),
            label: `${versionString(row.commitId).slice(0, 8)} · ${versionString(row.message) || '历史版本'}${row.commitTime ? ` · ${String(row.commitTime)}` : ''}`,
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
                fileType,
              );
          }}
        >
          下载选择版本
        </Button>
        <Button
          size="small"
          disabled={!historical || busy || reading}
          onClick={() =>
            void request(async () => {
              if (historical) await prepare(historical.content, `Git 提交 ${selected}`);
            })
          }
        >
          恢复选择版本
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
                label: '只读预览',
                children: (
                  <PreviewBoundary key={selected}>
                    {historical.document !== undefined ? (
                      <FileVersionPreview document={historical.document} fileType={fileType} />
                    ) : (
                      <Alert type="info" title="此版本可下载正文，预览暂不可用" />
                    )}
                  </PreviewBoundary>
                ),
              },
              {
                key: 'json',
                label:
                  fileType === 'md'
                    ? 'Markdown 原文'
                    : fileType === 'flow'
                      ? '流程定义 JSON'
                      : '原始 JSON',
                children: <pre className="version-file-text">{historical.content}</pre>,
              },
            ]}
          />
        ) : !loading && !reading && !error ? (
          <Empty
            description="当前对象尚无 Git 历史；仍可导出当前内容或导入文件"
            image={Empty.PRESENTED_IMAGE_SIMPLE}
          />
        ) : null}
      </Spin>
      <Modal
        open={Boolean(replacement?.target === target)}
        width="min(960px, 90vw)"
        title={`确认替换当前对象：${replacement?.fileName ?? ''}`}
        okText="确认替换工作副本"
        cancelText="取消"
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
              format: replacement.fileType === 'md' ? 'markdown' : 'native',
              confirmed: true,
            });
            if (isCurrentTarget(replacement.target)) {
              setReplacement(undefined);
              setNotice('已替换当前对象的工作副本，请核对并保存。');
            }
          })
        }
      >
        {replacement ? (
          <div className="file-version-replacement">
            <Alert
              type="warning"
              showIcon
              title={`将以 ${replacement.source} 替换当前最新内容，包括未保存的改动。`}
              description="对象身份与归属由宿主保持；确认后仍通过原编辑器保存。确认期间内容发生变化时会拒绝替换。"
            />
            {replacement.fileType === 'flow' ? (
              <Alert type="info" showIcon title={flowDefinitionHelp} />
            ) : null}
            <Tabs
              className="file-version-tabs"
              items={[
                {
                  key: 'preview',
                  label: '导入后预览',
                  children: (
                    <PreviewBoundary key={replacement.content}>
                      <FileVersionPreview
                        document={replacement.document}
                        fileType={replacement.fileType}
                      />
                    </PreviewBoundary>
                  ),
                },
                {
                  key: 'incoming',
                  label: '待采用内容',
                  children: <pre className="version-file-text">{replacement.content}</pre>,
                },
                {
                  key: 'current',
                  label: '当前最新内容',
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
