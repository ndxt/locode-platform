import test from 'node:test';
import assert from 'node:assert/strict';
import { validateGatewayApiStaticDocument } from '@shenbi/schema';
import { generateOntologyApprovalDraft } from '../src/ontologyApprovalDraft.js';
import { LocodeArtifactService } from '../src/artifactService.js';
import { executeLocodeArtifactTool } from '../src/toolHandlers.js';
import { LOCODE_ONTOLOGY_APPROVAL_DRAFT_TOOL_NAME as APPROVAL, resolveLocodeToolWireName } from '../src/toolDefinitions.js';

const source = { serviceId: 'db', tableId: 'table' };
function model() {
  return { ontologyId: 'expense', objects: [{ id: 'expense', key: { properties: ['id'], source },
    properties: ['id', 'owner', 'status'].map(id => ({ id, source: { ...source, column: id } })) }],
  lifecycles: [{ id: 'audit', object: 'expense', stateProperty: 'status', states: ['waiting', 'accepted'],
    transitions: [{ id: 'accept', action: 'accept', from: ['waiting'], to: 'accepted' }] }],
  actions: [{ id: 'accept', target: 'expense', kind: 'command', effects: [{ kind: 'state', property: 'status', to: 'accepted' }] }] };
}
const options = { apiId: 'expenseApprove', routeUrl: '/expense/approve', lifecycleId: 'audit', transitionId: 'accept',
  binding: { ...source, tableName: 'expense_record' }, applicantProperty: 'owner', reviewerUserCode: 'reviewer',
  flowCode: 'expenseFlow', nodeCode: 'audit', approvalResult: 'agree' as const };

test('approval graph is model-driven and validates against existing gateway contracts', () => {
  const result = generateOntologyApprovalDraft(model(), options);
  const validation = validateGatewayApiStaticDocument(result.document);
  assert.equal(validation.ok, true, JSON.stringify(validation));
  const write = result.document.nodes.find(node => node.id === 'writeState')!;
  assert.equal(write.config.runParams.targetState, 'accepted');
  assert.ok(write.config.runSql.includes('expense_record'));
  assert.equal(result.document.meta.transactionErrorPolicy, 'rollbackOnError');
  assert.equal(result.runnable, false);
  assert.ok(!JSON.stringify(result).includes('oil'));
  const submit = result.document.nodes.find(node => node.id === 'submitReview')!;
  assert.deepEqual(submit.config.userCode, { __type__: 'variable', value: '__session_user.userCode' });
  assert.equal(submit.config.approvalResult, 'agree');
  assert.equal(submit.config.optParams, undefined);
  for (const id of ['writeState', 'recoverState']) {
    const config = result.document.nodes.find(node => node.id === id)!.config;
    assert.ok(config.runSql.includes('and owner = :expectedApplicant'));
    assert.deepEqual(config.runParams.expectedApplicant, { __type__: 'variable', value: 'loadRecord.owner' });
  }
});

test('projection rejects unbound owners, nonterminal decisions and unimplemented effects', () => {
  assert.throws(() => generateOntologyApprovalDraft(model(), { ...options, applicantProperty: 'absent' }));
  assert.throws(() => generateOntologyApprovalDraft(model(), { ...options, reviewerUserCode: "x' || true" }));
  const changed = model();
  changed.lifecycles[0]!.transitions.push({ id: 'next', action: 'accept', from: ['accepted'], to: 'waiting' });
  assert.throws(() => generateOntologyApprovalDraft(changed, options));
  const effects = model();
  effects.actions[0]!.effects.push({ kind: 'property', property: 'owner', to: 'somebody' });
  assert.throws(() => generateOntologyApprovalDraft(effects, options));
  for (const column of ['', 'id', 'status', 'owner;drop']) {
    const invalid = model();
    invalid.objects[0]!.properties[1]!.source.column = column;
    assert.throws(() => generateOntologyApprovalDraft(invalid, options));
  }
});

test('rejection requires stopped flow plus matching completed rejection node, not any stopped instance', () => {
  const result = generateOntologyApprovalDraft(model(), { ...options, approvalResult: 'reject' });
  assert.equal(result.trace.terminalFlowState, 'F');
  const gate = result.document.nodes.find(node => node.id === 'completedGate')!;
  const expression = gate.config.conditions[0].expression;
  for (const required of ["instState} == 'F'", "nodeState} == 'C'", "nodeOptTag} == 'reject'", '__session_user.userCode'])
    assert.ok(expression.includes(required));
});

test('approval tool uses reviewed server model and preserves generation evidence for both names', async () => {
  let reads = 0;
  const service = new LocodeArtifactService({ applicationId: 'app', baseUrl: 'https://example.test',
    fetchImpl: async (_url, init) => {
      reads++; assert.equal(init?.method ?? 'GET', 'GET');
      return new Response(JSON.stringify({ code: 0, data: { kind: 'reviewed-design-generation-context',
        runnable: false, contentHash: 'h', draftRevisions: { '': 1 }, definition: { ...model(),
          'x-design-review': { status: 'approved', reviewId: 'r', contentHash: 'h' } } } }),
      { headers: { 'Content-Type': 'application/json' } });
    },
  });
  for (const name of [APPROVAL, resolveLocodeToolWireName(APPROVAL)]) {
    const generated = await executeLocodeArtifactTool(service, name, { moduleId: 'm', options }) as any;
    assert.equal(generated.designReviewId, 'r');
    assert.equal(generated.runnable, false);
    assert.equal(generated.document.id, options.apiId);
    assert.deepEqual(generated.draftRevisions, { '': 1 });
  }
  assert.equal(reads, 4);
  await assert.rejects(executeLocodeArtifactTool(service, APPROVAL, { moduleId: 'm', options: {} }));
  await assert.rejects(executeLocodeArtifactTool(service, APPROVAL, { moduleId: 'm', options, candidateIds: ['a', 'a'] }));
  assert.equal(reads, 4);
});
