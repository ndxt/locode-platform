import { Button, Input, Tag } from 'antd';
import { ChevronDown, ChevronRight, ShieldCheck, LoaderCircle } from 'lucide-react';
import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { projectWriteHeaders, type PluginBackendService } from '@shenbi/editor-plugin-api';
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
type ProjectGenerationErrorCode =
  | 'PROJECT_GENERATION_REQUIRED'
  | 'PROJECT_GENERATION_NOT_READY'
  | 'PROJECT_GENERATION_CHANGED';
function projectGenerationErrorCode(cause: unknown): ProjectGenerationErrorCode | undefined {
  if (!record(cause)) return undefined;
  // Local capture errors carry code directly; backend business errors retain it
  // inside payload.data.object. Recovery must follow the code, not translated text.
  const payload = record(cause.payload) ? cause.payload : undefined;
  const data = record(payload?.data) ? payload.data : payload;
  const details = record(data?.object) ? data.object : data;
  for (const code of [cause.code, details?.code])
    if (
      code === 'PROJECT_GENERATION_REQUIRED' ||
      code === 'PROJECT_GENERATION_NOT_READY' ||
      code === 'PROJECT_GENERATION_CHANGED'
    )
      return code;
  return undefined;
}
const PROJECT_GENERATION_RECOVERY: Record<ProjectGenerationErrorCode, string> = {
  PROJECT_GENERATION_REQUIRED: '当前工作区尚未建立项目版本上下文。',
  PROJECT_GENERATION_NOT_READY: '当前工作区的项目版本上下文尚未完成初始化。',
  PROJECT_GENERATION_CHANGED: '项目已导入或恢复，当前工作区的版本上下文和旧技术检查已失效。',
};
interface Diagnostic {
  severity: 'error' | 'warning' | 'info';
  code: string;
  path: string;
  message: string;
}
interface Checkpoint {
  expectedGeneration: string;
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
  onOpenVersionWorkbench,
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
  onOpenVersionWorkbench?: (() => void | Promise<void>) | undefined;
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
  const [generationError, setGenerationError] = useState<ProjectGenerationErrorCode>();
  const [versionOpening, setVersionOpening] = useState(false);
  const [versionNavigationError, setVersionNavigationError] = useState('');
  const [receipt, setReceipt] = useState<Json>();
  const [acknowledged, setAcknowledged] = useState(false);
  const [message, setMessage] = useState('');
  const [published, setPublished] = useState<Json>();
  const [warnConfirmed, setWarnConfirmed] = useState(false);
  const requestId = useRef(0);
  const inFlight = useRef(false);
  // Technical check flow: the user clicks 技术检查, the check syncs a diverged
  // backend body first, and exactly one automatic re-run continues the chain
  // on the synced stamp (spent blocks a second auto-sync loop; a refresh that
  // fails to converge stops with an explicit error instead).
  const recheckPending = useRef(false);
  const recheckSpent = useRef(false);
  // One auto-sync per stamp when the backend body differs, so a refresh that
  // fails to converge cannot ping-pong with the re-check.
  const syncTried = useRef('');
  // The review comment box stays uncontrolled: this panel is re-rendered into
  // the host tree (onRender → store.setPanel), so a controlled value would
  // cascade a cross-tree render on every keystroke and abort IME composition
  // (Chinese input collapses to raw letters). The draft is kept in a ref so it
  // survives re-checks and edit loops; submit reads the DOM value directly.
  const commentInput = useRef<HTMLTextAreaElement | null>(null);
  const commentDraft = useRef('');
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
  // Publication is allowed right after an approved receipt, or for a synced
  // draft whose stored design review is already approved.
  const storedApproved = Boolean(fresh && record(staged) && staged.status === 'approved');
  const approved = Boolean(receipt && receipt.status === 'approved') || storedApproved;
  // A staged receipt left by an interrupted submit (stage succeeded, approve
  // failed) is resumed by approving only — never by staging over it.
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
  // Mirrors the server gate (OntologyPublication.enforce): ONT-BIND-121 drift
  // notices never require confirmation. Warnings outside the checked list
  // (e.g. drift found only at publish time) still bounce back as ONT-PUB-602.
  const publishWarnings =
    checkpoint?.diagnostics.filter(
      (item) => item.severity === 'warning' && item.code !== 'ONT-BIND-121',
    ) ?? [];
  const latest = useRef({ stamp, backendKey, isDirty });
  latest.current = { stamp, backendKey, isDirty };
  // Full reset only when the connection or the open file changes.
  useEffect(() => {
    requestId.current++;
    inFlight.current = false;
    recheckPending.current = false;
    recheckSpent.current = false;
    syncTried.current = '';
    commentDraft.current = '';
    setCheckpoint(undefined);
    setReceipt(undefined);
    setError('');
    setGenerationError(undefined);
    setVersionOpening(false);
    setVersionNavigationError('');
    setAcknowledged(false);
    setMessage('');
    setPublished(undefined);
    setWarnConfirmed(false);
    setPending(false);
    onBusy(false);
    return () => {
      requestId.current++;
    };
  }, [fileId, backendKey, onBusy]);
  // Local edits (and the server rewriting the body on save) must not wipe the
  // checked list — the user fixes diagnostics one by one and needs the rest of
  // the list to stay visible. Keep the checkpoint for per-item annotations and
  // only drop state bound to the exact revision: the review receipt, the
  // published notice, the acknowledgement checkboxes and in-flight operations.
  // The comment draft itself survives (it lives in a ref).
  useEffect(() => {
    requestId.current++;
    inFlight.current = false;
    setReceipt(undefined);
    setPublished(undefined);
    setWarnConfirmed(false);
    setAcknowledged(false);
    setError('');
    setGenerationError(undefined);
    setVersionOpening(false);
    setVersionNavigationError('');
    setMessage('');
    setPending(false);
    onBusy(false);
  }, [stamp]);

  const run = async (action: 'check' | 'submit' | 'publish') => {
    setExpanded(true);
    // Read the uncontrolled box before any await; the DOM still holds the
    // in-progress text even before a blur could flush.
    const comment = commentValue();
    // The submit button tracks only the acknowledgement checkbox (tracking the
    // comment per keystroke would break IME), so an empty explanation gets
    // explicit feedback here instead of a silent no-op.
    if (action === 'submit' && acknowledged && !readOnly && fresh && !comment.trim()) {
      setError('请填写评审说明后再提交设计评审');
      return;
    }
    if (
      !ready ||
      !backend ||
      !applicationId ||
      !moduleId ||
      !current ||
      inFlight.current ||
      (action === 'submit' &&
        (!fresh ||
          readOnly ||
          !checkpoint ||
          checkpoint.diagnostics.some((item) => item.severity === 'error') ||
          !acknowledged ||
          comment.trim().length > 4000)) ||
      (action === 'publish' &&
        (!approved || readOnly || (publishWarnings.length > 0 && !warnConfirmed)))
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
    setGenerationError(undefined);
    setVersionOpening(false);
    setVersionNavigationError('');
    setMessage('');
    if (action === 'check') {
      setCheckpoint(undefined);
      setAcknowledged(false);
    }
    try {
      if (action === 'submit') {
        const headers = projectWriteHeaders(checkpoint?.expectedGeneration);
        let reviewId: string;
        let contentHash: string;
        if (canApprove) {
          reviewId = String(staged.reviewId);
          contentHash = String(staged.contentHash);
        } else {
          const stagedResult = await backend.request<unknown>(`${base}/stage/${suffix}`, {
            method: 'POST',
            headers,
            body: { expectedRevisions: checkpoint!.revisions },
          });
          if (!active()) return;
          if (
            !record(stagedResult) ||
            stagedResult.status !== 'staged' ||
            typeof stagedResult.reviewId !== 'string' ||
            !stagedResult.reviewId ||
            typeof stagedResult.contentHash !== 'string' ||
            !stagedResult.contentHash ||
            canonical(stagedResult.draftRevisions) !== canonical(checkpoint!.revisions)
          )
            throw new Error('评审暂存响应不完整；请刷新后台状态核实，不要重复提交');
          reviewId = stagedResult.reviewId;
          contentHash = stagedResult.contentHash;
        }
        const approvedResult = await backend.request<unknown>(`${base}/approve/${suffix}`, {
          method: 'POST',
          headers,
          body: { reviewId, contentHash, comment: comment.trim() },
        });
        if (!active()) return;
        if (
          !record(approvedResult) ||
          approvedResult.status !== 'approved' ||
          approvedResult.reviewId !== reviewId ||
          approvedResult.contentHash !== contentHash ||
          canonical(approvedResult.draftRevisions) !== canonical(checkpoint!.revisions)
        )
          throw new Error('评审响应不完整；请刷新后台状态核实，不要重复提交');
        setReceipt(approvedResult);
        // The approval rewrites the backend body (receipt + revision state);
        // pull it back so the next edit loop starts from the reviewed content.
        if (onRefresh) {
          try {
            await onRefresh();
          } catch {
            if (active()) setMessage('评审已确认，但自动同步远端失败，请手动刷新后继续。');
          }
        }
        return;
      }
      if (action === 'publish') {
        // The checkbox in the publish block is the explicit confirmation; the
        // server still enforces its own two-step gate (ONT-PUB-602) for
        // warnings the checked list could not show, e.g. publish-time drift.
        const result = await backend.request<unknown>(`/app/ontology/publish/${suffix}`, {
          method: 'POST',
          headers: projectWriteHeaders(checkpoint?.expectedGeneration),
          body: { confirmWarnings: true },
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
        // Publication marks the backend draft as published and stamps the
        // receipt into the body; sync so the local file reflects it.
        if (onRefresh) {
          try {
            await onRefresh();
          } catch {
            if (active()) setMessage('已发布，但自动同步远端失败，请手动刷新。');
          }
        }
        return;
      }
      const expectedGeneration = projectWriteHeaders(backend.captureProjectGeneration?.())[
        'X-Project-Generation'
      ]!;
      const before = revisionsOf(await backend.request(`${base}/revisions/${suffix}`));
      if (!active()) return;
      const workspace = await backend.request<unknown>(
        `/app/workspace/${encodeURIComponent(applicationId)}/snapshot`,
      );
      if (!active()) return;
      if (!record(workspace) || typeof workspace.revision !== 'string')
        throw new Error('workspace 修订信息不完整');
      if (projectWriteHeaders(workspace.generation)['X-Project-Generation'] !== expectedGeneration)
        throw Object.assign(new Error('项目版本已变化，请重新打开工作区后进行技术检查'), {
          code: 'PROJECT_GENERATION_CHANGED',
        });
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
      if (comparableDefinition(saved) !== comparableDefinition(current)) {
        // The backend body moved (another editor or a finished review/publish
        // server-side rewrite): pull it back automatically, then continue the
        // check on the synced stamp — but only once per click, so a body that
        // still diverges after the refresh surfaces a conflict error.
        if (onRefresh && !recheckSpent.current && syncTried.current !== stamp) {
          syncTried.current = stamp;
          recheckSpent.current = true;
          recheckPending.current = true;
          setMessage('远端内容有更新，正在自动同步并继续技术检查…');
          await onRefresh();
          if (active()) {
            // The stamp survived the refresh — the sync did not land locally.
            recheckPending.current = false;
            setError('远端内容有更新，但同步后本地文件未变化，请手动刷新后再技术检查');
          }
          return;
        }
        throw new Error('当前文件与后台正文不一致（同步后仍有冲突），请处理后重新技术检查');
      }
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
        throw new Error('校验期间模块草稿已变化，请重新技术检查');
      // Review metadata can change without incrementing the domain version number.
      const workspaceAfter = await backend.request<unknown>(
        `/app/workspace/${encodeURIComponent(applicationId)}/snapshot`,
      );
      if (!active()) return;
      if (
        record(workspaceAfter) &&
        projectWriteHeaders(workspaceAfter.generation)['X-Project-Generation'] !==
          expectedGeneration
      )
        throw Object.assign(new Error('校验期间项目版本已变化，请重新打开工作区后进行技术检查'), {
          code: 'PROJECT_GENERATION_CHANGED',
        });
      if (
        !record(workspaceAfter) ||
        workspaceAfter.applicationId !== applicationId ||
        workspaceAfter.revision !== workspace.revision
      )
        throw new Error('校验期间 workspace 已变化，请重新技术检查');
      setCheckpoint({
        expectedGeneration,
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
        const generationCode = projectGenerationErrorCode(cause);
        setGenerationError(generationCode);
        if (generationCode) {
          setReceipt(undefined);
          setPublished(undefined);
          setAcknowledged(false);
          setWarnConfirmed(false);
        }
        setError(
          (action === 'submit'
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

  const openVersionWorkbench = async () => {
    if (!onOpenVersionWorkbench || versionOpening) return;
    const id = requestId.current;
    setVersionOpening(true);
    setVersionNavigationError('');
    try {
      await onOpenVersionWorkbench();
    } catch (cause) {
      if (id === requestId.current)
        setVersionNavigationError(
          `打开版本与发布失败：${cause instanceof Error ? cause.message : '请从项目入口重新进入工作区'}`,
        );
    } finally {
      if (id === requestId.current) setVersionOpening(false);
    }
  };

  // The technical check is click-driven; saving alone checks nothing. The only
  // automatic re-run continues a check that just synced a diverged backend
  // body (recheckPending set in the diverged branch above), once per click.
  useEffect(() => {
    if (!recheckPending.current) return;
    recheckPending.current = false;
    if (ready) void run('check');
    // `run` closes over per-render state; the stamp gate makes re-runs safe.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [stamp, ready]);

  const unavailable = pending
    ? '正在技术检查后台草稿，请稍候'
    : !backend
      ? '离线模式：请连接后台后技术检查'
      : isDirty !== false
        ? '请先保存并同步当前文件'
        : !ready
          ? '模型作用域与当前应用不匹配，或缺少模块信息'
          : receipt
            ? '评审已确认，可发布新版本'
            : '';
  const submitReason = readOnly
    ? '当前模型只读'
    : unavailable ||
      (!fresh
        ? '请先技术检查已保存草稿'
        : checkpoint?.diagnostics.some((item) => item.severity === 'error')
          ? '请先处理错误并重新技术检查'
          : '');
  const publishReason = readOnly
    ? '当前模型只读'
    : !approved
      ? '请先提交设计评审'
      : publishWarnings.length > 0 && !warnConfirmed
        ? '请先勾选确认 warning'
        : '';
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
  // submit/publish action, so keeping the (annotated) list visible is safe and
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
          问题与评审 · {checkpoint ? checkpoint.diagnostics.length : '未检查'}
        </Button>
        <span role="status">
          {unavailable ||
            (stale
              ? '草稿已修改，列表待复检'
              : fresh
                ? '技术检查完成，等待设计评审'
                : '保存后点击技术检查，随后提交设计评审')}
        </span>
        <span title={unavailable}>
          <Button
            aria-label={pending ? '处理中…' : '技术检查'}
            size="small"
            icon={pending ? <LoaderCircle size={13} className="animate-spin" /> : undefined}
            disabled={!ready || pending || Boolean(receipt)}
            onClick={() => {
              // A fresh click starts a new chain, entitled to one auto re-run.
              recheckSpent.current = false;
              void run('check');
            }}
          >
            {pending ? '处理中…' : '技术检查'}
          </Button>
        </span>
      </div>
      {expanded && (
        <div className="ontology-review__details">
          <p>
            技术检查针对后台已保存的模块合并草稿（含其他分组），检查前自动同步远端、有更新则按同步后内容继续；
            提交设计评审时依次完成暂存与确认并自动同步远端。
          </p>
          {error && <p role="alert">{error}</p>}
          {error && generationError && (
            <div>
              <p>
                {PROJECT_GENERATION_RECOVERY[generationError]}
                请先等待工作区同步完成；如有待同步文件或冲突，先处理并保留本地修改，再从项目列表重新进入此项目工作区。重新打开模型后，再执行技术检查。
                {onOpenVersionWorkbench && '也可通过“版本与发布”中的“重新加载工作区”完成重新进入。'}
              </p>
              {onOpenVersionWorkbench && (
                <Button
                  size="small"
                  loading={versionOpening}
                  onClick={() => void openVersionWorkbench()}
                >
                  打开版本与发布
                </Button>
              )}
              {versionNavigationError && <p role="status">{versionNavigationError}</p>}
            </div>
          )}
          {message && <p role="status">{message}</p>}
          {checkpoint && !receipt && !storedApproved && (
            <>
              <p role="status">
                {checkpoint.diagnostics.length
                  ? `共有 ${checkpoint.diagnostics.length} 条诊断，请核对后提交设计评审。`
                  : '此修订没有诊断；仍需业务确认与工件验收。'}
              </p>
              {stale && (
                <p role="status">
                  本地正文相对上次技术检查已有修改；已改动的条目标注为「已修改 ·
                  待复检」或「元素已移除」，其余结果仍基于修改前的检查。保存后请重新技术检查。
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
                          `已清除 ${ownBrokenSources.length} 处失效来源绑定（元素保留为纯语义定义）；请保存后重新技术检查。`,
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
                          `已移除 ${ownTransitions.length} 处无效生命周期转换（悬空动作引用或动作目标与生命周期对象不一致）；请保存后重新技术检查。`,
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
                          `已确认 ${ownInferredKeys.length} 个推断元素（状态置为已核验 verified 并记录核验时间，不代填核验人）；请保存后重新技术检查。`,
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
              <fieldset disabled={Boolean(submitReason) || pending} className="space-y-2">
                <legend>提交设计评审</legend>
                <p>
                  {canApprove
                    ? `检测到未完成确认的暂存评审 ${String(staged.reviewId)}；本次提交直接确认该暂存。`
                    : '提交时依次完成暂存与确认，通过后自动同步远端模型；评审不代表业务批准或发布。'}
                </p>
                <label>
                  评审说明
                  <Input.TextArea
                    defaultValue={commentDraft.current}
                    maxLength={4000}
                    onChange={(event) => {
                      commentDraft.current = event.target.value;
                    }}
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
                <Button size="small" disabled={!acknowledged} onClick={() => void run('submit')}>
                  提交设计评审
                </Button>
              </fieldset>
            </>
          )}
          {receipt && (
            <div role="status">
              评审已确认：{String(receipt.reviewId)}
              。后台修订已更新并自动同步远端模型；本地正文未被覆盖，此操作未发布模型。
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
              {published ? (
                <div role="status">
                  已发布 {String(published.ontologyId)} v{String(published.version)}
                  。后台草稿已标记为已发布并自动同步；Agent 上下文与影响分析已切换到该版本。
                </div>
              ) : (
                <>
                  {publishWarnings.length > 0 && (
                    <>
                      <p role="status">
                        存在 {publishWarnings.length} 条 warning，需复核确认后才能发布：
                      </p>
                      <ul>
                        {publishWarnings.map((item, index) => (
                          <li key={index}>
                            <strong>
                              {item.severity} · {item.code}
                            </strong>{' '}
                            <code>{item.path}</code>：{item.message}
                          </li>
                        ))}
                      </ul>
                      <label>
                        <input
                          type="checkbox"
                          checked={warnConfirmed}
                          onChange={(event) => setWarnConfirmed(event.target.checked)}
                        />
                        我已复核上述 warning；确认按当前已评审内容发布该版本。
                      </label>
                    </>
                  )}
                  <span title={publishReason}>
                    <Button
                      size="small"
                      disabled={Boolean(publishReason)}
                      onClick={() => void run('publish')}
                    >
                      发布新版本
                    </Button>
                  </span>
                </>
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
                ? '已检查'
                : '未检查',
    );
  });
  return onRender ? null : view;
}
