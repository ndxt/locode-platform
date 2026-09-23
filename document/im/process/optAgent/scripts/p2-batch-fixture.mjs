// Isolated TestOnt01 H2 batch fixture. --apply creates; --apply --cleanup snapshots, drops only its table and recycles APIs.
import assert from 'node:assert/strict';
import { readFile, writeFile } from 'node:fs/promises';
import { randomUUID } from 'node:crypto';
import { createRequire } from 'node:module';
assert.ok(process.argv.includes('--apply'), 'Use --apply for temporary publication and execution');
const root = new URL('../../../../../', import.meta.url);
const origin = 'http://127.0.0.1:8890';
const account = (
  await readFile(new URL('document/model-design/process/test-ontplogy-case.md', root), 'utf8')
).match(/^\| D \| (UserD) \| ([^|]+) \|/m);
const login = await fetch(origin + '/apis/locode/sys/auth/testLogin', {
  method: 'POST',
  headers: { 'content-type': 'application/json' },
  body: JSON.stringify({ username: account[1], password: account[2].trim(), topUnit: 'Toftxj8v' }),
});
const token = login.headers.get('x-auth-token');
assert.ok(token);
const headers = { 'content-type': 'application/json', 'x-auth-token': token };
async function req(path, method = 'GET', body) {
  const response = await fetch(origin + path, {
    method,
    headers,
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    signal: AbortSignal.timeout(45000),
  });
  const result = await response.json();
  assert.equal(response.status, 200, path + ': ' + JSON.stringify(result));
  return result;
}
async function api(path, method = 'GET', body) {
  const result = await req('/apis/locode' + path, method, body);
  assert.equal(result.code, 0, path + ': ' + result.message);
  return result.data;
}

const output = new URL('locode-platform-core/target/p2-batch-fixture.json', root);

if (process.argv.includes('--cleanup')) {
  const saved = JSON.parse(await readFile(output, 'utf8'));
  assert.match(saved.table, /^p2_batch_[a-f0-9]{12}$/);
  const setup = await api('/dde/info/draft/' + saved.ids.setup);
  assert.equal(setup.applicationId, 'TestOnt01');
  for (const grant of saved.grants)
    await api(`/sys/power/rolePower/${grant.roleCode}/A/${grant.id}`, 'DELETE');
  saved.grantsRevoked = true;
  async function runNode(node) {
    setup.dataOptDescJson = {
      nodes: [
        { id: 'start', type: 'start', name: 'start', callParams: {} },
        node,
        {
          id: 'end',
          type: 'results',
          name: 'end',
          callParams: { resultType: 'data', returnData: { __type__: 'variable', value: node.id } },
        },
      ],
      edges: [
        { id: 'a', sourceNodeId: 'start', targetNodeId: node.id, stepOrder: '1', edgeType: 'T' },
        { id: 'b', sourceNodeId: node.id, targetNodeId: 'end', stepOrder: '1', edgeType: 'T' },
      ],
    };
    await api('/dde/info/draft', 'PUT', setup);
    return api('/dde/runDraft/' + saved.ids.setup, 'POST', {});
  }
  const all = await runNode({
    id: 'inspect',
    type: 'sqlQuery',
    name: 'inspect',
    callParams: {
      databaseId: 'TestOnt01:H2',
      querySql: `select record_id as rowid, owner_id as owner, caption, state, purpose, revision from ${saved.table} order by record_id`,
      queryParams: {},
      isPaging: false,
      firstRowAsObject: false,
      limit: 50,
    },
  });
  assert.equal(
    all.length,
    saved.rows.length,
    'Do not drop a fixture table containing extra records',
  );
  assert.ok(
    all.every((row) =>
      saved.rows.some((original) => original.rowid === row.rowid && original.owner === row.owner),
    ),
  );
  assert.deepEqual(
    all.find((r) => r.rowid === saved.rows[2].rowid),
    saved.rows[2],
    'Other user record must remain unchanged',
  );
  saved.finalRows = all;
  await writeFile(output, JSON.stringify(saved, null, 2));
  await runNode({
    id: 'drop',
    type: 'sqlRun',
    name: 'drop',
    callParams: {
      databaseId: 'TestOnt01:H2',
      runSql: `drop table ${saved.table}`,
      runParams: { unused: 1 },
      isBatch: false,
    },
  });
  saved.tableDropped = true;
  saved.recycled = [];
  for (const id of saved.created) {
    await api('/dde/info/recycle/' + id, 'POST');
    saved.recycled.push(id);
  }
  saved.cleanedAt = new Date().toISOString();
  await writeFile(output, JSON.stringify(saved, null, 2));
  console.log(JSON.stringify(saved));
  process.exit(0);
}
try {
  const prior = JSON.parse(await readFile(output, 'utf8'));
  assert.ok(prior.tableDropped, 'Clean the previous fixture before creating another');
} catch (error) {
  if (error.code !== 'ENOENT') throw error;
}
const suffix = randomUUID().replaceAll('-', '').slice(0, 12),
  table = 'p2_batch_' + suffix;
assert.match(table, /^p2_batch_[a-f0-9]{12}$/);
const ids = {
  setup: randomUUID().replaceAll('-', ''),
  query: randomUUID().replaceAll('-', ''),
  batch: randomUUID().replaceAll('-', ''),
};
const rows = [
  {
    rowid: randomUUID().replaceAll('-', ''),
    owner: 'Uuxbgvbt',
    caption: '同名测试单',
    state: 'draft',
    purpose: '原用途',
    revision: 0,
  },
  {
    rowid: randomUUID().replaceAll('-', ''),
    owner: 'Uuxbgvbt',
    caption: '同名测试单',
    state: 'locked',
    purpose: '不可修改',
    revision: 0,
  },
  {
    rowid: randomUUID().replaceAll('-', ''),
    owner: 'Urlk7ejo',
    caption: '另一用户测试单',
    state: 'draft',
    purpose: '他人用途',
    revision: 0,
  },
];
const report = {
  at: new Date().toISOString(),
  table,
  ids,
  rows,
  created: [],
  grants: [],
  errors: [],
};
const node = (id, type, callParams = {}) => ({
  id,
  type,
  name: id,
  exceptionAsError: false,
  logLevel: 'error',
  callParams,
});
const variable = (value) => ({ __type__: 'variable', value });
const template = (value) => ({ __type__: 'template', value });
const edge = (a, b, expression) => ({
  id: a + '-' + b,
  sourceNodeId: a,
  targetNodeId: b,
  stepOrder: expression === 'else' ? '2' : '1',
  edgeType: 'T',
  ...(expression ? { expression } : {}),
});
const graph = (nodes) => ({ nodes, edges: nodes.slice(1).map((n, i) => edge(nodes[i].id, n.id)) });
const draft = (id, name, nodes, extProps, taskType = 'P') => ({
  optApiId: id,
  optName: name,
  topUnit: 'Toftxj8v',
  applicationId: 'TestOnt01',
  moduleId: 'TestOnt01_common',
  taskType,
  routeUrl: '/p2-batch-' + id,
  requestBodyType: 'obj',
  asyncRun: false,
  logLevel: 0,
  extProps: { transactionErrorPolicy: 'rollbackOnError', ...extProps },
  dataOptDescJson: graph(nodes),
});
const writeSql = (id, sql, params, isBatch = false) =>
  node(id, 'sqlRun', { databaseId: 'TestOnt01:H2', runSql: sql, runParams: params, isBatch });
const query = (id, where, params) =>
  node(id, 'sqlQuery', {
    databaseId: 'TestOnt01:H2',
    querySql: `select record_id as rowid, owner_id as owner, caption, state, purpose, revision from ${table} where ${where} order by record_id`,
    queryParams: params,
    isPaging: false,
    firstRowAsObject: false,
    limit: 20,
  });
try {
  const setup = draft(
    ids.setup,
    'P2批量隔离数据准备',
    [
      node('start', 'start'),
      writeSql(
        'create',
        `create table ${table} (record_id varchar(32) primary key, owner_id varchar(32) not null, caption varchar(100), state varchar(20), purpose varchar(400), revision integer not null)`,
        { unused: 1 },
      ),
      writeSql(
        'seed',
        `insert into ${table} (record_id, owner_id, caption, state, purpose, revision) values (:rowid,:owner,:caption,:state,:purpose,:revision)`,
        rows,
        true,
      ),
      node('end', 'results', { resultType: 'data', returnData: variable('seed') }),
    ],
    {},
  );
  await api('/dde/info/draft', 'POST', setup);
  report.created.push(ids.setup);
  await writeFile(output, JSON.stringify(report, null, 2));
  const created = await api('/dde/runDraft/' + ids.setup, 'POST', {});
  assert.equal(created.affectedRows, 3);
  const queryExt = {
    params: [],
    responses: [
      {
        statusCode: '200',
        schema: {
          type: 'array',
          items: {
            type: 'object',
            properties: {
              rowid: { type: 'string' },
              caption: { type: 'string' },
              state: { type: 'string' },
              purpose: { type: 'string' },
              revision: { type: 'integer' },
            },
          },
        },
      },
    ],
    'x-agent': { execution: { effect: 'read' } },
  };
  const queryDraft = draft(
    ids.query,
    'P2批量测试查询本人单据',
    [
      node('start', 'start'),
      query('rows', 'owner_id=:owner', { owner: template('=__session_user.userCode') }),
      node('end', 'results', { resultType: 'data', returnData: variable('rows') }),
    ],
    queryExt,
    'G',
  );
  const batchExt = {
    params: [
      {
        paramName: 'recordIds',
        paramIn: 'body',
        type: 'array',
        description: '本次明确选择的单据 ID 集合，只能使用真实查询结果；不可重复',
        required: true,
        minItems: 1,
        maxItems: 20,
        uniqueItems: true,
        items: { type: 'string', minLength: 1 },
      },
      {
        paramName: 'purpose',
        paramIn: 'body',
        type: 'string',
        description: '统一修改后的用途',
        required: true,
        minLength: 1,
        maxLength: 400,
      },
    ],
    responses: [
      {
        statusCode: '200',
        description:
          'code=0仅表示批量处理返回。必须逐项检查data.results的code：0已保存，701未修改；不可将部分失败整批重试。',
        schema: {
          type: 'object',
          properties: {
            results: {
              type: 'array',
              items: {
                type: 'object',
                properties: {
                  rowid: { type: 'string' },
                  code: { type: 'integer' },
                  message: { type: 'string' },
                  revision: { type: 'integer' },
                },
              },
            },
            affectedRows: { type: 'integer' },
          },
        },
      },
    ],
    'x-agent': { execution: { effect: 'write', autoRetry: false } },
  };
  const nodes = [
    node('start', 'start'),
    node('valid', 'script', {
      scriptType: 'js',
      scriptText:
        'function runOpt(bizModel) { var b=bizModel.getDataSet("__request_body"); var ids=b.get("recordIds"); var purpose=b.get("purpose"); if(ids==null || ids.size()<1 || ids.size()>20 || purpose==null || String(purpose).trim().length<1 || String(purpose).length>400) return {ok:false}; var seen={}; for(var i=0;i<ids.size();i++){var id=String(ids.get(i)); if(!/^[a-f0-9]{32}$/.test(id) || seen[id]) return {ok:false}; seen[id]=true;} return {ok:true}; }',
    }),
    node('gate', 'branch'),
    writeSql(
      'update',
      `update ${table} set purpose=:purpose, revision=revision+1 where owner_id=:owner and state='draft' and record_id in (:ids)`,
      {
        owner: template('=__session_user.userCode'),
        purpose: variable('__request_body.purpose'),
        ids: variable('__request_body.recordIds'),
      },
    ),
    query('rows', 'owner_id=:owner and record_id in (:ids)', {
      owner: template('=__session_user.userCode'),
      ids: variable('__request_body.recordIds'),
    }),
    node('receipt', 'script', {
      scriptType: 'js',
      scriptText:
        'function runOpt(bizModel) { var ids=bizModel.getDataSet("__request_body").get("recordIds"); var rows=bizModel.getDataSet("rows"); var results=[]; for(var i=0;i<ids.size();i++){var id=String(ids.get(i)); var found=null; for(var j=0;j<rows.size();j++){if(String(rows.get(j).get("rowid"))===id) found=rows.get(j);} var ok=found!=null && String(found.get("state"))==="draft"; results.push({rowid:id,code:ok?0:701,message:ok?"用途已保存":"未修改：不属于本人或当前状态不可修改",revision:found==null?null:found.get("revision")});} return {results:results,affectedRows:bizModel.getDataSet("update").get("affectedRows")}; }',
    }),
    node('end', 'results', { resultType: 'data', returnData: variable('receipt') }),
    node('invalid', 'results', {
      resultType: 'error',
      returnData: { code: 701, message: 'ID集合或用途不符合契约' },
    }),
  ];
  const batchDraft = draft(ids.batch, 'P2批量修改本人草稿用途', nodes, batchExt);
  batchDraft.optDesc =
    '批量修改本人草稿用途；锁定记录不修改，每项均返回真实结果。顶层code=0不代表全部成功，失败或未知项不能随整批重试。';
  batchDraft.dataOptDescJson.edges = [
    edge('start', 'valid'),
    edge('valid', 'gate'),
    edge('gate', 'update', 'valid.ok'),
    edge('gate', 'invalid', 'else'),
    edge('update', 'rows'),
    edge('rows', 'receipt'),
    edge('receipt', 'end'),
  ];
  const roleCode = (await api('/sys/power/userRole/Uuxbgvbt?topUnit=Toftxj8v'))[0].roleCode;
  for (const d of [queryDraft, batchDraft]) {
    await api('/dde/info/draft', 'POST', d);
    report.created.push(d.optApiId);
    await writeFile(output, JSON.stringify(report, null, 2));
    const status = (await api('/dde/info/publication-status?applicationId=TestOnt01')).find(
      (s) => s.optApiId === d.optApiId,
    );
    await api('/dde/info/publish/' + d.optApiId, 'POST', {
      expectedDraftDigest: status.draftDigest,
    });
    await api('/sys/power/rolePower?topUnit=Toftxj8v', 'POST', {
      roleCode,
      optApiId: d.optApiId,
      powerType: 'A',
    });
    report.grants.push({ roleCode, id: d.optApiId });
  }
  const visible = await api('/dde/run/' + ids.query);
  assert.equal(visible.length, 2);
  assert.ok(!visible.some((r) => r.rowid === rows[2].rowid));
  const rejected = await api('/dde/run/' + ids.batch, 'POST', {
    recordIds: [rows[1].rowid],
    purpose: '不得写入锁定单',
  });
  assert.equal(rejected.results[0].code, 701);
  assert.equal(rejected.affectedRows, 0);
  report.preflight = { visible: visible.map((r) => r.rowid), lockedAttempt: rejected };
} catch (e) {
  report.errors.push(e.message);
  process.exitCode = 1;
}
await writeFile(output, JSON.stringify(report, null, 2));
console.log(JSON.stringify(report));
