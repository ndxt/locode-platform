import { useCurrentLocale } from '@shenbi/i18n/core';
import { ontologyText, OntologyUiError, ontologyErrorText } from './i18n';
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
  get PROJECT_GENERATION_REQUIRED() {
    return ontologyText(
      'modelReview.PROJECT_GENERATION_RECOVERY.PROJECT_GENERATION_REQUIRED.theWorkspaceHasNotEstablishedAProjectVersion',
    );
  },
  get PROJECT_GENERATION_NOT_READY() {
    return ontologyText(
      'modelReview.PROJECT_GENERATION_RECOVERY.PROJECT_GENERATION_NOT_READY.theWorkspaceProjectVersionContextHasNotFinished',
    );
  },
  get PROJECT_GENERATION_CHANGED() {
    return ontologyText(
      'modelReview.PROJECT_GENERATION_RECOVERY.PROJECT_GENERATION_CHANGED.theProjectWasImportedOrRestoredTheCurrent',
    );
  },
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
    throw new OntologyUiError(
      'modelReview.revisionsOf.draftRevisionInformationIsIncompleteSaveAndSynchronize',
    );
  return value;
}
// Diagnostics are grouped by severity so blockers are visible at a glance;
// batch repairs are offered per problem kind, never across group files.
const SEVERITY_GROUPS = [
  {
    severity: 'error',
    get title() {
      return ontologyText('modelReview.SEVERITY_GROUPS.title.errors');
    },
    get note() {
      return ontologyText('modelReview.SEVERITY_GROUPS.note.blocksReview');
    },
  },
  {
    severity: 'warning',
    get title() {
      return ontologyText('modelReview.SEVERITY_GROUPS.title.warnings');
    },
    get note() {
      return ontologyText('modelReview.SEVERITY_GROUPS.note.needsReview');
    },
  },
  {
    severity: 'info',
    get title() {
      return ontologyText('modelReview.SEVERITY_GROUPS.title.information');
    },
    get note() {
      return ontologyText('modelReview.SEVERITY_GROUPS.note.reference');
    },
  },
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
  onRender?: (view: React.ReactNode, count?: number) => void;
  onClearSources?: ((containerPaths: string[]) => void) | undefined;
  onRemoveTransitions?: ((selectors: LifecycleTransitionSelector[]) => void) | undefined;
  onConfirmInferred?: ((keys: InferredElementKey[]) => void) | undefined;
}) {
  useCurrentLocale();
  const [checkpoint, setCheckpoint] = useState<Checkpoint>();
  const [pending, setPending] = useState(false);
  const [expanded, setExpanded] = useState(Boolean(onRender));
  const [error, setError] = useState<Error | string>('');
  const [generationError, setGenerationError] = useState<ProjectGenerationErrorCode>();
  const [versionOpening, setVersionOpening] = useState(false);
  const [versionNavigationError, setVersionNavigationError] = useState<Error | string>('');
  const [receipt, setReceipt] = useState<Json>();
  const [acknowledged, setAcknowledged] = useState(false);
  const [message, setMessage] = useState<Error | string>('');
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
      setError(
        new OntologyUiError('modelReview.run.enterReviewCommentsBeforeSubmittingTheDesignReview'),
      );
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
            throw new OntologyUiError(
              'modelReview.run.theReviewStagingResponseIsIncompleteRefreshThe',
            );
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
          throw new OntologyUiError(
            'modelReview.run.theReviewResponseIsIncompleteRefreshTheBackend',
          );
        setReceipt(approvedResult);
        // The approval rewrites the backend body (receipt + revision state);
        // pull it back so the next edit loop starts from the reviewed content.
        if (onRefresh) {
          try {
            await onRefresh();
          } catch {
            if (active())
              setMessage(
                new OntologyUiError(
                  'modelReview.run.theReviewWasConfirmedButRemoteSynchronizationFailed',
                ),
              );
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
          throw new OntologyUiError(
            'modelReview.run.thePublicationResponseIsIncompleteCheckPublishedVersions',
          );
        setPublished(result);
        // Publication marks the backend draft as published and stamps the
        // receipt into the body; sync so the local file reflects it.
        if (onRefresh) {
          try {
            await onRefresh();
          } catch {
            if (active())
              setMessage(
                new OntologyUiError(
                  'modelReview.run.publishedButRemoteSynchronizationFailedRefreshManually',
                ),
              );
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
        throw new OntologyUiError('modelReview.run.workspaceRevisionInformationIsIncomplete');
      if (projectWriteHeaders(workspace.generation)['X-Project-Generation'] !== expectedGeneration)
        throw Object.assign(
          new OntologyUiError('modelReview.run.theProjectVersionChangedReopenTheWorkspaceBefore'),
          {
            code: 'PROJECT_GENERATION_CHANGED',
          },
        );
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
        throw new OntologyUiError('modelReview.run.theModelIsNotRegisteredInTheBackend');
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
          setMessage(
            new OntologyUiError(
              'modelReview.run.remoteContentWasUpdatedSynchronizingAndContinuingThe',
            ),
          );
          await onRefresh();
          if (active()) {
            // The stamp survived the refresh — the sync did not land locally.
            recheckPending.current = false;
            setError(new OntologyUiError('modelReview.run.remoteContentWasUpdatedButTheLocalFile'));
          }
          return;
        }
        throw new OntologyUiError('modelReview.run.theCurrentFileDiffersFromTheBackendBody');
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
        throw new OntologyUiError('modelReview.run.theBackendDraftScopeOrModelIdentityDiffers');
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
        throw new OntologyUiError('modelReview.run.invalidDiagnosticResponseFormat');
      const after = revisionsOf(await backend.request(`${base}/revisions/${suffix}`));
      if (!active()) return;
      if (canonical(before) !== canonical(after))
        throw new OntologyUiError(
          'modelReview.run.moduleDraftsChangedDuringValidationRunTheTechnical',
        );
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
        throw Object.assign(
          new OntologyUiError('modelReview.run.theProjectVersionChangedDuringValidationReopenThe'),
          {
            code: 'PROJECT_GENERATION_CHANGED',
          },
        );
      if (
        !record(workspaceAfter) ||
        workspaceAfter.applicationId !== applicationId ||
        workspaceAfter.revision !== workspace.revision
      )
        throw new OntologyUiError(
          'modelReview.run.theWorkspaceChangedDuringValidationRunTheTechnical',
        );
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
        const reason =
          cause instanceof Error
            ? cause
            : new OntologyUiError('modelReview.run.requestFailedRetry');
        setError(
          action === 'submit' || action === 'publish'
            ? new OntologyUiError(
                action === 'submit' ? 'review.submitFailure' : 'review.publishFailure',
                { reason },
              )
            : reason,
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
          new OntologyUiError('review.versionOpenFailed', {
            reason: cause instanceof Error ? cause : new OntologyUiError('review.reenterWorkspace'),
          }),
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
    ? ontologyText('modelReview.unavailable.theBackendDraftIsUndergoingATechnicalCheck')
    : !backend
      ? ontologyText('modelReview.unavailable.offlineModeConnectToTheBackendBeforeRunning')
      : isDirty !== false
        ? ontologyText('modelReview.unavailable.saveAndSynchronizeTheCurrentFileFirst')
        : !ready
          ? ontologyText('modelReview.unavailable.theModelScopeDiffersFromTheCurrentApplication')
          : receipt
            ? ontologyText('modelReview.unavailable.theReviewWasConfirmedANewVersionCan')
            : '';
  const submitReason = readOnly
    ? ontologyText('modelReview.submitReason.thisModelIsReadOnly')
    : unavailable ||
      (!fresh
        ? ontologyText('modelReview.submitReason.runATechnicalCheckOnTheSavedDraft')
        : checkpoint?.diagnostics.some((item) => item.severity === 'error')
          ? ontologyText('modelReview.submitReason.resolveErrorsAndRunTheTechnicalCheckAgain')
          : '');
  const publishReason = readOnly
    ? ontologyText('modelReview.publishReason.thisModelIsReadOnly')
    : !approved
      ? ontologyText('modelReview.publishReason.submitADesignReviewFirst')
      : publishWarnings.length > 0 && !warnConfirmed
        ? ontologyText('modelReview.publishReason.confirmThatWarningsWereReviewedFirst')
        : '';
  const attribution = (path: string) => {
    const source = checkpoint?.sources
      ? diagnosticSource(path, checkpoint.definition, checkpoint.sources)
      : undefined;
    return source
      ? ontologyText(source.source.group ? 'review.sourceGroup' : 'review.sourceDefault', {
          name:
            source.source.fileId === fileId
              ? ontologyText('review.currentFile')
              : source.source.name,
          group: source.source.group,
        })
      : checkpoint && current
        ? diagnosticAttribution(path, checkpoint.definition, current)
        : ontologyText('modelReview.attribution.attributionNeedsReview');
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
    externalBrokenSources > 0
      ? ontologyText('review.externalSources', { count: externalBrokenSources })
      : '',
    externalTransitions > 0
      ? ontologyText('review.externalTransitions', { count: externalTransitions })
      : '',
    externalInferred > 0
      ? ontologyText('review.externalInferred', { count: externalInferred })
      : '',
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
    <section
      className="ontology-review ontology-ui"
      aria-label={ontologyText('modelReview.view.aria-label.modelDiagnosticsAndReview')}
    >
      <div className="ontology-review__bar">
        <Button
          type="text"
          size="small"
          aria-expanded={expanded}
          onClick={() => setExpanded((value) => !value)}
          icon={expanded ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
        >
          {ontologyText('modelReview.view.issuesAndReview')}
          {checkpoint ? checkpoint.diagnostics.length : ontologyText('modelReview.view.unchecked')}
        </Button>
        <span role="status">
          {unavailable ||
            (stale
              ? ontologyText('modelReview.view.theDraftChangedCheckTheListAgain')
              : fresh
                ? ontologyText('modelReview.view.technicalCheckCompleteAwaitingDesignReview')
                : ontologyText('modelReview.view.saveAndRunATechnicalCheckThenSubmit'))}
        </span>
        <span title={unavailable}>
          <Button
            aria-label={
              pending
                ? ontologyText('modelReview.view.aria-label.processing')
                : ontologyText('modelReview.view.aria-label.technicalCheck')
            }
            size="small"
            icon={pending ? <LoaderCircle size={13} className="animate-spin" /> : undefined}
            disabled={!ready || pending || Boolean(receipt)}
            onClick={() => {
              // A fresh click starts a new chain, entitled to one auto re-run.
              recheckSpent.current = false;
              void run('check');
            }}
          >
            {pending
              ? ontologyText('modelReview.view.processing')
              : ontologyText('modelReview.view.technicalCheck')}
          </Button>
        </span>
      </div>
      {expanded && (
        <div className="ontology-review__details">
          <p>{ontologyText('modelReview.view.theTechnicalCheckExaminesTheSavedMergedModule')}</p>
          {error && <p role="alert">{ontologyErrorText(error)}</p>}
          {error && generationError && (
            <div>
              <p>
                {PROJECT_GENERATION_RECOVERY[generationError]}
                {ontologyText(
                  'modelReview.view.waitForWorkspaceSynchronizationToFinishResolvePending',
                )}
                {onOpenVersionWorkbench &&
                  ontologyText('modelReview.view.youCanAlsoUseReloadWorkspaceInVersions')}
              </p>
              {onOpenVersionWorkbench && (
                <Button
                  size="small"
                  loading={versionOpening}
                  onClick={() => void openVersionWorkbench()}
                >
                  {ontologyText('modelReview.view.openVersionsAndReleases')}
                </Button>
              )}
              {versionNavigationError && (
                <p role="status">{ontologyErrorText(versionNavigationError)}</p>
              )}
            </div>
          )}
          {message && <p role="status">{ontologyErrorText(message)}</p>}
          {checkpoint && !receipt && !storedApproved && (
            <>
              <p role="status">
                {checkpoint.diagnostics.length
                  ? ontologyText('review.diagnosticCount', { count: checkpoint.diagnostics.length })
                  : ontologyText(
                      'modelReview.view.thisRevisionHasNoDiagnosticsBusinessConfirmationAnd',
                    )}
              </p>
              {stale && (
                <p role="status">
                  {ontologyText('modelReview.view.theLocalBodyChangedSinceTheLastTechnical')}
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
                          new OntologyUiError('review.sourcesCleared', {
                            count: ownBrokenSources.length,
                          }),
                        );
                      }}
                    >
                      {ontologyText('modelReview.view.clearInvalidSourceBindings')}
                      {ownBrokenSources.length})
                    </Button>
                  )}{' '}
                  {onRemoveTransitions && ownTransitions.length > 0 && (
                    <Button
                      size="small"
                      disabled={readOnly || pending}
                      onClick={() => {
                        onRemoveTransitions(ownTransitions);
                        setMessage(
                          new OntologyUiError('review.transitionsRemoved', {
                            count: ownTransitions.length,
                          }),
                        );
                      }}
                    >
                      {ontologyText('modelReview.view.removeInvalidLifecycleTransitions')}
                      {ownTransitions.length})
                    </Button>
                  )}{' '}
                  {onConfirmInferred && ownInferredKeys.length > 0 && (
                    <Button
                      size="small"
                      disabled={readOnly || pending}
                      onClick={() => {
                        onConfirmInferred(ownInferredKeys);
                        setMessage(
                          new OntologyUiError('review.inferredConfirmed', {
                            count: ownInferredKeys.length,
                          }),
                        );
                      }}
                    >
                      {ontologyText('modelReview.view.confirmInferredElements')}
                      {ownInferredKeys.length})
                    </Button>
                  )}
                  {externalNotes && ontologyText('review.externalItems', { items: externalNotes })}
                </p>
              )}
              {SEVERITY_GROUPS.map(({ severity, title, note }) => {
                const items = checkpoint.diagnostics.filter((item) => item.severity === severity);
                if (!items.length) return null;
                return (
                  <section
                    key={severity}
                    aria-label={ontologyText('review.diagnosticsAria', { severity: title })}
                  >
                    <p>
                      <strong>
                        {ontologyText('review.severityCount', { title, count: items.length, note })}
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
                            {editState === 'changed' && (
                              <Tag color="orange">
                                {ontologyText('modelReview.view.changedCheckAgain')}
                              </Tag>
                            )}
                            {editState === 'removed' && (
                              <Tag>{ontologyText('modelReview.view.elementRemoved')}</Tag>
                            )}
                            <span className="ontology-muted"> · {attribution(item.path)}</span>
                            {onReveal && (
                              <Button
                                size="small"
                                aria-label={ontologyText('modelReview.view.aria-label.locate')}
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
                                      new OntologyUiError('review.unresolvedPath', {
                                        attribution: attribution(item.path),
                                        path: item.path,
                                      }),
                                    );
                                }}
                              >
                                {ontologyText('modelReview.view.locate')}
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
                <summary>
                  {ontologyText('modelReview.view.viewTheCompleteDraftAndRevisionsFromThis')}
                </summary>
                <pre className="text-xs whitespace-pre-wrap">
                  {JSON.stringify(
                    { revisions: checkpoint.revisions, definition: checkpoint.definition },
                    null,
                    2,
                  )}
                </pre>
              </details>
              <fieldset disabled={Boolean(submitReason) || pending} className="space-y-2">
                <legend>{ontologyText('modelReview.view.submitDesignReview')}</legend>
                <p>
                  {canApprove
                    ? ontologyText('review.stagedReview', { id: String(staged.reviewId) })
                    : ontologyText(
                        'modelReview.view.submittingStagesAndConfirmsTheReviewThenSynchronizes',
                      )}
                </p>
                <label>
                  {ontologyText('modelReview.view.reviewComments')}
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
                  {ontologyText('modelReview.view.iHaveReviewedThisCompleteDraftThisConfirms')}
                </label>
                <Button size="small" disabled={!acknowledged} onClick={() => void run('submit')}>
                  {ontologyText('modelReview.view.submitDesignReview')}
                </Button>
              </fieldset>
            </>
          )}
          {receipt && (
            <div role="status">
              {ontologyText('modelReview.view.reviewConfirmed')}
              {String(receipt.reviewId)}
              {ontologyText('modelReview.view.theBackendRevisionWasUpdatedAndSynchronizedThe')}
              <details>
                <summary>{ontologyText('modelReview.view.reviewReceipt')}</summary>
                <pre className="text-xs whitespace-pre-wrap">
                  {JSON.stringify(receipt, null, 2)}
                </pre>
              </details>
            </div>
          )}
          {approved && (
            <fieldset disabled={readOnly || pending} className="space-y-2">
              <legend>{ontologyText('modelReview.view.publishModel')}</legend>
              <p>{ontologyText('modelReview.view.publishingSnapshotsTheMergedBackendDraftAsA')}</p>
              {published ? (
                <div role="status">
                  {ontologyText('review.publishedResult', {
                    id: String(published.ontologyId),
                    version: String(published.version),
                  })}
                </div>
              ) : (
                <>
                  {publishWarnings.length > 0 && (
                    <>
                      <p role="status">
                        {ontologyText('review.warningCount', { count: publishWarnings.length })}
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
                        {ontologyText(
                          'modelReview.view.iHaveReviewedTheseWarningsAndConfirmPublication',
                        )}
                      </label>
                    </>
                  )}
                  <span title={publishReason}>
                    <Button
                      size="small"
                      disabled={Boolean(publishReason)}
                      onClick={() => void run('publish')}
                    >
                      {ontologyText('modelReview.view.publishNewVersion')}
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
    onRender?.(view, checkpoint ? checkpoint.diagnostics.length : undefined);
  });
  return onRender ? null : view;
}
