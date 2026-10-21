// Shared by the advertised tool schema and its pre-IO input validator. References
// keep repeated request/step/assertion contracts out of the model's tool payload.
const text = { type: 'string', pattern: '\\S' };
const object = { type: 'object', additionalProperties: true };
const method = { type: 'string', enum: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE'] };
const assertions = { type: 'array', items: { $ref: '#/$defs/assertion' } };
const requestFields = {
  method,
  path: text,
  query: object,
  params: object,
  headers: object,
  body: { description: 'Raw JSON value; do not stringify an object payload.' },
  requestSchema: { $ref: '#/$defs/requestSchema' },
  assertions,
};

export const apiTestCaseDefinitions = {
  assertion: {
    type: 'object',
    properties: {
      id: text,
      name: text,
      target: { ...text, description: 'status, duration, or a response path such as $.code.' },
      operator: {
        type: 'string',
        enum: [
          'equals',
          'notEquals',
          'contains',
          'exists',
          'notExists',
          'gt',
          'gte',
          'lt',
          'lte',
          'matches',
          'typeOf',
        ],
      },
      expected: {},
    },
    required: ['target', 'operator'],
    if: { properties: { operator: { type: 'string', enum: ['exists', 'notExists'] } } },
    else: { required: ['expected'] },
    additionalProperties: false,
  },
  requestSchema: {
    type: 'object',
    properties: {
      required: { type: 'array', items: text },
      fieldTypes: {
        type: 'object',
        additionalProperties: {
          type: 'string',
          enum: ['string', 'number', 'boolean', 'object', 'array'],
        },
      },
    },
    additionalProperties: false,
  },
  step: {
    type: 'object',
    properties: {
      id: text,
      name: text,
      fileId: {
        ...text,
        description:
          'Real Debug API ID for this step; omit to reuse the current target. Another API requires its confirmed fileId.',
      },
      ...requestFields,
      path: {
        ...text,
        description:
          'Required request path label; it does not route real Debug calls to another API. Select another API with fileId.',
      },
      capture: {
        type: 'object',
        additionalProperties: text,
        description: 'Variable name to response path, e.g. {"createdId":"$.data.id"}.',
      },
    },
    required: ['method', 'path'],
    additionalProperties: false,
  },
};

export const apiTestCasesSchema = {
  type: 'array',
  minItems: 1,
  items: {
    type: 'object',
    properties: {
      caseId: text,
      name: text,
      enabled: { type: 'boolean' },
      tags: { type: 'array', items: text },
      content: {
        type: 'object',
        properties: { kind: { type: 'string', enum: ['api', 'api-static'] } },
        required: ['kind'],
        if: { properties: { kind: { type: 'string', const: 'api' } }, required: ['kind'] },
        then: {
          properties: {
            kind: { type: 'string', const: 'api' },
            executionMode: { type: 'string', enum: ['sandbox', 'remoteDebug'] },
            ...requestFields,
            expected: {
              type: 'object',
              properties: {
                status: { type: 'integer' },
                response: {},
                template: { type: 'string', enum: ['standardList', 'standardMutation', 'empty'] },
              },
              additionalProperties: false,
            },
            sandbox: {
              type: 'object',
              properties: {
                seedData: { type: 'array', items: object },
                idField: text,
                mockStatus: { type: 'integer' },
                mockResponse: {},
              },
              additionalProperties: false,
            },
            steps: { type: 'array', items: { $ref: '#/$defs/step' } },
            cleanupSteps: { type: 'array', items: { $ref: '#/$defs/step' } },
          },
          additionalProperties: false,
        },
        else: {
          properties: {
            kind: { type: 'string', const: 'api-static' },
            validatorVersion: { type: 'integer', const: 1 },
            checks: {
              type: 'array',
              items: {
                type: 'string',
                enum: ['graph', 'ports', 'control-flow', 'node-config', 'expressions'],
              },
            },
          },
          additionalProperties: false,
        },
      },
    },
    required: ['name', 'content'],
    additionalProperties: false,
  },
};
