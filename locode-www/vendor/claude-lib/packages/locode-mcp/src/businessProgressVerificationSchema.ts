const text = { type: 'string', minLength: 1 };
const version = { type: 'string', pattern: '^(0|[1-9][0-9]*)$' };
const digest = { type: 'string', pattern: '^[a-f0-9]{64}$' };
const targetPaths = {
  type: 'array',
  minItems: 1,
  maxItems: 3,
  uniqueItems: true,
  items: text,
};
const baselineProperties = {
  planDocId: text,
  expectedGeneration: version,
  expectedNodeRevision: version,
  expectedContentRevision: version,
  expectedDigest: digest,
  targetPaths,
};
const baselineRequired = Object.keys(baselineProperties);
const artifactBaseline = {
  type: 'object',
  properties: {
    kind: { const: 'artifact' },
    path: text,
    fileId: text,
    fileType: { type: 'string', enum: ['md', 'api', 'page', 'mobile', 'flow', 'ontology'] },
    generation: version,
    nodeRevision: version,
    contentRevision: version,
    digest,
  },
  required: [
    'kind',
    'path',
    'fileId',
    'fileType',
    'generation',
    'nodeRevision',
    'contentRevision',
    'digest',
  ],
  additionalProperties: false,
};
const databaseBaseline = {
  type: 'object',
  properties: {
    kind: { const: 'database' },
    path: text,
    resourceId: text,
    tableId: text,
    layer: { type: 'string', enum: ['draft', 'metadata', 'physical'] },
    generation: version,
    digest,
  },
  required: ['kind', 'path', 'resourceId', 'tableId', 'layer', 'generation', 'digest'],
  additionalProperties: false,
};

export const businessProgressReviewSchema = {
  type: 'object' as const,
  properties: baselineProperties,
  required: baselineRequired,
  additionalProperties: false,
};

export const businessProgressVerifySchema = {
  type: 'object' as const,
  properties: {
    ...baselineProperties,
    reviewedTargets: {
      type: 'array',
      minItems: 1,
      maxItems: 100,
      items: { oneOf: [artifactBaseline, databaseBaseline] },
    },
  },
  required: [...baselineRequired, 'reviewedTargets'],
  additionalProperties: false,
};
