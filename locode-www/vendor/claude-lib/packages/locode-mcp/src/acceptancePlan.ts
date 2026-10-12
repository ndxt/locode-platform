import type { LocodeBusinessPlanBaseline } from './businessProgressService.js';

/** Only selects an existing native plan and its exact reviewed version; never client proof. */
export type LocodeAcceptancePlanInput = LocodeBusinessPlanBaseline;

const revision = { type: 'string', pattern: '^(0|[1-9][0-9]*)$' };
export const acceptancePlanInputSchema = {
  type: 'object',
  properties: {
    planDocId: { type: 'string', minLength: 1 },
    expectedGeneration: revision,
    expectedNodeRevision: revision,
    expectedContentRevision: revision,
    expectedDigest: { type: 'string', pattern: '^[a-f0-9]{64}$' },
  },
  required: [
    'planDocId',
    'expectedGeneration',
    'expectedNodeRevision',
    'expectedContentRevision',
    'expectedDigest',
  ],
  additionalProperties: false,
};
