const text = { type: 'string', minLength: 1 };
const nullableText = { type: ['string', 'null'] };
const order = {
  type: ['integer', 'null'],
  minimum: Number.MIN_SAFE_INTEGER,
  maximum: Number.MAX_SAFE_INTEGER,
};
const mutationProperties = {
  moduleId: text,
  expectedFingerprint: { type: 'string', pattern: '^[a-f0-9]{64}$' },
  confirmWrite: { type: 'boolean', default: false },
};

export const flowModuleContextReadSchema = {
  type: 'object' as const,
  properties: { moduleId: text },
  required: ['moduleId'],
  additionalProperties: false,
};

export const flowModuleContextUpdateSchema = {
  type: 'object' as const,
  properties: {
    ...mutationProperties,
    kind: { type: 'string', enum: ['variable', 'stage', 'role', 'organize'] },
    entries: { type: 'array', minItems: 1, maxItems: 100 },
  },
  required: ['moduleId', 'kind', 'entries', 'expectedFingerprint'],
  additionalProperties: false,
  allOf: Object.entries({
    variable: {
      key: 'varName',
      fields: {
        varName: text,
        varDesc: text,
        varType: { type: 'string', enum: ['E', 'S'] },
        defaultValue: nullableText,
      },
    },
    stage: {
      key: 'stageCode',
      fields: {
        stageCode: text,
        stageName: text,
        timeLimit: nullableText,
        expireOpt: nullableText,
        stageOrder: order,
        expireCallApi: nullableText,
        warningParam: nullableText,
      },
    },
    role: {
      key: 'roleCode',
      fields: { roleCode: text, roleName: text, formulaCode: nullableText, roleOrder: order },
    },
    organize: { key: 'roleCode', fields: { roleCode: text, roleName: text, roleOrder: order } },
  }).map(([kind, definition]) => ({
    if: { properties: { kind: { const: kind } }, required: ['kind'] },
    then: {
      properties: {
        entries: {
          type: 'array',
          items: {
            type: 'object',
            properties: definition.fields,
            required: [definition.key],
            additionalProperties: false,
          },
        },
      },
    },
  })),
};

export const flowAssignmentContextReadSchema = {
  type: 'object' as const,
  properties: {
    moduleId: text,
    unitCode: text,
    roleType: { type: 'string', enum: ['XZ', 'GW'] },
    roleCode: text,
  },
  required: ['moduleId'],
  dependencies: { roleCode: ['roleType'] },
  additionalProperties: false,
};

export const flowOrganizationDictionaryUpdateSchema = {
  type: 'object' as const,
  properties: {
    ...mutationProperties,
    kind: { type: 'string', enum: ['rank', 'station'] },
    entries: {
      type: 'array',
      minItems: 1,
      maxItems: 100,
      items: {
        type: 'object',
        properties: {
          dataCode: text,
          dataValue: text,
          parentCode: nullableText,
          extraCode: nullableText,
          dataStatus: { type: 'string', enum: ['T', 'F'] },
          dataDesc: nullableText,
          dataOrder: { type: ['integer', 'null'], minimum: -2147483648, maximum: 2147483647 },
        },
        required: ['dataCode'],
        additionalProperties: false,
      },
    },
  },
  required: ['moduleId', 'kind', 'entries', 'expectedFingerprint'],
  additionalProperties: false,
};
