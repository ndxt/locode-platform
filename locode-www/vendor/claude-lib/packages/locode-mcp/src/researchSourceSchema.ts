const text = { type: 'string', minLength: 1 };
export const researchExtractSchema = {
  type: 'object' as const,
  properties: {
    document: {
      oneOf: [
        {
          type: 'object',
          properties: {
            kind: { type: 'string', const: 'text' },
            text: { ...text, maxLength: 1000000 },
            title: text,
          },
          required: ['kind', 'text'],
          additionalProperties: false,
        },
        {
          type: 'object',
          properties: { kind: { type: 'string', const: 'local' }, path: text },
          required: ['kind', 'path'],
          additionalProperties: false,
        },
        {
          type: 'object',
          properties: { kind: { type: 'string', const: 'platform-file' }, fileId: text },
          required: ['kind', 'fileId'],
          additionalProperties: false,
        },
        {
          type: 'object',
          properties: { kind: { type: 'string', const: 'attachment' }, attachmentId: text },
          required: ['kind', 'attachmentId'],
          additionalProperties: false,
        },
      ],
    },
  },
  required: ['document'],
  additionalProperties: false,
};
export const researchFetchSchema = {
  type: 'object' as const,
  properties: { url: { ...text, maxLength: 8192 } },
  required: ['url'],
  additionalProperties: false,
};
export const researchSearchSchema = {
  type: 'object' as const,
  properties: {
    query: { ...text, maxLength: 4000 },
    maxResults: { type: 'integer', minimum: 1, maximum: 20 },
    domains: {
      type: 'array',
      minItems: 1,
      maxItems: 20,
      uniqueItems: true,
      items: { ...text, maxLength: 253 },
    },
  },
  required: ['query'],
  additionalProperties: false,
};
export const researchReadSchema = {
  type: 'object' as const,
  properties: {
    sourceId: text,
    cursor: { ...text, maxLength: 1024 },
    expectedHash: text,
    limit: { type: 'integer', minimum: 1, maximum: 20000 },
  },
  required: ['sourceId'],
  additionalProperties: false,
};
