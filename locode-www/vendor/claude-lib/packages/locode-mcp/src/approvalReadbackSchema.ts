import { acceptancePlanInputSchema } from './acceptancePlan.js';

const id = { type: 'string', minLength: 1, maxLength: 256, pattern: '^\\S(?:.*\\S)?$' };
const property = { type: 'string', pattern: '^[A-Za-z_$][A-Za-z0-9_$]*$', maxLength: 128 };
export const approvalReadbackInputSchema = {
  type: 'object' as const,
  properties: {
    fileId: id,
    flowInstId: id,
    nodeInstId: id,
    expected: {
      type: 'object',
      properties: {
        flowCode: id,
        flowVersion: { type: 'integer', minimum: 1 },
        nodeCode: id,
        approvalResult: { type: 'string', enum: ['agree', 'reject'] },
        reviewerUserCode: id,
        applicantUserCode: id,
        recordKey: id,
        business: {
          type: 'object',
          properties: {
            resourceId: id,
            tableId: id,
            keyProperty: property,
            stateProperty: property,
            terminalState: id,
          },
          required: ['resourceId', 'tableId', 'keyProperty', 'stateProperty', 'terminalState'],
          additionalProperties: false,
        },
      },
      required: [
        'flowCode',
        'flowVersion',
        'nodeCode',
        'approvalResult',
        'reviewerUserCode',
        'applicantUserCode',
        'recordKey',
        'business',
      ],
      additionalProperties: false,
    },
    acceptancePlan: acceptancePlanInputSchema,
  },
  required: ['fileId', 'flowInstId', 'nodeInstId', 'expected'],
  additionalProperties: false,
};
