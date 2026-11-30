import { shellText, shellError, shellFrontendLocaleResources } from './i18n';
import { getEditorCoreDisplayMessage } from '@shenbi/editor-core';
import {
  APPLICATION_TEMPLATE_COMMANDS as TEMPLATES,
  SUBMISSION_COMMANDS,
  PROJECT_VERSION_COMMANDS as IDS,
  releaseRejection,
} from '@shenbi/editor-plugin-app-settings';
import { LocodeApiClient, LocodeApiError } from './client';
import {
  isProjectVersionTrackingScope,
  isUnchangedProjectVersionReceipt,
  projectVersionTrackingKey,
  type ProjectVersionTrackingScope,
} from './project-version-receipt';

type RecordValue = Record<string, unknown>;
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
    | ((
        generation: string,
        action: () => Promise<unknown>,
        options?: { signal?: AbortSignal | undefined },
      ) => Promise<unknown>)
    | undefined;
  /** Reopen a clean editor after rechecking the original operation tracker. */
  reloadWorkspace?: ((beforeReload: () => void | Promise<void>) => Promise<void>) | undefined;
  /** Refresh existing publication indicators without reloading or changing workspace contents. */
  onPublicationChanged?: (() => Promise<void>) | undefined;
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
  onPublicationChanged,
}: Context): Record<string, (payload?: unknown) => Promise<unknown>> {
  const encodedId = encodeURIComponent(applicationId);
  const git = `/app/git/${encodedId}`,
    version = `/app/version/${encodedId}`;
  const submissions = `/specialty/submissions/application/${encodedId}`;
  let trackingScope: ProjectVersionTrackingScope | undefined;
  let scopeRequest: Promise<void> | undefined;
  let pendingWait: AbortController | undefined;
  const ensureScope = () => {
    scopeRequest ??= getTrackingScope()
      .then((scope) => {
        if (!isProjectVersionTrackingScope(scope, applicationId))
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
    let data: RecordValue;
    try {
      data = record(JSON.parse(text));
      if (
        !['snapshot', 'release', 'import', 'import-design', 'restore', 'sync'].includes(
          string(data.kind),
        ) ||
        !record(data.command).idempotencyKey
      )
        throw new Error('Invalid local operation');
    } catch {
      throw Object.assign(
        shellError(() => shellText('messages.corruptVersionTracking')),
        { code: 'LOCAL_TRACKING_CORRUPT', raw: text },
      );
    }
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
  const queryOriginal = async (pending: Pending & { raw: string }) => {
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
    if (result == null) {
      try {
        if (
          !string(pending.command.planId) ||
          !/^[0-9a-f]{64}$/.test(string(pending.command.fingerprint))
        )
          throw new Error('Invalid frozen command');
        revision(pending.command.expectedRevision);
        revision(pending.command.expectedGeneration);
      } catch {
        return { state: 'LOCAL_CORRUPT', raw: pending.raw, canIsolateTracking: true };
      }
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
    try {
      const pending = readPending();
      if (pending) return queryOriginal(pending);
      const isolated = localStorage.getItem(
        `locode:project-version-quarantine:${projectVersionTrackingKey(trackingScope!)}`,
      );
      return isolated
        ? { state: 'LOCAL_QUARANTINED', evidence: record(JSON.parse(isolated)) }
        : null;
    } catch (error) {
      if (record(error).code !== 'LOCAL_TRACKING_CORRUPT') throw error;
      return { state: 'LOCAL_CORRUPT', raw: record(error).raw, canIsolateTracking: true };
    }
  };
  const serverOperations = async () => {
    await ensureScope();
    const result = await client.request(`${version}/operations`, { query: { pending: true } });
    if (!Array.isArray(result))
      throw shellError(() => shellText('messages.invalidVersionRequestFormat'));
    return result.map(record);
  };
  const resumeTracking = async (payload: unknown) => {
    await ensureScope();
    const operation = record(
      await client.request(
        `${version}/operations/${encodeURIComponent(string(record(payload).operationId))}`,
      ),
    );
    const tracking = record(operation.tracking),
      command = record(tracking.command);
    const kind = string(tracking.kind) as Pending['kind'];
    if (
      !['snapshot', 'release', 'import', 'import-design', 'restore', 'sync'].includes(kind) ||
      operation.operationType !==
        (kind === 'sync'
          ? 'GIT_SYNC'
          : kind.startsWith('import')
            ? 'IMPORT'
            : kind.toUpperCase()) ||
      !command.idempotencyKey ||
      !command.planId ||
      !command.fingerprint
    )
      throw shellError(() => shellText('messages.invalidVersionRequestFormat'));
    revision(command.expectedRevision);
    revision(command.expectedGeneration);
    const prior = readPending();
    if (prior && prior.command.idempotencyKey !== command.idempotencyKey)
      throw shellError(() => shellText('messages.checkAndFinishTheOriginalOperationFirst'));
    persistPending({
      kind,
      command,
      ...(tracking.sessionId ? { sessionId: string(tracking.sessionId) } : {}),
    });
    return operation;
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
    if (pendingWait)
      throw shellError(() => shellText('messages.checkAndFinishTheOriginalOperationFirst'));
    if (readPending())
      throw shellError(() => shellText('messages.checkAndFinishTheOriginalOperationFirst'));
    if (
      localStorage.getItem(
        `locode:project-version-quarantine:${projectVersionTrackingKey(trackingScope!)}`,
      )
    )
      throw shellError(() => shellText('messages.corruptVersionTracking'));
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
      if (kind === 'release') command.versionLabel = string(input.versionLabel);
      if ((kind === 'snapshot' || kind === 'release') && input.note !== undefined)
        command.note = input.note;
    }
    if ((isImport || kind === 'restore') && !withProjectReplacement)
      throw shellError(() =>
        shellText('messages.theHostCannotFreezeTheWorkspaceForASafeParameter', {
          value1: kind === 'restore' ? shellText('messages.restore') : shellText('messages.import'),
        }),
      );
    // 在请求之前持久化原幂等键和原命令，超时不会产生一个新操作。
    const wait = isImport || kind === 'restore' ? new AbortController() : undefined;
    const send = async () => {
      if (wait?.signal.aborted)
        throw new DOMException('Workspace operation cancelled before acceptance', 'AbortError');
      if (pendingWait === wait) pendingWait = undefined;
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
      pendingWait = wait;
      try {
        const result = await withProjectReplacement!(revision(command.expectedGeneration), send, {
          signal: wait!.signal,
        });
        if (kind === 'restore') markRestoreReplacement({ kind, command }, result);
        return result;
      } catch (error) {
        if (getEditorCoreDisplayMessage(error))
          throw Object.assign(
            shellError(() => getEditorCoreDisplayMessage(error)!, { cause: error }),
            { code: record(error).code },
          );
        throw error;
      } finally {
        if (pendingWait === wait) pendingWait = undefined;
      }
    }
    try {
      return await send();
    } catch (error) {
      if (kind === 'release' && error instanceof LocodeApiError && releaseRejection(error)) {
        const pending = readPending();
        if (pending && pending.command.idempotencyKey === command.idempotencyKey)
          localStorage.removeItem(pending.storageKey);
      }
      throw error;
    }
  };
  const targetOptions = async (payload?: unknown) => {
    const input = record(payload);
    if (input.stage !== 'design' && input.stage !== 'content')
      throw shellError(() => shellText('messages.invalidVersionRequestFormat'));
    const kinds = new Set(
      input.stage === 'design'
        ? ['service']
        : ['service', ...(Array.isArray(input.kinds) ? input.kinds : []).map(string)],
    );
    const catalogs = [
      ['module', `/app/module/list/${encodedId}`, 'moduleId', 'moduleName'],
      ['service', `/app/info/resources/services/${encodedId}`, 'serviceId', 'serviceName'],
      ['catalog', `/app/info/resources/dictionaries/${encodedId}`, 'catalogCode', 'catalogName'],
      ['rule', `/app/info/resources/checkRules/${encodedId}`, 'ruleId', 'ruleName'],
      ['formula', `/app/info/resources/roleFormulas/${encodedId}`, 'formulaCode', 'formulaName'],
      ['role', `/sys/power/application/${encodedId}/roles`, 'roleCode', 'roleName'],
    ] as const;
    const [snapshotValue, candidates] = await Promise.all([
      client.request(`/app/workspace/${encodedId}/snapshot`),
      Promise.all(
        catalogs
          .filter(([kind]) => kinds.has(kind))
          .map(async ([kind, path, id, name]) => ({
            kind,
            id,
            name,
            value: await client.request(path, { query: { pageSize: -1 } }),
          })),
      ),
    ]);
    const snapshot = record(snapshotValue);
    const resources: RecordValue[] = [];
    for (const { kind, value, id, name } of candidates)
      for (const row of rows(value)) {
        // The application role endpoint enforces tenant scope but also serves built-in
        // roles for authorization management. Import mapping only offers D/current S.
        if (
          kind === 'role' &&
          row.roleType !== 'D' &&
          !(row.roleType === 'S' && row.applicationId === applicationId)
        )
          continue;
        if (string(row[id]))
          resources.push({
            kind,
            key: { [id]: string(row[id]) },
            name: row[name] ?? row[id],
            ...(kind === 'service' ? { serviceType: string(row.serviceType) } : {}),
          });
      }
    return {
      generation: revision(snapshot.generation),
      projectRevision: revision(snapshot.projectRevision),
      directories: rows(record(snapshot.fileTree).nodes ?? [])
        .filter((row) => row.type === 'directory')
        .map((row) => ({ id: row.id, name: row.name })),
      resources,
    };
  };
  return {
    [SUBMISSION_COMMANDS.status]: (payload) =>
      client.request(submissions, { query: record(payload) }),
    [SUBMISSION_COMMANDS.detail]: (payload) =>
      client.request(`${submissions}/${encodeURIComponent(string(record(payload).submissionId))}`),
    [SUBMISSION_COMMANDS.linked]: () => client.request(`${submissions}/linked`),
    [SUBMISSION_COMMANDS.submit]: (payload) =>
      client.request(submissions, { method: 'POST', body: record(payload) }),
    [TEMPLATES.list]: () => client.request('/app/template'),
    [TEMPLATES.status]: () => client.request(`/app/template/application/${encodedId}`),
    [TEMPLATES.apply]: (payload) =>
      client.request(`/app/template/application/${encodedId}`, {
        method: 'POST',
        body: record(payload),
      }),
    [TEMPLATES.importSource]: (payload) =>
      client.request(
        `/app/template/${encodeURIComponent(string(record(payload).templateId))}/imports/${encodedId}`,
        { method: 'POST' },
      ),
    [IDS.cancelPendingWait]: async () => {
      if (!pendingWait) return { cancelled: false };
      pendingWait.abort();
      return { cancelled: true, requestAccepted: false };
    },
    [IDS.publishAttempts]: async (payload) => {
      const id = string(record(payload).tableId);
      await client.request(`/res/table/${encodeURIComponent(id)}`, {
        captureDatabaseGeneration: 'table-owner',
      });
      return client.request(`/res/table/publish/attempts/${encodeURIComponent(id)}`);
    },
    [IDS.reconcilePublishAttempt]: (payload) => {
      const { tableId, attemptId, receiptFingerprint } = record(payload);
      return client.request(
        `/res/table/publish/${encodeURIComponent(string(tableId))}/attempts/${encodeURIComponent(string(attemptId))}/reconciliation`,
        { method: 'POST', body: { receiptFingerprint: string(receiptFingerprint) } },
      );
    },
    [IDS.serverOperations]: serverOperations,
    [IDS.resumeTracking]: resumeTracking,
    [IDS.resolveTracking]: async () => {
      await ensureScope();
      const pending = readPending();
      if (!pending)
        throw shellError(() => shellText('messages.theOriginalOperationRecordChangedCheckItAgain'));
      const checked = record(await queryOriginal(pending));
      if (checked.state !== 'UNKNOWN') return checked;
      const proof = record(
        await client.request(`${version}/operations/resolutions`, {
          method: 'POST',
          body: {
            kind: pending.kind,
            command: pending.command,
            ...(pending.sessionId ? { sessionId: pending.sessionId } : {}),
          },
        }),
      );
      const operation = record(proof.operation),
        tracking = record(operation.tracking);
      if (
        tracking.kind !== pending.kind ||
        tracking.sessionId !== pending.sessionId ||
        Object.keys(record(tracking.command)).length !== Object.keys(pending.command).length ||
        !Object.entries(pending.command).every(
          ([key, value]) => record(tracking.command)[key] === value,
        ) ||
        localStorage.getItem(pending.storageKey) !== pending.raw
      )
        throw shellError(() => shellText('messages.theOriginalOperationRecordChangedCheckItAgain'));
      if (proof.resolution === 'NOT_ACCEPTED' && operation.state === 'ABANDONED') {
        clearPending();
        return { ...operation, trackingEnded: true, resolution: proof.resolution };
      }
      if (proof.resolution !== 'EXISTING')
        throw shellError(() => shellText('messages.invalidVersionRequestFormat'));
      return operation;
    },
    [IDS.reconcileOperation]: async (payload) => {
      await ensureScope();
      const { operationId, expectedState, expectedPhase } = record(payload);
      return client.request(
        `${version}/operations/${encodeURIComponent(string(operationId))}/reconciliations`,
        {
          method: 'POST',
          body: { expectedState: string(expectedState), expectedPhase: string(expectedPhase) },
        },
      );
    },
    [IDS.isolateCorruptTracking]: async (payload) => {
      await ensureScope();
      const input = record(payload),
        key = projectVersionTrackingKey(trackingScope!);
      const raw = localStorage.getItem(key);
      if (input.confirmIsolate !== true || !raw || input.raw !== raw)
        throw shellError(() => shellText('messages.theOriginalOperationRecordChangedCheckItAgain'));
      const checked = record(await recover());
      if (checked.state !== 'LOCAL_CORRUPT')
        throw shellError(() => shellText('messages.theOriginalOperationRecordChangedCheckItAgain'));
      const evidenceDigest = Array.from(
        new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(raw))),
        (value) => value.toString(16).padStart(2, '0'),
      ).join('');
      const evidence = { raw, evidenceDigest, scope: trackingScope, isolatedAt: Date.now() };
      localStorage.setItem(
        `locode:project-version-detached:${crypto.randomUUID()}`,
        JSON.stringify(evidence),
      );
      if (localStorage.getItem(key) !== raw)
        throw shellError(() => shellText('messages.theOriginalOperationRecordChangedCheckItAgain'));
      localStorage.setItem(`locode:project-version-quarantine:${key}`, JSON.stringify(evidence));
      localStorage.removeItem(key);
      return recover();
    },
    [IDS.resetTracking]: async (payload) => {
      await ensureScope();
      if (!reloadWorkspace)
        throw shellError(() => shellText('messages.theHostDoesNotSupportReloadingTheWorkspace'));
      const key = `locode:project-version-quarantine:${projectVersionTrackingKey(trackingScope!)}`;
      let raw = localStorage.getItem(key);
      if (!raw) throw shellError(() => shellText('messages.theOriginalOperationRecordIsMissing'));
      const evidence = record(JSON.parse(raw)),
        input = record(payload);
      if (!string(input.reason).trim())
        throw shellError(() => shellText('messages.invalidVersionRequestFormat'));
      let proof: RecordValue | undefined;
      await reloadWorkspace(async () => {
        let command: RecordValue;
        if (evidence.resetCommand) {
          command = record(evidence.resetCommand);
          if (command.reason !== input.reason)
            throw shellError(() =>
              shellText('messages.theOriginalOperationRecordChangedCheckItAgain'),
            );
        } else {
          const snapshot = record(await client.request(`/app/workspace/${encodedId}/snapshot`));
          command = {
            expectedRevision: revision(snapshot.projectRevision),
            expectedGeneration: revision(snapshot.generation),
            idempotencyKey: crypto.randomUUID(),
            evidenceDigest: evidence.evidenceDigest,
            reason: input.reason,
          };
          if (localStorage.getItem(key) !== raw)
            throw shellError(() =>
              shellText('messages.theOriginalOperationRecordChangedCheckItAgain'),
            );
          raw = JSON.stringify({ ...evidence, resetCommand: command });
          localStorage.setItem(key, raw);
        }
        proof = record(
          await client.request(`${version}/operations/tracking-resets`, {
            method: 'POST',
            body: command,
          }),
        );
        if (
          proof.resolution !== 'TRACKING_RESET' ||
          proof.evidenceDigest !== evidence.evidenceDigest ||
          !proof.operationId ||
          BigInt(revision(proof.projectRevision)) < BigInt(revision(command.expectedRevision)) ||
          BigInt(revision(proof.generation)) <= BigInt(revision(command.expectedGeneration)) ||
          localStorage.getItem(key) !== raw
        )
          throw shellError(() =>
            shellText('messages.theOriginalOperationRecordChangedCheckItAgain'),
          );
        localStorage.removeItem(key);
      });
      return proof;
    },
    [IDS.finishAndReload]: async () => {
      await ensureScope();
      if (!reloadWorkspace)
        throw shellError(() => shellText('messages.theHostDoesNotSupportReloadingTheWorkspace'));
      const pending = readPending();
      if (!pending)
        throw shellError(() => shellText('messages.theOriginalOperationRecordIsMissing'));
      await reloadWorkspace(async () => {
        const operation = record(await queryOriginal(pending));
        if (
          !['SUCCEEDED', 'ABANDONED'].includes(string(operation.state)) ||
          localStorage.getItem(pending.storageKey) !== pending.raw
        )
          throw shellError(() =>
            shellText('messages.theOriginalOperationIsIncompleteContinueCheckingIt'),
          );
        clearPending();
      });
      return { reloading: true };
    },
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
    [IDS.releasePlan]: () => client.request(`${version}/release-plans`, { method: 'POST' }),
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
    [IDS.saveImportDecisions]: (payload) => {
      const { sessionId, ...body } = record(payload);
      return client.request(
        `${version}/import-sessions/${encodeURIComponent(string(sessionId))}/decisions`,
        { method: 'POST', body },
      );
    },
    [IDS.retryImportPublication]: async (payload) => {
      const { sessionId, expectedSessionRevision } = record(payload);
      const path = `${version}/import-sessions/${encodeURIComponent(string(sessionId))}/publication-retries`;
      const body = { expectedSessionRevision: revision(expectedSessionRevision) };
      try {
        return await client.request(path, { method: 'POST', body });
      } finally {
        try {
          await onPublicationChanged?.();
        } catch {
          // The status view owns refresh errors. Keep the original publication receipt/error;
          // a failed status read must never turn a committed publication into a retry request.
        }
      }
    },
    [IDS.takeOverImportSession]: (payload) => {
      const { sessionId, expectedSessionRevision, reason } = record(payload);
      return client.request(
        `${version}/import-sessions/${encodeURIComponent(string(sessionId))}/takeovers`,
        {
          method: 'POST',
          body: {
            expectedSessionRevision: revision(expectedSessionRevision),
            reason: string(reason),
          },
        },
      );
    },
    [IDS.restoreImportSource]: (payload) => {
      const { sessionId, file } = record(payload);
      if (!(file instanceof File) || !file.size || file.size > 64 * 1024 * 1024)
        throw shellError(() => shellText('messages.theProjectZipSizeDoesNotMeetTheRequirements'));
      const body = new FormData();
      body.append('file', file);
      return client.request(
        `${version}/import-sessions/${encodeURIComponent(string(sessionId))}/source-restorations`,
        { method: 'POST', body },
      );
    },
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
    [IDS.pending]: recover,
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
      // Committed RESTORE retries only finish Git. A fresh browser must not be
      // forced back through the original generation; finishAndReload verifies
      // the terminal receipt and discards a clean old editor explicitly.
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
      let path: string;
      switch (input.kind) {
        case 'commit':
          path = `${git}/commits/${commitId(input.id)}/archive`;
          break;
        case 'snapshot':
          path = `${git}/snapshot-plans/${id}/archive`;
          break;
        case 'release-preview':
          path = `${version}/release-plans/${id}/archive`;
          break;
        case 'release':
          path = `${version}/releases/${id}/archive`;
          break;
        case 'export':
          path = `${version}/exports/${id}/archive`;
          break;
        default:
          throw shellError(() => shellText('messages.invalidDownloadSource'));
      }
      await client.downloadProjectArchive(
        path,
        input.kind === 'snapshot' ? 'project-development-preview.zip' : undefined,
      );
      return { downloaded: true };
    },
  };
}
