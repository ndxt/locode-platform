import { PROJECT_VERSION_COMMANDS as IDS } from '@shenbi/editor-plugin-app-settings';
import { LocodeApiClient } from './client';

type RecordValue = Record<string, unknown>;
type Pending = { kind: 'snapshot' | 'release' | 'import'; command: RecordValue };
type Context = {
  client: LocodeApiClient;
  applicationId: string;
  /** 实际宿主冻结干净工作区并在结束时重载；不能以读到新generation代替它。 */
  withProjectReplacement?:
    | ((generation: string, action: () => Promise<unknown>) => Promise<unknown>)
    | undefined;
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

export function createProjectVersionCommandBindings({
  client,
  applicationId,
  withProjectReplacement,
}: Context): Record<string, (payload?: unknown) => Promise<unknown>> {
  const encodedId = encodeURIComponent(applicationId);
  const git = `/app/git/${encodedId}`,
    version = `/app/version/${encodedId}`;
  const pendingKey = `locode:project-version:${applicationId}`;
  const readPending = (): Pending | undefined => {
    const text = localStorage.getItem(pendingKey);
    if (!text) return undefined;
    const data = record(JSON.parse(text));
    if (!['snapshot', 'release', 'import'].includes(string(data.kind)))
      throw new Error('本地操作记录需核对');
    return { kind: data.kind as Pending['kind'], command: record(data.command) };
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
      command.expectedHead = plan.expectedHead ?? null;
      if (plan.configRevision !== undefined) command.configRevision = revision(plan.configRevision);
      if (kind === 'snapshot' && input.note !== undefined) command.note = input.note;
    }
    if (kind === 'import' && !withProjectReplacement)
      throw new Error('当前宿主尚未提供安全导入的工作区冻结能力');
    // 在请求之前持久化原幂等键和原命令，超时不会产生一个新操作。
    const send = () => {
      localStorage.setItem(pendingKey, JSON.stringify({ kind, command } satisfies Pending));
      return client.request(
        kind === 'snapshot'
          ? `${git}/snapshots`
          : kind === 'release'
            ? `${version}/releases`
            : `${version}/imports`,
        {
          method: 'POST',
          body: command,
        },
      );
    };
    return kind === 'import'
      ? withProjectReplacement!(revision(command.expectedGeneration), send)
      : send();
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
      ['rule', rules, 'ruleCode', 'ruleName'],
      ['formula', formulas, 'formulaCode', 'formulaName'],
    ] as const)
      for (const row of rows(value))
        resources.push({ kind, id: row[id], name: row[name] ?? row[id] });
    const tables = await Promise.all(
      resources
        .filter((row) => row.kind === 'service')
        .map(async (service) => {
          const value = await client.request(
            `/res/meta/tables/${encodeURIComponent(string(service.id))}`,
            { query: { pageSize: -1 } },
          );
          return rows(value).map((row) => ({
            kind: 'table',
            id: row.tableId,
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
      if (pending.kind === 'import' && operation.dbApplied !== true) {
        if (!withProjectReplacement) throw new Error('当前宿主尚未提供安全导入的工作区冻结能力');
        return withProjectReplacement(revision(pending.command.expectedGeneration), send);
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
