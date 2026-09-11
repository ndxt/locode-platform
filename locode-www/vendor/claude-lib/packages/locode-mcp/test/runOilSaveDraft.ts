import { readFile, writeFile } from 'node:fs/promises';
import {
  gatewayDocumentToBackendFlow,
  buildGatewayExtProps,
  buildGatewaySchemaProps,
} from '../src/gatewayDraft.js';
import { validateGatewayApiStaticDocument } from '@shenbi/schema';
import { LocodeArtifactService } from '../src/artifactService.js';

const mode = process.argv[2] ?? 'inspect';
if (
  ![
    'inspect',
    'provision',
    'update',
    'invalid',
    'valid',
    'verify',
    'verify-applicant',
    'enable-applicant',
    'applicant',
    'rollback',
    'denied',
  ].includes(mode) ||
  process.argv.length > 3
)
  throw new Error('未知运行模式');
const root = new URL('../../../../../../', import.meta.url);
const output = new URL('locode-platform-core/target/ontology-generation/oil-outbound/', root);
const document = JSON.parse(await readFile(new URL('ontOilSaveV1.api.json', output), 'utf8'));
const env = await readFile(new URL('document/model-design/test-ontplogy-case.md', root), 'utf8');
const account = env.match(/^\| D \| (UserD) \| ([^|]+) \|/m);
const username = account?.[1],
  password = account?.[2].trim();
if (username !== 'UserD' || !password || document.id !== 'ontOilSaveV1')
  throw new Error('缺少已授权的验收开发者账号');
let token: string | null = null;
async function request(path: string, method = 'GET', body?: unknown) {
  const response = await fetch(`http://127.0.0.1:8080/apis${path}`, {
    method,
    headers: {
      'Content-Type': 'application/json',
      Origin: 'http://localhost:8080',
      ...(token && !path.endsWith('/testLogin') ? { 'x-auth-token': token } : {}),
    },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    signal: AbortSignal.timeout(20000),
  });
  const payload = await response.json();
  if (path.endsWith('/testLogin')) token = response.headers.get('x-auth-token');
  return { http: response.status, payload };
}
const login = await request('/sys/auth/testLogin', 'POST', {
  username,
  password,
  topUnit: 'Toftxj8v',
  loginSource: 'ontology-save-draft',
});
if (login.http !== 200 || login.payload.code !== 0 || !token) throw new Error('真实登录失败');
const marker = 'ontology-oil-acceptance-v1:save';
if (mode === 'verify' || mode === 'verify-applicant') {
  const receipt = JSON.parse(
    await readFile(
      new URL(mode === 'verify' ? 'save-http-valid.json' : 'save-http-applicant.json', output),
      'utf8',
    ),
  );
  if (!/^[a-f0-9]{32}$/.test(receipt.requestId ?? '')) throw new Error('缺少本轮成功调用凭据');
  const service = new LocodeArtifactService({
    applicationId: 'TestOnt01',
    baseUrl: 'http://127.0.0.1:8080',
    apiPrefix: '/apis',
    authToken: token,
  });
  const rows = [];
  for (const tableId of ['jtZcFDT1SZuZgXm5IBgb0Q', '72JtPaD5Tj6aTTG7kKdTFw']) {
    rows.push(
      await service.readDatabaseTableData({
        resourceId: 'Pczof9e0:H2',
        tableId,
        query: { requestId_eq: receipt.requestId },
        pageSize: 10,
      }),
    );
  }
  const header = rows[0].rows[0],
    line = rows[1].rows[0];
  const passed =
    rows.every((result) => result.rows.length === 1) &&
    header?.requestId === receipt.requestId &&
    line?.requestId === receipt.requestId &&
    header?.applicantId === receipt.applicantId &&
    header?.reviewState === 'draft' &&
    Number(line?.quantity) === (mode === 'verify' ? 12.34 : 2.5) &&
    line?.unit === '升';
  const verification = {
    passed,
    requestId: receipt.requestId,
    headerCount: rows[0].rows.length,
    lineCount: rows[1].rows.length,
    headerKeys: Object.keys(header ?? {}),
    lineKeys: Object.keys(line ?? {}),
    quantity: line?.quantity,
    unit: line?.unit,
  };
  await writeFile(
    new URL(
      mode === 'verify' ? 'save-http-verified.json' : 'save-http-applicant-verified.json',
      output,
    ),
    JSON.stringify(verification, null, 2),
  );
  console.log(JSON.stringify(verification));
  if (!passed) throw new Error('主从记录回读未通过');
}
if (mode === 'provision' || mode === 'update') {
  if (mode === 'update') {
    const previous = await request(`/dde/info/draft/${document.id}`);
    if (
      previous.http !== 200 ||
      previous.payload.code !== 0 ||
      previous.payload.data?.applicationId !== 'TestOnt01' ||
      previous.payload.data?.optDesc !== marker
    )
      throw new Error('不覆盖非本轮草稿');
  }
  if (!validateGatewayApiStaticDocument(document).ok) throw new Error('DDE 草稿静态校验失败');
  const result = await request('/dde/info/draft', mode === 'update' ? 'PUT' : 'POST', {
    optApiId: document.id,
    applicationId: 'TestOnt01',
    moduleId: 'ijMR5mihToOJWwyoEmzkPA',
    topUnit: 'Toftxj8v',
    optName: document.name,
    optDesc: marker,
    dataOptDescJson: gatewayDocumentToBackendFlow(document),
    schemaProps: buildGatewaySchemaProps(document),
    extProps: buildGatewayExtProps(document),
    routeUrl: document.meta.routeUrl,
    taskType: 'P',
    requestBodyType: 'json',
    exitWhenError: true,
  });
  if (result.http !== 200 || result.payload.code !== 0)
    throw new Error(`草稿创建失败 HTTP ${result.http}, code ${result.payload.code}，不自动覆盖`);
}
const current = await request(`/dde/info/draft/${document.id}`);
if (
  current.http !== 200 ||
  current.payload.code !== 0 ||
  current.payload.data?.applicationId !== 'TestOnt01' ||
  current.payload.data?.optDesc !== marker
)
  throw new Error('隔离草稿未找到或标记不匹配');
if (mode === 'enable-applicant') {
  const receipt = JSON.parse(await readFile(new URL('save-http-verified.json', output), 'utf8'));
  const rejected = JSON.parse(await readFile(new URL('save-http-invalid.json', output), 'utf8'));
  if (!receipt.passed || rejected.code !== 701) throw new Error('先通过成功落库回读和非法输入拒绝');
  const role = await request('/sys/power/role/Rt1nu6k7tu?topUnit=Toftxj8v');
  if (
    role.payload.data?.applicationId !== 'TestOnt01' ||
    role.payload.data?.roleName !== '本体验收申请人'
  )
    throw new Error('申请人角色不匹配');
  const publishResult = await request(`/dde/info/publish/${document.id}`, 'POST', {});
  if (publishResult.http !== 200 || publishResult.payload.code !== 0)
    throw new Error('隔离保存 API 发布失败');
  const grant = await request('/sys/power/rolePower?topUnit=Toftxj8v', 'POST', {
    roleCode: 'Rt1nu6k7tu',
    optApiId: document.id,
  });
  if (grant.http !== 200 || grant.payload.code !== 0) throw new Error('申请人保存权限配置失败');
  await writeFile(
    new URL('save-applicant-enabled.json', output),
    JSON.stringify({ apiId: document.id, roleCode: 'Rt1nu6k7tu', published: true }),
  );
  console.log(
    JSON.stringify({ published: true, onlyGrantedRole: 'Rt1nu6k7tu', apiId: document.id }),
  );
}
if (mode === 'rollback') {
  const inspector = new LocodeArtifactService({
    applicationId: 'TestOnt01',
    baseUrl: 'http://127.0.0.1:8080',
    apiPrefix: '/apis',
    authToken: token,
  });
  const testMarker = `AI_TEST_ROLLBACK_${Date.now()}`;
  await writeFile(
    new URL('save-http-rollback.json', output),
    JSON.stringify({ passed: false, phase: 'prepared', testMarker }),
  );
  const count = async () => {
    const parent = await inspector.readDatabaseTableData({
      resourceId: 'Pczof9e0:H2',
      tableId: 'jtZcFDT1SZuZgXm5IBgb0Q',
      query: { collector_eq: testMarker },
      pageSize: 2,
    });
    const child = await inspector.readDatabaseTableData({
      resourceId: 'Pczof9e0:H2',
      tableId: '72JtPaD5Tj6aTTG7kKdTFw',
      query: { productName_eq: testMarker },
      pageSize: 2,
    });
    return [parent.rows.length, child.rows.length];
  };
  const before = await count();
  if (before.some((n) => n !== 0)) throw new Error('本轮标记已存在');
  const accountA = env.match(/^\| A \| (UserA) \| ([^|]+) \|/m);
  if (!accountA) throw new Error('缺少申请人测试账号');
  const applicant = await request('/sys/auth/testLogin', 'POST', {
    username: accountA[1],
    password: accountA[2].trim(),
    topUnit: 'Toftxj8v',
    loginSource: 'ontology-rollback-probe',
  });
  if (applicant.payload.code !== 0 || !token) throw new Error('申请人登录失败');
  const result = await request(`/dde/run/${document.id}`, 'POST', {
    collector: testMarker,
    department: 'AI_TEST_本体验收',
    requestLines: [
      { productName: testMarker, specification: 'AI_TEST_'.repeat(25), quantity: 2.5 },
    ],
  });
  const after = await count();
  const validationRejected = ['申请单输入校验失败', '明细输入校验失败'].includes(
    result.payload.message,
  );
  const passed =
    result.payload.code !== 0 &&
    !validationRejected &&
    ![401, 403].includes(result.http) &&
    ![401, 403].includes(result.payload.code) &&
    after.every((n) => n === 0);
  const report = {
    passed,
    testMarker,
    http: result.http,
    code: result.payload.code,
    validationRejected,
    message: String(result.payload.message ?? '').slice(0, 160),
    before,
    after,
  };
  await writeFile(new URL('save-http-rollback.json', output), JSON.stringify(report, null, 2));
  console.log(JSON.stringify(report));
  if (!passed) throw new Error('保存失败回滚未验证通过，检查本轮标记数据');
}
if (mode === 'applicant') {
  const accountA = env.match(/^\| A \| (UserA) \| ([^|]+) \|/m);
  if (!accountA) throw new Error('缺少申请人测试账号');
  const applicant = await request('/sys/auth/testLogin', 'POST', {
    username: accountA[1],
    password: accountA[2].trim(),
    topUnit: 'Toftxj8v',
    loginSource: 'ontology-applicant-save',
  });
  if (applicant.payload.code !== 0 || !token) throw new Error('申请人登录失败');
  const result = await request(`/dde/run/${document.id}`, 'POST', {
    collector: 'AI_TEST_申请人取货',
    department: 'AI_TEST_本体验收',
    applicantId: 'forged',
    reviewState: 'approved',
    requestLines: [
      { productName: 'AI_TEST_油料', specification: 'AI_TEST_手填', quantity: 2.5, unit: '吨' },
    ],
  });
  const data = result.payload.data;
  const passed =
    result.http === 200 &&
    result.payload.code === 0 &&
    data?.applicantId === applicant.payload.data.userCode &&
    data?.reviewState === 'draft' &&
    Boolean(data?.requestId);
  await writeFile(
    new URL('save-http-applicant.json', output),
    JSON.stringify(
      {
        passed,
        http: result.http,
        code: result.payload.code,
        requestId: data?.requestId,
        applicantId: data?.applicantId,
        reviewState: data?.reviewState,
      },
      null,
      2,
    ),
  );
  console.log(
    JSON.stringify({
      applicant: 'UserA',
      passed,
      http: result.http,
      code: result.payload.code,
      requestId: data?.requestId,
    }),
  );
  if (!passed) throw new Error('申请人正式保存调用未通过');
}
if (mode === 'denied') {
  const checks = [];
  for (const alias of ['B', 'U']) {
    const account = env.match(new RegExp(`^\\| ${alias} \\| (User${alias}) \\| ([^|]+) \\|`, 'm'));
    if (!account) throw new Error('缺少越权验收账号');
    const user = await request('/sys/auth/testLogin', 'POST', {
      username: account[1],
      password: account[2].trim(),
      topUnit: 'Toftxj8v',
      loginSource: 'ontology-save-denied',
    });
    if (user.payload.code !== 0 || !token) throw new Error('越权账号登录失败');
    const result = await request(`/dde/run/${document.id}`, 'POST', {});
    const denied = result.http === 403 || result.payload.code === 403;
    checks.push({ alias, http: result.http, code: result.payload.code, denied });
    if (!denied) throw new Error('未取得明确的权限拒绝结果');
  }
  token = null;
  const anonymous = await request(`/dde/run/${document.id}`, 'POST', {});
  const denied = [401, 403].includes(anonymous.http) || [401, 403].includes(anonymous.payload.code);
  checks.push({ alias: 'anonymous', http: anonymous.http, code: anonymous.payload.code, denied });
  await writeFile(new URL('save-http-denied.json', output), JSON.stringify(checks, null, 2));
  console.log(JSON.stringify(checks));
  if (!denied) throw new Error('匿名访问未得到权限拒绝');
}
if (mode === 'valid' || mode === 'invalid') {
  const payload = {
    collector: 'AI_TEST_取货人',
    department: 'AI_TEST_本体验收',
    applicantId: 'forged',
    reviewState: 'approved',
    requestLines: [
      {
        productName: 'AI_TEST_油料',
        specification: 'AI_TEST_手填',
        quantity: mode === 'valid' ? 12.34 : 1.234,
        unit: '吨',
      },
    ],
  };
  const result = await request(`/dde/runDraft/${document.id}`, 'POST', payload);
  // Store only selected business output, never session/debug contexts.
  const data = result.payload.data;
  const report = {
    mode,
    http: result.http,
    code: result.payload.code,
    message: result.payload.message,
    responseDataKeys: data && typeof data === 'object' ? Object.keys(data) : [],
    requestId: data?.requestId,
    requestNo: data?.requestNo,
    applicantId: data?.applicantId,
    reviewState: data?.reviewState,
  };
  await writeFile(new URL(`save-http-${mode}.json`, output), JSON.stringify(report, null, 2));
  console.log(JSON.stringify(report));
  if (mode === 'invalid' && result.payload.code === 0) throw new Error('非法输入未返回业务错误');
  if (
    mode === 'valid' &&
    (result.http !== 200 ||
      result.payload.code !== 0 ||
      data?.reviewState !== 'draft' ||
      data?.applicantId !== login.payload.data.userCode ||
      !data?.requestId)
  )
    throw new Error('成功保存的身份/状态/主键未验证通过');
} else console.log(JSON.stringify({ mode, draftVerified: true }));
