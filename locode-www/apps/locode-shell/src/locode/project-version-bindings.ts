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
    throw new Error('版本请求格式错误');
  return value as RecordValue;
}
function string(value: unknown): string {
  if (typeof value !== 'string' || !value) throw new Error('版本请求缺少标识');
  return value;
}
function rows(value: unknown): RecordValue[] {
  if (Array.isArray(value)) return value.map(record);
  const data = record(value);
  return rows(data.objList ?? data.rows ?? data.data ?? []);
}
function revision(value: unknown): string {
  const text = string(value);
  if (!/^(0|[1-9]\d*)$/.test(text)) throw new Error('项目修订格式错误');
  return text;
}
function commitId(value: unknown): string {
  const text = string(value);
  if (!/^[0-9a-f]{40}$/.test(text)) throw new Error('Git 提交必须是完整的 40 位标识');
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
      throw new Error('本地操作记录需核对');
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
      throw new Error('恢复回执的代数无效，请保留原操作并核对');
    return generation;
  };
  const markRestoreReplacement = (pending: Pending, value: unknown) => {
    const operation = record(value);
    if (operation.dbApplied !== true) return;
    const generation = checkedRestoreGeneration(pending, operation);
    const current = readPending();
    if (!current || current.command.idempotencyKey !== pending.command.idempotencyKey)
      throw new Error('原操作记录发生变化，请核对');
    localStorage.setItem(
      pendingKey,
      JSON.stringify({ ...current, workspaceReplacedGeneration: generation } satisfies Pending),
    );
  };
  const completeRestoreReplacement = async (pending: Pending, operation: RecordValue) => {
    const generation = checkedRestoreGeneration(pending, operation);
    if (pending.workspaceReplacedGeneration !== undefined) {
      if (pending.workspaceReplacedGeneration !== generation)
        throw new Error('恢复回执与本地替换记录不一致，请保留原操作并核对');
      return;
    }
    if (!withProjectReplacement) throw new Error('当前宿主尚未提供安全恢复的工作区冻结能力');
    try {
      // The original committed receipt is the action; this sends no second restore.
      const result = await withProjectReplacement(
        revision(pending.command.expectedGeneration),
        async () => operation,
      );
      markRestoreReplacement(pending, result);
    } catch (failure) {
      throw new Error(
        `${operation.state === 'SUCCEEDED' ? '恢复已完成，工作区尚未完成替换。' : '恢复已落库，Git 尚待补齐。'}请保留原操作，工作区冻结时重载项目后核对，不要再次恢复。${failure instanceof Error ? ` ${failure.message}` : ''}`,
      );
    }
  };
  const execute = async (kind: Pending['kind'], payload: unknown) => {
    if (readPending()) throw new Error('请先核对并结束原操作');
    const input = record(payload),
      plan = record(input.plan);
    if (plan.canExecute !== true) throw new Error('计划尚未通过预检');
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
          throw new Error('恢复计划缺少原 Git HEAD');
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
      throw new Error(
        `当前宿主尚未提供安全${kind === 'restore' ? '恢复' : '导入'}的工作区冻结能力`,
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
          resources.push({ kind, key: { [id]: string(row[id]) }, name: row[name] ?? row[id] });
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
      if (!reloadWorkspace) throw new Error('当前宿主不支持重新加载工作区');
      const assertNoPending = () => {
        if (readPending()) throw new Error('版本操作尚未结束，请先核对原操作并完成处理后重新加载');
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
      if (Object.keys(input).length !== 2) throw new Error('Git 比较只接受两个完整提交');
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
        throw new Error('项目ZIP包大小不符合要求');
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
      if (Object.keys(input).length !== 1) throw new Error('恢复预检只接受来源提交');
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
      if (!pending) throw new Error('没有原操作记录');
      const operation = record(await recover());
      const id = string(record(payload).operationId);
      if (operation.operationId !== id || operation.canRetry !== true)
        throw new Error('原操作不可重试，请先核对');
      // IMPORT DB_APPLIED只是补齐收据；未提交时仍需实际宿主的干净冻结。
      const send = () =>
        client.request(`${version}/operations/${encodeURIComponent(id)}/retries`, {
          method: 'POST',
        });
      if (pending.kind === 'restore' && operation.dbApplied === true)
        await completeRestoreReplacement(pending, operation);
      if (pending.kind === 'import' && operation.dbApplied !== true) {
        if (!withProjectReplacement) throw new Error('当前宿主尚未提供安全导入的工作区冻结能力');
        return withProjectReplacement(revision(pending.command.expectedGeneration), send);
      }
      if (pending.kind === 'restore' && operation.dbApplied !== true) {
        if (!withProjectReplacement) throw new Error('当前宿主尚未提供安全恢复的工作区冻结能力');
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
        throw new Error('原操作尚未完成，请继续核对');
      const pending = readPending();
      if (pending?.kind === 'restore' && operation.dbApplied === true)
        await completeRestoreReplacement(pending, operation);
      localStorage.removeItem(pendingKey);
      return { dismissed: true };
    },
    [IDS.download]: async (payload) => {
      const input = record(payload);
      const id = encodeURIComponent(string(input.id));
      if (!['release', 'export'].includes(string(input.kind))) throw new Error('下载来源错误');
      const kind = input.kind === 'release' ? 'releases' : 'exports';
      const blob = await client.readProjectArchive(`${version}/${kind}/${id}/archive`);
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement('a');
      anchor.href = url;
      anchor.download = input.kind === 'release' ? 'project-release.zip' : 'project-package.zip';
      anchor.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      return { downloaded: true };
    },
  };
}
