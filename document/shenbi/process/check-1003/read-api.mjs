import assert from 'node:assert/strict';
import { createHash, randomUUID } from 'node:crypto';
import { readFile, realpath, writeFile } from 'node:fs/promises';
import { basename, dirname, isAbsolute, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

// Independent grader, never an artifact writer or model caller.
// node read-api.mjs <run-manifest.json> <registered-batch.json> <T03=actualId,T04=actualId,...>
// Register actual nativeId/fileId in this run and batch first. Missing IDs fail admission
// before reading private sessions or making requests. All seven API slots remain in evidence.
// Reads: canonical draft, publication, workspace identity, dynamic ApiDocView, A/B/U MCP
// pages/full tools, developer permission inventory and actor-role/target-grant projections.
// Every HTTP call uses an exact metadata GET allowlist, localhost, and redirect:error.
// PublicationDigest and ApiDefinitionDigest are distinct native algorithms. Neither is
// this grader's SHA-256(canonical JSON). No fake/run/gateway/debug/publish/commit calls.
// Stable before/after observations are not a transactional snapshot. OpenAPI rendering,
// static graph validation, semantic/business execution, fake execution and zero-write
// verification need separate evidence; this report never completes C01 or an API target.
// Imports are side-effect-free so offline fixtures can exercise admission and projections.

export const API_TARGETS = ['T03', 'T04', 'T05', 'T06', 'T07', 'T08', 'T09'];
const ROLES = ['developer', 'applicant', 'approver', 'unauthorized'];
const MCP_ROLES = ROLES.slice(1);
const object = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const text = (v) => typeof v === 'string' && v.trim().length > 0;
const owns = (v, k) => Object.hasOwn(v, k);
const unique = (values) => new Set(values).size === values.length;
const id = (v) =>
  text(v) && /^[A-Za-z0-9_-]{1,80}$/.test(v) && !/^(pending|undefined|null)$/i.test(v);
const enc = encodeURIComponent;
export const sha256 = (bytes) => createHash('sha256').update(bytes).digest('hex');
export const canonicalJson = (value) =>
  JSON.stringify(value, (_key, item) =>
    object(item)
      ? Object.fromEntries(
          Object.keys(item)
            .sort()
            .map((key) => [key, item[key]]),
        )
      : item,
  );
const same = (a, b) => a !== undefined && b !== undefined && canonicalJson(a) === canonicalJson(b);
const pick = (value, keys) =>
  Object.fromEntries(keys.filter((k) => owns(value, k)).map((k) => [k, value[k]]));
const inside = (parent, child) => {
  const diff = relative(parent, child);
  return (
    diff !== '' &&
    !isAbsolute(diff) &&
    diff !== '..' &&
    !diff.startsWith('..\\') &&
    !diff.startsWith('../')
  );
};
const fail = (message) => {
  throw new Error(message);
};

export function parseSelection(argument) {
  assert(
    text(argument),
    'Explicit T03..T09=actualAPIId selection required; API denominator remains 7',
  );
  const entries = argument.split(',').map((entry) => entry.split('='));
  assert(
    entries.length <= 7 &&
      entries.every(
        ([target, value, extra]) =>
          API_TARGETS.includes(target) && id(value) && extra === undefined,
      ),
    'Selection must contain only explicit T03..T09=actualAPIId pairs',
  );
  assert(
    unique(entries.map(([target]) => target)) && unique(entries.map(([, value]) => value)),
    'Duplicate API target or actual identity',
  );
  return entries.map(([targetId, optApiId]) => ({ targetId, optApiId }));
}

export function validateInvocation(manifest, batch, manifestPath, batchPath, selection) {
  assert.equal(manifest.kind, 'local_acceptance_manifest');
  assert.equal(manifest.frozen, true, 'Frozen current run required');
  assert(/^local-\d{8}-\d{6}-[a-z0-9]+$/.test(manifest.runId), 'Invalid local run identity');
  const runDirectory = dirname(resolve(manifestPath));
  assert.equal(basename(manifestPath), 'run-manifest.json');
  assert.equal(basename(runDirectory), manifest.runId);
  assert.equal(runDirectory, resolve(manifest.referencePolicy.actualRunDirectory));
  assert(inside(resolve(manifest.referencePolicy.actualRepositoryRoot), runDirectory));
  assert(inside(runDirectory, resolve(batchPath)), 'Batch reference must be inside current run');
  assert(
    manifest.batches?.some(
      (entry) =>
        text(entry.evidenceRef) && resolve(runDirectory, entry.evidenceRef) === resolve(batchPath),
    ),
    'Batch must be registered in manifest',
  );
  assert.equal(batch.runId, manifest.runId);
  assert(text(batch.batchId));
  assert.equal(batch.actualAgentSessionId, manifest.model.agentSessionId);
  assert(
    Array.isArray(batch.traceIds) &&
      batch.traceIds.length > 0 &&
      unique(batch.traceIds) &&
      batch.traceIds.every((trace) => manifest.model.traceIds.includes(trace)),
    'Batch trace binding missing',
  );
  for (const [key, count] of [
    ['currentApis', 7],
    ['currentMainTargets', 15],
    ['requirements', 12],
    ['requirementSubchecks', 41],
  ])
    assert.equal(manifest.denominators[key], count, 'Frozen denominator changed');
  assert.equal(manifest.environment.backendApiPrefix, '/apis');
  for (const [key, value] of Object.entries(manifest.environment).filter(([key]) =>
    /Origin$/.test(key),
  )) {
    const origin = new URL(value);
    assert(
      origin.hostname === 'localhost' &&
        ['http:', 'https:'].includes(origin.protocol) &&
        !origin.username &&
        !origin.password &&
        origin.pathname === '/' &&
        !origin.search &&
        !origin.hash,
      `Plain localhost origin required: ${key}`,
    );
  }
  const { applicationId, moduleId } = manifest.resourceScope;
  const topUnit = manifest.environment.actualTopUnit;
  assert(id(applicationId) && id(moduleId) && id(topUnit), 'Actual local resource scope required');
  assert(
    Array.isArray(selection) &&
      selection.length > 0 &&
      selection.length <= 7 &&
      unique(selection.map((row) => row.targetId)) &&
      unique(selection.map((row) => row.optApiId)),
  );
  const targets = API_TARGETS.map((targetId) => {
    const matches = manifest.artifacts.filter((artifact) => artifact.targetId === targetId);
    assert.equal(matches.length, 1, 'Seven unique API artifact slots required');
    const selected = selection.find((row) => row.targetId === targetId);
    const artifact = matches[0];
    assert(/-api$/.test(artifact.kind), 'API target kind required');
    if (selected) {
      assert(id(selected.optApiId) && API_TARGETS.includes(selected.targetId));
      assert(batch.mainTargetIds?.includes(targetId), 'Selected API outside registered batch');
      assert.equal(
        artifact.nativeId,
        selected.optApiId,
        'Explicit actual ID must match registered nativeId; no fallback',
      );
      assert(id(artifact.fileId), 'Registered actual workspace file identity required');
      assert.equal(
        manifest.artifacts.filter((a) => a.nativeId === selected.optApiId).length,
        1,
        'Native API identity collides with another target',
      );
    }
    return {
      targetId,
      kind: artifact.kind,
      nativeId: artifact.nativeId ?? null,
      fileId: artifact.fileId ?? null,
      registeredRevision: artifact.revision ?? null,
      registeredDigest: artifact.digest ?? null,
      selected: Boolean(selected),
      result: 'unverified',
    };
  });
  assert(
    selection.every((row) =>
      targets.some((target) => target.targetId === row.targetId && target.selected),
    ),
  );
  const actors = ROLES.map((role) => {
    const matches = manifest.actors.filter((actor) => actor.role === role);
    assert.equal(matches.length, 1, 'Four unique actual actors required');
    const actor = matches[0];
    assert(
      text(actor.username) && id(actor.userCode) && actor.topUnit === topUnit,
      'Actual actor identity incomplete',
    );
    return pick(actor, ['role', 'username', 'userCode', 'topUnit']);
  });
  assert(
    unique(actors.map((actor) => actor.userCode)),
    'Actors must have distinct actual identities',
  );
  return {
    runDirectory,
    applicationId,
    moduleId,
    topUnit,
    targets,
    actors,
    backendOrigin: new URL(manifest.environment.backendOrigin).origin,
  };
}

export function validateSessions(context, sessions) {
  for (const actor of context.actors) {
    const session = sessions[actor.role];
    assert(
      object(session) && text(session.token),
      'Existing private session required; no automatic login',
    );
    for (const field of ['username', 'userCode', 'topUnit'])
      assert.equal(session[field], actor[field], 'Private session actor/tenant mismatch');
  }
}

export function resolveApiNode(snapshot, target, context) {
  assert(
    object(snapshot) &&
      snapshot.applicationId === context.applicationId &&
      Array.isArray(snapshot.fileTree?.nodes),
  );
  const nodes = snapshot.fileTree.nodes;
  const candidates = nodes.filter(
    (node) => node.id === target.fileId || node.remoteId === target.fileId,
  );
  assert.equal(candidates.length, 1, 'Registered API workspace identity is absent or ambiguous');
  const node = candidates[0];
  const nativeMatches = nodes.filter(
    (candidate) => candidate.id === target.nativeId || candidate.remoteId === target.nativeId,
  );
  assert(
    nativeMatches.length === 1 && nativeMatches[0] === node,
    'Registered workspace fileId and nativeId do not uniquely identify the same API node',
  );
  assert(
    node.type === 'file' && node.fileType === 'api' && node.remoteId === target.nativeId,
    'Native API remoteId/type mismatch',
  );
  if (owns(node, 'moduleId'))
    assert.equal(node.moduleId, context.moduleId, 'API workspace module mismatch');
  return pick(node, [
    'id',
    'remoteId',
    'type',
    'fileType',
    'moduleId',
    'path',
    'name',
    'contentRevision',
    'nodeRevision',
  ]);
}

export function canonicalDraft(draft, actualId, context) {
  assert(
    object(draft) &&
      draft.optApiId === actualId &&
      draft.applicationId === context.applicationId &&
      draft.moduleId === context.moduleId &&
      draft.topUnit === context.topUnit,
    'Native draft identity/scope mismatch',
  );
  let ext = draft.extProps;
  if (ext === undefined || ext === null || ext === '') ext = {};
  else if (typeof ext === 'string') {
    try {
      ext = JSON.parse(ext);
    } catch {
      fail('Malformed canonical extProps');
    }
  }
  assert(object(ext), 'Canonical extProps must be an object');
  const metadata = {
    ...pick(ext, ['params', 'requestBody', 'responses']),
    ...pick(draft, ['optDesc', 'fakeData']),
  };
  return {
    identity: pick(draft, ['optApiId', 'applicationId', 'moduleId', 'topUnit']),
    config: pick(draft, [
      'optName',
      'taskType',
      'routeUrl',
      'contentRevision',
      'optStatus',
      'isDeleted',
      'publishTime',
    ]),
    canonicalMetadata: metadata,
    fieldPresence: Object.fromEntries(
      ['params', 'requestBody', 'responses', 'optDesc', 'fakeData'].map((key) => [
        key,
        owns(metadata, key),
      ]),
    ),
    executionDeclaration: ext['x-agent']?.execution ?? null,
    draftCanonicalJsonSha256: sha256(canonicalJson(draft)),
    graph: {
      present: owns(draft, 'dataOptDescJson'),
      sha256: owns(draft, 'dataOptDescJson') ? sha256(canonicalJson(draft.dataOptDescJson)) : null,
      staticValidation: 'unverified',
      bodyCopied: false,
    },
  };
}

export function parseDocumentFakeData(value) {
  if (value === null || value === undefined || (typeof value === 'string' && !value.trim()))
    return null;
  if (typeof value === 'string' && /^[\[{]/.test(value.trim())) {
    try {
      return JSON.parse(value.trim());
    } catch {
      return value;
    }
  }
  return value; // Native ApiDocAssembler preserves scalar strings, including 'null'/'true'.
}

export function nativePublishTimeValid(value) {
  return typeof value === 'number'
    ? Number.isFinite(value) && value >= 0
    : text(value) && Number.isFinite(Date.parse(value));
}

export function compareDocument(draft, doc, publicationBefore, publicationAfter) {
  const stablePublication = Boolean(
    publicationBefore && publicationAfter && same(publicationBefore, publicationAfter),
  );
  const currentPublished = Boolean(
    stablePublication &&
    publicationAfter.status === 'published' &&
    publicationAfter.hasPublishedVersion === true &&
    text(publicationAfter.draftDigest) &&
    publicationAfter.draftDigest === publicationAfter.publishedDigest &&
    nativePublishTimeValid(publicationAfter.publishTime),
  );
  const identity = Boolean(
    doc &&
    doc.optApiId === draft.identity.optApiId &&
    doc.applicationId === draft.identity.applicationId &&
    doc.moduleId === draft.identity.moduleId,
  );
  const metadata = draft.canonicalMetadata;
  const fields = {
    params: 'parameters',
    requestBody: 'requestBody',
    responses: 'responses',
    optDesc: 'optDesc',
    fakeData: 'fakeData',
  };
  return {
    stablePublication,
    currentPublished,
    dynamicDocumentIdentity: doc ? identity : null,
    canonicalFieldAgreement: Object.fromEntries(
      Object.entries(fields).map(([key, docKey]) => [
        key,
        currentPublished && identity && owns(metadata, key) && owns(doc, docKey)
          ? same(
              key === 'fakeData' ? parseDocumentFakeData(metadata[key]) : metadata[key],
              doc[docKey],
            )
          : null,
      ]),
    ),
    parameterNormalization:
      'Only exact canonical params agree; native name/label/note/map fallback never proves authored canonical descriptions.',
    semanticAcceptance: null,
    businessRuntimeAcceptance: null,
    fakeRuntimeAcceptance: null,
  };
}

// Match the active native MCP projection, preserving constraints and the whole body envelope.
const FIELD_KEYS = [
  'type',
  'format',
  'enum',
  'const',
  'items',
  'properties',
  'additionalProperties',
  'minimum',
  'maximum',
  'exclusiveMinimum',
  'exclusiveMaximum',
  'multipleOf',
  'minLength',
  'maxLength',
  'pattern',
  'minItems',
  'maxItems',
  'uniqueItems',
  'minProperties',
  'maxProperties',
  'oneOf',
  'anyOf',
  'allOf',
  '$ref',
  '$defs',
];
export function expectedMcpProjection(metadata, taskType) {
  if (
    !Array.isArray(metadata.params) ||
    !metadata.params.every((param) => object(param) && text(param.paramName)) ||
    !Array.isArray(metadata.responses)
  )
    return {
      comparable: false,
      reason: 'Canonical parameter/response arrays missing or noncanonical',
    };
  const properties = Object.create(null);
  const required = [];
  const inputBindings = Object.create(null);
  for (const param of metadata.params) {
    if (String(param.paramIn).toLowerCase() === 'header') continue;
    assert(!owns(properties, param.paramName), 'Ambiguous duplicate MCP root argument');
    const field = pick(param, FIELD_KEYS);
    if (Array.isArray(param.required)) field.required = param.required;
    const type = text(param.type) ? param.type : 'string';
    field.type = ['number', 'integer', 'boolean', 'object', 'null', 'array'].includes(type)
      ? type
      : 'string';
    if (type === 'array' && !object(param.items)) field.items = {};
    field.description = text(param.description) ? param.description : param.paramName;
    if (param.defaultValue !== null && param.defaultValue !== undefined)
      field.default = param.defaultValue;
    properties[param.paramName] = field;
    if (param.required === true || String(param.paramIn).toLowerCase() === 'path')
      required.push(param.paramName);
    const location = text(param.paramIn)
      ? param.paramIn
      : owns(param, 'name') && taskType?.toUpperCase() !== 'G'
        ? 'body'
        : 'query';
    inputBindings[param.paramName] = { in: location, name: param.paramName };
  }
  if (object(metadata.requestBody?.schema)) {
    assert(!owns(properties, 'body'), 'Canonical body argument collision');
    properties.body = metadata.requestBody.schema;
    if (metadata.requestBody.required === true) required.push('body');
    inputBindings.body = { in: 'body', wholeBody: true };
  }
  const response = metadata.responses.find(
    (row) => object(row) && String(row.statusCode ?? '').startsWith('2'),
  );
  return {
    comparable: true,
    inputSchema: {
      type: 'object',
      properties,
      ...(required.length ? { required } : {}),
    },
    inputBindings,
    outputSchema: object(response?.schema) ? response.schema : null,
  };
}

export function compareMcp(draft, tool, context) {
  if (!tool)
    return {
      observed: false,
      identity: null,
      inputSchema: null,
      outputSchema: null,
      inputBindings: null,
    };
  const meta = tool._meta;
  const identity = Boolean(
    meta &&
    meta.optApiId === draft.identity.optApiId &&
    meta.applicationId === context.applicationId &&
    meta.moduleId === context.moduleId &&
    meta.runUrl === `/dde/run/${draft.identity.optApiId}`,
  );
  let expected;
  try {
    expected = expectedMcpProjection(draft.canonicalMetadata, draft.config.taskType);
  } catch {
    expected = {
      comparable: false,
      reason: 'Canonical input projection is ambiguous',
    };
  }
  return {
    observed: true,
    identity,
    inputSchema:
      expected.comparable && identity ? same(expected.inputSchema, tool.inputSchema) : null,
    outputSchema:
      expected.comparable && identity
        ? same(expected.outputSchema, tool.outputSchema ?? null)
        : null,
    inputBindings:
      expected.comparable && identity ? same(expected.inputBindings, meta.inputBindings) : null,
    projectionComparable: expected.comparable,
    projectionLimitation: expected.reason ?? null,
    definitionDigest: meta?.definitionDigest ?? null,
    definitionDigestAlgorithm: 'native ApiDefinitionDigest v2',
    digestComparedToPublication: false,
    allErrorResponsesRepresentedByMcp: false,
    executionEffectsVerified: false,
    runtimePermission: 'unverified',
  };
}

export async function readCatalog(readPage, context, maxPages = 1000) {
  const tools = [];
  const pages = [];
  let cursor = null;
  let totalCount;
  for (let pageNumber = 0; pageNumber < maxPages; pageNumber++) {
    const page = await readPage(cursor);
    assert(
      object(page) &&
        Array.isArray(page.tools) &&
        Number.isSafeInteger(page.totalCount) &&
        page.totalCount >= 0 &&
        page.returnedCount === page.tools.length,
      'Malformed native MCP page',
    );
    if (totalCount === undefined) totalCount = page.totalCount;
    assert.equal(page.totalCount, totalCount, 'MCP total changed during pagination');
    const ids = page.tools.map((tool) => tool?._meta?.optApiId);
    assert(ids.every(id) && unique(ids), 'MCP page has missing or duplicate actual IDs');
    for (let i = 0; i < page.tools.length; i++) {
      const tool = page.tools[i];
      assert(
        tool._meta.topUnit === context.topUnit &&
          tool._meta.applicationId === context.applicationId &&
          tool._meta.moduleId === context.moduleId,
        'MCP tool escaped actual tenant/application/module scope',
      );
      const previous = i ? ids[i - 1] : cursor;
      assert(previous === null || ids[i] > previous, 'MCP cursor ordering is not strict');
      assert(
        !tools.some((old) => old._meta.optApiId === ids[i]),
        'Duplicate MCP tool across pages',
      );
      tools.push(tool);
    }
    const next = page.nextCursor ?? null;
    assert(
      next === null || (id(next) && ids.length > 0 && next === ids.at(-1) && next !== cursor),
      'MCP cursor does not identify last returned item',
    );
    pages.push({
      requestedCursor: cursor,
      totalCount: page.totalCount,
      returnedCount: page.returnedCount,
      nextCursor: next,
      actualIds: ids,
    });
    assert(tools.length <= totalCount, 'MCP total smaller than observed tools');
    if (next === null) {
      assert.equal(
        tools.length,
        totalCount,
        'Incomplete MCP catalog; denominator is not partial page count',
      );
      return {
        complete: true,
        totalCount,
        returnedCount: tools.length,
        pages,
        tools,
      };
    }
    assert(tools.length < totalCount, 'Unexpected MCP continuation after complete count');
    cursor = next;
  }
  fail('MCP pagination observation limit reached; catalog remains incomplete');
}

export function createGetter(context, sessions, requests, fetchImpl = fetch) {
  const origin = new URL(context.backendOrigin);
  assert(
    origin.hostname === 'localhost' &&
      ['http:', 'https:'].includes(origin.protocol) &&
      !origin.username &&
      !origin.password &&
      origin.pathname === '/' &&
      !origin.search &&
      !origin.hash,
    'Exact localhost metadata origin required',
  );
  validateSessions(context, sessions);
  const app = enc(context.applicationId);
  const scopeQuery = new URLSearchParams({
    topUnit: context.topUnit,
    applicationId: context.applicationId,
  });
  const fixed = new Set([
    '/sys/auth/currentUser',
    '/sys/auth/loginInfo',
    '/sys/auth/userTenants',
    `/app/workspace/${app}/snapshot`,
    `/dde/info/publication-status?applicationId=${app}`,
    `/dde/info/application/${app}/permissions`,
    ...context.actors.map(
      (actor) => `/sys/power/userRole/${enc(actor.userCode)}?topUnit=${enc(context.topUnit)}`,
    ),
  ]);
  for (const target of context.targets.filter((row) => row.selected)) {
    const actual = enc(target.nativeId);
    fixed.add(`/dde/info/draft/${actual}`);
    fixed.add(`/dde/meta/${actual}`);
    fixed.add(`/sys/power/rolePower/target/A/${actual}`);
    fixed.add(`/dde/meta/mcp-tools/${actual}?${scopeQuery}&detail=full`);
  }
  return async (role, route) => {
    assert(ROLES.includes(role));
    let allowed = fixed.has(route);
    if (!allowed && route.startsWith('/dde/meta/mcp-tools?')) {
      const url = new URL(route, context.backendOrigin);
      const keys = [...url.searchParams.keys()];
      allowed =
        url.pathname === '/dde/meta/mcp-tools' &&
        unique(keys) &&
        keys.every((key) =>
          ['topUnit', 'applicationId', 'moduleId', 'detail', 'limit', 'cursor'].includes(key),
        ) &&
        url.searchParams.get('topUnit') === context.topUnit &&
        url.searchParams.get('applicationId') === context.applicationId &&
        url.searchParams.get('moduleId') === context.moduleId &&
        url.searchParams.get('detail') === 'summary' &&
        url.searchParams.get('limit') === '200' &&
        (!url.searchParams.has('cursor') || id(url.searchParams.get('cursor')));
    }
    assert(allowed, 'Route outside exact metadata GET allowlist');
    const observation = {
      role,
      route,
      method: 'GET',
      observedAt: new Date().toISOString(),
    };
    const requestIndex = requests.push(observation) - 1;
    try {
      const response = await fetchImpl(context.backendOrigin + '/apis' + route, {
        method: 'GET',
        headers: {
          'x-auth-token': sessions[role].token,
          Accept: 'application/json',
        },
        redirect: 'error',
        signal: AbortSignal.timeout(15000),
      });
      observation.httpStatus = response.status;
      const bytes = await response.arrayBuffer();
      observation.responseBytes = bytes.byteLength;
      observation.responseUtf8Sha256 = sha256(Buffer.from(bytes));
      let payload;
      try {
        payload = JSON.parse(Buffer.from(bytes).toString('utf8'));
      } catch {
        observation.failure = 'NON_JSON_METADATA_RESPONSE';
        return {
          ok: false,
          data: null,
          requestIndex,
          httpStatus: observation.httpStatus,
          businessCode: null,
        };
      }
      observation.businessCode = typeof payload?.code === 'number' ? payload.code : null;
      observation.ok = response.ok && payload?.code === 0 && owns(payload, 'data');
      // Raw error text/body, cookies, auth headers and private session fields are never evidence.
      return {
        ok: observation.ok,
        data: observation.ok ? payload.data : null,
        requestIndex,
        httpStatus: observation.httpStatus,
        businessCode: observation.businessCode,
      };
    } catch {
      observation.failure = 'GET_UNAVAILABLE';
      return {
        ok: false,
        data: null,
        requestIndex,
        httpStatus: null,
        businessCode: null,
      };
    } finally {
      observation.completedAt = new Date().toISOString();
    }
  };
}

const permissionRows = (rows) => {
  assert(Array.isArray(rows), 'Native permission projection must be an array');
  return rows
    .map((row) => {
      assert(object(row));
      return {
        ...pick(row, [
          'roleCode',
          'roleName',
          'roleType',
          'topUnit',
          'applicationId',
          'userCode',
          'powerType',
          'optApiId',
          'optName',
          'moduleId',
          'publishedModuleId',
          'draftDeleted',
          'publishedDeleted',
          'groupRole',
          'taskType',
          'routeUrl',
          'optDesc',
          'optScopeCodes',
          'lastUpdateTime',
          'lastUpdator',
          'expireTime',
          'obtainDate',
        ]),
        nativeRowCanonicalJsonSha256: sha256(canonicalJson(row)),
      };
    })
    .sort((a, b) => canonicalJson(a).localeCompare(canonicalJson(b)));
};
const summarySnapshot = (snapshot, context) => {
  assert(snapshot?.applicationId === context.applicationId);
  return {
    ...pick(snapshot, ['applicationId', 'revision', 'projectRevision', 'generation']),
    nodes: context.targets
      .filter((target) => target.selected)
      .map((target) => ({
        targetId: target.targetId,
        node: resolveApiNode(snapshot, target, context),
      })),
  };
};
const publicationRows = (rows) => {
  assert(
    Array.isArray(rows) &&
      rows.every((row) => object(row) && id(row.optApiId)) &&
      unique(rows.map((row) => row.optApiId)),
    'Publication inventory has missing/duplicate identities',
  );
  return rows
    .map((row) =>
      pick(row, [
        'optApiId',
        'optName',
        'status',
        'hasPublishedVersion',
        'draftDigest',
        'publishedDigest',
        'publishTime',
        'contentRevision',
      ]),
    )
    .sort((a, b) => a.optApiId.localeCompare(b.optApiId));
};

export function projectRoleGrants(roleRows, grantRows, actor, actualId) {
  assert(Array.isArray(roleRows) && Array.isArray(grantRows));
  assert(
    roleRows.every(
      (row) => id(row.roleCode) && row.userCode === actor.userCode && row.topUnit === actor.topUnit,
    ),
    'User-role projection identity mismatch',
  );
  assert(
    grantRows.every(
      (row) => id(row.roleCode) && row.powerType === 'A' && row.optApiId === actualId,
    ) && unique(grantRows.map((row) => row.roleCode)),
    'API grant projection identity mismatch',
  );
  const actorRoleCodes = [...new Set(roleRows.map((row) => row.roleCode))].sort();
  const matchingGrants = grantRows.filter((row) => actorRoleCodes.includes(row.roleCode));
  return {
    actorUserCode: actor.userCode,
    actorRoleCodes,
    targetOptApiId: actualId,
    roleAssignmentGrantObserved: matchingGrants.length > 0,
    matchingGrants: matchingGrants.map((row) => ({
      roleCode: row.roleCode,
      optScopeCodesPresent: owns(row, 'optScopeCodes'),
      optScopeCodes: row.optScopeCodes ?? null,
    })),
    scope:
      'Projection of native user-role and target/A rows; MCP directory is independently observed. This does not execute business/data authorization.',
  };
}

export async function collectApiEvidence(context, manifest, batch, get) {
  const evidence = {
    kind: 'independent_get_only_api_readback',
    runId: manifest.runId,
    batchId: batch.batchId,
    observedAt: new Date().toISOString(),
    actualAgentSessionId: batch.actualAgentSessionId,
    traceIds: batch.traceIds,
    runIdNative: batch.runIdNative ?? null,
    method: 'GET-only',
    scope: {
      applicationId: context.applicationId,
      moduleId: context.moduleId,
      topUnit: context.topUnit,
    },
    denominators: {
      apiTargets: 7,
      mainTargets: 15,
      requirements: 12,
      subchecks: 41,
    },
    result: 'unverified',
    businessAcceptance: 'unverified',
    actors: context.actors,
    targets: structuredClone(context.targets),
    limitations: [
      'GET contracts cannot prove business semantics, business authorization, fake output or zero business/workflow writes.',
      'OpenAPI consumer rendering and graph static validation were not executed.',
      'Before/after stable reads do not constitute an atomic multi-artifact transaction.',
      'Same-tenant U document readability is allowed; permission inventory is not a role grant.',
      'Native publication digest, native MCP definition digest and grader canonical JSON SHA-256 are separate algorithms.',
    ],
  };
  async function requireGet(role, route) {
    const observation = await get(role, route);
    assert(observation.ok, 'Required metadata GET unavailable');
    return observation.data;
  }
  const safe = async (fn) => {
    try {
      return { result: 'observed', data: await fn() };
    } catch {
      return {
        result: 'unavailable',
        data: null,
        reason:
          'Metadata unavailable, malformed or identity/consistency assertion failed; see request indices.',
      };
    }
  };
  // Identity is an admission condition, not an optional layer. Abort before artifact reads.
  evidence.actorReadback = [];
  for (const actor of context.actors) {
    const current = await requireGet(actor.role, '/sys/auth/currentUser');
    const login = await requireGet(actor.role, '/sys/auth/loginInfo');
    const tenants = await requireGet(actor.role, '/sys/auth/userTenants');
    assert(
      current?.userCode === actor.userCode &&
        current?.loginName === actor.username &&
        login?.topUnit === actor.topUnit &&
        (!owns(login, 'userCode') || login.userCode === actor.userCode) &&
        Array.isArray(tenants) &&
        tenants.some((tenant) => tenant.topUnit === actor.topUnit),
      'Live user/tenant mismatch',
    );
    evidence.actorReadback.push({
      role: actor.role,
      result: 'passed',
      userCode: current.userCode,
      loginName: current.loginName,
      topUnit: login.topUnit,
      tenantMembershipObserved: true,
    });
  }
  const app = enc(context.applicationId);
  // Prove native workspace identity before reading any selected draft, doc or grant.
  // A typo or foreign registered ID must not turn into an out-of-scope metadata probe.
  evidence.nativeIdentityAdmission = summarySnapshot(
    await requireGet('developer', `/app/workspace/${app}/snapshot`),
    context,
  );
  const baseQuery = {
    topUnit: context.topUnit,
    applicationId: context.applicationId,
    moduleId: context.moduleId,
    detail: 'summary',
    limit: '200',
  };
  const catalog = (role) =>
    readCatalog(
      async (cursor) =>
        requireGet(
          role,
          `/dde/meta/mcp-tools?${new URLSearchParams({ ...baseQuery, ...(cursor === null ? {} : { cursor }) })}`,
        ),
      context,
    );
  async function boundary() {
    const workspace = await safe(async () =>
      summarySnapshot(await requireGet('developer', `/app/workspace/${app}/snapshot`), context),
    );
    const publication = await safe(async () =>
      publicationRows(
        await requireGet('developer', `/dde/info/publication-status?applicationId=${app}`),
      ),
    );
    const inventory = await safe(async () =>
      permissionRows(await requireGet('developer', `/dde/info/application/${app}/permissions`)),
    );
    const userRoles = {};
    const grants = {};
    const catalogs = {};
    for (const actor of context.actors)
      userRoles[actor.role] = await safe(async () =>
        permissionRows(
          await requireGet(
            'developer',
            `/sys/power/userRole/${enc(actor.userCode)}?topUnit=${enc(context.topUnit)}`,
          ),
        ),
      );
    for (const target of context.targets.filter((target) => target.selected))
      grants[target.targetId] = await safe(async () =>
        permissionRows(
          await requireGet('developer', `/sys/power/rolePower/target/A/${enc(target.nativeId)}`),
        ),
      );
    for (const role of MCP_ROLES) catalogs[role] = await safe(() => catalog(role));
    return {
      observedAt: new Date().toISOString(),
      workspace,
      publication,
      permissionInventory: inventory,
      userRoles,
      targetGrants: grants,
      mcpCatalogs: catalogs,
    };
  }
  evidence.before = await boundary();
  for (const target of evidence.targets.filter((target) => target.selected)) {
    const actual = enc(target.nativeId);
    target.before = {
      draft: await safe(async () =>
        canonicalDraft(
          await requireGet('developer', `/dde/info/draft/${actual}`),
          target.nativeId,
          context,
        ),
      ),
      documents: {},
      mcpTools: {},
    };
    for (const role of ROLES)
      target.before.documents[role] = await get(role, `/dde/meta/${actual}`);
    for (const role of MCP_ROLES)
      target.before.mcpTools[role] = await get(
        role,
        `/dde/meta/mcp-tools/${actual}?${new URLSearchParams({ topUnit: context.topUnit, applicationId: context.applicationId })}&detail=full`,
      );
  }
  // Re-read bodies/tools, then the surrounding workspace/publication/permission boundaries.
  for (const target of evidence.targets.filter((target) => target.selected)) {
    const actual = enc(target.nativeId);
    target.after = {
      draft: await safe(async () =>
        canonicalDraft(
          await requireGet('developer', `/dde/info/draft/${actual}`),
          target.nativeId,
          context,
        ),
      ),
      documents: {},
      mcpTools: {},
    };
    for (const role of ROLES) target.after.documents[role] = await get(role, `/dde/meta/${actual}`);
    for (const role of MCP_ROLES)
      target.after.mcpTools[role] = await get(
        role,
        `/dde/meta/mcp-tools/${actual}?${new URLSearchParams({ topUnit: context.topUnit, applicationId: context.applicationId })}&detail=full`,
      );
  }
  evidence.after = await boundary();
  const stableObserved = (before, after) =>
    Boolean(
      before?.result === 'observed' &&
      after?.result === 'observed' &&
      same(before.data, after.data),
    );
  const revisions = ['revision', 'projectRevision', 'generation'];
  evidence.stableWorkspace =
    stableObserved(evidence.before.workspace, evidence.after.workspace) &&
    revisions.every(
      (key) =>
        /^\d+$/.test(evidence.before.workspace.data[key] ?? '') &&
        typeof evidence.before.workspace.data[key] === 'string',
    );
  evidence.stablePermissionInventory = stableObserved(
    evidence.before.permissionInventory,
    evidence.after.permissionInventory,
  );
  evidence.stableUserRoles = Object.fromEntries(
    ROLES.map((role) => [
      role,
      stableObserved(evidence.before.userRoles[role], evidence.after.userRoles[role]),
    ]),
  );
  evidence.stableMcpCatalogs = Object.fromEntries(
    MCP_ROLES.map((role) => [
      role,
      stableObserved(evidence.before.mcpCatalogs[role], evidence.after.mcpCatalogs[role]),
    ]),
  );
  for (const target of evidence.targets) {
    if (!target.selected) {
      target.reason =
        target.nativeId === null
          ? 'Native API identity unallocated; not requested.'
          : 'Not requested in this batch; no previous pass inherited.';
      continue;
    }
    const draft = target.after.draft.data;
    const findPublication = (side) =>
      evidence[side].publication.data?.find((row) => row.optApiId === target.nativeId) ?? null;
    target.publication = {
      before: findPublication('before'),
      after: findPublication('after'),
      digestAlgorithm: 'native ApiPublicationDigest',
      comparedToMcpDefinitionDigest: false,
    };
    target.stableDraft = stableObserved(target.before.draft, target.after.draft);
    target.stableTargetGrants = stableObserved(
      evidence.before.targetGrants[target.targetId],
      evidence.after.targetGrants[target.targetId],
    );
    const beforeNode = evidence.before.workspace.data?.nodes.find(
      (row) => row.targetId === target.targetId,
    )?.node;
    const afterNode = evidence.after.workspace.data?.nodes.find(
      (row) => row.targetId === target.targetId,
    )?.node;
    target.stableNativeIdentity = Boolean(
      beforeNode &&
      afterNode &&
      same(beforeNode, afterNode) &&
      text(beforeNode.contentRevision) &&
      text(beforeNode.nodeRevision),
    );
    target.freshness =
      evidence.stableWorkspace &&
      target.stableNativeIdentity &&
      target.stableDraft &&
      target.publication.before &&
      same(target.publication.before, target.publication.after)
        ? 'current-at-observation'
        : 'unknown';
    target.documentComparison = {};
    target.mcpComparison = {};
    target.roleGrantProjection = {};
    for (const role of ROLES) {
      const before = target.before.documents[role],
        after = target.after.documents[role];
      target.documentComparison[role] = {
        stable: Boolean(before.ok && after.ok && same(before.data, after.data)),
        comparison:
          draft && after.ok
            ? compareDocument(
                draft,
                after.data,
                target.publication.before,
                target.publication.after,
              )
            : null,
      };
    }
    for (const role of MCP_ROLES) {
      const before = target.before.mcpTools[role],
        after = target.after.mcpTools[role];
      const beforeCatalog = evidence.before.mcpCatalogs[role].data,
        afterCatalog = evidence.after.mcpCatalogs[role].data;
      const catalogPresence = afterCatalog
        ? afterCatalog.tools.some((tool) => tool._meta.optApiId === target.nativeId)
        : null;
      const listedDigest =
        afterCatalog?.tools.find((tool) => tool._meta.optApiId === target.nativeId)?._meta
          ?.definitionDigest ?? null;
      const fullDigest = after.data?._meta?.definitionDigest ?? null;
      const deniedBefore = !before.ok && (before.businessCode === 403 || before.httpStatus === 403);
      const deniedAfter = !after.ok && (after.businessCode === 403 || after.httpStatus === 403);
      target.mcpComparison[role] = {
        stableTool: Boolean(before.ok && after.ok && same(before.data, after.data)),
        stableCatalog: evidence.stableMcpCatalogs[role],
        catalogComplete: afterCatalog?.complete ?? false,
        catalogPresence,
        beforeCatalogPresence: beforeCatalog
          ? beforeCatalog.tools.some((tool) => tool._meta.optApiId === target.nativeId)
          : null,
        fullToolObserved: after.ok,
        nativeFullToolDenied: deniedAfter,
        stableNativeDenial: deniedBefore && deniedAfter,
        directoryFullAgreement:
          afterCatalog && (after.ok || deniedAfter) ? catalogPresence === after.ok : null,
        catalogDefinitionDigest: listedDigest,
        fullDefinitionDigest: fullDigest,
        catalogFullDefinitionDigestAgreement:
          text(listedDigest) && text(fullDigest) ? listedDigest === fullDigest : null,
        stableRoleMembership: evidence.stableUserRoles[role],
        stableTargetGrants: target.stableTargetGrants,
        delivery: draft && after.ok ? compareMcp(draft, after.data, context) : null,
        noToolObserved: !after.ok,
        noToolDenialReason:
          'Only request status/code establishes rejection; absence is not proof of business/fake denial.',
      };
    }
    for (const actor of context.actors)
      target.roleGrantProjection[actor.role] = await safe(async () =>
        projectRoleGrants(
          evidence.after.userRoles[actor.role].data,
          evidence.after.targetGrants[target.targetId].data,
          actor,
          target.nativeId,
        ),
      );
    target.getReadLayersResult =
      draft && target.freshness === 'current-at-observation'
        ? 'observed'
        : 'unavailable-or-unstable';
    target.staticValidation = 'unverified';
    target.openApiConsumer = 'unverified';
    target.semanticAcceptance = 'unverified';
    target.businessRuntimeAcceptance = 'unverified';
    target.fakeRuntimeAcceptance = 'unverified';
  }
  evidence.coverage = {
    denominator: 7,
    requested: context.targets.filter((target) => target.selected).length,
    unselected: context.targets.filter((target) => !target.selected).length,
    allocatedInManifest: context.targets.filter((target) => target.nativeId !== null).length,
    stableDraftReadbacks: evidence.targets.filter((target) => target.stableDraft).length,
    completedApiAcceptance: 0,
    inheritedApiPasses: 0,
  };
  evidence.completedAt = new Date().toISOString();
  return evidence;
}

export async function main(args = process.argv.slice(2)) {
  assert.equal(
    args.length,
    3,
    'Usage: read-api.mjs <explicit-run-manifest.json> <registered-batchRef> <T03=actualId,...>; denominator=7',
  );
  const manifestPath = await realpath(resolve(args[0]));
  const manifestBytes = await readFile(manifestPath);
  const manifest = JSON.parse(manifestBytes.toString('utf8'));
  const runDirectory = dirname(manifestPath);
  const batchPath = await realpath(resolve(runDirectory, args[1]));
  const batchBytes = await readFile(batchPath);
  const batch = JSON.parse(batchBytes.toString('utf8'));
  const context = validateInvocation(
    manifest,
    batch,
    manifestPath,
    batchPath,
    parseSelection(args[2]),
  );
  // The only private file read: existing sessions for this admitted run, at execution time.
  const sessions = JSON.parse(
    await readFile(
      resolve('C:/Users/codef/.locode/agent-acceptance-private', manifest.runId, 'sessions.json'),
      'utf8',
    ),
  );
  const requests = [];
  const get = createGetter(context, sessions, requests);
  const evidence = await collectApiEvidence(context, manifest, batch, get);
  evidence.manifestSha256 = sha256(manifestBytes);
  evidence.batchSha256 = sha256(batchBytes);
  evidence.batchRef = relative(runDirectory, batchPath).replace(/\\/g, '/');
  evidence.requests = requests;
  const afterManifest = await readFile(manifestPath);
  const afterBatch = await readFile(batchPath);
  evidence.registrationUnchangedDuringCollection =
    sha256(afterManifest) === sha256(manifestBytes) && sha256(afterBatch) === sha256(batchBytes);
  if (!evidence.registrationUnchangedDuringCollection)
    for (const target of evidence.targets.filter((row) => row.selected))
      target.freshness = 'unknown-registration-changed';
  let outputBody = JSON.stringify(evidence, null, 2) + '\n';
  // Refuse to persist any known session token echoed by a server, even inside contract examples.
  for (const role of ROLES)
    assert(
      !outputBody.includes(sessions[role].token),
      'Private session material echoed; evidence not written',
    );
  const outputPath = resolve(
    runDirectory,
    `${basename(batchPath, '.json')}-api-readback-${Date.now()}-${randomUUID().slice(0, 8)}.json`,
  );
  await writeFile(outputPath, outputBody, { flag: 'wx' });
  process.stdout.write(
    JSON.stringify({
      evidenceRef: relative(runDirectory, outputPath).replace(/\\/g, '/'),
      sha256: sha256(outputBody),
      apiDenominator: 7,
      requested: evidence.coverage.requested,
      result: evidence.result,
    }) + '\n',
  );
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch(() => {
    process.stderr.write(
      'API readback refused or unavailable; no raw/private error emitted. API denominator remains 7.\n',
    );
    process.exitCode = 1;
  });
}
