import Ajv from 'ajv';
import { GATEWAY_API_ID_MAX_LENGTH } from '@shenbi/schema';
import {
  LOCODE_API_PARAMETER_DESCRIPTOR_SCHEMA,
  LOCODE_API_RESPONSE_DESCRIPTOR_SCHEMA,
} from './apiDocumentation.js';
import { validateProjectGeneration } from './projectGeneration.js';

/** Fields consumed by the pure API authoring compiler; no execution authority. */
export interface LocodeApiAuthoringInput {
  moduleId: string;
  target: { fileId: string; name: string };
  request: { method: 'GET' | 'POST' | 'PUT' | 'DELETE'; path: string };
  contract: {
    parameters: Record<string, unknown>[];
    requestBody?: Record<string, unknown>;
    responses: Record<string, unknown>[];
    effect: 'read' | 'write';
  };
}

/** Reviewed input to one local API writer; these versions never grant native writes. */
export interface LocodeApiWriterWorkOrder extends LocodeApiAuthoringInput {
  applicationId: string;
  generation: string;
  objective: string;
  target: LocodeApiAuthoringInput['target'] & {
    path: string;
    mode: 'create' | 'edit';
    base: { exists: false } | { exists: true; nodeRevision: string; contentRevision: string };
  };
  nodeKinds: string[];
  artifactDependencies: Array<{
    fileId: string;
    fileType: 'api' | 'ontology' | 'db' | 'document';
    nodeRevision: string;
    contentRevision: string;
    pointers: string[];
    purpose: string;
  }>;
  databaseDependencies: Array<{
    resourceId: string;
    metadataTableId: string;
    metadataFingerprint?: string;
    properties: string[];
    purpose: string;
  }>;
  acceptanceCriteria: string[];
}

const text = { type: 'string', minLength: 1, pattern: '^\\S(?:[\\s\\S]*\\S)?$' };
const revision = { type: 'string', pattern: '^(0|[1-9][0-9]*)$' };
const texts = (minItems = 0) => ({
  type: 'array',
  minItems,
  uniqueItems: true,
  items: text,
});
const record = { type: 'object' };
const closed = (properties: Record<string, unknown>, required = Object.keys(properties)) => ({
  type: 'object' as const,
  properties,
  required,
  additionalProperties: false,
});
const targetIdentity = {
  fileId: { ...text, maxLength: GATEWAY_API_ID_MAX_LENGTH },
  name: text,
};
const request = closed({
  method: { type: 'string', enum: ['GET', 'POST', 'PUT', 'DELETE'] },
  path: text,
});
const contract = closed(
  {
    parameters: { type: 'array', items: LOCODE_API_PARAMETER_DESCRIPTOR_SCHEMA },
    requestBody: record,
    responses: { type: 'array', minItems: 1, items: LOCODE_API_RESPONSE_DESCRIPTOR_SCHEMA },
    effect: { type: 'string', enum: ['read', 'write'] },
  },
  ['parameters', 'responses', 'effect'],
);

export const LOCODE_API_AUTHORING_INPUT_SCHEMA = closed({
  moduleId: text,
  target: closed(targetIdentity),
  request,
  contract,
});

export const LOCODE_API_WRITER_WORK_ORDER_SCHEMA = closed({
  applicationId: text,
  generation: revision,
  moduleId: text,
  objective: text,
  target: closed({
    ...targetIdentity,
    path: text,
    mode: { type: 'string', enum: ['create', 'edit'] },
    base: {
      oneOf: [
        closed({ exists: { type: 'boolean', const: false } }),
        closed({
          exists: { type: 'boolean', const: true },
          nodeRevision: revision,
          contentRevision: revision,
        }),
      ],
    },
  }),
  request,
  contract,
  nodeKinds: {
    type: 'array',
    uniqueItems: true,
    items: text,
    description:
      'Node contracts selected for reference; this is not a whitelist of allowed graph nodes.',
  },
  artifactDependencies: {
    type: 'array',
    items: closed({
      fileId: text,
      fileType: { type: 'string', enum: ['api', 'ontology', 'db', 'document'] },
      nodeRevision: revision,
      contentRevision: revision,
      pointers: {
        type: 'array',
        minItems: 1,
        uniqueItems: true,
        items: { type: 'string', pattern: '^(|/.*)$' },
      },
      purpose: text,
    }),
  },
  databaseDependencies: {
    type: 'array',
    items: closed(
      {
        resourceId: text,
        metadataTableId: text,
        metadataFingerprint: { type: 'string', pattern: '^[a-f0-9]{64}$' },
        properties: texts(1),
        purpose: text,
      },
      ['resourceId', 'metadataTableId', 'properties', 'purpose'],
    ),
  },
  acceptanceCriteria: texts(1),
});

const validator = new Ajv({ allErrors: true, strict: false });
const validate = validator.compile<LocodeApiWriterWorkOrder>(LOCODE_API_WRITER_WORK_ORDER_SCHEMA);
const validateAuthoring = validator.compile<LocodeApiAuthoringInput>(
  LOCODE_API_AUTHORING_INPUT_SCHEMA,
);

export function parseLocodeApiAuthoringInput(input: unknown): LocodeApiAuthoringInput {
  if (!validateAuthoring(input))
    throw new Error(
      `Invalid API authoring input: ${validator.errorsText(validateAuthoring.errors)}.`,
    );
  assertRequestPath(input.request.path);
  return structuredClone(input);
}

export function parseLocodeApiWriterWorkOrder(input: unknown): LocodeApiWriterWorkOrder {
  if (!validate(input))
    throw new Error(`Incomplete API work order: ${validator.errorsText(validate.errors)}.`);
  const order = structuredClone(input);
  validateProjectGeneration(order.generation);
  if ((order.target.mode === 'edit') !== order.target.base.exists)
    throw new Error('API mode must match the reviewed native target existence.');
  const path = locodeApiWriterRelativePath(order.target.path);
  if (path.split('/').at(-1) !== `${order.target.name}.api.json`)
    throw new Error('API target path must name the exact reviewed API name and .api.json type.');
  assertRequestPath(order.request.path);
  if (
    new Set(order.artifactDependencies.map((item) => item.fileId)).size !==
      order.artifactDependencies.length ||
    order.artifactDependencies.some((item) => item.fileId === order.target.fileId)
  )
    throw new Error('API dependencies must be distinct from each other and the target.');
  if (
    new Set(order.databaseDependencies.map((item) => `${item.resourceId}:${item.metadataTableId}`))
      .size !== order.databaseDependencies.length
  )
    throw new Error('API metadata dependencies must be distinct.');
  return order;
}

function assertRequestPath(path: string): void {
  if (!path.startsWith('/') || path.includes('?'))
    throw new Error('API request path must be an absolute route without query parameters.');
}

export function locodeApiWriterRelativePath(path: string): string {
  const normalized = path.replaceAll('\\', '/').replace(/^\/workspace\//, '/');
  if (
    normalized.includes('//') ||
    /^[A-Za-z]:/.test(normalized) ||
    // eslint-disable-next-line no-control-regex -- Workspace paths cannot contain control characters.
    /[\u0000-\u001f]/.test(normalized)
  )
    throw new Error('API target must be a normalized path inside the current workspace.');
  const parts = normalized.replace(/^\//, '').split('/');
  if (parts.some((part) => !part || part === '.' || part === '..'))
    throw new Error('API target must not contain traversal or empty path components.');
  return `/${parts.join('/')}`;
}
