import { Button, Input } from 'antd';
import { ChevronDown, ChevronRight, ShieldCheck, LoaderCircle } from 'lucide-react';
import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { PluginBackendService } from '@shenbi/editor-plugin-api';
import { diagnosticTarget, diagnosticAttribution } from './diagnostic-target';
import { diagnosticSource, type ModelSource } from './model-sources';
import { record } from './model-graph';

type Json = Record<string, unknown>;
interface Diagnostic {
  severity: 'error' | 'warning' | 'info';
  code: string;
  path: string;
  message: string;
}
interface Checkpoint {
  stamp: string;
  backend: PluginBackendService;
  revisions: Json;
  definition: Json;
  diagnostics: Diagnostic[];
  sources?: ModelSource[] | undefined;
}
// JSON key order is not a document change; arrays (including model element order) remain ordered.
function canonical(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(canonical).join(',')}]`;
  if (record(value))
    return `{${Object.keys(value)
      .sort()
      .map((key) => `${JSON.stringify(key)}:${canonical(value[key])}`)
      .join(',')}}`;
  return JSON.stringify(value) ?? 'null';
}
function definitionOf(content: object | string | undefined): Json | undefined {
  try {
    const value = typeof content === 'string' ? JSON.parse(content) : content;
    return record(value) ? value : undefined;
  } catch {
    return undefined;
  }
}
function revisionsOf(value: unknown): Json {
  if (
    !record(value) ||
    !Object.keys(value).length ||
    !Object.values(value).every(
      (item) => typeof item === 'number' && Number.isSafeInteger(item) && item >= 1,
    )
  )
    throw new Error('草稿修订信息不完整，请先保存并同步模块文件');
  return value;
}

export function ModelReview({
  content,
  fileId,
  isDirty,
  readOnly,
  backend,
  onBusy,
  onReveal,
  onRefresh,
  onRender,
  loadSources,
  onRevealExternal,
}: {
  content?: object | string | undefined;
  fileId?: string | undefined;
  isDirty?: boolean | undefined;
  readOnly: boolean;
  backend?: PluginBackendService | undefined;
  onBusy: (busy: boolean) => void;
  onReveal?: ((target: string) => void) | undefined;
  onRefresh?: (() => Promise<void>) | undefined;
  loadSources?: (() => Promise<ModelSource[]>) | undefined;
  onRevealExternal?: ((fileId: string, target?: string) => void) | undefined;
  onRender?: (view: React.ReactNode, count?: number, status?: string) => void;
}) {
  const [checkpoint, setCheckpoint] = useState<Checkpoint>();
  const [pending, setPending] = useState(false);
  const [expanded, setExpanded] = useState(Boolean(onRender));
  const [error, setError] = useState('');
  const [receipt, setReceipt] = useState<Json>();
  const [comment, setComment] = useState('');
  const [acknowledged, setAcknowledged] = useState(false);
  const [message, setMessage] = useState('');
  const requestId = useRef(0);
  const inFlight = useRef(false);
  const current = definitionOf(content);
  const scope = current && record(current.scope) ? current.scope : undefined;
  const applicationId = backend?.applicationId;
  const moduleId = typeof scope?.moduleId === 'string' ? scope.moduleId : undefined;
  const stamp = `${fileId}:${canonical(content)}`;
  const ready = Boolean(
    backend &&
    applicationId &&
    moduleId &&
    fileId &&
    current?.$schema === 'locode.business-ontology/v1' &&
    scope?.applicationId === applicationId &&
    scope?.topUnit === backend.topUnit &&
    backend.topUnit &&
    isDirty === false,
  );
  const fresh = checkpoint?.stamp === stamp && checkpoint.backend === backend && ready && !receipt;
  const staged = checkpoint?.definition['x-design-review'];
  const canApprove =
    fresh &&
    record(staged) &&
    staged.status === 'staged' &&
    typeof staged.reviewId === 'string' &&
    Boolean(staged.reviewId) &&
    typeof staged.contentHash === 'string' &&
    Boolean(staged.contentHash) &&
    canonical(staged.draftRevisions) === canonical(checkpoint.revisions) &&
    !checkpoint.diagnostics.some((item) => item.severity === 'error');
  const latest = useRef({ stamp, backend, isDirty });
  latest.current = { stamp, backend, isDirty };
  useEffect(() => {
    requestId.current++;
    inFlight.current = false;
    setCheckpoint(undefined);
    setReceipt(undefined);
    setError('');
    setComment('');
    setAcknowledged(false);
    setMessage('');
    setPending(false);
    onBusy(false);
    return () => {
      requestId.current++;
    };
  }, [stamp, backend, isDirty, onBusy]);

  const run = async (action: 'check' | 'stage' | 'approve' | 'refresh') => {
    setExpanded(true);
    const stage = action === 'stage';
    const approve = action === 'approve';
    if (
      !ready ||
      !backend ||
      !applicationId ||
      !moduleId ||
      !current ||
      inFlight.current ||
      (action === 'refresh' && !onRefresh) ||
      (approve &&
        (!canApprove ||
          readOnly ||
          !acknowledged ||
          !comment.trim() ||
          comment.trim().length > 4000)) ||
      (stage &&
        (!fresh || readOnly || checkpoint.diagnostics.some((item) => item.severity === 'error')))
    )
      return;
    inFlight.current = true;
    const id = ++requestId.current;
    const active = () =>
      id === requestId.current &&
      latest.current.stamp === stamp &&
      latest.current.backend === backend &&
      latest.current.isDirty === false;
    const base = `/app/ontology/draft`;
    const suffix = `${encodeURIComponent(applicationId)}/${encodeURIComponent(moduleId)}`;
    setPending(true);
    onBusy(true);
    setError('');
    setMessage('');
    if (action === 'check' || action === 'refresh') {
      setCheckpoint(undefined);
      setAcknowledged(false);
      setComment('');
    }
    try {
      if (action === 'refresh') {
        await onRefresh!();
        if (active()) {
          setReceipt(undefined);
          setMessage('远端同步已完成，请重新校验当前文件。');
        }
        return;
      }
      if (stage || approve) {
        const result = await backend.request<unknown>(`${base}/${action}/${suffix}`, {
          method: 'POST',
          body: approve
            ? {
                reviewId: (staged as Json).reviewId,
                contentHash: (staged as Json).contentHash,
                comment: comment.trim(),
              }
            : { expectedRevisions: checkpoint!.revisions },
        });
        if (!active()) return;
        if (
          !record(result) ||
          result.status !== (approve ? 'approved' : 'staged') ||
          typeof result.reviewId !== 'string' ||
          !result.reviewId ||
          typeof result.contentHash !== 'string' ||
          !result.contentHash ||
          canonical(result.draftRevisions) !== canonical(checkpoint!.revisions) ||
          (approve &&
            (result.reviewId !== (staged as Json).reviewId ||
              result.contentHash !== (staged as Json).contentHash))
        )
          throw new Error('评审响应不完整；请刷新后台状态核实，不要重复提交');
        setReceipt(result);
        return;
      }
      const before = revisionsOf(await backend.request(`${base}/revisions/${suffix}`));
      if (!active()) return;
      const workspace = await backend.request<unknown>(
        `/app/workspace/${encodeURIComponent(applicationId)}/snapshot`,
      );
      if (!active()) return;
      if (!record(workspace) || typeof workspace.revision !== 'string')
        throw new Error('workspace 修订信息不完整');
      const nodes =
        record(workspace) && workspace.applicationId === applicationId && record(workspace.fileTree)
          ? workspace.fileTree.nodes
          : undefined;
      const matches = Array.isArray(nodes)
        ? nodes.filter(
            (node) =>
              record(node) && node.id === fileId && node.fileType === 'ontology' && !node.deletedAt,
          )
        : [];
      const node = matches.length === 1 ? matches[0] : undefined;
      if (!record(node) || typeof node.remoteId !== 'string' || !node.remoteId)
        throw new Error('当前模型尚未登记到后台 workspace，请先完成文件同步');
      const saved = await backend.request<unknown>(
        `/app/document/${encodeURIComponent(node.remoteId)}`,
      );
      if (!active()) return;
      if (canonical(saved) !== canonical(current))
        throw new Error('当前文件与后台正文不一致，请保存同步或刷新后重新校验');
      const definition = await backend.request<unknown>(`${base}/${suffix}`);
      if (!active()) return;
      if (
        !record(definition) ||
        !record(definition.scope) ||
        definition.scope.applicationId !== applicationId ||
        definition.scope.moduleId !== moduleId ||
        definition.scope.topUnit !== backend.topUnit ||
        definition.ontologyId !== current.ontologyId
      )
        throw new Error('后台草稿作用域或模型身份与当前文件不一致');
      const sources = loadSources ? await loadSources() : undefined;
      if (!active()) return;
      const diagnostics = await backend.request<unknown>(`${base}/validate/${suffix}`, {
        method: 'POST',
      });
      if (!active()) return;
      if (
        !Array.isArray(diagnostics) ||
        !diagnostics.every(
          (item) =>
            record(item) &&
            ['error', 'warning', 'info'].includes(String(item.severity)) &&
            ['code', 'path', 'message'].every((key) => typeof item[key] === 'string'),
        )
      )
        throw new Error('诊断响应格式不正确');
      const after = revisionsOf(await backend.request(`${base}/revisions/${suffix}`));
      if (!active()) return;
      if (canonical(before) !== canonical(after))
        throw new Error('校验期间模块草稿已变化，请重新校验');
      // Review metadata can change without incrementing the domain version number.
      const workspaceAfter = await backend.request<unknown>(
        `/app/workspace/${encodeURIComponent(applicationId)}/snapshot`,
      );
      if (!active()) return;
      if (
        !record(workspaceAfter) ||
        workspaceAfter.applicationId !== applicationId ||
        workspaceAfter.revision !== workspace.revision
      )
        throw new Error('校验期间 workspace 已变化，请重新校验');
      setCheckpoint({
        stamp,
        backend,
        revisions: after,
        definition,
        diagnostics: diagnostics as Diagnostic[],
        sources,
      });
    } catch (cause) {
      if (active()) {
        setCheckpoint(undefined);
        setError(
          (stage || approve ? '评审提交未确认，请先刷新后台状态核实：' : '') +
            (cause instanceof Error ? cause.message : '请求失败，请重试'),
        );
      }
    } finally {
      if (id === requestId.current) {
        inFlight.current = false;
        setPending(false);
        onBusy(false);
      }
    }
  };

  const unavailable = pending
    ? '正在核对后台草稿，请稍候'
    : !backend
      ? '离线模式：请连接后台后校验'
      : isDirty !== false
        ? '请先保存并同步当前文件'
        : !ready
          ? '模型作用域与当前应用不匹配，或缺少模块信息'
          : receipt
            ? '评审已更新后台修订，请先同步远端模型'
            : '';
  const stageReason = readOnly
    ? '当前模型只读'
    : unavailable ||
      (!fresh
        ? '请先校验已保存草稿'
        : checkpoint?.diagnostics.some((item) => item.severity === 'error')
          ? '请先处理错误并重新校验'
          : '');
  const attribution = (path: string) => {
    const source = checkpoint?.sources
      ? diagnosticSource(path, checkpoint.definition, checkpoint.sources)
      : undefined;
    return source
      ? `${source.source.fileId === fileId ? '当前文件' : source.source.name} · ${source.source.group ? `分组：${source.source.group}` : '默认模型文件'}`
      : checkpoint && current
        ? diagnosticAttribution(path, checkpoint.definition, current)
        : '归属待核对';
  };
  const view = (
    <section className="ontology-review ontology-ui" aria-label="模型诊断与评审">
      <div className="ontology-review__bar">
        <Button
          type="text"
          size="small"
          aria-expanded={expanded}
          onClick={() => setExpanded((value) => !value)}
          icon={expanded ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
        >
          问题与评审 · {fresh ? checkpoint.diagnostics.length : '未校验'}
        </Button>
        <span role="status">
          {unavailable || (fresh ? '已校验，等待设计评审' : '保存 → 同步 → 校验 → 评审')}
        </span>
        <span title={unavailable}>
          <Button
            aria-label={pending ? '处理中…' : '校验已保存草稿'}
            size="small"
            icon={pending ? <LoaderCircle size={13} className="animate-spin" /> : undefined}
            disabled={!ready || pending || Boolean(receipt)}
            onClick={() => void run('check')}
          >
            {pending ? '处理中…' : '校验已保存草稿'}
          </Button>
        </span>
        <span title={stageReason}>
          <Button
            size="small"
            icon={<ShieldCheck size={13} />}
            disabled={Boolean(stageReason)}
            onClick={() => void run('stage')}
          >
            暂存设计评审
          </Button>
        </span>
        {onRefresh && (
          <span title={!ready || pending ? unavailable : '重新读取后台模型及修订'}>
            <Button size="small" disabled={!ready || pending} onClick={() => void run('refresh')}>
              同步远端模型
            </Button>
          </span>
        )}
      </div>
      {expanded && (
        <div className="ontology-review__details">
          <p>校验后台已保存的模块合并草稿（含其他分组）。暂存评审不代表业务批准或发布。</p>
          {error && <p role="alert">{error}</p>}
          {message && <p role="status">{message}</p>}
          {fresh && (
            <>
              <p role="status">
                {checkpoint.diagnostics.length
                  ? `共有 ${checkpoint.diagnostics.length} 条诊断，请核对后再评审。`
                  : '此修订没有诊断；仍需业务确认与工件验收。'}
              </p>
              <ul>
                {checkpoint.diagnostics.map((item, index) => (
                  <li key={index}>
                    <strong>
                      {item.severity} · {item.code}
                    </strong>{' '}
                    <code>{item.path}</code>：{item.message}
                    <span className="ontology-muted"> · {attribution(item.path)}</span>
                    {onReveal && (
                      <Button
                        size="small"
                        aria-label="定位"
                        disabled={pending}
                        onClick={() => {
                          const source = checkpoint.sources
                            ? diagnosticSource(item.path, checkpoint.definition, checkpoint.sources)
                            : undefined;
                          if (source && source.source.fileId !== fileId && onRevealExternal) {
                            onRevealExternal(
                              source.source.fileId,
                              diagnosticTarget(
                                item.path,
                                checkpoint.definition,
                                source.source.definition,
                              ) ?? source.target,
                            );
                            return;
                          }
                          const target = diagnosticTarget(
                            item.path,
                            checkpoint.definition,
                            current!,
                          );
                          if (target) {
                            setMessage('');
                            onReveal(target);
                          } else
                            setMessage(
                              `${attribution(item.path)}。路径：${item.path}；请按完整合并草稿核对，未跳转到其他文件。`,
                            );
                        }}
                      >
                        定位
                      </Button>
                    )}
                  </li>
                ))}
              </ul>
              <details>
                <summary>查看本次校验的完整草稿与修订</summary>
                <pre className="text-xs whitespace-pre-wrap">
                  {JSON.stringify(
                    { revisions: checkpoint.revisions, definition: checkpoint.definition },
                    null,
                    2,
                  )}
                </pre>
              </details>
              {canApprove && (
                <fieldset disabled={readOnly || pending} className="space-y-2">
                  <legend>确认已暂存的设计评审</legend>
                  <p>
                    评审 {String(staged.reviewId)}；内容 {String(staged.contentHash)}
                  </p>
                  <label>
                    评审说明
                    <Input.TextArea
                      value={comment}
                      maxLength={4000}
                      onChange={(event) => setComment(event.target.value)}
                    />
                  </label>
                  <label>
                    <input
                      type="checkbox"
                      checked={acknowledged}
                      onChange={(event) => setAcknowledged(event.target.checked)}
                    />
                    我已核对本次完整草稿；此操作只确认设计评审，不确认推断业务事实、不授予业务执行权限。
                  </label>
                  <Button
                    size="small"
                    disabled={!acknowledged || !comment.trim() || comment.trim().length > 4000}
                    onClick={() => void run('approve')}
                  >
                    确认设计评审
                  </Button>
                </fieldset>
              )}
            </>
          )}
          {receipt && (
            <div role="status">
              {receipt.status === 'approved' ? '评审已确认：' : '评审已暂存：'}
              {String(receipt.reviewId)}
              。后台修订已更新，请同步远端模型后继续；本地正文未被覆盖。此操作未发布模型。
              <details>
                <summary>评审回执</summary>
                <pre className="text-xs whitespace-pre-wrap">
                  {JSON.stringify(receipt, null, 2)}
                </pre>
              </details>
            </div>
          )}
        </div>
      )}
    </section>
  );
  useLayoutEffect(() => {
    onRender?.(
      view,
      fresh ? checkpoint.diagnostics.length : undefined,
      pending ? '处理中' : receipt ? '已评审' : fresh ? '已校验' : '未校验',
    );
  });
  return onRender ? null : view;
}
