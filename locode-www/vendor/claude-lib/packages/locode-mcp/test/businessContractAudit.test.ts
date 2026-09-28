import assert from 'node:assert/strict';
import test from 'node:test';
import { auditBusinessContracts } from '../src/businessContractAudit.js';
import { LocodeArtifactService } from '../src/artifactService.js';
import type { LocodeArtifactInput } from '../src/types.js';

const responseAudit = (
  responses: unknown,
  effect: Record<string, unknown> = {
    'x-agent': { execution: { effect: 'read' } },
  },
) =>
  auditBusinessContracts([
    {
      fileType: 'api',
      content: { meta: { optDesc: 'Preview calculation' }, extProps: { responses, ...effect } },
    },
  ])[0]!;

test('every response is audited, including nested error fields after a valid success schema', () => {
  const responses = [
    { statusCode: '200', schema: { type: 'string' } },
    {
      statusCode: '422',
      schema: {
        type: 'object',
        properties: {
          reasons: {
            type: 'array',
            description: 'Validation failures',
            items: {
              type: 'object',
              description: 'Failure',
              properties: { message: { type: 'string' } },
            },
          },
        },
      },
    },
  ];
  const before = JSON.stringify(responses);
  const audit = responseAudit(responses);
  assert.ok(
    audit.findings.some(
      (f) =>
        f.code === 'CONTRACT_FIELD_DESCRIPTION' &&
        f.path === 'extProps.responses[1].schema.properties.reasons.items.item.properties.message',
    ),
  );
  assert.equal(JSON.stringify(responses), before);
});

test('a valid success response cannot hide a missing error schema or invalid descriptor', () => {
  const audit = responseAudit([
    { statusCode: '200', schema: { type: 'string' } },
    { statusCode: '422' },
    null,
  ]);
  assert.ok(
    audit.findings.some(
      (f) => f.code === 'API_OUTPUT_CONTRACT' && f.path === 'extProps.responses[1].schema',
    ),
  );
  assert.ok(
    audit.findings.some(
      (f) => f.code === 'API_OUTPUT_CONTRACT' && f.path === 'extProps.responses[2]',
    ),
  );
});

test('response audit diagnoses canonical status strings and duplicate identities', () => {
  const audit = responseAudit([
    { statusCode: 200, schema: { type: 'string' } },
    { statusCode: '422', schema: { type: 'string' } },
    { statusCode: '422', schema: { type: 'string' } },
  ]);
  assert.ok(
    audit.findings.some(
      (f) => f.code === 'API_RESPONSE_STATUS' && f.path === 'extProps.responses[0].statusCode',
    ),
  );
  assert.ok(
    audit.findings.some(
      (f) =>
        f.code === 'API_RESPONSE_STATUS_DUPLICATE' && f.path === 'extProps.responses[2].statusCode',
    ),
  );
});

test('response audit accepts described nested, primitive and binary payloads without inventing root descriptions', () => {
  const audit = responseAudit([
    {
      statusCode: '200',
      schema: {
        type: 'array',
        items: {
          type: 'object',
          description: 'Item',
          properties: {
            id: { type: 'string', description: 'Stable identifier' },
          },
        },
      },
    },
    { statusCode: '206', schema: { type: 'string', format: 'binary' } },
  ]);
  assert.deepEqual(audit.findings, []);
  assert.ok(audit.runtimeVerification.length > 0);
});

for (const [effect, code] of [
  [{ 'x-agent.execution.effect': 'read' }, 'API_EFFECT_SHAPE'],
  [{ 'x-agent': { execution: 'read' } }, 'API_EFFECT_SHAPE'],
  [{ 'x-agent': { execution: { effect: 'none' } } }, 'API_EFFECT_VALUE'],
] as const) {
  test(`effect declaration reports ${JSON.stringify(effect)} without coercion`, () => {
    const audit = responseAudit([{ statusCode: '200', schema: { type: 'string' } }], effect);
    assert.ok(audit.findings.some((f) => f.code === code));
  });
}

test('batch audit identifies canonical API gaps without rewriting business definitions', () => {
  const artifacts: LocodeArtifactInput[] = [
    {
      fileType: 'api',
      content: {
        id: 'register',
        name: 'Register',
        type: 'api-gateway',
        extProps: {
          params: { category: { type: 'string' } },
          swagger: { description: 'Documented' },
          custom: 'keep',
        },
        nodes: [
          {
            config: {
              expression: '__request_params.category + __request_params.quantity',
              body: '__request_body',
            },
          },
        ],
      },
    },
    { fileType: 'page', content: { id: 'form', body: { component: 'Form', id: 'form' } } },
  ];
  const before = JSON.stringify(artifacts);
  const audits = auditBusinessContracts(artifacts);
  assert.equal(audits.length, 2);
  const findings = audits[0]!.findings;
  assert.ok(
    findings.some(
      (finding) => finding.code === 'API_UNDECLARED_INPUT' && finding.path.endsWith('.quantity'),
    ),
  );
  assert.ok(findings.some((finding) => finding.code === 'CONTRACT_FIELD_DESCRIPTION'));
  assert.ok(findings.some((finding) => finding.code === 'API_REQUIREDNESS_UNRESOLVED'));
  assert.ok(findings.some((finding) => finding.code === 'API_BODY_CONTRACT'));
  assert.ok(findings.some((finding) => finding.code === 'API_OUTPUT_CONTRACT'));
  assert.ok(findings.some((finding) => finding.code === 'API_EFFECT_UNRESOLVED'));
  assert.equal(JSON.stringify(artifacts), before);
});

test('page declarations alone do not pass as parameter prefill; state actions provide inspectable evidence', () => {
  const page: LocodeArtifactInput = {
    fileType: 'page',
    content: {
      id: 'form',
      params: { quantity: 0 },
      paramsSchema: { quantity: { kind: 'number', description: 'Requested count' } },
      body: { id: 'form', component: 'Form', props: { initialValues: '{{ state.formValues }}' } },
    },
  };
  const incomplete = auditBusinessContracts([page])[0]!;
  assert.ok(incomplete.findings.some((finding) => finding.code === 'PAGE_INPUT_NOT_READ'));
  assert.ok(
    incomplete.findings.some((finding) => finding.code === 'PAGE_PREFILL_BINDING_UNVERIFIED'),
  );
  page.content!.lifecycle = {
    onMount: [
      { type: 'setState', key: 'formValues', value: { quantity: '{{ params.quantity }}' } },
    ],
  };
  const wired = auditBusinessContracts([page])[0]!;
  assert.deepEqual(wired.findings, []);
  assert.ok(wired.runtimeVerification.some((item) => item.includes('user edits')));
});

test('nested descriptors and code pages retain unresolved diagnostics rather than fabricated mappings', () => {
  const audits = auditBusinessContracts([
    {
      fileType: 'api',
      content: {
        extProps: {
          requestBody: {
            schema: {
              type: 'object',
              description: 'Request',
              properties: {
                rows: {
                  type: 'array',
                  description: 'Requested items',
                  items: {
                    type: 'object',
                    description: 'Item',
                    properties: { value: { type: 'string' } },
                  },
                },
              },
            },
          },
        },
      },
    },
    {
      fileType: 'react-page',
      content: { paramsSchema: { id: { kind: 'string', description: 'Record key' } } },
      source: 'export default function Page() { return null; }',
    },
  ]);
  assert.ok(audits[0]!.findings.some((finding) => finding.path.endsWith('.value')));
  assert.ok(audits[1]!.findings.some((finding) => finding.code === 'PAGE_INPUT_NOT_READ'));
  assert.ok(audits[1]!.runtimeVerification.some((item) => item.includes('Flux')));
});

test('existing batch validator returns contract audit independently of structural validity and performs no IO', () => {
  const service = new LocodeArtifactService({
    applicationId: 'app',
    baseUrl: 'https://locode.invalid',
    fetchImpl: async () => {
      throw new Error('Static audit must not perform IO');
    },
  });
  const result = service.validateArtifacts([
    { fileType: 'page', content: { id: 'page', name: 'Page', body: [] } },
  ]);
  assert.ok(
    result.contractAudit?.[0]?.findings.some((finding) => finding.code === 'PAGE_ENTRY_CONTRACT'),
  );
});
