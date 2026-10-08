import { shellText, shellError } from './i18n';
import { PROJECT_VERSION_COMMANDS as IDS } from '@shenbi/editor-plugin-app-settings';
import { LocodeApiClient } from './client';
import { isUnchangedProjectVersionReceipt } from './project-version-receipt';

type RecordValue = Record<string, unknown>;
type Pending = {
  kind: 'snapshot' | 'release' | 'import' | 'restore';
  command: RecordValue;
  /** Written only after the real host replaced the original receipt's cache or verified its no-op counters. */
  workspaceReplacedGeneration?: string;
};
type Context = {
  client: LocodeApiClient;
  applicationId: string;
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
  withProjectReplacement,
  reloadWorkspace,
}: Context): Record<string, (payload?: unknown) => Promise<unknown>> {
  const encodedId = encodeURIComponent(applicationId);
  const git = `/app/git/${encodedId}`,
    version = `/app/version/${encodedId}`;
  const pendingKey = `locode:project-version:${applicationId}`;
  const readPending = (): Pending | undefined => {
    const text = localStorage.getItem(pendingKey);
    if (!text) return undefined;
    const data = record(JSON.parse(text));
    if (!['snapshot', 'release', 'import', 'restore'].includes(string(data.kind)))
      throw shellError(() => shellText('messages.checkTheLocalOperationRecord'));
    return {
      kind: data.kind as Pending['kind'],
      command: record(data.command),
      ...(data.workspaceReplacedGeneration !== undefined
        ? { workspaceReplacedGeneration: revision(data.workspaceReplacedGeneration) }
        : {}),
    };
  };
  const recover = async () => {
    const pending = readPending();
    if (!pending) return null;
    const result = await client.request(`${version}/operations`, {
      query: { idempotencyKey: string(pending.command.idempotencyKey) },
    });
    return (
      result ?? {
        state: 'UNKNOWN',
        idempotencyKey: pending.command.idempotencyKey,
        phase: 'UNKNOWN',
        canRetry: false,
      }
    );
  };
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
    localStorage.setItem(
      pendingKey,
      JSON.stringify({ ...current, workspaceReplacedGeneration: generation } satisfies Pending),
    );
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
    if (readPending())
      throw shellError(() => shellText('messages.checkAndFinishTheOriginalOperationFirst'));
    const input = record(payload),
      plan = record(input.plan);
    if (plan.canExecute !== true)
      throw shellError(() => shellText('messages.thePlanHasNotPassedPreflightChecks'));
    const command: RecordValue = {
      planId: string(plan.planId),
      fingerprint: string(plan.fingerprint),
      expectedRevision: revision(plan.expectedRevision),
      expectedGeneration: revision(plan.expectedGeneration),
      idempotencyKey: crypto.randomUUID(),
    };
    if (kind !== 'import') {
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
    if ((kind === 'import' || kind === 'restore') && !withProjectReplacement)
      throw shellError(() =>
        shellText('messages.theHostCannotFreezeTheWorkspaceForASafeParameter', {
          value1: kind === 'restore' ? shellText('messages.restore') : shellText('messages.import'),
        }),
      );
    // 在请求之前持久化原幂等键和原命令，超时不会产生一个新操作。
    const send = () => {
      localStorage.setItem(pendingKey, JSON.stringify({ kind, command } satisfies Pending));
      return client.request(
        kind === 'snapshot'
          ? `${git}/snapshots`
          : kind === 'release'
            ? `${version}/releases`
            : kind === 'restore'
              ? `${version}/restores`
              : `${version}/imports`,
        {
          method: 'POST',
          body: command,
        },
      );
    };
    if (kind === 'import' || kind === 'restore') {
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
        .filter((row) => row.kind === 'service')
        .map(async (service) => {
          const value = await client.request(
            `/res/meta/tables/${encodeURIComponent(string(record(service.key).serviceId))}`,
            { query: { pageSize: -1 } },
          );
          return rows(value).map((row) => ({
            kind: 'table',
            key: { tableId: string(row.tableId) },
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
      resources,
    };
  };
  return {
    [IDS.reloadWorkspace]: async () => {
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
    [IDS.importPlan]: (payload) =>
      client.request(`${version}/import-plans`, { method: 'POST', body: record(payload) }),
    [IDS.import]: (payload) => execute('import', payload),
    [IDS.restorePlan]: async (payload) => {
      const input = record(payload);
      if (Object.keys(input).length !== 1)
        throw shellError(() => shellText('messages.restorePreflightAcceptsOnlyTheSourceCommit'));
      return client.request(`${version}/restore-plans`, {
        method: 'POST',
        body: { sourceCommitId: commitId(input.sourceCommitId) },
      });
    },
    [IDS.restore]: (payload) => execute('restore', payload),
    [IDS.pending]: () => (readPending() ? recover() : Promise.resolve(null)),
    [IDS.recover]: recover,
    [IDS.retry]: async (payload) => {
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
      const send = () =>
        client.request(`${version}/operations/${encodeURIComponent(id)}/retries`, {
          method: 'POST',
        });
      if (pending.kind === 'restore' && operation.dbApplied === true)
        await completeRestoreReplacement(pending, operation);
      if (pending.kind === 'import' && operation.dbApplied !== true) {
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
      const acknowledgedFailure =
        payload &&
        record(payload).acknowledgedFailure === true &&
        record(payload).operationId === operation.operationId &&
        operation.state === 'FAILED' &&
        operation.dbApplied === false;
      if (operation.state !== 'SUCCEEDED' && !acknowledgedFailure)
        throw shellError(() =>
          shellText('messages.theOriginalOperationIsIncompleteContinueCheckingIt'),
        );
      const pending = readPending();
      if (pending?.kind === 'restore' && operation.dbApplied === true)
        await completeRestoreReplacement(pending, operation);
      localStorage.removeItem(pendingKey);
      return { dismissed: true };
    },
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
