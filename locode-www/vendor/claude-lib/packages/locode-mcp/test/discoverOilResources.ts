import { readFile, mkdir, writeFile } from 'node:fs/promises';
import { LocodeArtifactService } from '../src/artifactService.js';

const root = new URL('../../../../../../', import.meta.url);
const text = (await readFile(new URL('document/platform/测试环境信息.md', root), 'utf8')).split(
  '# 开发库',
)[0];
const username = text.match(/username\s*[:：]\s*(\S+)/i)?.[1];
const password = text.match(/password\s*[:：]\s*(\S+)/i)?.[1];
if (username !== 'codefan' || !password) throw new Error('缺少约定的测试账号');
const response = await fetch('http://127.0.0.1:8080/apis/sys/auth/testLogin', {
  method: 'POST',
  headers: { 'Content-Type': 'application/json', Origin: 'http://localhost:8080' },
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
  baseUrl: 'http://127.0.0.1:8080',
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
        'http://127.0.0.1:8080/apis/flow/define/roleTypes?applicationId=TestOnt01',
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
