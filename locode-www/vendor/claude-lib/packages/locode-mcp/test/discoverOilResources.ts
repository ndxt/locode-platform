import { acceptanceAccount, acceptanceBaseUrl } from './acceptanceEnvironment.js';
import { mkdir, writeFile } from 'node:fs/promises';
import { LocodeArtifactService } from '../src/artifactService.js';

const acceptanceOrigin = acceptanceBaseUrl();
const root = new URL('../../../../../../', import.meta.url);
const [, username, password] = acceptanceAccount('admin');
if (username !== 'codefan') throw new Error('Recheck the reviewed TestOnt01 administrator');
const response = await fetch(`${acceptanceOrigin}/apis/sys/auth/testLogin`, {
  method: 'POST',
  headers: { 'Content-Type': 'application/json', Origin: acceptanceOrigin },
  body: JSON.stringify({
    username,
    password,
    topUnit: 'Toftxj8v',
    loginSource: 'ontology-resource-discovery',
  }),
  signal: AbortSignal.timeout(20000),
});
const login = await response.json();
const token = response.headers.get('x-auth-token');
if (!response.ok || login.code !== 0 || !token) throw new Error(`登录失败 HTTP ${response.status}`);
const service = new LocodeArtifactService({
  applicationId: 'TestOnt01',
  baseUrl: `${acceptanceOrigin}`,
  apiPrefix: '/apis',
  authToken: token,
  fetchImpl: (url, init) => {
    if ((init?.method ?? 'GET') !== 'GET') throw new Error('资源发现只允许 GET');
    return fetch(url, { ...init, signal: AbortSignal.timeout(20000) });
  },
});
const report: Record<string, unknown> = {
  applicationId: 'TestOnt01',
  readOnly: true,
  time: new Date().toISOString(),
};
for (const [key, action] of [
  [
    'workflowRoleTypes',
    async () => {
      const result = await fetch(
        `${acceptanceOrigin}/apis/flow/define/roleTypes?applicationId=TestOnt01`,
        {
          headers: { 'x-auth-token': token },
          signal: AbortSignal.timeout(20000),
        },
      );
      const payload = await result.json();
      if (!result.ok || payload.code !== 0) throw new Error('流程角色类型读取失败');
      return payload.data;
    },
  ],
  [
    'artifacts',
    async () => {
      const context = await service.getContext();
      return context.artifacts.map(({ fileId, fileType, name, moduleId }) => ({
        fileId,
        fileType,
        name,
        moduleId,
      }));
    },
  ],
  [
    'tables',
    async () => {
      const context = await service.readDatabaseContext();
      return {
        resourceId: context.context.resourceId,
        tables: context.context.tables.map(({ tableId, tableName, tableLabelName }) => ({
          tableId,
          tableName,
          tableLabelName,
        })),
      };
    },
  ],
] as const) {
  try {
    report[key] = await action();
  } catch (error) {
    report[key] = { failed: true, errorType: error instanceof Error ? error.name : 'unknown' };
  }
}
const output = new URL('locode-platform-core/target/ontology-generation/oil-outbound/', root);
await mkdir(output, { recursive: true });
await writeFile(new URL('resource-discovery.json', output), JSON.stringify(report, null, 2));
console.log(JSON.stringify(report));
