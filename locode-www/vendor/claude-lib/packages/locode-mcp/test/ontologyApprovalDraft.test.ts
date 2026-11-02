import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { generateOntologyApprovalDraft } from '../src/ontologyApprovalDraft.js';
import { LocodeArtifactService } from '../src/artifactService.js';
import { executeLocodeArtifactTool } from '../src/toolHandlers.js';
import {
  LOCODE_ONTOLOGY_APPROVAL_DRAFT_TOOL_NAME as APPROVAL,
  resolveLocodeToolWireName,
} from '../src/toolDefinitions.js';

// Contract regressions must inspect the current source rather than an earlier package build.
const { validateGateway } = createRequire(import.meta.url)(
  '../../../../../packages/schema/validation/index.ts',
) as typeof import('../../../../../packages/schema/validation/index.js');

const source = { kind: 'table', serviceId: 'db', tableId: 'table' };
function model() {
  return {
    ...{
      $schema: 'locode.business-ontology/v1',
      displayName: 'Fixture',
      scope: { topUnit: 'tenant', applicationId: 'app', moduleId: 'm' },
      version: { number: 1, baseVersion: 0, state: 'draft' },
    },
    ontologyId: 'expense',
    objects: [
      {
        id: 'expense',
        displayName: 'Expense',
        key: { properties: ['id'], source },
        properties: ['id', 'owner', 'status'].map((id) => ({
          id,
          displayName: id,
          type: 'string',
          source: { ...source, kind: 'column', column: id },
        })),
      },
    ],
    lifecycles: [
      {
        id: 'audit',
        object: 'expense',
        stateProperty: 'status',
        states: ['waiting', 'accepted'],
        transitions: [{ id: 'accept', action: 'accept', from: ['waiting'], to: 'accepted' }],
      },
    ],
    actions: [
      {
        id: 'accept',
        displayName: 'Accept',
        target: 'expense',
        kind: 'command',
        effects: [{ kind: 'state', property: 'status', to: 'accepted' }],
      },
    ],
  };
}
const options = {
  apiId: 'expenseApprove',
  routeUrl: '/expense/approve',
  lifecycleId: 'audit',
  transitionId: 'accept',
  binding: { ...source, tableName: 'expense_record' },
  applicantProperty: 'owner',
  reviewerUserCode: 'reviewer',
  flowCode: 'expenseFlow',
  nodeCode: 'audit',
  approvalResult: 'agree' as const,
};

test('approval graph is model-driven and validates against existing gateway contracts', () => {
  const result = generateOntologyApprovalDraft(model(), options);
  const validation = validateGateway(result.document);
  assert.equal(
    validation.some((issue) => issue.level === 'error'),
    false,
    JSON.stringify(validation),
  );
  const write = result.document.nodes.find((node) => node.id === 'writeState')!;
  assert.equal(write.config.runParams.targetState, 'accepted');
  assert.ok(write.config.runSql.includes('expense_record'));
  assert.equal(result.document.meta.transactionErrorPolicy, 'rollbackOnError');
  assert.equal(result.runnable, false);
  assert.ok(!JSON.stringify(result).includes('oil'));
  const submit = result.document.nodes.find((node) => node.id === 'submitReview')!;
  assert.equal(
    result.document.edges.find((edge) => edge.target === submit.id)?.targetHandle,
    'input',
  );
  assert.equal(
    result.document.edges.find((edge) => edge.source === submit.id)?.sourceHandle,
    'nextNodeInstIds',
  );
  for (const query of result.document.nodes.filter((node) => node.kind === 'flow-query')) {
    assert.equal(
      result.document.edges.find((edge) => edge.target === query.id)?.targetHandle,
      'input',
    );
  }
  assert.deepEqual(submit.config.userCode, {
    __type__: 'variable',
    value: '__session_user.userCode',
  });
  assert.equal(submit.config.approvalResult, 'agree');
  assert.equal(submit.config.optParams, undefined);
  assert.ok(write.config.runSql.includes('and owner = :expectedApplicant'));
  assert.deepEqual(write.config.runParams.expectedApplicant, {
    __type__: 'variable',
    value: 'loadRecord.owner',
  });
});

test('fresh approval and recovery preserve guarded routes without resubmitting completed decisions', () => {
  for (const approvalResult of ['agree', 'reject'] as const) {
    const { document } = generateOntologyApprovalDraft(model(), { ...options, approvalResult });
    assert.equal(!validateGateway(document).some((issue) => issue.level === 'error'), true);
    const walk = (choices: Record<string, string>) => {
      const visited: string[] = [];
      let id = 'completedGate';
      while (true) {
        assert.ok(!visited.includes(id), 'approval route must terminate');
        visited.push(id);
        const node = document.nodes.find((item) => item.id === id)!;
        if (node.kind === 'end') return visited;
        const edges = document.edges.filter(
          (edge) =>
            edge.source === id &&
            (node.kind !== 'branch' || edge.sourceHandle === (choices[id] ?? 'valid')),
        );
        assert.equal(edges.length, 1, `unambiguous route from ${id}`);
        id = edges[0]!.target;
      }
    };
    const fresh = walk({ completedGate: 'else' });
    const recovery = walk({ alreadyWritten: 'else' });
    assert.ok(fresh.includes('submitReview'));
    assert.ok(fresh.includes('outcomeGate'));
    assert.ok(!recovery.includes('submitReview'));
    assert.deepEqual(fresh.slice(fresh.indexOf('writeState')), ['writeState', 'writeGate', 'end']);
    assert.deepEqual(recovery.slice(recovery.indexOf('recoverState')), [
      'recoverState',
      'recoverGate',
      'recoveryEnd',
    ]);
    assert.deepEqual(walk({}), ['completedGate', 'alreadyWritten', 'alreadyEnd']);
    assert.equal(walk({ alreadyWritten: 'else', recoverGate: 'else' }).at(-1), 'recoverGateError');
    assert.equal(walk({ completedGate: 'else', writeGate: 'else' }).at(-1), 'writeGateError');
    assert.equal(walk({ completedGate: 'else', outcomeGate: 'else' }).at(-1), 'outcomeGateError');
    const writes = document.nodes.filter((node) => node.kind === 'sql-run');
    assert.equal(writes.length, 2);
    assert.deepEqual(writes[0]!.config, writes[1]!.config);
  }
});

test('projection rejects unbound owners, nonterminal decisions and unimplemented effects', () => {
  assert.throws(() =>
    generateOntologyApprovalDraft(model(), { ...options, applicantProperty: 'absent' }),
  );
  assert.throws(() =>
    generateOntologyApprovalDraft(model(), { ...options, reviewerUserCode: "x' || true" }),
  );
  const changed = model();
  changed.lifecycles[0]!.transitions.push({
    id: 'next',
    action: 'accept',
    from: ['accepted'],
    to: 'waiting',
  });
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
  const gate = result.document.nodes.find((node) => node.id === 'completedGate')!;
  const expression = gate.config.conditions[0].expression;
  for (const required of [
    "instState} == 'F'",
    "nodeState} == 'C'",
    "nodeOptTag} == 'reject'",
    '__session_user.userCode',
  ])
    assert.ok(expression.includes(required));
});

test('approval tool uses auxiliary server model and preserves generation evidence for both names', async () => {
  let reads = 0;
  const service = new LocodeArtifactService({
    applicationId: 'app',
    baseUrl: 'https://example.test',
    fetchImpl: async (_url, init) => {
      reads++;
      assert.equal(init?.method ?? 'GET', 'GET');
      return new Response(
        JSON.stringify({
          code: 0,
          data: {
            kind: 'ontology-design-generation-context',
            scope: { topUnit: 'tenant', applicationId: 'app', moduleId: 'm' },
            sourceDocuments: { '': model() },
            runnable: false,
            contentHash: 'h',
            draftRevisions: { '': 1 },
            definition: {
              ...model(),
            },
          },
        }),
        { headers: { 'Content-Type': 'application/json' } },
      );
    },
  });
  for (const name of [APPROVAL, resolveLocodeToolWireName(APPROVAL)]) {
    const generated = (await executeLocodeArtifactTool(service, name, {
      moduleId: 'm',
      options,
    })) as Awaited<ReturnType<LocodeArtifactService['generateOntologyApproval']>>;
    assert.equal('designReviewId' in generated, false);
    assert.equal(generated.runnable, false);
    assert.equal(generated.document.id, options.apiId);
    assert.deepEqual(generated.draftRevisions, { '': 1 });
  }
  assert.equal(reads, 4);
  await assert.rejects(
    executeLocodeArtifactTool(service, APPROVAL, { moduleId: 'm', options: {} }),
  );
  await assert.rejects(
    executeLocodeArtifactTool(service, APPROVAL, {
      moduleId: 'm',
      options,
      candidateIds: ['a', 'a'],
    }),
  );
  assert.equal(reads, 4);
});
