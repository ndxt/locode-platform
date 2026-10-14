import { acceptanceUserCode } from './acceptanceEnvironment.js';
import { readFile, writeFile } from 'node:fs/promises';
import { validateGatewayApiStaticDocument } from '@shenbi/schema';
import { generateOntologyApprovalDraft } from '../src/ontologyApprovalDraft.js';
import { gatewayDocumentToBackendFlow } from '../src/gatewayDraft.js';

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
const decisions = model['x-acceptance-decisions'];
if (
  decisions?.reviewerLogin !== 'UserB' ||
  decisions.selfReviewAllowed !== false ||
  decisions.rejectionTerminates !== true ||
  model['x-generation-scope']?.approvalDoesNotDeductStock !== true
)
  throw new Error('Recheck approved test decisions before generating');
const reviewer = acceptanceUserCode('B');
if (!reviewer) throw new Error('Missing reviewed reviewer identity');
// Candidate generation view derived from explicit test decisions; never silently
// promotes the saved ontology or substitutes this fixture for a design receipt.
model.lifecycles = [
  {
    id: 'review',
    object: 'outboundRequest',
    stateProperty: 'reviewState',
    states: decisions.states,
    transitions: [
      { id: 'approve', action: 'approve', from: ['pending'], to: 'approved' },
      { id: 'reject', action: 'reject', from: ['pending'], to: 'rejected' },
    ],
  },
];
model.actions = ['approve', 'reject'].map((id) => ({
  id,
  target: 'outboundRequest',
  kind: 'command',
  effects: [
    { kind: 'state', property: 'reviewState', to: id === 'approve' ? 'approved' : 'rejected' },
  ],
}));
const output = new URL('locode-platform-core/target/ontology-generation/oil-outbound/', root);
for (const decision of ['approve', 'reject'] as const) {
  const result = generateOntologyApprovalDraft(model, {
    apiId: decision === 'approve' ? 'ontOilApproveV1' : 'ontOilRejectV1',
    routeUrl: `/ontology-test/outbound/${decision}`,
    lifecycleId: 'review',
    transitionId: decision,
    binding: {
      serviceId: 'Pczof9e0:H2',
      tableId: 'jtZcFDT1SZuZgXm5IBgb0Q',
      tableName: 'ont_test_outbound_request',
    },
    applicantProperty: 'applicantId',
    reviewerUserCode: reviewer,
    flowCode: 'ontOilReviewV1',
    nodeCode: 'review',
    approvalResult: decision === 'approve' ? 'agree' : 'reject',
  });
  const validation = validateGatewayApiStaticDocument(result.document);
  if (!validation.ok) throw new Error(JSON.stringify(validation));
  await writeFile(
    new URL(`${result.document.id}.api.json`, output),
    JSON.stringify(result.document, null, 2),
  );
  const backend = gatewayDocumentToBackendFlow(result.document);
  await writeFile(
    new URL(`${decision}-draft-report.json`, output),
    JSON.stringify(
      {
        ...result,
        validation,
        backend,
        source: 'explicit isolated test decisions; candidate generation only',
      },
      null,
      2,
    ),
  );
  await writeFile(
    new URL(
      `locode-platform-core/src/test/resources/ontology/oil-outbound-${decision}-backend.json`,
      root,
    ),
    JSON.stringify(backend, null, 2),
  );
  console.log(JSON.stringify({ id: result.document.id, validation, runnable: result.runnable }));
}
