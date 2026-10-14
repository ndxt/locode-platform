import { acceptanceAccount, acceptanceBaseUrl } from './acceptanceEnvironment.js';
import { readFile, mkdir, writeFile } from 'node:fs/promises';
import { LocodeArtifactService } from '../src/artifactService.js';
import { generateOntologyTableDrafts } from '../src/ontologyTableDraft.js';

if (process.argv.slice(2).some((arg) => !['--apply', '--publish', '--relation'].includes(arg)))
  throw new Error('仅支持 --apply、--publish 或 --relation');
const apply = process.argv.includes('--apply');
const publish = process.argv.includes('--publish');
const relation = process.argv.includes('--relation');
if (process.argv.slice(2).length > 1) throw new Error('创建、发布和关联必须分步执行');
const acceptanceOrigin = acceptanceBaseUrl();
const root = new URL('../../../../../../', import.meta.url);
const model = JSON.parse(
  await readFile(
    new URL(
      'locode-platform-core/src/test/resources/ontology/acceptance/oil-outbound-candidate.ontology.json',
      root,
    ),
    'utf8',
  ),
);
const [, username, password] = acceptanceAccount('admin');
if (username !== 'codefan') throw new Error('Recheck the reviewed TestOnt01 administrator');
const response = await fetch(`${acceptanceOrigin}/apis/sys/auth/testLogin`, {
  method: 'POST',
  headers: { 'Content-Type': 'application/json', Origin: acceptanceOrigin },
  body: JSON.stringify({
    username,
    password,
    topUnit: 'Toftxj8v',
    loginSource: 'ontology-table-draft',
  }),
  signal: AbortSignal.timeout(20000),
});
const login = await response.json(),
  token = response.headers.get('x-auth-token');
if (!response.ok || login.code !== 0 || !token) throw new Error('登录失败');
const service = new LocodeArtifactService({
  applicationId: 'TestOnt01',
  baseUrl: `${acceptanceOrigin}`,
  apiPrefix: '/apis',
  authToken: token,
  fetchImpl: (url, init) => fetch(url, { ...init, signal: AbortSignal.timeout(20000) }),
});
const resources = await service.listDatabaseResources();
// Bind only to the resource actually discovered in the acceptance application.
const resource = resources.boundResources.find((item) => item.serviceId === 'Pczof9e0:H2');
if (!resource) throw new Error('隔离验收已知数据源未绑定，禁止自动选择其他库');
const plan = generateOntologyTableDrafts(model, {
  resourceId: resource.serviceId,
  tableNames: {
    outboundRequest: 'ont_test_outbound_request',
    outboundLine: 'ont_test_outbound_line',
  },
  stringLength: 128,
  numericPrecision: 18,
  tableLabelSuffix: '（本体隔离验收）',
  draftTag: 'ontology-oil-acceptance-v1',
});
if (!plan.ready) throw new Error(JSON.stringify(plan.issues));
const output = new URL('locode-platform-core/target/ontology-generation/oil-outbound/', root);
await mkdir(output, { recursive: true });
await writeFile(new URL('table-draft-plan.json', output), JSON.stringify(plan, null, 2));
const created: Array<{ tableName: string; tableId?: string; created: boolean }> = [];
const context = await service.readDatabaseContext({ resourceId: resource.serviceId });
if (relation) {
  const parentTableId = model.objects[0].key.source?.tableId;
  const childTableId = model.objects[1].key.source?.tableId;
  if (
    !context.context.tables.some(
      (table) => table.tableId === parentTableId && table.tableName === 'ont_test_outbound_request',
    ) ||
    !context.context.tables.some(
      (table) => table.tableId === childTableId && table.tableName === 'ont_test_outbound_line',
    )
  )
    throw new Error('真实父子表绑定未核对通过');
  if (
    (context.context.relations ?? []).some(
      (item) =>
        item.parentTableId === parentTableId &&
        (item.childTableId === childTableId || item.relationName === 'requestLines'),
    )
  )
    throw new Error('关联已存在，请回读核查，不重复创建');
  const result = await service.saveDatabaseMetadataRelation({
    resourceId: resource.serviceId,
    parentTableId,
    childTableId,
    relationName: 'requestLines',
    referenceColumns: [{ parentColumn: 'request_id', childColumn: 'request_id' }],
    relationComment: 'ontology-oil-acceptance-v1:requestLines',
    confirmWrite: true,
  });
  await writeFile(new URL('relation-save-result.json', output), JSON.stringify(result, null, 2));
  const refreshed = await service.readDatabaseContext({ resourceId: resource.serviceId });
  const saved = refreshed.context.relations?.find(
    (item) =>
      item.parentTableId === parentTableId &&
      item.childTableId === childTableId &&
      item.relationName === 'requestLines',
  );
  if (!saved || saved.relationDetail.request_id !== 'request_id')
    throw new Error('关联写入后回读未匹配，核查保存结果再继续');
  await writeFile(new URL('relation-binding.json', output), JSON.stringify(saved, null, 2));
  console.log(JSON.stringify({ relationCreated: true, relationId: saved.relationId }));
}
const draftResponse = await fetch(
  `${acceptanceOrigin}/apis/res/table/list/${encodeURIComponent(resource.serviceId)}?pageNo=1&pageSize=500`,
  {
    headers: { 'x-auth-token': token },
    signal: AbortSignal.timeout(20000),
  },
);
const draftPayload = await draftResponse.json();
if (!draftResponse.ok || draftPayload.code !== 0) throw new Error('草稿列表读取失败');
const drafts = Array.isArray(draftPayload.data) ? draftPayload.data : draftPayload.data?.objList;
if (!Array.isArray(drafts) || drafts.length >= 500) throw new Error('草稿列表形态未知或未完整读取');
const existingNames = new Set(
  [...context.context.tables, ...drafts].map((item) => String(item.tableName).toLowerCase()),
);
if (apply && plan.tables.some((table) => existingNames.has(table.tableName))) {
  throw new Error('目标草稿或物理元数据已存在；禁止重复创建，请继续使用已登记 tableId');
}
for (const table of plan.tables) {
  if (apply) {
    const result = await service.createDatabaseDraftTable({ ...table, confirmWrite: true });
    if (!result.tableId) throw new Error('创建结果缺少 tableId，禁止重试生成重复表');
    created.push({ tableName: table.tableName, tableId: result.tableId, created: true });
    await writeFile(new URL('table-draft-bindings.json', output), JSON.stringify(created, null, 2));
  }
}
if (!apply) {
  const previews = [];
  for (const table of plan.tables.filter((item) => existingNames.has(item.tableName))) {
    previews.push(
      await service.previewDatabasePublishTableSql({
        resourceId: resource.serviceId,
        tableName: table.tableName,
      }),
    );
  }
  await writeFile(new URL('table-sql-preview.json', output), JSON.stringify(previews, null, 2));
  if (publish) {
    if (previews.length !== 2) throw new Error('必须先准备两张隔离设计草稿');
    for (let index = 0; index < previews.length; index++) {
      const preview = previews[index];
      const expected = plan.tables[index];
      if (
        preview.tableId !== model.objects[index].key.source?.tableId ||
        preview.tableName !== expected.tableName
      )
        throw new Error('绑定已变更');
      const detailResponse = await fetch(
        `${acceptanceOrigin}/apis/res/table/${encodeURIComponent(preview.tableId)}`,
        { headers: { 'x-auth-token': token }, signal: AbortSignal.timeout(20000) },
      );
      const detail = await detailResponse.json();
      if (
        !detailResponse.ok ||
        detail.code !== 0 ||
        detail.data?.tableComment !== expected.tableComment
      )
        throw new Error('草稿所有权标记不匹配');
      if (
        preview.sqlList.length !== 1 ||
        !preview.sql.trim().toLowerCase().startsWith(`create table ${expected.tableName} (`) ||
        preview.sql.includes(';')
      )
        throw new Error('仅允许本轮已审阅的新建隔离表 SQL');
    }
    const results = [];
    for (const preview of previews) {
      results.push(
        await service.publishDatabaseTable({
          resourceId: resource.serviceId,
          tableId: preview.tableId,
          confirmPublish: true,
        }),
      );
      await writeFile(
        new URL('table-publish-results.json', output),
        JSON.stringify(results, null, 2),
      );
      if (results.at(-1)?.confirmed !== true || results.at(-1)?.issues.length)
        throw new Error('发布返回未完成或存在诊断，请核对已保存结果，不盲目重试');
    }
  }
}
console.log(
  JSON.stringify({
    apply,
    planned: plan.tables.length,
    existing: plan.tables
      .filter((table) => existingNames.has(table.tableName))
      .map((table) => table.tableName),
    created,
    physicalTablesPublishedThisRun: publish,
  }),
);
