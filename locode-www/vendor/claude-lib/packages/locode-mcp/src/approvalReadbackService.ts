import type {
  BusinessProgressApprovalExpectation,
  BusinessProgressApprovalReadback,
} from '@local/claude-code-agent-core/browser';
import type { LocodeAcceptancePlanInput } from './acceptancePlan.js';
import { artifactDiffDigest } from './artifactDiff.js';
import type { LocodeBackendClient } from './client.js';
import { validateLocodeToolInput } from './toolInputValidation.js';
import { canonicalJson, isRecord } from './utils.js';
import { isMetadataIntegerType, readExactInteger } from './exactInteger.js';

export interface LocodeApprovalReadbackInput {
  fileId: string;
  flowInstId: string;
  nodeInstId: string;
  expected: BusinessProgressApprovalExpectation;
  acceptancePlan?: LocodeAcceptancePlanInput;
}

export function parseApprovalReadbackInput(input: unknown): LocodeApprovalReadbackInput {
  const parsed = validateLocodeToolInput('mcp__locode_flow__verify_approval', input);
  const result = parsed as unknown as LocodeApprovalReadbackInput;
  if (result.fileId !== result.expected.flowCode)
    throw new Error('Reviewed workflow file identity differs from its native flow code.');
  if (result.expected.applicantUserCode === result.expected.reviewerUserCode)
    throw new Error('Independent reviewer and applicant identities are required.');
  if (result.expected.business.keyProperty === result.expected.business.stateProperty)
    throw new Error('Business key and state must be different native properties.');
  return structuredClone(result);
}

/** Only existing authenticated native GET routes. The configured application is never tool input. */
export async function readNativeApproval(
  options: {
    client: LocodeBackendClient;
    applicationId: string;
    expectedGeneration(): string;
    moduleId?: string;
  },
  raw: unknown,
): Promise<BusinessProgressApprovalReadback> {
  const input = parseApprovalReadbackInput(raw),
    expected = input.expected;
  const enc = encodeURIComponent;
  const readFence = async () => {
    const application = await options.client.request<unknown>(
      `/app/info/${enc(options.applicationId)}`,
    );
    if (
      !isRecord(application) ||
      application.applicationId !== options.applicationId ||
      String(application.generation) !== options.expectedGeneration() ||
      typeof application.topUnit !== 'string' ||
      !application.topUnit
    )
      throw new Error('Native application, tenant or generation is unavailable or changed.');
    const [status, definition, flowJson, table] = await Promise.all([
      options.client.request<unknown>(`/flow/define/publication-status/${enc(expected.flowCode)}`),
      options.client.request<unknown>(
        `/flow/define/detail/${enc(expected.flowCode)}/${expected.flowVersion}`,
      ),
      options.client.request<unknown>(
        `/flow/define/json/${enc(expected.flowCode)}/${expected.flowVersion}`,
      ),
      options.client.request<unknown>(`/res/meta/table/${enc(expected.business.tableId)}`, {
        resourceScope: { applicationId: options.applicationId, kind: 'resource' },
      }),
    ]);
    if (
      !isRecord(status) ||
      status.flowCode !== expected.flowCode ||
      status.applicationId !== options.applicationId ||
      status.fileType !== 'flow' ||
      status.flowVersion !== expected.flowVersion ||
      status.status !== 'published' ||
      status.hasPublishedVersion !== true ||
      typeof status.publishedDigest !== 'string' ||
      !/^[a-f0-9]{64}$/.test(status.publishedDigest) ||
      status.draftDigest !== status.publishedDigest
    )
      throw new Error('The exact current workflow has no matching runnable published version.');
    if (
      !isRecord(definition) ||
      definition.flowCode !== expected.flowCode ||
      definition.flowVersion !== expected.flowVersion ||
      definition.applicationId !== options.applicationId ||
      definition.topUnit !== application.topUnit ||
      typeof definition.moduleId !== 'string' ||
      !definition.moduleId ||
      (options.moduleId && definition.moduleId !== options.moduleId)
    )
      throw new Error(
        'The native published workflow owner or version does not match the current target.',
      );
    if (
      !isRecord(flowJson) ||
      !Array.isArray(flowJson.nodeList) ||
      !flowJson.nodeList.every(isRecord)
    )
      throw new Error(
        'The published workflow definition has no authoritative node identity mapping.',
      );
    const definitions = flowJson.nodeList.filter((node) => node.nodeCode === expected.nodeCode);
    const definitionNode = definitions[0];
    if (
      definitions.length !== 1 ||
      !definitionNode ||
      typeof definitionNode.nodeId !== 'string' ||
      !definitionNode.nodeId ||
      definitionNode.nodeType !== 'C'
    )
      throw new Error('Reviewed node code does not select a unique native published node.');
    const nodeParam = parseNativeNodeParam(definitionNode.optParam);
    const rejectStrategy = isRecord(nodeParam?.approve) ? nodeParam.approve.reject : undefined;
    // This small closed-loop verifier supports immediate reject termination only. Routing or
    // return-to-start/previous-node policies need independent branch/continuation evidence.
    if (expected.approvalResult === 'reject' && rejectStrategy !== 'end')
      throw new Error('This verifier requires an explicit native reject:end terminal policy.');
    if (
      !isRecord(table) ||
      table.tableId !== expected.business.tableId ||
      table.serviceId !== expected.business.resourceId ||
      typeof table.tableName !== 'string' ||
      !table.tableName.trim()
    )
      throw new Error('Native business table identity or resource ownership is unavailable.');
    const columns = await readBusinessColumns(
      options.client,
      options.applicationId,
      expected.business.tableId,
    );
    if (
      columns.some(
        (column) =>
          column.tableId !== table.tableId ||
          typeof column.propertyName !== 'string' ||
          !/^[A-Za-z_$][A-Za-z0-9_$]*$/.test(column.propertyName),
      ) ||
      new Set(columns.map((column) => column.propertyName)).size !== columns.length
    )
      throw new Error('Native business column identity is missing or ambiguous.');
    const primary = columns.filter((column) => column.primaryKey === true);
    const primaryColumn = primary[0];
    if (
      primary.length !== 1 ||
      !primaryColumn ||
      primaryColumn.propertyName !== expected.business.keyProperty ||
      ![
        'string',
        'text',
        'integer',
        'long',
        'identity',
        'float',
        'double',
        'money',
        'boolean',
      ].includes(String(primaryColumn.fieldType))
    )
      throw new Error('Only an explicit single primitive native primary key is supported.');
    if (
      columns.filter((column) => column.propertyName === expected.business.stateProperty).length !==
      1
    )
      throw new Error('Reviewed business state property is absent from native metadata.');
    // Resource-level developer authority can come from another application: prove this app's explicit binding too.
    const resource = await readApplicationResource(
      options.client,
      options.applicationId,
      expected.business.resourceId,
    );
    if (resource.topUnit !== application.topUnit || resource.serviceType !== 'D')
      throw new Error(
        'The business database is not explicitly bound to the current native application/tenant.',
      );
    return {
      application,
      status,
      definition,
      nodeId: definitionNode.nodeId,
      nodeCode: definitionNode.nodeCode,
      ...(rejectStrategy !== undefined ? { rejectStrategy } : {}),
      table,
      columns,
      resourceIdentity: {
        serviceId: resource.serviceId,
        topUnit: resource.topUnit,
        serviceType: resource.serviceType,
      },
      keyType: primaryColumn.fieldType,
    };
  };
  const before = await readFence();
  const key = primitiveKey(expected.recordKey, String(before.keyType));
  const instanceResponse = await options.client.request<unknown>(
    `/flow/manager/instance/${enc(input.flowInstId)}`,
  );
  const instance = isRecord(instanceResponse) ? instanceResponse.flowInst : undefined;
  if (
    !isRecord(instance) ||
    instance.flowInstId !== input.flowInstId ||
    instance.applicationId !== options.applicationId ||
    instance.topUnit !== before.application.topUnit ||
    instance.flowCode !== expected.flowCode ||
    instance.flowVersion !== expected.flowVersion ||
    instance.flowOptId !== expected.recordKey ||
    instance.userCode !== expected.applicantUserCode ||
    typeof instance.instState !== 'string'
  )
    throw new Error(
      'Actual workflow instance identity, applicant or business record binding does not match.',
    );
  const nodeRows = await options.client.request<unknown>(
    `/flow/manager/instance/${enc(input.flowInstId)}/nodeList`,
  );
  if (!Array.isArray(nodeRows) || !nodeRows.every(isRecord))
    throw new Error('A complete native instance node list is required.');
  const nodes = nodeRows.filter((node) => node.nodeInstId === input.nodeInstId);
  const node = nodes[0];
  if (
    nodes.length !== 1 ||
    !node ||
    node.flowInstId !== input.flowInstId ||
    node.nodeId !== before.nodeId ||
    node.userCode !== expected.reviewerUserCode ||
    node.userCode === instance.userCode ||
    typeof node.nodeState !== 'string' ||
    typeof node.nodeOptTag !== 'string'
  )
    throw new Error(
      'Actual approval node, actor or published node identity is mismatched or ambiguous.',
    );
  const record = await options.client.request<unknown>(
    `/res/data/${enc(expected.business.tableId)}`,
    {
      resourceScope: { applicationId: options.applicationId, kind: 'resource' },
      query: { [expected.business.keyProperty]: key },
    },
  );
  if (isRecord(record) && isMetadataIntegerType(before.keyType))
    readExactInteger(
      record[expected.business.keyProperty],
      before.keyType,
      'Actual business primary key',
    );
  if (
    !isRecord(record) ||
    !primitive(record[expected.business.keyProperty]) ||
    String(record[expected.business.keyProperty]) !== expected.recordKey ||
    !Object.hasOwn(record, expected.business.stateProperty)
  )
    throw new Error('The actual bound business primary-key record or state is unavailable.');
  const after = await readFence();
  if ((await artifactDiffDigest(before)) !== (await artifactDiffDigest(after)))
    throw new Error(
      'Native application, publication, metadata or resource binding changed during approval readback.',
    );
  // Terminal rows can change independently of metadata. Re-read once; never retry a business operation.
  const [instanceAfter, nodesAfter, recordAfter] = await Promise.all([
    options.client.request<unknown>(`/flow/manager/instance/${enc(input.flowInstId)}`),
    options.client.request<unknown>(`/flow/manager/instance/${enc(input.flowInstId)}/nodeList`),
    options.client.request<unknown>(`/res/data/${enc(expected.business.tableId)}`, {
      resourceScope: { applicationId: options.applicationId, kind: 'resource' },
      query: { [expected.business.keyProperty]: key },
    }),
  ]);
  if (
    !isRecord(instanceAfter) ||
    !Array.isArray(nodesAfter) ||
    !nodesAfter.every(isRecord) ||
    canonicalJson(instanceAfter.flowInst) !== canonicalJson(instance) ||
    canonicalJson(nodesAfter.filter((row) => row.nodeInstId === input.nodeInstId)) !==
      canonicalJson(nodes) ||
    canonicalJson(recordAfter) !== canonicalJson(record)
  )
    throw new Error(
      'Native workflow, node or business record changed while collecting terminal evidence.',
    );
  // Return only actual identity/terminal fields. Unrelated business/private columns are not exposed.
  return {
    flowInstId: instance.flowInstId as string,
    instance: {
      flowInstId: instance.flowInstId as string,
      flowCode: instance.flowCode as string,
      flowVersion: instance.flowVersion as number,
      applicationId: instance.applicationId as string,
      flowOptId: instance.flowOptId as string,
      userCode: instance.userCode as string,
      instState: instance.instState,
    },
    node: {
      nodeInstId: node.nodeInstId as string,
      flowInstId: node.flowInstId as string,
      nodeCode: after.nodeCode as string,
      nodeState: node.nodeState,
      nodeOptTag: node.nodeOptTag,
      userCode: node.userCode as string,
    },
    business: {
      resourceId: after.table.serviceId as string,
      tableId: after.table.tableId as string,
      record: {
        [expected.business.keyProperty]: record[expected.business.keyProperty],
        [expected.business.stateProperty]: record[expected.business.stateProperty],
      },
    },
  };
}

async function readBusinessColumns(
  client: LocodeBackendClient,
  applicationId: string,
  tableId: string,
) {
  const columns: Record<string, unknown>[] = [];
  let total: number | undefined;
  for (let pageNo = 1; pageNo <= 10; pageNo++) {
    const page = await client.request<unknown>(`/res/meta/columns/${encodeURIComponent(tableId)}`, {
      resourceScope: { applicationId, kind: 'resource' },
      query: { pageNo, pageSize: 100 },
    });
    if (
      !isRecord(page) ||
      !Array.isArray(page.objList) ||
      !page.objList.every(isRecord) ||
      !isRecord(page.pageDesc) ||
      typeof page.pageDesc.totalRows !== 'number' ||
      !Number.isSafeInteger(page.pageDesc.totalRows) ||
      page.pageDesc.totalRows < 1 ||
      page.pageDesc.totalRows > 1000 ||
      page.objList.length > 100
    )
      throw new Error('Complete bounded native business column metadata is unavailable.');
    if (total !== undefined && total !== page.pageDesc.totalRows)
      throw new Error('Native business column total changed during pagination.');
    total = page.pageDesc.totalRows;
    columns.push(...page.objList);
    if (
      columns.some(
        (column) =>
          column.tableId !== tableId ||
          typeof column.columnName !== 'string' ||
          !column.columnName.trim(),
      ) ||
      new Set(columns.map((column) => column.columnName)).size !== columns.length
    )
      throw new Error('Native business column identity is missing, duplicated or foreign.');
    if (columns.length === total)
      return columns.sort((a, b) =>
        String(a.columnName) < String(b.columnName)
          ? -1
          : String(a.columnName) > String(b.columnName)
            ? 1
            : 0,
      );
    if (!page.objList.length || columns.length > total)
      throw new Error('Native business column pagination is incomplete or inconsistent.');
  }
  throw new Error('Native business column pagination exceeded its complete read budget.');
}

async function readApplicationResource(
  client: LocodeBackendClient,
  applicationId: string,
  resourceId: string,
) {
  const rows: Record<string, unknown>[] = [];
  let total: number | undefined;
  for (let pageNo = 1; pageNo <= 10; pageNo++) {
    const page = await client.request<unknown>(
      `/app/info/resources/services/${encodeURIComponent(applicationId)}`,
      { query: { serviceType: 'D', pageNo, pageSize: 100 } },
    );
    if (
      !isRecord(page) ||
      !Array.isArray(page.objList) ||
      !page.objList.every(isRecord) ||
      !isRecord(page.pageDesc) ||
      typeof page.pageDesc.totalRows !== 'number' ||
      !Number.isSafeInteger(page.pageDesc.totalRows) ||
      page.pageDesc.totalRows < 0 ||
      page.pageDesc.totalRows > 1000 ||
      page.objList.length > 100
    )
      throw new Error('Complete bounded native application database membership is unavailable.');
    if (total !== undefined && total !== page.pageDesc.totalRows)
      throw new Error('Application resource membership changed during pagination.');
    total = page.pageDesc.totalRows;
    rows.push(...page.objList);
    if (rows.length === total) break;
    if (!page.objList.length || rows.length > total)
      throw new Error('Native resource pagination is incomplete or inconsistent.');
  }
  const matches = rows.filter((row) => row.serviceId === resourceId);
  const resource = matches[0];
  if (
    rows.length !== total ||
    new Set(rows.map((row) => row.serviceId)).size !== rows.length ||
    matches.length !== 1 ||
    !resource
  )
    throw new Error(
      'Selected database is not uniquely and explicitly bound to the current application.',
    );
  return resource;
}

function primitive(value: unknown): value is string | number | boolean {
  return (
    typeof value === 'string' ||
    typeof value === 'boolean' ||
    (typeof value === 'number' && Number.isFinite(value))
  );
}
function parseNativeNodeParam(value: unknown): Record<string, unknown> | undefined {
  if (typeof value === 'string') {
    try {
      value = JSON.parse(value);
    } catch {
      return;
    }
  }
  return isRecord(value) ? value : undefined;
}
function primitiveKey(value: unknown, type: string): string | number | boolean {
  if (isMetadataIntegerType(type)) return readExactInteger(value, type, 'Reviewed primary key');
  if (typeof value !== 'string')
    throw new Error('Reviewed primary key does not match the native primitive column type.');
  if (['string', 'text'].includes(type)) return value;
  if (type === 'boolean') {
    if (value === 'true') return true;
    if (value === 'false') return false;
  } else {
    const numeric = Number(value);
    if (Number.isFinite(numeric) && String(numeric) === value) return numeric;
  }
  throw new Error('Reviewed primary key does not match the native primitive column type.');
}
