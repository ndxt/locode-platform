import { Button, Input, Tag } from 'antd';
import { ChevronDown, ChevronRight, ShieldCheck, LoaderCircle } from 'lucide-react';
import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { PluginBackendService } from '@shenbi/editor-plugin-api';
import { diagnosticTarget, diagnosticAttribution, diagnosticEditState } from './diagnostic-target';
import { diagnosticSource, type ModelSource } from './model-sources';
import { record } from './model-graph';
import {
  brokenSourceContainerPath,
  hasLifecycleTransition,
  hasProvenanceEntry,
  inferredKeyFromPath,
  transitionSelectorFromPath,
  type InferredElementKey,
  type LifecycleTransitionSelector,
} from './model-edit';

type Json = Record<string, unknown>;
interface Diagnostic {
  severity: 'error' | 'warning' | 'info';
  code: string;
  path: string;
  message: string;
}
interface Checkpoint {
  stamp: string;
  backendKey: string;
  revisions: Json;
  definition: Json;
  /** Local body as saved when the check ran; the edit annotations diff against it. */
  localBaseline: Json;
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
// Server-managed revision/review metadata: every workspace save rewrites
// version (number/baseVersion/state) and strips review receipts, so these keys
// can never match the local file and must not gate the consistency check.
const SERVER_MANAGED_KEYS = ['version', 'x-design-review', 'x-publish-review'];
function comparableDefinition(value: unknown): string {
  if (!record(value)) return canonical(value);
  const rest = { ...value };
  for (const key of SERVER_MANAGED_KEYS) delete rest[key];
  return canonical(rest);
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
// Diagnostics are grouped by severity so blockers are visible at a glance;
// batch repairs are offered per problem kind, never across group files.
const SEVERITY_GROUPS = [
  { severity: 'error', title: '错误', note: '阻断评审' },
  { severity: 'warning', title: '警告', note: '需复核' },
  { severity: 'info', title: '提示', note: '参考' },
] as const;
function uniqueByKey<T>(items: T[], keyOf: (item: T) => string): T[] {
  const seen = new Set<string>();
  const result: T[] = [];
  for (const item of items) {
    const key = keyOf(item);
    if (!seen.has(key)) {
      seen.add(key);
      result.push(item);
    }
  }
  return result;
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
  onClearSources,
  onRemoveTransitions,
  onConfirmInferred,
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
  onClearSources?: ((containerPaths: string[]) => void) | undefined;
  onRemoveTransitions?: ((selectors: LifecycleTransitionSelector[]) => void) | undefined;
  onConfirmInferred?: ((keys: InferredElementKey[]) => void) | undefined;
}) {
  const [checkpoint, setCheckpoint] = useState<Checkpoint>();
  const [pending, setPending] = useState(false);
  const [expanded, setExpanded] = useState(Boolean(onRender));
  const [error, setError] = useState('');
  const [receipt, setReceipt] = useState<Json>();
  const [acknowledged, setAcknowledged] = useState(false);
  const [message, setMessage] = useState('');
  const [publication, setPublication] = useState<Json>();
  const [published, setPublished] = useState<Json>();
  const [publishAck, setPublishAck] = useState(false);
  const requestId = useRef(0);
  const inFlight = useRef(false);
  // The review comment box stays uncontrolled: this panel is re-rendered into
  // the host tree (onRender → store.setPanel), so a controlled value would
  // cascade a cross-tree render on every keystroke and abort IME composition
  // (Chinese input collapses to raw letters). Submit reads the DOM value
  // directly instead; the box remounts empty whenever the checkpoint resets
  // (the approval form only mounts for a fresh checkpoint).
  const commentInput = useRef<HTMLTextAreaElement | null>(null);
  const commentValue = () => commentInput.current?.value ?? '';
  const current = definitionOf(content);
  const scope = current && record(current.scope) ? current.scope : undefined;
  const applicationId = backend?.applicationId;
  // The host swaps the PluginContext (and thus the backend object) reference on
  // layout/state updates. Compare connections by identity fields, never by
  // reference: a reference change would run the reset effect below and wipe
  // the review comment mid-IME-composition, making Chinese input impossible.
  const backendKey = backend
    ? [backend.applicationId, backend.topUnit, backend.userCode].join('|')
    : undefined;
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
  const fresh =
    checkpoint?.stamp === stamp && checkpoint.backendKey === backendKey && ready && !receipt;
  const staged = checkpoint?.definition['x-design-review'];
  // Publication is allowed right after an approved receipt, or after re-checking
  // a synced draft whose stored design review is already approved.
  const approved = Boolean(
    (receipt && receipt.status === 'approved') ||
    (fresh && record(staged) && staged.status === 'approved'),
  );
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
  const latest = useRef({ stamp, backendKey, isDirty });
  latest.current = { stamp, backendKey, isDirty };
  // Full reset only when the connection or the open file changes.
  useEffect(() => {
    requestId.current++;
    inFlight.current = false;
    setCheckpoint(undefined);
    setReceipt(undefined);
    setError('');
    setAcknowledged(false);
    setMessage('');
    setPublication(undefined);
    setPublished(undefined);
    setPublishAck(false);
    setPending(false);
    onBusy(false);
    return () => {
      requestId.current++;
    };
  }, [fileId, backendKey, onBusy]);
  // Local edits (and the server rewriting the body on save) must not wipe the
  // checked list — the user fixes diagnostics one by one and needs the rest of
  // the list to stay visible. Keep the checkpoint for per-item annotations and
  // only drop state bound to the exact revision: the staged/approved receipt,
  // publication precheck, and in-flight operations.
  useEffect(() => {
    requestId.current++;
    inFlight.current = false;
    setReceipt(undefined);
    setPublication(undefined);
    setPublished(undefined);
    setPublishAck(false);
    setAcknowledged(false);
    setError('');
    setMessage('');
    setPending(false);
    onBusy(false);
  }, [stamp]);

  const run = async (action: 'check' | 'stage' | 'approve' | 'refresh' | 'preview' | 'publish') => {
    setExpanded(true);
    const stage = action === 'stage';
    const approve = action === 'approve';
    // Read the uncontrolled box before any await; the DOM still holds the
    // in-progress text even before a blur could flush.
    const comment = commentValue();
    // The confirm button no longer tracks the comment (tracking it would need
    // per-keystroke state and break IME), so an empty explanation gets explicit
    // feedback here instead of a silent no-op.
    if (approve && canApprove && !readOnly && acknowledged && !comment.trim()) {
      setError('请填写评审说明后再确认设计评审');
      return;
    }
    if (
      !ready ||
      !backend ||
      !applicationId ||
      !moduleId ||
      !current ||
      inFlight.current ||
      (action === 'refresh' && !onRefresh) ||
      (approve && (!canApprove || readOnly || !acknowledged || comment.trim().length > 4000)) ||
      (stage &&
        (!fresh || readOnly || checkpoint.diagnostics.some((item) => item.severity === 'error'))) ||
      // Publication reads the reviewed backend draft; the preview receipt must
      // exist, not be blocked, and warning confirmations require an explicit ack.
      ((action === 'preview' || action === 'publish') &&
        (!approved ||
          readOnly ||
          (action === 'publish' && (!record(publication) || publication.status === 'blocked')))) ||
      (action === 'publish' &&
        record(publication) &&
        publication.status === 'confirmation-required' &&
        !publishAck)
    )
      return;
    inFlight.current = true;
    const id = ++requestId.current;
    const active = () =>
      id === requestId.current &&
      latest.current.stamp === stamp &&
      latest.current.backendKey === backendKey &&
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
    }
    // Any review-state change invalidates a previous publication precheck:
    // its confirmationToken is bound to the exact reviewed content.
    if (action !== 'preview' && action !== 'publish') {
      setPublication(undefined);
      setPublished(undefined);
      setPublishAck(false);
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
      if (action === 'preview') {
        const result = await backend.request<unknown>(`${base}/publication-preview/${suffix}`, {
          method: 'POST',
        });
        if (!active()) return;
        if (
          !record(result) ||
          !['ready', 'blocked', 'confirmation-required'].includes(String(result.status)) ||
          (result.status === 'confirmation-required' &&
            (typeof result.confirmationToken !== 'string' || !result.confirmationToken)) ||
          !Array.isArray(result.diagnostics) ||
          !result.diagnostics.every(
            (item) =>
              record(item) &&
              ['error', 'warning', 'info'].includes(String(item.severity)) &&
              ['code', 'path', 'message'].every((key) => typeof item[key] === 'string'),
          )
        )
          throw new Error('发布预检响应格式不正确');
        setPublished(undefined);
        setPublishAck(false);
        setPublication(result);
        return;
      }
      if (action === 'publish') {
        const result = await backend.request<unknown>(`/app/ontology/publish/${suffix}`, {
          method: 'POST',
          body:
            publication!.status === 'confirmation-required'
              ? { confirmationToken: publication!.confirmationToken }
              : {},
        });
        if (!active()) return;
        if (
          !record(result) ||
          typeof result.ontologyId !== 'string' ||
          !result.ontologyId ||
          typeof result.version !== 'number'
        )
          throw new Error('发布响应不完整；请查询已发布版本核实，不要重复提交');
        setPublished(result);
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
      if (comparableDefinition(saved) !== comparableDefinition(current))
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
        // `run` is gated on `ready`, which requires a backend connection.
        backendKey: backendKey!,
        revisions: after,
        definition,
        localBaseline: current!,
        diagnostics: diagnostics as Diagnostic[],
        sources,
      });
    } catch (cause) {
      if (active()) {
        setCheckpoint(undefined);
        setError(
          (stage || approve
            ? '评审提交未确认，请先刷新后台状态核实：'
            : action === 'publish'
              ? '发布未确认，请先查询已发布版本核实：'
              : '') + (cause instanceof Error ? cause.message : '请求失败，请重试'),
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
            ? receipt.status === 'approved'
              ? '评审已确认，可在详情中发布'
              : '评审已更新后台修订，请先同步远端模型'
            : '';
  const stageReason = readOnly
    ? '当前模型只读'
    : unavailable ||
      (!fresh
        ? '请先校验已保存草稿'
        : checkpoint?.diagnostics.some((item) => item.severity === 'error')
          ? '请先处理错误并重新校验'
          : '');
  const publishReason = readOnly ? '当前模型只读' : !approved ? '请先确认设计评审' : '';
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
  // Batch repair for ONT-SEC-502 table/relation bindings: only diagnostics that
  // live in the currently open file can be cleared here; other groups must be
  // opened and fixed in their own file.
  const ownBrokenSources = checkpoint?.sources
    ? [
        ...new Set(
          checkpoint.diagnostics.flatMap((item) => {
            const containerPath = brokenSourceContainerPath(item.path);
            if (!containerPath) return [];
            const source = diagnosticSource(item.path, checkpoint.definition, checkpoint.sources!);
            return source && source.source.fileId === fileId ? [containerPath] : [];
          }),
        ),
      ]
    : [];
  const externalBrokenSources = checkpoint?.sources
    ? checkpoint.diagnostics.filter((item) => {
        if (!brokenSourceContainerPath(item.path)) return false;
        const source = diagnosticSource(item.path, checkpoint.definition, checkpoint.sources!);
        return source ? source.source.fileId !== fileId : false;
      }).length
    : 0;
  // Lifecycle transition repairs (ONT-REF-202 dangling action / ONT-SEM-107
  // target mismatch): only transitions that exist in the currently open file
  // can be removed here; `fresh` guarantees the local body matches the
  // validated merged draft.
  const ownTransitions =
    checkpoint && current
      ? uniqueByKey(
          checkpoint.diagnostics.flatMap((item) => {
            const selector = transitionSelectorFromPath(item.path);
            return selector && hasLifecycleTransition(current, selector) ? [selector] : [];
          }),
          (selector) =>
            `${selector.lifecycleId}|${selector.transitionId ?? ''}|${selector.transitionIndex ?? ''}`,
        )
      : [];
  const externalTransitions =
    checkpoint && current
      ? checkpoint.diagnostics.filter((item) => {
          const selector = transitionSelectorFromPath(item.path);
          return selector ? !hasLifecycleTransition(current, selector) : false;
        }).length
      : 0;
  // ONT-SEM-103 confirmations and ONT-SCH-101 invalid-status repairs both act
  // on provenance entries; the same path shape is also used by ONT-SEM-102, so
  // gate strictly by code. Re-confirming rewrites the entry status to the
  // schema-legal `verified`, which also heals older `user-confirmed` values.
  const inferredItems =
    checkpoint?.diagnostics.filter(
      (item) => item.code === 'ONT-SEM-103' || item.code === 'ONT-SCH-101',
    ) ?? [];
  const ownInferredKeys =
    checkpoint && current
      ? uniqueByKey(
          inferredItems.flatMap((item) => {
            const key = inferredKeyFromPath(item.path);
            return key && hasProvenanceEntry(current, key) ? [key] : [];
          }),
          (key) => `${key.category}.${key.id}`,
        )
      : [];
  const externalInferred = inferredItems.filter((item) => {
    const key = inferredKeyFromPath(item.path);
    return key && current ? !hasProvenanceEntry(current, key) : false;
  }).length;
  const externalNotes = [
    externalBrokenSources > 0 ? `${externalBrokenSources} 条失效来源绑定` : '',
    externalTransitions > 0 ? `${externalTransitions} 条无效生命周期转换` : '',
    externalInferred > 0 ? `${externalInferred} 条待确认推断` : '',
  ]
    .filter(Boolean)
    .join('，');
  // The checked list outlives local edits: stamp equality already gates every
  // stage/approve action, so keeping the (annotated) list visible is safe and
  // lets the user work through the remaining diagnostics.
  const stale = checkpoint ? checkpoint.stamp !== stamp : false;
  const editStateOf = (path: string) =>
    stale && current && checkpoint
      ? diagnosticEditState(path, checkpoint.definition, checkpoint.localBaseline, current)
      : undefined;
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
          问题与评审 · {checkpoint ? checkpoint.diagnostics.length : '未校验'}
        </Button>
        <span role="status">
          {unavailable ||
            (stale
              ? '草稿已修改，列表待复检'
              : fresh
                ? '已校验，等待设计评审'
                : '保存 → 同步 → 校验 → 评审')}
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
          {checkpoint && !receipt && (
            <>
              <p role="status">
                {checkpoint.diagnostics.length
                  ? `共有 ${checkpoint.diagnostics.length} 条诊断，请核对后再评审。`
                  : '此修订没有诊断；仍需业务确认与工件验收。'}
              </p>
              {stale && (
                <p role="status">
                  本地正文相对上次校验已有修改；已改动的条目标注为「已修改 ·
                  待复检」或「元素已移除」，其余结果仍基于修改前的校验。保存后请重新校验获取最新结果。
                </p>
              )}
              {((onClearSources && ownBrokenSources.length > 0) ||
                (onRemoveTransitions && ownTransitions.length > 0) ||
                (onConfirmInferred && ownInferredKeys.length > 0) ||
                externalNotes) && (
                <p>
                  {onClearSources && ownBrokenSources.length > 0 && (
                    <Button
                      size="small"
                      disabled={readOnly || pending}
                      onClick={() => {
                        onClearSources(ownBrokenSources);
                        setMessage(
                          `已清除 ${ownBrokenSources.length} 处失效来源绑定（元素保留为纯语义定义）；请保存后重新校验。`,
                        );
                      }}
                    >
                      清除失效来源绑定 ({ownBrokenSources.length})
                    </Button>
                  )}{' '}
                  {onRemoveTransitions && ownTransitions.length > 0 && (
                    <Button
                      size="small"
                      disabled={readOnly || pending}
                      onClick={() => {
                        onRemoveTransitions(ownTransitions);
                        setMessage(
                          `已移除 ${ownTransitions.length} 处无效生命周期转换（悬空动作引用或动作目标与生命周期对象不一致）；请保存后重新校验。`,
                        );
                      }}
                    >
                      移除无效生命周期转换 ({ownTransitions.length})
                    </Button>
                  )}{' '}
                  {onConfirmInferred && ownInferredKeys.length > 0 && (
                    <Button
                      size="small"
                      disabled={readOnly || pending}
                      onClick={() => {
                        onConfirmInferred(ownInferredKeys);
                        setMessage(
                          `已确认 ${ownInferredKeys.length} 个推断元素（状态置为已核验 verified 并记录核验时间，不代填核验人）；请保存后重新校验。`,
                        );
                      }}
                    >
                      确认推断元素 ({ownInferredKeys.length})
                    </Button>
                  )}
                  {externalNotes && ` 另有 ${externalNotes}在其他分组文件中，请打开对应文件处理。`}
                </p>
              )}
              {SEVERITY_GROUPS.map(({ severity, title, note }) => {
                const items = checkpoint.diagnostics.filter((item) => item.severity === severity);
                if (!items.length) return null;
                return (
                  <section key={severity} aria-label={`${title}诊断`}>
                    <p>
                      <strong>
                        {title} · {items.length} 条 · {note}
                      </strong>
                    </p>
                    <ul>
                      {items.map((item, index) => {
                        const editState = editStateOf(item.path);
                        return (
                          <li key={index}>
                            <strong>
                              {item.severity} · {item.code}
                            </strong>{' '}
                            <code>{item.path}</code>：{item.message}
                            {editState === 'changed' && <Tag color="orange">已修改 · 待复检</Tag>}
                            {editState === 'removed' && <Tag>元素已移除</Tag>}
                            <span className="ontology-muted"> · {attribution(item.path)}</span>
                            {onReveal && (
                              <Button
                                size="small"
                                aria-label="定位"
                                disabled={pending}
                                onClick={() => {
                                  const source = checkpoint.sources
                                    ? diagnosticSource(
                                        item.path,
                                        checkpoint.definition,
                                        checkpoint.sources,
                                      )
                                    : undefined;
                                  if (
                                    source &&
                                    source.source.fileId !== fileId &&
                                    onRevealExternal
                                  ) {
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
                        );
                      })}
                    </ul>
                  </section>
                );
              })}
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
                      defaultValue=""
                      maxLength={4000}
                      ref={(node) => {
                        // antd forwards a TextAreaRef handle, not the element:
                        // unwrap resizableTextArea.textArea (and nativeElement as
                        // a fallback) down to the raw <textarea>.
                        commentInput.current =
                          node instanceof HTMLTextAreaElement
                            ? node
                            : record(node) &&
                                record(node.resizableTextArea) &&
                                node.resizableTextArea.textArea instanceof HTMLTextAreaElement
                              ? node.resizableTextArea.textArea
                              : record(node) && node.nativeElement instanceof HTMLTextAreaElement
                                ? node.nativeElement
                                : null;
                      }}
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
                  <Button size="small" disabled={!acknowledged} onClick={() => void run('approve')}>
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
              。后台修订已更新，请同步远端模型后继续；本地正文未被覆盖。
              {receipt.status === 'approved' ? '' : '此操作未发布模型。'}
              <details>
                <summary>评审回执</summary>
                <pre className="text-xs whitespace-pre-wrap">
                  {JSON.stringify(receipt, null, 2)}
                </pre>
              </details>
            </div>
          )}
          {approved && (
            <fieldset disabled={readOnly || pending} className="space-y-2">
              <legend>发布模型</legend>
              <p>
                发布把后台合并草稿快照为不可变新版本并重建依赖索引；Agent
                上下文与影响分析随即切换到新版本。
              </p>
              {record(publication) && !published && (
                <p role="status">
                  {publication.status === 'ready'
                    ? `预检通过（内容 ${String(publication.contentHash)}），可以发布。`
                    : publication.status === 'blocked'
                      ? '发布被阻断：存在 error 级诊断，请处理后重新预检。'
                      : '存在 warning，需复核确认后才能发布：'}
                </p>
              )}
              {record(publication) &&
                !published &&
                Array.isArray(publication.diagnostics) &&
                publication.diagnostics.length > 0 && (
                  <ul>
                    {(publication.diagnostics as Diagnostic[]).map((item, index) => (
                      <li key={index}>
                        <strong>
                          {item.severity} · {item.code}
                        </strong>{' '}
                        <code>{item.path}</code>：{item.message}
                      </li>
                    ))}
                  </ul>
                )}
              {record(publication) &&
                !published &&
                publication.status === 'confirmation-required' && (
                  <label>
                    <input
                      type="checkbox"
                      checked={publishAck}
                      onChange={(event) => setPublishAck(event.target.checked)}
                    />
                    我已复核上述 warning；确认按当前已评审内容发布该版本。
                  </label>
                )}
              {published ? (
                <div role="status">
                  已发布 {String(published.ontologyId)} v{String(published.version)}
                  。后台草稿已标记为已发布， 请同步远端模型；Agent 上下文与影响分析已切换到该版本。
                </div>
              ) : (
                <span title={publishReason}>
                  <Button
                    size="small"
                    disabled={Boolean(publishReason)}
                    onClick={() => void run('preview')}
                  >
                    发布预检
                  </Button>{' '}
                  {publication?.status === 'ready' && (
                    <Button size="small" onClick={() => void run('publish')}>
                      发布新版本
                    </Button>
                  )}
                  {publication?.status === 'confirmation-required' && (
                    <Button size="small" disabled={!publishAck} onClick={() => void run('publish')}>
                      确认并发布
                    </Button>
                  )}
                </span>
              )}
            </fieldset>
          )}
        </div>
      )}
    </section>
  );
  useLayoutEffect(() => {
    onRender?.(
      view,
      checkpoint ? checkpoint.diagnostics.length : undefined,
      pending
        ? '处理中'
        : published
          ? '已发布'
          : receipt
            ? '已评审'
            : stale
              ? '待复检'
              : fresh
                ? '已校验'
                : '未校验',
    );
  });
  return onRender ? null : view;
}
