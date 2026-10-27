import { shellText, shellError, shellFrontendLocaleResources } from './i18n';
import { PROJECT_VERSION_COMMANDS as IDS } from '@shenbi/editor-plugin-app-settings';
import { LocodeApiClient, LocodeApiError } from './client';
import { isUnchangedProjectVersionReceipt } from './project-version-receipt';

type RecordValue = Record<string, unknown>;
export type ProjectVersionTrackingScope = {
  environment: string;
  topUnit: string;
  userCode: string;
  applicationId: string;
  projectIdentity: string;
};
export function projectVersionTrackingKey(scope: ProjectVersionTrackingScope): string {
  return `locode:project-version:${JSON.stringify([
    scope.environment,
    scope.topUnit,
    scope.userCode,
    scope.applicationId,
    scope.projectIdentity,
  ])}`;
}
type Pending = {
  kind: 'snapshot' | 'release' | 'import' | 'import-design' | 'restore' | 'sync';
  command: RecordValue;
  sessionId?: string;
  scope?: ProjectVersionTrackingScope;
  /** Written only after the real host replaced the original receipt's cache or verified its no-op counters. */
  workspaceReplacedGeneration?: string;
};
type Context = {
  client: LocodeApiClient;
  applicationId: string;
  getTrackingScope: () => Promise<ProjectVersionTrackingScope>;
  /** 实际宿主冻结干净工作区并在结束时重载；不能以读到新generation代替它。 */
  withProjectReplacement?:
    | ((generation: string, action: () => Promise<unknown>) => Promise<unknown>)
    | undefined;
  /** Reopen a clean editor after rechecking the original operation tracker. */
  reloadWorkspace?: ((beforeReload: () => void) => Promise<void>) | undefined;
};

function record(value: unknown): RecordValue {
  if (!value || typeof value !== 'object' || Array.isArray(value))
    throw shellError(() => shellText('messages.invalidVersionRequestFormat'));
  return value as RecordValue;
}
function string(value: unknown): string {
  if (typeof value !== 'string' || !value)
    throw shellError(() => shellText('messages.theVersionRequestHasNoId'));
  return value;
}
function rows(value: unknown): RecordValue[] {
  if (Array.isArray(value)) return value.map(record);
  const data = record(value);
  return rows(data.objList ?? data.rows ?? data.data ?? []);
}
function revision(value: unknown): string {
  const text = string(value);
  if (!/^(0|[1-9]\d*)$/.test(text))
    throw shellError(() => shellText('messages.invalidProjectRevisionFormat'));
  return text;
}
function commitId(value: unknown): string {
  const text = string(value);
  if (!/^[0-9a-f]{40}$/.test(text))
    throw shellError(() => shellText('messages.useAComplete40CharacterGitCommitId'));
  return text;
}

export function createProjectVersionCommandBindings({
  client,
  applicationId,
  getTrackingScope,
  withProjectReplacement,
  reloadWorkspace,
}: Context): Record<string, (payload?: unknown) => Promise<unknown>> {
  const encodedId = encodeURIComponent(applicationId);
  const git = `/app/git/${encodedId}`,
    version = `/app/version/${encodedId}`;
  let trackingScope: ProjectVersionTrackingScope | undefined;
  let scopeRequest: Promise<void> | undefined;
  const ensureScope = () => {
    scopeRequest ??= getTrackingScope()
      .then((scope) => {
        if (
          Object.values(scope).some((value) => typeof value !== 'string' || !value.trim()) ||
          scope.applicationId !== applicationId ||
          !/^[A-Za-z0-9_-]{22}$/.test(scope.projectIdentity)
        )
          throw shellError(() => shellText('messages.versionTrackingScopeRequired'));
        trackingScope = scope;
      })
      .catch((error) => {
        scopeRequest = undefined;
        throw error;
      });
    return scopeRequest;
  };
  const readPending = (): (Pending & { storageKey: string; raw: string }) | undefined => {
    if (!trackingScope) throw shellError(() => shellText('messages.versionTrackingScopeRequired'));
    const storageKey = projectVersionTrackingKey(trackingScope);
    const text = localStorage.getItem(storageKey);
    if (!text) return undefined;
    const data = record(JSON.parse(text));
    if (
      !['snapshot', 'release', 'import', 'import-design', 'restore', 'sync'].includes(
        string(data.kind),
      )
    )
      throw shellError(() => shellText('messages.checkTheLocalOperationRecord'));
    return {
      storageKey,
      raw: text,
      ...(data.scope ? { scope: data.scope as ProjectVersionTrackingScope } : {}),
      kind: data.kind as Pending['kind'],
      command: record(data.command),
      ...(data.sessionId ? { sessionId: string(data.sessionId) } : {}),
      ...(data.workspaceReplacedGeneration !== undefined
        ? { workspaceReplacedGeneration: revision(data.workspaceReplacedGeneration) }
        : {}),
    };
  };
  const persistPending = (pending: Pending) => {
    if (!trackingScope) throw shellError(() => shellText('messages.versionTrackingScopeRequired'));
    const { kind, command, sessionId, workspaceReplacedGeneration } = pending;
    localStorage.setItem(
      projectVersionTrackingKey(trackingScope),
      JSON.stringify({
        kind,
        command,
        scope: trackingScope,
        ...(sessionId ? { sessionId } : {}),
        ...(workspaceReplacedGeneration !== undefined ? { workspaceReplacedGeneration } : {}),
      } satisfies Pending),
    );
  };
  const clearPending = () => {
    const pending = readPending();
    if (pending) localStorage.removeItem(pending.storageKey);
  };
  const queryOriginal = async (pending: Pending) => {
    let result;
    try {
      result = await client.request(`${version}/operations`, {
        query: { idempotencyKey: string(pending.command.idempotencyKey) },
      });
    } catch (error) {
      const unavailable = Object.values(shellFrontendLocaleResources).some(
        (locale) =>
          error instanceof LocodeApiError &&
          error.category === 'validation' &&
          error.httpStatus === 200 &&
          error.message === locale.messages.versionOperationUnavailable,
      );
      if (!unavailable) throw error;
      return {
        state: 'LOCAL_INACCESSIBLE',
        phase: 'LOCAL_TRACKING',
        canEndLocalTracking: true,
        idempotencyKey: pending.command.idempotencyKey,
        canRetry: false,
        error: { detail: shellText('messages.versionTrackingUnavailableHelp') },
      };
    }
    return (
      result ?? {
        state: 'UNKNOWN',
        idempotencyKey: pending.command.idempotencyKey,
        phase: 'UNKNOWN',
        canRetry: false,
      }
    );
  };
  const recover = async () => {
    await ensureScope();
    const pending = readPending();
    return pending ? queryOriginal(pending) : null;
  };
  const endTracking = async (payload: unknown) => {
    await ensureScope();
    const input = record(payload),
      pending = readPending();
    if (
      !pending ||
      input.confirmEndLocalTracking !== true ||
      input.idempotencyKey !== pending.command.idempotencyKey
    )
      throw shellError(() => shellText('messages.theOriginalOperationRecordChangedCheckItAgain'));
    const checked = record(await queryOriginal(pending));
    if (
      checked.state !== 'LOCAL_INACCESSIBLE' ||
      checked.canEndLocalTracking !== true ||
      localStorage.getItem(pending.storageKey) !== pending.raw
    )
      throw shellError(() => shellText('messages.theOriginalOperationRecordChangedCheckItAgain'));
    // Archive first: a quota failure must leave the original evidence in place.
    localStorage.setItem(
      `locode:project-version-detached:${crypto.randomUUID()}`,
      JSON.stringify({
        endedAt: Date.now(),
        checkedScope: trackingScope,
        originalStorageKey: pending.storageKey,
        original: JSON.parse(pending.raw),
        reason: 'operation_unavailable',
      }),
    );
    localStorage.removeItem(pending.storageKey);
    return { trackingEnded: true, requiresOriginalEnvironmentVerification: true };
  };
  const matchesAutomaticSync = (pending: Pending | undefined, operation: RecordValue) =>
    Boolean(
      pending &&
      ['restore', 'snapshot', 'release'].includes(pending.kind) &&
      operation.operationType === pending.kind.toUpperCase() &&
      operation.dbApplied === (pending.kind === 'restore'),
    );
  const checkedRestoreGeneration = (pending: Pending, operation: RecordValue) => {
    const generation = revision(operation.generation);
    const expectedGeneration = revision(pending.command.expectedGeneration);
    if (
      operation.changed === false
        ? operation.operationType !== 'RESTORE' ||
          !isUnchangedProjectVersionReceipt(
            operation,
            expectedGeneration,
            pending.command.expectedRevision,
          )
        : BigInt(generation) <= BigInt(expectedGeneration)
    )
      throw shellError(() =>
        shellText('messages.theRestoreReceiptGenerationIsInvalidKeepAndCheckTheOriginalOperation'),
      );
    return generation;
  };
  const markRestoreReplacement = (pending: Pending, value: unknown) => {
    const operation = record(value);
    if (operation.dbApplied !== true) return;
    const generation = checkedRestoreGeneration(pending, operation);
    const current = readPending();
    if (!current || current.command.idempotencyKey !== pending.command.idempotencyKey)
      throw shellError(() => shellText('messages.theOriginalOperationRecordChangedCheckItAgain'));
    persistPending({ ...current, workspaceReplacedGeneration: generation });
  };
  const completeRestoreReplacement = async (pending: Pending, operation: RecordValue) => {
    const generation = checkedRestoreGeneration(pending, operation);
    if (pending.workspaceReplacedGeneration !== undefined) {
      if (pending.workspaceReplacedGeneration !== generation)
        throw shellError(() =>
          shellText('messages.theRestoreReceiptDoesNotMatchTheLocalReplacementRecordKeepAnd'),
        );
      return;
    }
    if (!withProjectReplacement)
      throw shellError(() => shellText('messages.theHostCannotFreezeTheWorkspaceForASafeRestore'));
    try {
      // The original committed receipt is the action; this sends no second restore.
      const result = await withProjectReplacement(
        revision(pending.command.expectedGeneration),
        async () => operation,
      );
      markRestoreReplacement(pending, result);
    } catch (failure) {
      throw shellError(() =>
        shellText(
          'messages.parameterKeepTheOriginalOperationThenReloadAndCheckTheFrozenWorkspace',
          {
            value1:
              operation.state === 'SUCCEEDED'
                ? shellText('messages.restoreCompletedButWorkspaceReplacementIsIncomplete')
                : shellText('messages.theDatabaseRestoreCompletedButGitStillNeedsUpdating'),
            value2: failure instanceof Error ? ` ${failure.message}` : '',
          },
        ),
      );
    }
  };
  const execute = async (kind: Pending['kind'], payload: unknown) => {
    await ensureScope();
    if (readPending())
      throw shellError(() => shellText('messages.checkAndFinishTheOriginalOperationFirst'));
    const input = record(payload),
      plan = record(input.plan);
    const isImport = kind === 'import' || kind === 'import-design';
    const sessionId = isImport ? string(plan.sessionId) : undefined;
    if (plan.canExecute !== true)
      throw shellError(() => shellText('messages.thePlanHasNotPassedPreflightChecks'));
    const command: RecordValue = {
      planId: string(plan.planId),
      fingerprint: string(plan.fingerprint),
      expectedRevision: revision(plan.expectedRevision),
      expectedGeneration: revision(plan.expectedGeneration),
      idempotencyKey: crypto.randomUUID(),
    };
    if (kind === 'sync') command.configRevision = revision(plan.configRevision);
    else if (!isImport) {
      if (kind === 'restore') {
        if (!Object.hasOwn(plan, 'expectedHead') || plan.expectedHead === undefined)
          throw shellError(() => shellText('messages.theRestorePlanHasNoOriginalGitHead'));
        command.expectedHead = plan.expectedHead === null ? null : commitId(plan.expectedHead);
        command.configRevision = revision(plan.configRevision);
      } else {
        command.expectedHead = plan.expectedHead ?? null;
        if (plan.configRevision !== undefined)
          command.configRevision = revision(plan.configRevision);
      }
      if (kind === 'snapshot' && input.note !== undefined) command.note = input.note;
    }
    if ((isImport || kind === 'restore') && !withProjectReplacement)
      throw shellError(() =>
        shellText('messages.theHostCannotFreezeTheWorkspaceForASafeParameter', {
          value1: kind === 'restore' ? shellText('messages.restore') : shellText('messages.import'),
        }),
      );
    // 在请求之前持久化原幂等键和原命令，超时不会产生一个新操作。
    const send = async () => {
      persistPending({ kind, command, ...(sessionId ? { sessionId } : {}) });
      const response = await client.request(
        kind === 'snapshot'
          ? `${git}/snapshots`
          : kind === 'sync'
            ? `${git}/syncs`
            : kind === 'release'
              ? `${version}/releases`
              : kind === 'restore'
                ? `${version}/restores`
                : `${version}/import-sessions/${encodeURIComponent(sessionId!)}/${kind === 'import-design' ? 'designs' : 'imports'}`,
        {
          method: 'POST',
          body: command,
        },
      );
      return isImport ? record(record(response).operation) : response;
    };
    if (isImport || kind === 'restore') {
      const result = await withProjectReplacement!(revision(command.expectedGeneration), send);
      if (kind === 'restore') markRestoreReplacement({ kind, command }, result);
      return result;
    }
    return send();
  };
  const targetOptions = async () => {
    const [snapshotValue, modules, services, catalogs, rules, formulas] = await Promise.all([
      client.request(`/app/workspace/${encodedId}/snapshot`),
      client.request(`/app/module/list/${encodedId}`),
      client.request(`/app/info/resources/services/${encodedId}`, { query: { pageSize: -1 } }),
      client.request(`/app/info/resources/dictionaries/${encodedId}`, { query: { pageSize: -1 } }),
      client.request(`/app/info/resources/checkRules/${encodedId}`, { query: { pageSize: -1 } }),
      client.request(`/app/info/resources/roleFormulas/${encodedId}`, { query: { pageSize: -1 } }),
    ]);
    const snapshot = record(snapshotValue);
    const resources: RecordValue[] = [];
    for (const [kind, value, id, name] of [
      ['module', modules, 'moduleId', 'moduleName'],
      ['service', services, 'serviceId', 'serviceName'],
      ['catalog', catalogs, 'catalogCode', 'catalogName'],
      ['rule', rules, 'ruleId', 'ruleName'],
      ['formula', formulas, 'formulaCode', 'formulaName'],
    ] as const)
      for (const row of rows(value))
        if (string(row[id]))
          resources.push({
            kind,
            key: { [id]: string(row[id]) },
            name: row[name] ?? row[id],
            ...(kind === 'service' ? { serviceType: string(row.serviceType) } : {}),
          });
    const tables = await Promise.all(
      resources
        .filter((row) => row.kind === 'service' && row.serviceType === 'D')
        .map(async (service) => {
          const value = await client.request(
            `/res/meta/tables/${encodeURIComponent(string(record(service.key).serviceId))}`,
            { query: { pageSize: -1 } },
          );
          return rows(value).map((row) => ({
            kind: 'table',
            key: { tableId: string(row.tableId) },
            serviceId: string(record(service.key).serviceId),
            name: `${String(service.name)} / ${String(row.tableLabelName ?? row.tableName)}`,
          }));
        }),
    );
    resources.push(...tables.flat());
    return {
      generation: revision(snapshot.generation),
      projectRevision: revision(snapshot.projectRevision),
      directories: rows(record(snapshot.fileTree).nodes ?? [])
        .filter((row) => row.type === 'directory')
        .map((row) => ({ id: row.id, name: row.name })),
      designDocuments: rows(record(snapshot.fileTree).nodes ?? [])
        .filter((row) => row.type === 'file' && row.fileType === 'db' && row.remoteId)
        .map((row) => ({ docId: row.remoteId, name: row.name })),
      resources,
    };
  };
  return {
    [IDS.reloadWorkspace]: async () => {
      await ensureScope();
      if (!reloadWorkspace)
        throw shellError(() => shellText('messages.theHostDoesNotSupportReloadingTheWorkspace'));
      const assertNoPending = () => {
        if (readPending())
          throw shellError(() =>
            shellText('messages.theVersionOperationIsUnfinishedCheckAndFinishItBeforeReloading'),
          );
      };
      assertNoPending();
      await reloadWorkspace(assertNoPending);
      return { reloading: true };
    },
    [IDS.status]: () => client.request(`${git}/status`),
    [IDS.history]: () => client.request(`${git}/commits`, { query: { limit: 30 } }),
    [IDS.commit]: (payload) =>
      client.request(`${git}/commits/${encodeURIComponent(string(record(payload).commitId))}`),
    [IDS.file]: (payload) => {
      const input = record(payload);
      return client.request(`${git}/commits/${encodeURIComponent(string(input.commitId))}/files`, {
        query: { path: string(input.path) },
      });
    },
    [IDS.diff]: async (payload) => {
      const input = record(payload);
      if (Object.keys(input).length !== 2)
        throw shellError(() => shellText('messages.gitComparisonRequiresTwoCompleteCommitIds'));
      return client.request(`${git}/diffs`, {
        query: { oldCommit: commitId(input.oldCommit), newCommit: commitId(input.newCommit) },
      });
    },
    [IDS.snapshotPlan]: () => client.request(`${git}/snapshot-plans`, { method: 'POST' }),
    [IDS.snapshot]: (payload) => execute('snapshot', payload),
    [IDS.syncPlan]: (payload) => {
      const input = payload === undefined ? {} : record(payload);
      if (
        Object.keys(input).some((key) => key !== 'skippedRefs') ||
        (input.skippedRefs !== undefined &&
          (!Array.isArray(input.skippedRefs) ||
            input.skippedRefs.some((value) => typeof value !== 'string' || !value) ||
            new Set(input.skippedRefs).size !== input.skippedRefs.length))
      )
        throw shellError(() => shellText('messages.invalidVersionRequestFormat'));
      return client.request(`${git}/sync-plans`, { method: 'POST', body: input });
    },
    [IDS.sync]: (payload) => execute('sync', payload),
    [IDS.releases]: () => client.request(`${version}/releases`),
    [IDS.releasePlan]: (payload) =>
      client.request(`${version}/release-plans`, { method: 'POST', body: record(payload) }),
    [IDS.release]: (payload) => execute('release', payload),
    [IDS.source]: (payload) => {
      const input = record(payload);
      return client.request(`${version}/export-sources`, {
        query: {
          sourceType: string(input.sourceType),
          ...(input.versionId ? { versionId: string(input.versionId) } : {}),
        },
      });
    },
    [IDS.exportPlan]: (payload) =>
      client.request(`${version}/export-plans`, { method: 'POST', body: record(payload) }),
    [IDS.upload]: (payload) => {
      const file = record(payload).file;
      if (!(file instanceof File) || !file.size || file.size > 64 * 1024 * 1024)
        throw shellError(() => shellText('messages.theProjectZipSizeDoesNotMeetTheRequirements'));
      const form = new FormData();
      form.append('file', file);
      return client.request(`${version}/uploads`, { method: 'POST', body: form });
    },
    [IDS.targetOptions]: targetOptions,
    [IDS.importSessions]: (payload) =>
      client.request(
        `${version}/import-sessions`,
        payload
          ? {
              query: { idempotencyKey: string(record(payload).idempotencyKey) },
            }
          : undefined,
      ),
    [IDS.importSession]: (payload) =>
      client.request(
        `${version}/import-sessions/${encodeURIComponent(string(record(payload).sessionId))}`,
      ),
    [IDS.createImportSession]: (payload) =>
      client.request(`${version}/import-sessions`, { method: 'POST', body: record(payload) }),
    [IDS.abandonImportSession]: async (payload) => {
      await ensureScope();
      const { sessionId, expectedSessionRevision } = record(payload);
      const id = string(sessionId);
      const result = record(
        await client.request(`${version}/import-sessions/${encodeURIComponent(id)}/abandon`, {
          method: 'POST',
          body: { expectedSessionRevision: revision(expectedSessionRevision) },
        }),
      );
      const pending = readPending();
      if (
        pending?.sessionId === id &&
        result.state === 'ABANDONED' &&
        result.abandonmentVerified === true
      ) {
        const operation = record(await recover());
        if (
          operation.operationId === result.abandonedOperationId &&
          (operation.state === 'SUCCEEDED' ||
            (operation.state === 'FAILED' && operation.dbApplied === false))
        ) {
          clearPending();
        }
      }
      return result;
    },
    [IDS.importDesignPlan]: (payload) => {
      const { sessionId, ...body } = record(payload);
      return client.request(
        `${version}/import-sessions/${encodeURIComponent(string(sessionId))}/design-plans`,
        {
          method: 'POST',
          body,
        },
      );
    },
    [IDS.importDesign]: (payload) => execute('import-design', payload),
    [IDS.verifyImportSchema]: (payload) => {
      const { sessionId, ...body } = record(payload);
      return client.request(
        `${version}/import-sessions/${encodeURIComponent(string(sessionId))}/verifications`,
        {
          method: 'POST',
          body,
        },
      );
    },
    [IDS.importPlan]: (payload) => {
      const { sessionId, ...body } = record(payload);
      return client.request(
        `${version}/import-sessions/${encodeURIComponent(string(sessionId))}/import-plans`,
        {
          method: 'POST',
          body,
        },
      );
    },
    [IDS.import]: (payload) => execute('import', payload),
    [IDS.restorePlan]: async (payload) => {
      const input = record(payload);
      if (
        Object.keys(input).length !== 1 ||
        (!Object.hasOwn(input, 'sourceCommitId') && !Object.hasOwn(input, 'versionId'))
      )
        throw shellError(() => shellText('messages.restorePreflightAcceptsOnlyTheSourceCommit'));
      return client.request(`${version}/restore-plans`, {
        method: 'POST',
        body: Object.hasOwn(input, 'versionId')
          ? { versionId: string(input.versionId) }
          : { sourceCommitId: commitId(input.sourceCommitId) },
      });
    },
    [IDS.restore]: (payload) => execute('restore', payload),
    [IDS.pending]: async () => {
      await ensureScope();
      return readPending() ? recover() : null;
    },
    [IDS.recover]: recover,
    [IDS.abandonGitSync]: async (payload) => {
      await ensureScope();
      const input = record(payload),
        pending = readPending();
      const operation = record(await recover());
      if (
        !matchesAutomaticSync(pending, operation) ||
        !['FAILED', 'NEEDS_REVIEW'].includes(String(operation.state)) ||
        input.confirmStopGitSync !== true ||
        operation.operationId !== input.operationId ||
        operation.canAbandonGitSync !== true
      )
        throw shellError(() =>
          shellText('messages.theOriginalOperationIsIncompleteContinueCheckingIt'),
        );
      const result = record(
        await client.request(
          `${version}/operations/${encodeURIComponent(string(operation.operationId))}/abandon`,
          {
            method: 'POST',
            body: {
              expectedState: operation.state,
              expectedPhase: operation.phase,
              confirmStopGitSync: true,
            },
          },
        ),
      );
      if (
        result.operationId !== operation.operationId ||
        result.state !== 'ABANDONED' ||
        result.phase !== operation.phase ||
        !matchesAutomaticSync(pending, result) ||
        record(result.checkpoint).gitSyncAbandoned !== true ||
        readPending()?.command.idempotencyKey !== pending?.command.idempotencyKey
      )
        throw shellError(() => shellText('messages.theOriginalOperationRecordChangedCheckItAgain'));
      // Stop only continuation; retain the original platform and local/remote Git facts.
      clearPending();
      return result;
    },
    [IDS.abandonManualSync]: async (payload) => {
      await ensureScope();
      const input = record(payload),
        pending = readPending(),
        operation = record(await recover());
      if (
        pending?.kind !== 'sync' ||
        input.confirmStopSync !== true ||
        operation.operationId !== input.operationId ||
        operation.canAbandonManualSync !== true
      )
        throw shellError(() => shellText('messages.theOriginalOperationRecordChangedCheckItAgain'));
      const result = record(
        await client.request(
          `${version}/operations/${encodeURIComponent(string(operation.operationId))}/sync-abandonments`,
          {
            method: 'POST',
            body: {
              expectedState: operation.state,
              expectedPhase: operation.phase,
              confirmStopSync: true,
            },
          },
        ),
      );
      if (
        result.operationId !== operation.operationId ||
        result.operationType !== 'GIT_SYNC' ||
        result.state !== 'ABANDONED' ||
        record(result.checkpoint).manualSyncAbandoned !== true ||
        readPending()?.command.idempotencyKey !== pending.command.idempotencyKey
      )
        throw shellError(() => shellText('messages.theOriginalOperationRecordChangedCheckItAgain'));
      clearPending();
      return result;
    },
    [IDS.retry]: async (payload) => {
      await ensureScope();
      const pending = readPending();
      if (!pending)
        throw shellError(() => shellText('messages.theOriginalOperationRecordIsMissing'));
      const operation = record(await recover());
      const id = string(record(payload).operationId);
      if (operation.operationId !== id || operation.canRetry !== true)
        throw shellError(() =>
          shellText('messages.theOriginalOperationCannotBeRetriedCheckItFirst'),
        );
      // IMPORT DB_APPLIED只是补齐收据；未提交时仍需实际宿主的干净冻结。
      const send = async () => {
        const response = await client.request(
          `${version}/operations/${encodeURIComponent(id)}/retries`,
          {
            method: 'POST',
          },
        );
        return pending.kind === 'import-design' ? record(record(response).operation) : response;
      };
      if (pending.kind === 'restore' && operation.dbApplied === true)
        await completeRestoreReplacement(pending, operation);
      if (['import', 'import-design'].includes(pending.kind) && operation.dbApplied !== true) {
        if (!withProjectReplacement)
          throw shellError(() =>
            shellText('messages.theHostCannotFreezeTheWorkspaceForASafeImport'),
          );
        return withProjectReplacement(revision(pending.command.expectedGeneration), send);
      }
      if (pending.kind === 'restore' && operation.dbApplied !== true) {
        if (!withProjectReplacement)
          throw shellError(() =>
            shellText('messages.theHostCannotFreezeTheWorkspaceForASafeRestore'),
          );
        const result = await withProjectReplacement(
          revision(pending.command.expectedGeneration),
          send,
        );
        markRestoreReplacement(pending, result);
        return result;
      }
      return send();
    },
    [IDS.dismiss]: async (payload) => {
      const operation = record(await recover());
      const pending = readPending();
      const acknowledgedFailure =
        payload &&
        record(payload).acknowledgedFailure === true &&
        record(payload).operationId === operation.operationId &&
        operation.state === 'FAILED' &&
        operation.operationType !== 'GIT_SYNC' &&
        operation.canAbandonGitSync !== true &&
        operation.dbApplied === false;
      const abandonedAutomaticSync =
        operation.state === 'ABANDONED' &&
        matchesAutomaticSync(pending, operation) &&
        record(operation.checkpoint).gitSyncAbandoned === true;
      const abandonedManualSync =
        operation.state === 'ABANDONED' &&
        operation.operationType === 'GIT_SYNC' &&
        record(operation.checkpoint).manualSyncAbandoned === true;
      if (
        operation.state !== 'SUCCEEDED' &&
        !acknowledgedFailure &&
        !abandonedAutomaticSync &&
        !abandonedManualSync
      )
        throw shellError(() =>
          shellText('messages.theOriginalOperationIsIncompleteContinueCheckingIt'),
        );
      if (pending?.kind === 'restore' && operation.dbApplied === true && !abandonedAutomaticSync)
        await completeRestoreReplacement(pending, operation);
      clearPending();
      return { dismissed: true };
    },
    [IDS.endLocalTracking]: async (payload) => endTracking(payload),
    [IDS.download]: async (payload) => {
      const input = record(payload);
      const id = encodeURIComponent(string(input.id));
      if (!['release', 'export', 'snapshot'].includes(string(input.kind)))
        throw shellError(() => shellText('messages.invalidDownloadSource'));
      const kind = input.kind === 'release' ? 'releases' : 'exports';
      const blob = await client.readProjectArchive(
        input.kind === 'snapshot'
          ? `${git}/snapshot-plans/${id}/archive`
          : `${version}/${kind}/${id}/archive`,
      );
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement('a');
      anchor.href = url;
      anchor.download =
        input.kind === 'snapshot'
          ? 'project-development-preview.zip'
          : input.kind === 'release'
            ? 'project-release.zip'
            : 'project-package.zip';
      anchor.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      return { downloaded: true };
    },
  };
}
