const text = { type: 'string', minLength: 1 };
const version = { type: 'string', pattern: '^(0|[1-9][0-9]*)$' };
const dependencies = { type: 'array', uniqueItems: true, items: text, maxItems: 1000 };
const checks = {
  type: 'array',
  maxItems: 1000,
  items: {
    type: 'object',
    properties: {
      pointer: { type: 'string', pattern: '^(\\/.*)?$' },
      equals: {},
      contains: text,
      equalsFrom: {
        type: 'object',
        properties: {
          target: text,
          pointer: { type: 'string' },
          source: { type: 'string', enum: ['actual', 'identity'] },
        },
        required: ['target', 'pointer'],
        additionalProperties: false,
      },
    },
    required: ['pointer'],
    anyOf: [{ required: ['equals'] }, { required: ['contains'] }, { required: ['equalsFrom'] }],
    additionalProperties: false,
  },
};
export const businessProgressReadSchema = {
  type: 'object' as const,
  properties: {
    planDocId: text,
    kind: { type: 'string', enum: ['targets', 'scopes', 'requirements'] },
    scopeId: text,
    offset: { type: 'integer', minimum: 0 },
    limit: { type: 'integer', minimum: 1, maximum: 100 },
  },
  additionalProperties: false,
};
export const businessProgressStageSchema = {
  type: 'object' as const,
  properties: {
    planDocId: text,
    expectedGeneration: version,
    expectedNodeRevision: version,
    expectedContentRevision: version,
    expectedDigest: text,
    scope: {
      type: 'object',
      properties: {
        id: text,
        objective: text,
        targets: {
          type: 'array',
          minItems: 1,
          maxItems: 1000,
          items: {
            type: 'object',
            properties: { path: text, checks, dependencies },
            required: ['path', 'checks'],
            additionalProperties: false,
          },
        },
      },
      required: ['id', 'objective', 'targets'],
      additionalProperties: false,
    },
    updates: {
      type: 'array',
      minItems: 1,
      maxItems: 1000,
      items: {
        type: 'object',
        properties: {
          path: text,
          status: { type: 'string', enum: ['pending', 'in_progress', 'blocked'] },
          addChecks: checks,
          addDependencies: dependencies,
          concern: { type: ['string', 'null'], minLength: 1 },
          blocker: { type: ['string', 'null'], minLength: 1 },
        },
        required: ['path'],
        additionalProperties: false,
      },
    },
    requirementsSource: text,
  },
  required: [
    'planDocId',
    'expectedGeneration',
    'expectedNodeRevision',
    'expectedContentRevision',
    'expectedDigest',
  ],
  anyOf: [{ required: ['scope'] }, { required: ['updates'] }, { required: ['requirementsSource'] }],
  additionalProperties: false,
};
