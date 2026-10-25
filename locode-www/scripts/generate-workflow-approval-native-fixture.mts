import assert from 'node:assert/strict';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { flowDocumentToBackendFormat } from '../vendor/claude-lib/packages/locode-mcp/src/flowDraft.js';

// Schema is a CommonJS package; load its actual TypeScript sources through tsx.
const loadSource = createRequire(import.meta.url);
const {
  buildWorkflowApprovalFragment,
}: typeof import('../packages/schema/types/workflow-approval.js') = loadSource(
  '../packages/schema/types/workflow-approval.ts',
);
const {
  normalizeWorkflowFlowIntent,
}: typeof import('../packages/schema/types/workflow-flow-intent.js') = loadSource(
  '../packages/schema/types/workflow-flow-intent.ts',
);

// Only the environment and macro's external start/end wiring are fixture data.
// The approval fragment and native projection come directly from production code.
const request = {
  mode: 'S' as const,
  nodeCode: 'APPROVE',
  reject: 'route',
  approveProperties: {
    stageCode: 'S1',
    optType: 'A',
    roleType: 'BJ',
    roleCode: 'macro-reviewers',
  },
  expansionProperties: {
    nodeCode: 'EXPAND',
    stageCode: 'S1',
    roleType: 'BJ',
    roleCode: 'macro-reviewers',
  },
  position: { x: 200, y: 180 },
};
let sequence = 0;
const fragment = buildWorkflowApprovalFragment({
  ...request,
  idFactory: {
    nodeId: (prefix) => `r11-${prefix}-${++sequence}`,
    edgeId: () => `r11-edge-${++sequence}`,
  },
});
const terminalCodes = { agree: 'APPROVED', reject: 'REJECTED' };
const document = normalizeWorkflowFlowIntent({
  id: 'TEST_FLOW_APPROVE_001',
  name: 'Shared approval macro native acceptance',
  type: 'workflow-flow',
  attrs: { moduleId: 'test-module-approve-001' },
  nodes: [
    {
      id: 'r11-start',
      type: 'start',
      x: 200,
      y: 60,
      properties: { nodeCode: 'START', stageCode: 'S1' },
    },
    ...fragment.nodes,
    ...Object.entries(terminalCodes).map(([outcome, nodeCode], index) => ({
      id: `r11-end-${outcome}`,
      type: 'end',
      x: 100 + index * 240,
      y: 550,
      properties: { nodeCode, stageCode: 'S1' },
    })),
  ],
  edges: [
    { id: 'r11-entry', startNodeId: 'r11-start', endNodeId: fragment.entryNodeId, properties: {} },
    ...fragment.edges,
    ...Object.keys(terminalCodes).map((outcome) => ({
      id: `r11-result-${outcome}`,
      startNodeId: fragment.resultNodeId,
      endNodeId: `r11-end-${outcome}`,
      properties: {
        transCondition: outcome === 'agree' ? fragment.passCondition : fragment.rejectCondition,
      },
    })),
  ],
}).document;
const fixture = {
  source: {
    generator: 'locode-www/scripts/generate-workflow-approval-native-fixture.mts',
    constructor: 'packages/schema/types/workflow-approval.ts#buildWorkflowApprovalFragment',
    codec: 'vendor/claude-lib/packages/locode-mcp/src/flowDraft.ts#flowDocumentToBackendFormat',
    regenerate:
      'pnpm --dir vendor/claude-lib exec tsx ../../scripts/generate-workflow-approval-native-fixture.mts',
    check:
      'pnpm --dir vendor/claude-lib exec tsx ../../scripts/generate-workflow-approval-native-fixture.mts --check',
  },
  request,
  fragment: {
    entryNodeId: fragment.entryNodeId,
    approveNodeId: fragment.approveNodeId,
    resultNodeId: fragment.resultNodeId,
    resultVariable: fragment.resultVariable,
    passCondition: fragment.passCondition,
    rejectCondition: fragment.rejectCondition,
  },
  terminalCodes,
  document,
  nativeFlow: flowDocumentToBackendFormat(
    document as Parameters<typeof flowDocumentToBackendFormat>[0],
  ),
};
const output = fileURLToPath(
  new URL(
    '../../locode-background-apis/src/test/resources/workflow/shared-approval-macro.json',
    import.meta.url,
  ),
);
const body = JSON.stringify(fixture, null, 2) + '\n';
if (process.argv.includes('--check')) {
  assert.equal(
    await readFile(output, 'utf8'),
    body,
    'Regenerate the shared approval native fixture.',
  );
  console.log('Shared approval native fixture matches its constructor and codec.');
} else {
  await mkdir(dirname(output), { recursive: true });
  await writeFile(output, body);
  console.log(output);
}
