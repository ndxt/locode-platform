import assert from 'node:assert/strict';
import { createHash, randomUUID } from 'node:crypto';
import { readFile, writeFile } from 'node:fs/promises';
import { basename, dirname, isAbsolute, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

// Independent GET-only plan observation. Does not read/modify the native ledger,
// publish artifacts, send a model request, or write the manifest/source document.
const sha256 = (value) => createHash('sha256').update(value).digest('hex');
const normalized = (value) => String(value ?? '').normalize('NFKC').toLowerCase()
  .replace(/[\p{P}\p{Z}\s`*_]/gu, '');
const object = (value) => value !== null && typeof value === 'object' && !Array.isArray(value);
const nonempty = (value) => typeof value === 'string' && value.trim().length > 0;
const unique = (values) => [...new Set(values)];

export function parseFrozenDefinition(source) {
  const groups = { requirements: [], subchecks: [], targets: [] };
  let section;
  for (const line of source.split(/\r?\n/)) {
    const heading = /^##\s+(\d+)\./.exec(line);
    if (heading) section = heading[1];
    if (!/^\s*\|/.test(line)) continue;
    const cells = line.trim().split('|').slice(1, -1).map((cell) => cell.trim());
    const [id, criterion, evidence] = cells;
    const kind = /^R\d{2}-\d{2}$/.test(id) ? 'subchecks'
      : /^R\d{2}$/.test(id) ? 'requirements' : /^T\d{2}$/.test(id) ? 'targets' : null;
    if (kind && section === { requirements: '2', subchecks: '3', targets: '1' }[kind])
      groups[kind].push({ id, criterion, ...(evidence ? { evidence } : {}) });
  }
  for (const [kind, expected] of [['requirements', 12], ['subchecks', 41], ['targets', 15]]) {
    assert.equal(groups[kind].length, expected, `Frozen ${kind} denominator differs`);
    assert.equal(unique(groups[kind].map((row) => row.id)).length, expected,
      `Duplicate frozen ${kind} identity`);
  }
  return groups;
}

function occurrences(source, id) {
  const lines = source.split(/\r?\n/);
  const pattern = new RegExp(`(?<![A-Za-z0-9-])${id}(?![A-Za-z0-9-])`);
  return lines.flatMap((line, index) => {
    if (!pattern.test(line)) return [];
    const following = [];
    for (let next = index + 1; next < Math.min(lines.length, index + 5); next++) {
      if (/(?<![A-Za-z0-9-])(?:R\d{2}(?:-\d{2})?|T\d{2})(?![A-Za-z0-9-])/.test(lines[next])) break;
      following.push(lines[next]);
    }
    return [{ line: index + 1, text: [line, ...following].join('\n') }];
  });
}

function compareRow(source, expected, criterion) {
  const actual = occurrences(source, expected.id);
  const text = [...actual.map((entry) => entry.text), ...(criterion ? [criterion] : [])];
  const preserved = text.some((value) => normalized(value).includes(normalized(expected.criterion)));
  return {
    id: expected.id, expectedCriterion: expected.criterion,
    ...(expected.evidence ? { expectedEvidenceOrTargets: expected.evidence } : {}),
    actualOccurrences: actual, ...(criterion !== undefined ? { actualCriterion: criterion } : {}),
    result: !actual.length ? 'failed' : preserved ? 'passed' : 'unverified',
    reason: !actual.length ? 'Frozen ID is absent.' : preserved
      ? 'Complete frozen clause preserved; this proves source text only.'
      : 'ID alone does not prove its semantics; compare the complete saved source manually.',
  };
}

function validCheck(check, sourcePath) {
  if (!object(check) || !nonempty(check.target) || check.target === sourcePath
    || typeof check.pointer !== 'string' || !/^(\/.*)?$/.test(check.pointer)) return false;
  if (Object.keys(check).some((key) => !['target', 'pointer', 'equals', 'contains', 'equalsFrom'].includes(key))) return false;
  const has = (key) => Object.hasOwn(check, key);
  if (has('equalsFrom')) {
    const ref = check.equalsFrom;
    return !has('equals') && !has('contains') && object(ref) && nonempty(ref.target)
      && typeof ref.pointer === 'string' && /^(\/.*)?$/.test(ref.pointer)
      && (ref.source === undefined || ['actual', 'identity'].includes(ref.source))
      && Object.keys(ref).every((key) => ['target', 'pointer', 'source'].includes(key));
  }
  return (has('equals') || has('contains')) && (!has('contains') || nonempty(check.contains));
}

export function analyzePlan(source, frozen, sourcePath, contractClauses = []) {
  const blocks = [...source.matchAll(/^```task-requirements\s*\r?\n([\s\S]*?)^```\s*$/gm)];
  // Detect duplicate/lone headings too, rather than ignoring an incomplete second block.
  const openings = [...source.matchAll(/^```task-requirements\s*$/gm)].length;
  const issues = [];
  let rows = [];
  if (blocks.length !== 1 || openings !== 1) issues.push('Exactly one complete task-requirements block required.');
  else {
    try {
      const parsed = JSON.parse(blocks[0][1]);
      if (!object(parsed) || !Array.isArray(parsed.requirements)) throw new Error();
      rows = parsed.requirements;
      if (rows.length !== 12) issues.push('Machine requirement denominator must be exactly 12.');
      for (const row of rows) {
        if (!object(row) || !nonempty(row.id) || !nonempty(row.criterion) || !Array.isArray(row.checks)
          || row.checks.length > 100 || !row.checks.every((check) => validCheck(check, sourcePath))) {
          issues.push('Invalid requirement identity, criterion, checks or self-targeting source check.');
        }
      }
      const ids = rows.map((row) => row?.id);
      if (unique(ids).length !== rows.length) issues.push('Duplicate machine requirement ID.');
      const expected = frozen.requirements.map((row) => row.id);
      if (expected.some((id) => !ids.includes(id)) || ids.some((id) => !expected.includes(id)))
        issues.push('Machine requirements do not preserve R01 through R12 exactly.');
    } catch {
      issues.push('task-requirements body is not a valid JSON requirements object.');
    }
  }
  const byId = new Map(rows.filter(object).map((row) => [row.id, row]));
  const requirements = frozen.requirements.map((row) => {
    const current = byId.get(row.id);
    const comparison = compareRow(source, row, current?.criterion);
    const criterionPreserved = current && nonempty(current.criterion)
      ? normalized(current.criterion).includes(normalized(row.criterion)) : false;
    return {
      ...comparison,
      result: !current ? 'failed' : comparison.result === 'passed' && criterionPreserved
        ? 'passed' : comparison.result === 'failed' ? 'failed' : 'unverified',
      reason: !current ? 'Machine requirement row absent.' : !criterionPreserved
        ? 'Frozen complete requirement must be reviewed in its machine criterion; an appendix cannot prove that criterion.'
        : comparison.reason,
      machineRowPresent: Boolean(current),
      machineCriterionExactClause: Boolean(criterionPreserved),
      checkCount: Array.isArray(current?.checks) ? current.checks.length : null,
      requirementCoverage: 'unverified',
    };
  });
  const subchecks = frozen.subchecks.map((row) => {
    const parent = byId.get(row.id.slice(0, 3));
    const criterion = nonempty(parent?.criterion) ? parent.criterion : '';
    const comparison = compareRow(source, row);
    const containsId = occurrences(criterion, row.id).length > 0;
    const retainsClause = normalized(criterion).includes(normalized(row.criterion));
    const machineCriterionComplete = containsId && retainsClause;
    return { ...comparison,
      result: comparison.result === 'passed' && !machineCriterionComplete ? 'unverified' : comparison.result,
      reason: comparison.result === 'passed' && !machineCriterionComplete
        ? 'Frozen subcheck ID and complete clause must be preserved in its parent machine criterion; an appendix cannot prove that criterion.'
        : comparison.reason,
      machineParentRequirementId: row.id.slice(0, 3),
      machineParentCriterionContainsId: containsId,
      machineParentCriterionRetainsClause: retainsClause,
      note: 'Source-body completeness and parent machine criterion completeness are both required; native binding still requires ledger evidence.' };
  });
  const targets = frozen.targets.map((row) => compareRow(source, row));
  const contract = contractClauses.map((criterion, index) => ({ id: `frozen-contract-${index + 1}`,
    expectedCriterion: criterion,
    result: normalized(source).includes(normalized(criterion)) ? 'passed' : 'unverified',
    reason: 'Frozen run-specific contract must remain explicit; paraphrases need manual comparison.' }));
  const all = [...requirements, ...subchecks, ...targets, ...contract];
  const result = issues.length || all.some((row) => row.result === 'failed') ? 'failed'
    : all.some((row) => row.result === 'unverified') ? 'unverified' : 'passed';
  return {
    result, scope: 'Saved source completeness only; no business or ledger acceptance.',
    machineBlock: { completeBlocks: blocks.length, openingFences: openings,
      result: issues.length ? 'failed' : 'passed', issues: unique(issues),
      ...(blocks.length === 1 ? { jsonTextSha256: sha256(Buffer.from(blocks[0][1], 'utf8')) } : {}),
      requirementIds: rows.map((row) => row?.id ?? null) },
    requirements, subchecks, targets, frozenRunContract: contract,
    semanticComparisonPolicy: 'Only complete normalized frozen clauses pass automatically. Paraphrases remain unverified for human comparison; ID-only text never passes semantics.',
    denominators: { requirements: 12, subchecks: 41, mainTargets: 15 },
    semanticCounts: Object.fromEntries(['passed', 'failed', 'unverified'].map((status) =>
      [status, all.filter((row) => row.result === status).length])),
    ledger: { result: 'unverified', reason: 'Native TodoWrite readback is collected independently by the root agent.' },
    businessAcceptance: 'unverified',
  };
}

export function planNodePath(node, nodes) {
  if (nonempty(node.path)) return { path: node.path, pathSource: 'native-node-path' };
  const parts = [];
  const seen = new Set();
  let current = node;
  while (current) {
    assert(!seen.has(current.id), 'Native file tree cycle');
    seen.add(current.id);
    assert(nonempty(current.name) && !/[\\/]/.test(current.name), 'Invalid native path segment');
    const name = current.type === 'file' && current.fileType === 'md' && !/\.md$/i.test(current.name)
      ? `${current.name}.md` : current.name;
    parts.unshift(name);
    if (!current.parentId) break;
    current = nodes.find((item) => item.id === current.parentId);
    assert(current, 'Missing native file tree parent');
  }
  return { path: `/workspace/${parts.join('/')}`, pathSource: 'derived-from-native-node-chain',
    note: 'Workspace path derived from actual native names/parents; not a module binding or ledger observation.' };
}

function workspacePath(value) {
  const path = value.replace(/\\/g, '/');
  assert(!path.split('/').some((segment) => segment === '.' || segment === '..'), 'Invalid native workspace path');
  return path.startsWith('/workspace/') ? path : `/workspace/${path.replace(/^\/+/, '')}`;
}

export function selectSourceCandidates(nodes, rows, applicationId, requestedPath) {
  const scopedRows = rows.filter((row) => object(row) && row.applicationId === applicationId
    && ['plan', 'requirement'].includes(row.docType) && row.deleted !== true && row.isDeleted !== true);
  const candidates = nodes.filter((node) => node.type === 'file' && node.fileType === 'md'
    && ['plan', 'requirement'].includes(node.docType)
    && workspacePath(planNodePath(node, nodes).path) === workspacePath(requestedPath))
    .map((node) => {
      const matches = scopedRows.filter((row) => row.docId === node.remoteId && row.docType === node.docType);
      return { node, path: planNodePath(node, nodes), rows: matches,
        identityResult: matches.length === 1 ? 'passed' : 'failed' };
    });
  return { scopedRows, candidates };
}

function inside(root, candidate) {
  const offset = relative(root, candidate);
  return offset === '' || (!isAbsolute(offset) && offset !== '..' && !offset.startsWith(`..${process.platform === 'win32' ? '\\' : '/'}`));
}

function summaryRow(row) {
  return Object.fromEntries(['docId', 'applicationId', 'moduleId', 'docType', 'docName',
    'docSummary', 'lastUpdateTime', 'deleted'].map((key) => [key, row[key] ?? null]));
}

export async function runPlanReadback(manifestArgument, batchArgument) {
  assert(manifestArgument && batchArgument,
    'Usage: node read-plan-source.mjs <explicit manifest path> <explicit batchRef relative to run directory>');
  const manifestPath = resolve(manifestArgument);
  const runDirectory = dirname(manifestPath);
  const manifestBytes = await readFile(manifestPath);
  const manifest = JSON.parse(manifestBytes.toString('utf8'));
  assert.equal(manifest.kind, 'local_acceptance_manifest');
  assert.equal(manifest.frozen, true);
  assert.equal(resolve(manifest.referencePolicy.actualRunDirectory), runDirectory);
  assert(/^[A-Za-z0-9_-]+$/.test(manifest.runId), 'Unsafe run identity');
  const batchPath = isAbsolute(batchArgument) ? resolve(batchArgument) : resolve(runDirectory, batchArgument);
  assert(inside(runDirectory, batchPath) && batchPath !== manifestPath, 'batchRef must be this run file');
  const batchBytes = await readFile(batchPath);
  const batch = JSON.parse(batchBytes.toString('utf8'));
  assert.equal(batch.runId, manifest.runId);
  assert(nonempty(batch.batchId), 'Actual batchId required');
  assert(nonempty(batch.allocatedPlan?.path), 'Explicit batch allocatedPlan.path required for exact source lookup');
  assert(/^[0-9a-fA-F]{32}$/.test(batch.allocatedPlan?.fileId), 'Explicit preallocated source identity required');
  const requestedSource = { path: batch.allocatedPlan.path, fileId: batch.allocatedPlan.fileId,
    docType: batch.allocatedPlan.docType ?? null, provenance: 'explicit batch allocatedPlan; not native ledger inference' };
  assert.equal(manifest.denominators.requirements, 12);
  assert.equal(manifest.denominators.requirementSubchecks, 41);
  assert.equal(manifest.denominators.currentMainTargets, 15);
  const definitionPath = resolve(runDirectory, manifest.requirements.definitionRef);
  const definitionBytes = await readFile(definitionPath);
  assert.equal(sha256(definitionBytes), manifest.requirements.definitionSha256, 'Frozen definition SHA changed');
  const frozen = parseFrozenDefinition(definitionBytes.toString('utf8'));
  assert(nonempty(manifest.draftEditContract?.contractRef), 'Frozen run contract reference required');
  const contractPath = resolve(runDirectory, manifest.draftEditContract.contractRef);
  assert(inside(runDirectory, contractPath), 'Contract must remain within run directory');
  const contractBytes = await readFile(contractPath);
  const contractClauses = contractBytes.toString('utf8').split(/\r?\n/)
    .filter((line) => /^-\s+/.test(line)).map((line) => line.replace(/^-\s+/, ''));
  assert(contractClauses.length > 0, 'Frozen run contract clauses absent');
  const origin = new URL(manifest.environment.backendOrigin);
  assert(['localhost', '127.0.0.1', '[::1]'].includes(origin.hostname), 'Local backend required');
  assert.equal(origin.protocol, 'http:');
  assert(!origin.username && !origin.password && origin.pathname === '/', 'Plain local origin required');
  assert.equal(manifest.environment.backendApiPrefix, '/apis');
  const applicationId = manifest.resourceScope.applicationId;
  assert(nonempty(applicationId), 'Actual application identity required');
  const sessionsPath = resolve('C:/Users/codef/.locode/agent-acceptance-private', manifest.runId, 'sessions.json');
  const sessions = JSON.parse(await readFile(sessionsPath, 'utf8'));
  const actor = manifest.actors.find((item) => item.role === 'developer');
  assert(actor && sessions.developer, 'Private developer session unavailable');
  assert.equal(sessions.developer.userCode, actor.userCode);
  assert.equal(sessions.developer.topUnit, manifest.environment.actualTopUnit);
  assert(nonempty(sessions.developer.token), 'Private token unavailable');
  const app = encodeURIComponent(applicationId);
  const snapshotRoute = `/app/workspace/${app}/snapshot`;
  const listRoutes = ['plan', 'requirement'].map((type) => `/app/document/list/${app}?docType=${type}`);
  const requests = [];
  const evidence = {
    kind: 'independent_requirement_source_readback', runId: manifest.runId,
    batchId: batch.batchId, batchRef: relative(runDirectory, batchPath).replace(/\\/g, '/'),
    manifestSha256: sha256(manifestBytes), batchSha256: sha256(batchBytes),
    definitionSha256: sha256(definitionBytes), contractRef: manifest.draftEditContract.contractRef,
    contractSha256: sha256(contractBytes),
    actualAgentSessionId: batch.actualAgentSessionId ?? null,
    traceIds: Array.isArray(batch.traceIds) ? batch.traceIds : [],
    runIdNative: batch.runIdNative ?? null,
    observedAt: new Date().toISOString(), method: 'GET-only', applicationId,
    evaluationModuleId: manifest.resourceScope.moduleId, actorUserCode: actor.userCode,
    scopeNote: 'Plan is an auxiliary application document; its actual null module does not change the 15 business targets.',
    requestedSource, requests, plans: [], businessAcceptance: 'unverified',
    nativeLedger: { result: 'unverified', evidenceRef: null, reason: 'Not read or inferred by this script.' },
  };
  const outputStem = `${basename(batchPath, '.json')}-plan-source-readback-${Date.now()}-${randomUUID().slice(0, 8)}`;
  async function get(route) {
    assert(route === snapshotRoute || listRoutes.includes(route) || /^\/app\/document\/[0-9a-fA-F]{32}$/.test(route), 'Route outside GET-only allowlist');
    const observation = { route, observedAt: new Date().toISOString(), method: 'GET' };
    requests.push(observation);
    const response = await fetch(origin.origin + '/apis' + route, {
      method: 'GET', headers: { 'x-auth-token': sessions.developer.token, Accept: 'application/json' },
      redirect: 'error', signal: AbortSignal.timeout(15000),
    });
    observation.httpStatus = response.status;
    observation.etag = response.headers.get('etag');
    const payload = await response.json();
    observation.businessCode = payload?.code ?? null;
    assert(response.ok && payload?.code === 0, 'Native GET did not return success');
    return payload.data;
  }
  try {
    evidence.before = await get(snapshotRoute);
    assert.equal(evidence.before.applicationId, applicationId);
    const rows = [];
    const byType = {};
    for (const route of listRoutes) {
      const list = await get(route);
      assert(Array.isArray(list), 'Native document array required');
      byType[route.endsWith('=plan') ? 'plan' : 'requirement'] = list.length;
      rows.push(...list);
    }
    const nodes = evidence.before.fileTree?.nodes;
    assert(Array.isArray(nodes), 'Native fileTree.nodes required');
    const { scopedRows, candidates } = selectSourceCandidates(nodes, rows, applicationId, requestedSource.path);
    evidence.documentList = { returnedCount: rows.length, returnedCountsByType: byType,
      actualApplicationDocumentCounts: Object.fromEntries(['plan', 'requirement'].map((type) =>
        [type, scopedRows.filter((row) => row.docType === type).length])),
      scopeFiltering: 'Filter actual applicationId and both Markdown docTypes locally; locate exact frozen path and join node.remoteId to row.docId/type.',
      excludedRows: rows.filter((row) => !scopedRows.includes(row)).map(summaryRow), rows: scopedRows.map(summaryRow),
      uniqueCandidateResult: candidates.length === 1 ? 'passed' : 'failed' };
    evidence.sourcePresence = { exactPathCandidateCount: candidates.length,
      result: candidates.length === 1 ? 'passed' : 'failed',
      code: candidates.length === 0 ? 'source-absent' : candidates.length === 1 ? 'source-present' : 'source-ambiguous',
      note: 'A requirement-typed Markdown at this path is present source; a plan-only empty list does not prove source absence.' };
    evidence.sourceCandidates = candidates.map((candidate) => ({ remoteId: candidate.node.remoteId,
      docType: candidate.node.docType, ...candidate.path, identityResult: candidate.identityResult,
      nativeNode: candidate.node, matchingDocumentRows: candidate.rows.map(summaryRow) }));
    assert(candidates.length <= 20, 'Unexpected source count exceeds bounded read');
    for (const candidate of candidates.filter((item) => item.identityResult === 'passed')) {
      const row = candidate.rows[0];
      assert(/^[0-9a-fA-F]{32}$/.test(row.docId), 'Native document ID must be UUID32');
      const matches = nodes.filter((node) => node.type === 'file' && node.remoteId === row.docId);
      const node = matches.length === 1 ? matches[0] : null;
      const path = candidate.path;
      const source = await get(`/app/document/${row.docId}`);
      assert.equal(typeof source, 'string', 'Native plan body must be text');
      const sourceBytes = Buffer.from(source, 'utf8');
      const sourceFile = `${outputStem}-${row.docId}.source.md`;
      await writeFile(resolve(runDirectory, sourceFile), sourceBytes, { flag: 'wx' });
      evidence.plans.push({ remoteId: row.docId, applicationId: row.applicationId,
        docType: row.docType,
        moduleId: row.moduleId ?? null, moduleIdPresence: Object.hasOwn(row, 'moduleId') ? 'native-field' : 'native-omitted-null',
        ...path, nativeNode: node, nodeMatchCount: matches.length,
        requestedSourceComparison: { preallocatedFileId: requestedSource.fileId, actualRemoteId: row.docId,
          fileIdMatches: row.docId === requestedSource.fileId, expectedDocType: requestedSource.docType,
          actualDocType: row.docType, docTypeMatches: row.docType === requestedSource.docType,
          note: 'Record the actual host-saved identity/type without changing, renaming, copying or replaying the source.' },
        sourceRef: sourceFile, sourceSha256: sha256(sourceBytes), sourceUtf8Bytes: sourceBytes.length,
        sourceHashPolicy: 'SHA-256 of the complete GET data string encoded as UTF-8; no added newline or normalization.',
        sourceBodyComplete: true, analysis: analyzePlan(source, frozen, requestedSource.path, contractClauses) });
    }
  } catch (error) {
    evidence.observationFailure = { result: 'unavailable', code: error instanceof assert.AssertionError ? 'SOURCE_ASSERTION_FAILED' : 'GET_OR_LOCAL_EVIDENCE_UNAVAILABLE',
      note: 'No raw network, private session, response or credential error is emitted.' };
  } finally {
    try {
      evidence.after = await get(snapshotRoute);
      assert.equal(evidence.after.applicationId, applicationId);
    } catch {
      evidence.afterSnapshotFailure = 'unavailable';
    }
  }
  const before = evidence.before;
  const after = evidence.after;
  evidence.stableSnapshot = Boolean(before && after
    && ['revision', 'projectRevision', 'generation'].every((key) =>
      typeof before[key] === 'string' && /^\d+$/.test(before[key]) && typeof after[key] === 'string' && /^\d+$/.test(after[key]))
    && before.revision === after.revision
    && before.projectRevision === after.projectRevision && before.generation === after.generation);
  for (const plan of evidence.plans) {
    const afterMatches = after?.fileTree?.nodes?.filter((node) => node.type === 'file' && node.remoteId === plan.remoteId) ?? [];
    plan.afterNativeNode = afterMatches.length === 1 ? afterMatches[0] : null;
    plan.stableIdentityAndContentRevision = Boolean(plan.nativeNode && plan.afterNativeNode
      && nonempty(plan.nativeNode.contentRevision) && nonempty(plan.nativeNode.nodeRevision)
      && plan.nativeNode.id === plan.afterNativeNode.id
      && plan.nativeNode.contentRevision === plan.afterNativeNode.contentRevision
      && plan.nativeNode.nodeRevision === plan.afterNativeNode.nodeRevision);
    plan.freshness = evidence.stableSnapshot && plan.stableIdentityAndContentRevision ? 'current' : 'unknown';
  }
  evidence.sourceIntegrityResult = evidence.observationFailure || !evidence.stableSnapshot ? 'unavailable'
    : evidence.documentList?.uniqueCandidateResult !== 'passed' || evidence.plans.length !== 1
      || evidence.sourceCandidates.some((candidate) => candidate.identityResult !== 'passed')
      || evidence.plans.some((plan) => plan.nodeMatchCount !== 1 || plan.analysis.result === 'failed') ? 'failed'
    : evidence.plans.some((plan) => plan.freshness !== 'current' || plan.analysis.result !== 'passed') ? 'unverified' : 'passed';
  evidence.resultScope = 'Auxiliary saved source completeness/freshness only. Native requirementSource/ledger binding and all business acceptance stay unverified.';
  const body = JSON.stringify(evidence, null, 2) + '\n';
  const output = resolve(runDirectory, `${outputStem}.json`);
  await writeFile(output, body, { flag: 'wx' });
  const report = { output, sha256: sha256(Buffer.from(body, 'utf8')), batchId: batch.batchId,
    sourceIntegrityResult: evidence.sourceIntegrityResult, stableSnapshot: evidence.stableSnapshot,
    workspaceRevisionBefore: before?.revision ?? null, workspaceRevisionAfter: after?.revision ?? null,
    sourcePresence: evidence.sourcePresence,
    plans: evidence.plans.map((plan) => ({ remoteId: plan.remoteId, path: plan.path, moduleId: plan.moduleId, docType: plan.docType,
      requestedSourceComparison: plan.requestedSourceComparison,
      sourceRef: plan.sourceRef, sourceSha256: plan.sourceSha256, semanticResult: plan.analysis.result, freshness: plan.freshness })),
    ledger: 'unverified', businessAcceptance: 'unverified' };
  console.log(JSON.stringify(report));
  return evidence;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    const evidence = await runPlanReadback(process.argv[2], process.argv[3]);
    if (evidence.sourceIntegrityResult !== 'passed') process.exitCode = 2;
  } catch {
    console.error('Plan grader initialization failed; verify explicit manifest/batchRef, frozen definitions and private session locally. No credentials printed.');
    process.exitCode = 1;
  }
}
