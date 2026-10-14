const text = { type: 'string', minLength: 1 };
const revision = { type: 'string', pattern: '^(0|[1-9][0-9]*)$' };

export const planReadSchema = {
  type: 'object' as const,
  properties: {
    planDocId: text,
    offset: { type: 'integer', minimum: 0 },
    limit: { type: 'integer', minimum: 1, maximum: 100 },
  },
  additionalProperties: false,
};

export const planStageSchema = {
  type: 'object' as const,
  properties: {
    planDocId: text,
    expectedGeneration: revision,
    expectedNodeRevision: revision,
    expectedContentRevision: revision,
    expectedDigest: { type: 'string', pattern: '^[a-f0-9]{64}$' },
    source: { type: 'string' },
  },
  required: [
    'planDocId',
    'expectedGeneration',
    'expectedNodeRevision',
    'expectedContentRevision',
    'expectedDigest',
    'source',
  ],
  additionalProperties: false,
};
