import { useCurrentLocale } from '@shenbi/i18n/core';
import { ontologyText, OntologyUiError, ontologyErrorText } from './i18n';
import { Button, Input, Tag } from 'antd';
import { ChevronDown, ChevronRight, ShieldCheck, LoaderCircle } from 'lucide-react';
import React, { useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore } from 'react';
import {
  projectWriteHeaders,
  type PluginBackendService,
  type PluginFileSystemService,
} from '@shenbi/editor-plugin-api';
import { localDiagnosticTarget, diagnosticEditState } from './diagnostic-target';
import type { ModelSource } from './model-sources';
import { record } from './model-graph';
import {
  canonical,
  definitionOf,
  diagnosticOwners,
  fileDiagnostics,
  generationStamp,
  type OntologyDiagnostic,
  type OntologyValidationController,
} from './validation-report';
import { ValidationSummary } from './ValidationSummary';
import { DiagnosticDetails } from './DiagnosticDetails';
import {
  brokenSourceContainerPath,
  hasLifecycleTransition,
  inferredElements,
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
  if (cause instanceof OntologyUiError && cause.values.reason)
    return projectGenerationErrorCode(cause.values.reason);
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
interface Checkpoint {
  expectedGeneration: string;
  stamp: string;
  revisions: Json;
  definition: Json;
  localBaseline: Json;
  diagnostics: OntologyDiagnostic[];
  sources: ModelSource[];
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
  filesystem,
  onBusy,
  onReveal,
  onRefresh,
  onOpenVersionWorkbench,
  onRender,
  validation,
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
  filesystem?: PluginFileSystemService | undefined;
  onBusy: (busy: boolean) => void;
  onReveal?: ((target: string, diagnostic?: OntologyDiagnostic) => void) | undefined;
  onRefresh?: (() => Promise<void>) | undefined;
  onOpenVersionWorkbench?: (() => void | Promise<void>) | undefined;
  validation: OntologyValidationController;
  onRevealExternal?:
    | ((fileId: string, target?: string, diagnostic?: OntologyDiagnostic) => void)
    | undefined;
  onRender?: (view: React.ReactNode, count?: number) => void;
  onClearSources?: ((containerPaths: string[]) => void) | undefined;
  onRemoveTransitions?: ((selectors: LifecycleTransitionSelector[]) => void) | undefined;
  onConfirmInferred?: ((keys: InferredElementKey[]) => void) | undefined;
}) {
  const locale = useCurrentLocale();
  const validationState = useSyncExternalStore(validation.subscribe, validation.getSnapshot);
  const [mutationPending, setMutationPending] = useState(false);
  const [expanded, setExpanded] = useState(Boolean(onRender));
  const [mutationError, setMutationError] = useState<Error | string>('');
  const [versionOpening, setVersionOpening] = useState(false);
  const [versionNavigationError, setVersionNavigationError] = useState<Error | string>('');
  const [receipt, setReceipt] = useState<Json>();
  const [acknowledged, setAcknowledged] = useState(false);
  const [message, setMessage] = useState<Error | string>('');
  const [published, setPublished] = useState<Json>();
  const requestId = useRef(0);
  const inFlight = useRef(false);
  const commentInput = useRef<HTMLTextAreaElement | null>(null);
  const commentDraft = useRef('');
  const commentValue = () => commentInput.current?.value ?? '';
  const current = definitionOf(content);
  const scope = current && record(current.scope) ? current.scope : undefined;
  const applicationId = backend?.applicationId;
  const backendKey = backend
    ? [backend.applicationId, backend.topUnit, backend.userCode].join('|')
    : undefined;
  const currentGeneration = generationStamp(backend);
  useLayoutEffect(() => {
    if (fileId)
      return validation.bindDocument({
        file: { id: fileId, type: 'ontology' },
        content,
        backend,
        filesystem,
        locale: locale.startsWith('en') ? 'en-US' : 'zh-CN',
      });
  }, [validation, fileId, content, backend, filesystem, currentGeneration, locale]);
  const { report, stamp } = validationState;
  const checkedScope =
    report && record(report.definition.scope) ? report.definition.scope : undefined;
  const moduleId =
    typeof scope?.moduleId === 'string'
      ? scope.moduleId
      : typeof checkedScope?.moduleId === 'string'
        ? checkedScope.moduleId
        : validation.getModuleId();
  const ready = Boolean(
    backend &&
    applicationId &&
    fileId &&
    backend.topUnit &&
    (!scope || (scope.applicationId === applicationId && scope.topUnit === backend.topUnit)),
  );
  const checkpoint: Checkpoint | undefined = report
    ? {
        expectedGeneration: report.generation,
        stamp: validationState.checkedStamp ?? '',
        revisions: report.draftRevisions,
        definition: report.definition,
        localBaseline: validationState.baseline ?? {},
        diagnostics: report.diagnostics,
        sources: report.sources,
      }
    : undefined;
  const fresh =
    validationState.status === 'complete' &&
    validationState.checkedStamp === stamp &&
    ready &&
    isDirty === false &&
    !receipt &&
    (!mutationError ||
      (mutationError instanceof OntologyUiError &&
        mutationError.key ===
          'modelReview.run.enterReviewCommentsBeforeSubmittingTheDesignReview'));
  const staged = checkpoint?.definition['x-design-review'];
  const storedApproved = Boolean(fresh && record(staged) && staged.status === 'approved');
  const approved = Boolean(receipt && receipt.status === 'approved') || storedApproved;
  const canApprove =
    fresh &&
    record(staged) &&
    staged.status === 'staged' &&
    typeof staged.reviewId === 'string' &&
    Boolean(staged.reviewId) &&
    typeof staged.contentHash === 'string' &&
    Boolean(staged.contentHash) &&
    !checkpoint?.diagnostics.some((item) => item.severity === 'error');
  const pending =
    mutationPending ||
    validationState.status === 'checking' ||
    validationState.artifactStatus === 'checking';
  const error = mutationError || validationState.error || '';
  const generationError = projectGenerationErrorCode(error);
  const latest = useRef({ stamp, backendKey, isDirty });
  latest.current = { stamp, backendKey, isDirty };
  useEffect(() => {
    requestId.current++;
    inFlight.current = false;
    commentDraft.current = '';
    setReceipt(undefined);
    setMutationError('');
    setVersionOpening(false);
    setVersionNavigationError('');
    setAcknowledged(false);
    setMessage('');
    setPublished(undefined);
    setMutationPending(false);
    onBusy(false);
    return () => {
      requestId.current++;
    };
  }, [fileId, backendKey, onBusy]);
  useEffect(() => {
    requestId.current++;
    inFlight.current = false;
    setReceipt(undefined);
    setPublished(undefined);
    setAcknowledged(false);
    setVersionOpening(false);
    setVersionNavigationError('');
    setMessage('');
    setMutationPending(false);
    onBusy(false);
  }, [stamp]);

  const run = async (action: 'check' | 'artifacts' | 'submit' | 'publish') => {
    setExpanded(true);
    if (action === 'check') {
      setMutationError('');
      await validation.check(true);
      return;
    }
    if (action === 'artifacts') {
      setMutationError('');
      await validation.checkArtifacts();
      return;
    }
    const comment = commentValue();
    if (action === 'submit' && acknowledged && !readOnly && fresh && !comment.trim()) {
      setMutationError(
        new OntologyUiError('modelReview.run.enterReviewCommentsBeforeSubmittingTheDesignReview'),
      );
      return;
    }
    if (
      !ready ||
      !backend ||
      !applicationId ||
      !moduleId ||
      !checkpoint ||
      pending ||
      inFlight.current ||
      isDirty !== false ||
      readOnly ||
      (action === 'submit' &&
        (!fresh ||
          checkpoint.diagnostics.some((item) => item.severity === 'error') ||
          !acknowledged ||
          comment.trim().length > 4000)) ||
      (action === 'publish' && !approved)
    )
      return;
    try {
      const currentGeneration = projectWriteHeaders(backend.captureProjectGeneration?.())[
        'X-Project-Generation'
      ];
      if (currentGeneration !== checkpoint.expectedGeneration)
        throw Object.assign(new OntologyUiError('validation.generationChangedBeforeWrite'), {
          code: 'PROJECT_GENERATION_CHANGED',
        });
    } catch (cause) {
      validation.invalidate();
      setMutationError(
        cause instanceof Error ? cause : new OntologyUiError('modelReview.run.requestFailedRetry'),
      );
      return;
    }
    inFlight.current = true;
    const id = ++requestId.current;
    const active = () =>
      id === requestId.current &&
      latest.current.stamp === stamp &&
      latest.current.backendKey === backendKey &&
      latest.current.isDirty === false;
    const suffix = `${encodeURIComponent(applicationId)}/${encodeURIComponent(moduleId)}`;
    setMutationPending(true);
    onBusy(true);
    setMutationError('');
    setMessage('');
    try {
      const headers = projectWriteHeaders(checkpoint.expectedGeneration);
      if (action === 'submit') {
        // Storage revisions are a submit-time CAS, not a document validation request.
        const revisions = await backend.request<unknown>(`/app/ontology/draft/revisions/${suffix}`);
        if (!active()) return;
        if (
          !record(revisions) ||
          !Object.values(revisions).every(
            (value) => typeof value === 'number' && Number.isSafeInteger(value) && value >= 0,
          )
        )
          throw new OntologyUiError('modelReview.run.workspaceRevisionInformationIsIncomplete');
        let reviewId: string;
        let contentHash: string;
        if (
          record(staged) &&
          staged.status === 'staged' &&
          typeof staged.reviewId === 'string' &&
          typeof staged.contentHash === 'string' &&
          canonical(staged.draftRevisions) === canonical(revisions)
        ) {
          reviewId = String(staged.reviewId);
          contentHash = String(staged.contentHash);
        } else {
          const stagedResult = await backend.request<unknown>(
            `/app/ontology/draft/stage/${suffix}`,
            {
              method: 'POST',
              headers,
              body: { expectedRevisions: revisions, expectedDefinition: checkpoint.definition },
            },
          );
          if (!active()) return;
          if (
            !record(stagedResult) ||
            stagedResult.status !== 'staged' ||
            typeof stagedResult.reviewId !== 'string' ||
            !stagedResult.reviewId ||
            typeof stagedResult.contentHash !== 'string' ||
            !stagedResult.contentHash ||
            canonical(stagedResult.draftRevisions) !== canonical(revisions)
          )
            throw new OntologyUiError(
              'modelReview.run.theReviewStagingResponseIsIncompleteRefreshThe',
            );
          reviewId = stagedResult.reviewId;
          contentHash = stagedResult.contentHash;
        }
        const approvedResult = await backend.request<unknown>(
          `/app/ontology/draft/approve/${suffix}`,
          {
            method: 'POST',
            headers,
            body: { reviewId, contentHash, comment: comment.trim() },
          },
        );
        if (!active()) return;
        if (
          !record(approvedResult) ||
          approvedResult.status !== 'approved' ||
          approvedResult.reviewId !== reviewId ||
          approvedResult.contentHash !== contentHash ||
          canonical(approvedResult.draftRevisions) !== canonical(revisions)
        )
          throw new OntologyUiError(
            'modelReview.run.theReviewResponseIsIncompleteRefreshTheBackend',
          );
        setReceipt(approvedResult);
      } else {
        const result = await backend.request<unknown>(`/app/ontology/publish/${suffix}`, {
          method: 'POST',
          headers,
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
      }
      if (onRefresh) {
        try {
          await onRefresh();
        } catch {
          if (active())
            setMessage(
              new OntologyUiError(
                action === 'submit'
                  ? 'modelReview.run.theReviewWasConfirmedButRemoteSynchronizationFailed'
                  : 'modelReview.run.publishedButRemoteSynchronizationFailedRefreshManually',
              ),
            );
        }
      }
    } catch (cause) {
      if (active()) {
        setReceipt(undefined);
        validation.invalidate();
        const reason =
          cause instanceof Error
            ? cause
            : new OntologyUiError('modelReview.run.requestFailedRetry');
        setMutationError(
          new OntologyUiError(
            action === 'submit' ? 'review.submitFailure' : 'review.publishFailure',
            { reason },
          ),
        );
      }
    } finally {
      if (id === requestId.current) {
        inFlight.current = false;
        setMutationPending(false);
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

  const unavailable = pending
    ? ontologyText('modelReview.unavailable.theBackendDraftIsUndergoingATechnicalCheck')
    : !backend
      ? ontologyText('modelReview.unavailable.offlineModeConnectToTheBackendBeforeRunning')
      : !ready
        ? ontologyText('modelReview.unavailable.theModelScopeDiffersFromTheCurrentApplication')
        : receipt
          ? ontologyText('modelReview.unavailable.theReviewWasConfirmedANewVersionCan')
          : '';
  const submitReason = readOnly
    ? ontologyText('modelReview.submitReason.thisModelIsReadOnly')
    : (isDirty !== false
        ? ontologyText('modelReview.unavailable.saveAndSynchronizeTheCurrentFileFirst')
        : '') ||
      unavailable ||
      (!fresh
        ? ontologyText('modelReview.submitReason.runATechnicalCheckOnTheSavedDraft')
        : checkpoint?.diagnostics.some((item) => item.severity === 'error')
          ? ontologyText('modelReview.submitReason.resolveErrorsAndRunTheTechnicalCheckAgain')
          : '');
  const publishReason = readOnly
    ? ontologyText('modelReview.publishReason.thisModelIsReadOnly')
    : !approved
      ? ontologyText('modelReview.publishReason.submitADesignReviewFirst')
      : isDirty !== false
        ? ontologyText('modelReview.unavailable.saveAndSynchronizeTheCurrentFileFirst')
        : '';
  const attribution = (item: OntologyDiagnostic) =>
    diagnosticOwners(item, checkpoint?.sources ?? []) ||
    ontologyText('modelReview.attribution.attributionNeedsReview');
  // Repairs use the server-attributed local path and can only affect this file.
  const ownDiagnostics = fileDiagnostics(report, fileId ?? '');
  const ownBrokenSources = [
    ...new Set(
      ownDiagnostics.flatMap((item) => {
        if (item.code !== 'ONT-REF-201' || item.source?.verification === 'unverified') return [];
        const path = brokenSourceContainerPath(item.localPath ?? item.path);
        return path ? [path] : [];
      }),
    ),
  ];
  const ownBrokenKeys = new Set(ownDiagnostics.map((item) => `${item.code}:${item.path}`));
  const externalBrokenSources =
    checkpoint?.diagnostics.filter(
      (item) =>
        item.code === 'ONT-REF-201' &&
        item.source?.verification !== 'unverified' &&
        brokenSourceContainerPath(item.path) &&
        !ownBrokenKeys.has(`${item.code}:${item.path}`),
    ).length ?? 0;
  // Lifecycle repairs target explicit dangling action references in the current file.
  // can be removed here; `fresh` guarantees the local body matches the
  // validated merged draft.
  const ownTransitions =
    checkpoint && current
      ? uniqueByKey(
          ownDiagnostics.flatMap((item) => {
            if (item.code !== 'ONT-REF-202') return [];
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
          if (item.code !== 'ONT-REF-202') return false;
          const selector = transitionSelectorFromPath(item.path);
          return selector ? !hasLifecycleTransition(current, selector) : false;
        }).length
      : 0;
  // Pending facts are independent of validator severities and never block publication.
  const ownInferredKeys = current ? inferredElements(current) : [];
  const externalInferred =
    checkpoint?.sources
      .filter((source) => source.fileId !== fileId)
      .reduce((count, source) => count + inferredElements(source.definition).length, 0) ?? 0;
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
  const stale = Boolean(
    checkpoint && (validationState.status !== 'complete' || checkpoint.stamp !== stamp),
  );
  const visibleDiagnostics = checkpoint
    ? validationState.filter === 'module'
      ? checkpoint.diagnostics
      : fileDiagnostics(report, fileId ?? '')
    : [];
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
          {checkpoint ? visibleDiagnostics.length : ontologyText('modelReview.view.unchecked')}
        </Button>
        <ValidationSummary validation={validation} fileId={fileId ?? ''} />
        <span title={pending ? unavailable : undefined}>
          <Button
            aria-label={
              pending
                ? ontologyText('modelReview.view.aria-label.processing')
                : ontologyText('modelReview.view.aria-label.technicalCheck')
            }
            size="small"
            icon={pending ? <LoaderCircle size={13} className="animate-spin" /> : undefined}
            disabled={!fileId || pending || Boolean(receipt)}
            onClick={() => {
              void run('check');
            }}
          >
            {pending
              ? ontologyText('modelReview.view.processing')
              : ontologyText('modelReview.view.technicalCheck')}
          </Button>
        </span>
        <Button
          size="small"
          disabled={!fileId || pending || Boolean(receipt)}
          onClick={() => void run('artifacts')}
        >
          {ontologyText('validation.checkArtifacts')}
        </Button>
      </div>
      {expanded && (
        <div className="ontology-review__details">
          <p className="ontology-muted">{ontologyText('validation.responsibilities')}</p>
          <p role="status">
            {ontologyText(`validation.artifacts.${validationState.artifactStatus}`)}
          </p>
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
                      disabled={readOnly || pending || stale}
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
                      disabled={readOnly || pending || stale}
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
                      disabled={readOnly || pending || stale}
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
                const items = visibleDiagnostics.filter((item) => item.severity === severity);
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
                            <code>{item.localPath ?? item.path}</code>：{item.message}
                            <DiagnosticDetails source={item.source} />
                            {editState === 'changed' && (
                              <Tag color="orange">
                                {ontologyText('modelReview.view.changedCheckAgain')}
                              </Tag>
                            )}
                            {editState === 'removed' && (
                              <Tag>{ontologyText('modelReview.view.elementRemoved')}</Tag>
                            )}
                            <span className="ontology-muted"> · {attribution(item)}</span>
                            {onReveal && (
                              <Button
                                size="small"
                                aria-label={ontologyText('modelReview.view.aria-label.locate')}
                                disabled={pending || stale || !item.fileId}
                                onClick={() => {
                                  const source = checkpoint.sources.find(
                                    (candidate) => candidate.fileId === item.fileId,
                                  );
                                  const target = source
                                    ? localDiagnosticTarget(
                                        item.localPath ?? item.path,
                                        source.definition,
                                      )
                                    : undefined;
                                  if (source && source.fileId !== fileId && onRevealExternal) {
                                    onRevealExternal(source.fileId, target, item);
                                    return;
                                  }
                                  if (target) {
                                    setMessage('');
                                    onReveal(target, item);
                                  } else
                                    setMessage(
                                      new OntologyUiError('review.unresolvedPath', {
                                        attribution: attribution(item),
                                        path: item.localPath ?? item.path,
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
            <fieldset disabled={readOnly || pending || stale} className="space-y-2">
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
    onRender?.(view, checkpoint ? visibleDiagnostics.length : undefined);
  });
  return onRender ? null : view;
}
