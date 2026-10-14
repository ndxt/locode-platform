import { acceptanceAccount, acceptanceBaseUrl } from './acceptanceEnvironment.js';
import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { isDeepStrictEqual } from 'node:util';
import { splitPageSchemaForDraft } from '../src/pageDraft.js';
import { flowDocumentToBackendFormat, extractFlowAttrs } from '../src/flowDraft.js';
import {
  gatewayDocumentToBackendFlow,
  buildGatewayExtProps,
  buildGatewaySchemaProps,
} from '../src/gatewayDraft.js';

const apply = process.argv[2] === '--apply';
const approvalOnly = process.argv[3] === '--approval-only';
if (process.argv.length > 4 || (process.argv[2] && !apply) || (process.argv[3] && !approvalOnly))
  throw new Error('Use --apply [--approval-only] or omit for inspection');
const acceptanceOrigin = acceptanceBaseUrl();
const root = new URL('../../../../../../', import.meta.url);
const output = new URL('locode-platform-core/target/ontology-generation/oil-outbound/', root);
await mkdir(output, { recursive: true });
const applicationId = 'TestOnt01',
  moduleId = 'ijMR5mihToOJWwyoEmzkPA',
  topUnit = 'Toftxj8v';
const account = acceptanceAccount('D');
if (!account) throw new Error('Test developer account missing');
let token: string | null = null;
let expectedGeneration: string | undefined;
async function request(
  path: string,
  method = 'GET',
  body?: unknown,
  optional = false,
): Promise<any> {
  const response = await fetch(`${acceptanceOrigin}/apis${path}`, {
    method,
    headers: {
      'Content-Type': 'application/json',
      Origin: acceptanceOrigin,
      ...(token ? { 'x-auth-token': token } : {}),
      ...(method !== 'GET' && path !== '/sys/auth/testLogin'
        ? { 'X-Project-Generation': expectedGeneration! }
        : {}),
    },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    signal: AbortSignal.timeout(30000),
  });
  const payload = await response.json();
  if (path.endsWith('/testLogin')) token = response.headers.get('x-auth-token');
  if (optional && (response.status === 404 || payload.code === 404)) return null;
  if (!response.ok || payload.code !== 0)
    throw new Error(`${method} ${path}: HTTP ${response.status}, code ${payload.code}`);
  return payload.data;
}
await request('/sys/auth/testLogin', 'POST', {
  username: account[1],
  password: account[2].trim(),
  topUnit,
  loginSource: 'ontology-acceptance-project-sync',
});
if (!token) throw new Error('Login did not return session token');
const workspaceBaseline = await request(`/app/workspace/${applicationId}/snapshot`);
if (
  typeof workspaceBaseline?.generation !== 'string' ||
  !/^(0|[1-9]\d*)$/.test(workspaceBaseline.generation)
)
  throw new Error('Workspace generation is required before creating acceptance writes');
expectedGeneration = workspaceBaseline.generation;
const documents = await request(`/app/document/list/${applicationId}`);
let existingModel = await request(`/app/ontology/draft/${applicationId}/${moduleId}`);
const files = [
  ['page', 'oilOutboundReview-outboundRequest-review.page.json', 'ontOilRequestPageV1'],
  ['page', 'oilOutboundReview-outboundLine-review.page.json', 'ontOilLinePageV1'],
  ['api', 'ontOilSaveV1.api.json', 'ontOilSaveV1'],
  ['api', 'ontOilSubmitV1.api.json', 'ontOilSubmitV1'],
  ['api', 'ontOilQueryV1.api.json', 'ontOilQueryV1'],
  ['api', 'ontOilApproveV1.api.json', 'ontOilApproveV1'],
  ['api', 'ontOilRejectV1.api.json', 'ontOilRejectV1'],
  ['flow', 'ontOilReviewV1.flow.json', 'ontOilReviewV1'],
] as const;
const paths = { page: '/page/info/draft', api: '/dde/info/draft', flow: '/flow/define/draft' };
const report: any = {
  applicationId,
  moduleId,
  mode: apply ? 'apply' : 'inspect',
  createdAt: new Date().toISOString(),
  existingDocuments: documents.map((d: any) => ({
    docId: d.docId,
    moduleId: d.moduleId,
    docType: d.docType,
    docName: d.docName,
  })),
  existingOntologyId: existingModel?.ontologyId ?? null,
  artifacts: [],
  requirements: [],
};
async function checkpoint() {
  await writeFile(
    new URL(approvalOnly ? 'approval-sync-report.json' : 'project-sync-report.json', output),
    JSON.stringify(report, null, 2),
  );
}
const hash = (value: string | Buffer) => createHash('sha256').update(value).digest('hex');
const source = JSON.parse(
  await readFile(
    new URL(
      'locode-platform-core/src/test/resources/ontology/acceptance/oil-outbound-source.json',
      root,
    ),
    'utf8',
  ),
);
if (
  hash(
    await readFile(
      new URL(
        'locode-platform-core/src/test/resources/ontology/source/oil-warehouse-mag.docx',
        root,
      ),
    ),
  ) !== source.source.sha256
)
  throw new Error('Original requirement changed; re-extract before syncing');
const requirement = await readFile(
  new URL(
    'locode-platform-core/src/test/resources/ontology/acceptance/testont01-requirements.md',
    root,
  ),
  'utf8',
);
if (apply && !approvalOnly) {
  for (const scope of [applicationId, moduleId]) {
    const previous = documents.find(
      (d: any) => d.moduleId === scope && d.docType === 'requirement' && !d.docName,
    );
    if (previous) {
      const content = await request(`/app/document/${previous.docId}`);
      await writeFile(new URL(`requirement-backup-${scope}.json`, output), JSON.stringify(content));
    }
    const saved = await request('/app/document', 'PUT', {
      applicationId,
      moduleId: scope,
      docType: 'requirement',
      ...(previous ? { docId: previous.docId } : {}),
      docContent: requirement,
    });
    const content = await request(`/app/document/${saved.docId}`);
    if (content !== requirement) throw new Error('Requirement readback differs');
    report.requirements.push({
      moduleId: scope,
      docId: saved.docId,
      sha256: hash(content),
      verified: true,
    });
    await checkpoint();
  }
  const model = JSON.parse(
    await readFile(
      new URL(
        'locode-platform-core/src/test/resources/ontology/acceptance/oil-outbound-candidate.ontology.json',
        root,
      ),
      'utf8',
    ),
  );
  if (existingModel && existingModel.ontologyId !== model.ontologyId)
    throw new Error('Existing module ontology has a different identity; preserve it');
  if (existingModel)
    await writeFile(
      new URL('ontology-before-project-sync.json', output),
      JSON.stringify(existingModel, null, 2),
    );
  model['x-requirement-document'] = {
    docId: report.requirements[1].docId,
    sha256: hash(requirement),
    requirementIds: Array.from({ length: 11 }, (_, i) => `REQ-${String(i + 1).padStart(2, '0')}`),
  };
  const revisions = await request(`/app/ontology/draft/revisions/${applicationId}/${moduleId}`);
  await request(`/app/ontology/draft/${applicationId}/${moduleId}`, 'PUT', {
    baseVersion: revisions?.[''] ?? 0,
    definition: model,
  });
  existingModel = await request(`/app/ontology/draft/${applicationId}/${moduleId}`);
  if (
    existingModel?.ontologyId !== model.ontologyId ||
    existingModel?.['x-requirement-document']?.sha256 !== hash(requirement)
  )
    throw new Error('Ontology readback differs');
  report.ontology = {
    ontologyId: existingModel.ontologyId,
    version: existingModel.version,
    requirementDocId: report.requirements[1].docId,
    verified: true,
    state: 'draft',
  };
  await checkpoint();
}
for (const [kind, file, id] of files) {
  if (approvalOnly && id !== 'ontOilApproveV1' && id !== 'ontOilRejectV1') continue;
  const document = JSON.parse(await readFile(new URL(file, output), 'utf8'));
  document.id = id;
  const listing = await request(
    kind === 'flow'
      ? `${paths[kind]}/query?moduleId=${moduleId}&pageSize=1000`
      : `${paths[kind]}/module/${moduleId}`,
  );
  const entries = Array.isArray(listing) ? listing : listing.objList;
  if (!Array.isArray(entries)) throw new Error(`Unexpected ${kind} draft list response`);
  const idKey = kind === 'page' ? 'pageId' : kind === 'api' ? 'optApiId' : 'flowCode';
  const before = entries.some((entry: any) => entry[idKey] === id)
    ? await request(`${paths[kind]}/${id}`)
    : null;
  if (before?.applicationId && before.applicationId !== applicationId)
    throw new Error('Artifact belongs to another application');
  const item: any = {
    kind,
    fileId: id,
    exists: !!before,
    sourceFile: file,
    sourceHash: hash(JSON.stringify(document)),
  };
  report.artifacts.push(item);
  await checkpoint();
  if (!apply) continue;
  if (before)
    await writeFile(new URL(`${id}-before-sync.json`, output), JSON.stringify(before, null, 2));
  const shared = { applicationId, moduleId, topUnit };
  const body =
    kind === 'page'
      ? { ...shared, pageId: id, pageName: document.name, ...splitPageSchemaForDraft(document) }
      : kind === 'api'
        ? {
            ...shared,
            optApiId: id,
            optName: document.name,
            dataOptDescJson: gatewayDocumentToBackendFlow(document),
            schemaProps: buildGatewaySchemaProps(document),
            extProps: buildGatewayExtProps(document),
            routeUrl: document.meta?.routeUrl,
            taskType: document.meta?.taskType ?? 'G',
            requestBodyType: document.meta?.requestBodyType,
            exitWhenError: true,
            optDesc: `ontology-oil-acceptance-v1:${id === 'ontOilSaveV1' ? 'save' : id}`,
          }
        : {
            ...shared,
            flowCode: id,
            flowName: document.name,
            flowJsonDesc: flowDocumentToBackendFormat(document),
            ...extractFlowAttrs(document),
          };
  await request(paths[kind], before ? 'PUT' : 'POST', body);
  const after = await request(`${paths[kind]}/${id}`);
  if (!after || after.applicationId !== applicationId)
    throw new Error('Artifact readback scope differs');
  const contentFields =
    kind === 'page'
      ? ['pageDefinition', 'dataStructure']
      : kind === 'api'
        ? ['dataOptDescJson', 'schemaProps', 'extProps']
        : ['flowJsonDesc'];
  for (const field of contentFields) {
    const expected = (body as any)[field];
    const actual = typeof after[field] === 'string' ? JSON.parse(after[field]) : after[field];
    if (!isDeepStrictEqual(actual, expected)) throw new Error(`${id}: ${field} readback differs`);
  }
  item.verified = true;
  item.state = 'draft-saved';
  item.remoteHash = hash(JSON.stringify(after));
  await checkpoint();
}
report.completed = true;
report.note = apply
  ? 'Platform drafts saved and content verified; business execution and M6 acceptance remain pending.'
  : 'Read-only inventory; no artifacts were written.';
await checkpoint();
console.log(JSON.stringify(report, null, 2));
