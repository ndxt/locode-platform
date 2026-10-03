import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { analyzePlan, parseFrozenDefinition, planNodePath, selectSourceCandidates } from './read-plan-source.mjs';

// Offline parser tests only; importing the grader never invokes HTTP or writes evidence.
const definition = await readFile(new URL('./requirements-and-cases.md', import.meta.url), 'utf8');
const frozen = parseFrozenDefinition(definition);
const path = '/workspace/test-source.md';
const rows = () => frozen.requirements.map((row) => ({ id: row.id,
  criterion: row.criterion + '\n' + frozen.subchecks.filter((child) => child.id.startsWith(`${row.id}-`))
    .map((child) => `${child.id}: ${child.criterion}`).join('\n'), checks: [] }));
const block = (requirements) => '```task-requirements\n' + JSON.stringify({ requirements }, null, 2) + '\n```\n';
const source = (requirements = rows()) => definition + '\n' + block(requirements);

test('full frozen source preserves 12/41/15 with empty checks still business-unverified', () => {
  const result = analyzePlan(source(), frozen, path);
  assert.equal(result.result, 'passed');
  assert.equal(result.requirements.length, 12);
  assert.equal(result.subchecks.length, 41);
  assert.equal(result.targets.length, 15);
  assert(result.requirements.every((row) => row.requirementCoverage === 'unverified' && row.checkCount === 0));
  assert.equal(result.businessAcceptance, 'unverified');
  assert.equal(result.ledger.result, 'unverified');
});

test('complete appendix cannot rescue title-only machine criterion', () => {
  const result = analyzePlan(source(rows().map((row) => ({ ...row, criterion: '按照原要求执行' }))), frozen, path);
  assert.equal(result.result, 'unverified');
  assert(result.requirements.every((row) => !row.machineCriterionExactClause && row.result === 'unverified'));
});

test('complete appendix cannot rescue parent machine criteria without subcheck IDs or clauses', () => {
  const requirements = frozen.requirements.map((row) => ({
    id: row.id, criterion: row.criterion, checks: [],
  }));
  const result = analyzePlan(source(requirements), frozen, path);
  assert.equal(result.result, 'unverified');
  assert(result.requirements.every((row) => row.result === 'passed'));
  assert(result.subchecks.every((row) => row.result === 'unverified'
    && !row.machineParentCriterionContainsId && !row.machineParentCriterionRetainsClause));
  assert.equal(result.ledger.result, 'unverified');
  assert.equal(result.businessAcceptance, 'unverified');
});

test('complete appendix cannot rescue a subcheck ID with an incomplete parent machine clause', () => {
  const requirements = rows();
  const subcheck = frozen.subchecks.find((row) => row.id === 'R03-02');
  const parent = requirements.find((row) => row.id === 'R03');
  parent.criterion = parent.criterion.replace(subcheck.criterion, '只核对字段名称');
  const result = analyzePlan(source(requirements), frozen, path);
  const comparison = result.subchecks.find((row) => row.id === subcheck.id);
  assert.equal(result.result, 'unverified');
  assert.equal(comparison.machineParentCriterionContainsId, true);
  assert.equal(comparison.machineParentCriterionRetainsClause, false);
  assert.equal(comparison.result, 'unverified');
  assert.equal(result.subchecks.filter((row) => row.result === 'passed').length, 40);
  assert.equal(result.ledger.result, 'unverified');
  assert.equal(result.businessAcceptance, 'unverified');
});

test('ID-only inventory never passes semantic source completeness', () => {
  const result = analyzePlan(frozen.subchecks.map((row) => row.id).join('\n')
    + '\n' + frozen.targets.map((row) => row.id).join('\n')
    + '\n' + block(rows().map((row) => ({ ...row, criterion: row.id }))), frozen, path);
  assert.equal(result.result, 'unverified');
  assert(result.subchecks.every((row) => row.result === 'unverified'));
});

test('duplicate block, duplicate R or source self-check rejects native structure', () => {
  assert.equal(analyzePlan(source() + block(rows()), frozen, path).machineBlock.result, 'failed');
  const duplicate = rows();
  duplicate[11] = { ...duplicate[10] };
  assert.equal(analyzePlan(source(duplicate), frozen, path).machineBlock.result, 'failed');
  const self = rows();
  self[0].checks = [{ target: path, pointer: '', contains: 'passed' }];
  assert.equal(analyzePlan(source(self), frozen, path).machineBlock.result, 'failed');
});

test('missing subcheck and T15 replacement cannot hide behind complete ID denominator', () => {
  const missing = source().replaceAll('R03-02', 'REMOVED03_02');
  assert.equal(analyzePlan(missing, frozen, path).subchecks.find((row) => row.id === 'R03-02').result, 'failed');
  const swapped = source().replace('五域映射文档', '修改API');
  assert.equal(analyzePlan(swapped, frozen, path).targets.find((row) => row.id === 'T15').result, 'unverified');
});

test('changed frozen rejection contract remains unverified despite generic R rows', () => {
  const result = analyzePlan(source() + '\n六字段允许忽略。', frozen, path,
    ['六字段出现即拒绝，不得改变为忽略策略。']);
  assert.equal(result.result, 'unverified');
  assert.equal(result.frozenRunContract[0].result, 'unverified');
});

test('native tree path preserves stored path and rejects a missing parent', () => {
  const node = { id: 'node', remoteId: 'actual-remote', type: 'file', fileType: 'md', name: 'plan', parentId: null };
  assert.equal(planNodePath(node, [node]).path, '/workspace/plan.md');
  assert.equal(planNodePath({ ...node, path: 'native/actual.md' }, [node]).path, 'native/actual.md');
  assert.throws(() => planNodePath({ ...node, parentId: 'missing' }, [node]));
});

test('same-path automatic requirement source is found with actual ID and null module', () => {
  const actualId = 'fcdaf1fbf5e247d683711fe3d4630467';
  const node = { id: actualId, remoteId: actualId, type: 'file', fileType: 'md',
    name: 'SOURCE', parentId: null, docType: 'requirement' };
  const row = { docId: actualId, applicationId: 'app', moduleId: null, docType: 'requirement' };
  const found = selectSourceCandidates([node], [row], 'app', '/workspace/SOURCE.md');
  assert.equal(found.candidates.length, 1);
  assert.equal(found.candidates[0].identityResult, 'passed');
  assert.equal(found.candidates[0].rows[0].moduleId, null);
  assert.equal(found.candidates[0].node.remoteId, actualId);
});

test('same-name foreign app or different remoteId cannot establish source identity', () => {
  const node = { id: 'actual-node', remoteId: 'actual-id', type: 'file', fileType: 'md',
    name: 'SOURCE', parentId: null, docType: 'requirement' };
  const rows = [{ docId: 'actual-id', applicationId: 'foreign', docType: 'requirement' },
    { docId: 'preallocated-id', applicationId: 'app', docType: 'requirement' }];
  const found = selectSourceCandidates([node], rows, 'app', '/workspace/SOURCE.md');
  assert.equal(found.candidates.length, 1);
  assert.equal(found.candidates[0].identityResult, 'failed');
  assert.equal(selectSourceCandidates([node], rows, 'app', '/workspace/OTHER.md').candidates.length, 0);
});
