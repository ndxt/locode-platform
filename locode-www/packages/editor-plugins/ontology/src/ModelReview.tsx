import React, { useEffect, useRef, useState } from 'react';
import type { PluginBackendService } from '@shenbi/editor-plugin-api';
import { diagnosticTarget } from './diagnostic-target';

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
}
const record = (value: unknown): value is Json =>
  Boolean(value) && typeof value === 'object' && !Array.isArray(value);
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
}: {
  content?: object | string | undefined;
  fileId?: string | undefined;
  isDirty?: boolean | undefined;
  readOnly: boolean;
  backend?: PluginBackendService | undefined;
  onBusy: (busy: boolean) => void;
  onReveal?: ((target: string) => void) | undefined;
  onRefresh?: (() => Promise<void>) | undefined;
}) {
  const [checkpoint, setCheckpoint] = useState<Checkpoint>();
  const [pending, setPending] = useState(false);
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

  return (
    <section className="border-t p-3 space-y-2 max-h-80 overflow-auto" aria-label="模型诊断与评审">
      <p className="text-sm">
        校验后台已保存的模块合并草稿（含其他分组）。暂存评审不代表业务批准或发布。
      </p>
      {!ready && (
        <p role="status">
          请先保存并完成当前应用的文件同步；离线、未保存或作用域不匹配时不可提交评审。
        </p>
      )}
      <div className="flex gap-3">
        <button disabled={!ready || pending || Boolean(receipt)} onClick={() => void run('check')}>
          {pending ? '处理中…' : '校验已保存草稿'}
        </button>
        <button
          disabled={
            !fresh ||
            pending ||
            readOnly ||
            checkpoint?.diagnostics.some((item) => item.severity === 'error')
          }
          onClick={() => void run('stage')}
        >
          暂存设计评审
        </button>
        {onRefresh && (
          <button disabled={!ready || pending} onClick={() => void run('refresh')}>
            同步远端模型
          </button>
        )}
      </div>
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
                {onReveal && (
                  <button
                    disabled={pending}
                    onClick={() => {
                      const target = diagnosticTarget(item.path, checkpoint.definition, current!);
                      if (target) {
                        setMessage('');
                        onReveal(target);
                      } else
                        setMessage(
                          '当前文件没有唯一对应的表单元素；请查看完整合并草稿中的其他分组或 JSON 规则。',
                        );
                    }}
                  >
                    定位
                  </button>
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
                <textarea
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
              <button
                disabled={!acknowledged || !comment.trim() || comment.trim().length > 4000}
                onClick={() => void run('approve')}
              >
                确认设计评审
              </button>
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
            <pre className="text-xs whitespace-pre-wrap">{JSON.stringify(receipt, null, 2)}</pre>
          </details>
        </div>
      )}
    </section>
  );
}
