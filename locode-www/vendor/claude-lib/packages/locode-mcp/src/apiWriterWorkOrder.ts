import Ajv from 'ajv';
import { GATEWAY_API_ID_MAX_LENGTH } from '@shenbi/schema';
import {
  LOCODE_API_PARAMETER_DESCRIPTOR_SCHEMA,
  LOCODE_API_RESPONSE_DESCRIPTOR_SCHEMA,
} from './apiDocumentation.js';
import { validateProjectGeneration } from './projectGeneration.js';

/** Reviewed input to one local API writer; these versions never grant native writes. */
export interface LocodeApiWriterWorkOrder {
  applicationId: string;
  generation: string;
  moduleId: string;
  objective: string;
  target: {
    fileId: string;
    name: string;
    path: string;
    mode: 'create' | 'edit';
    base: { exists: false } | { exists: true; nodeRevision: string; contentRevision: string };
  };
  request: { method: 'GET' | 'POST' | 'PUT' | 'DELETE'; path: string };
  contract: {
    parameters: Record<string, unknown>[];
    requestBody?: Record<string, unknown>;
    responses: Record<string, unknown>[];
    effect: 'read' | 'write';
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

const text = { type: 'string', minLength: 1, maxLength: 500, pattern: '^\\S(?:[\\s\\S]*\\S)?$' };
const revision = { type: 'string', pattern: '^(0|[1-9][0-9]*)$' };
const texts = (maxItems: number, minItems = 0) => ({
  type: 'array',
  minItems,
  maxItems,
  uniqueItems: true,
  items: text,
});
const record = { type: 'object' };
const closed = (properties: Record<string, unknown>, required = Object.keys(properties)) => ({
  type: 'object',
  properties,
  required,
  additionalProperties: false,
});

export const LOCODE_API_WRITER_WORK_ORDER_SCHEMA = closed({
  applicationId: text,
  generation: revision,
  moduleId: text,
  objective: { ...text, maxLength: 1800 },
  target: closed({
    fileId: { ...text, maxLength: GATEWAY_API_ID_MAX_LENGTH },
    name: text,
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
  request: closed({
    method: { type: 'string', enum: ['GET', 'POST', 'PUT', 'DELETE'] },
    path: text,
  }),
  contract: closed(
    {
      parameters: {
        type: 'array',
        maxItems: 40,
        items: LOCODE_API_PARAMETER_DESCRIPTOR_SCHEMA,
      },
      requestBody: record,
      responses: {
        type: 'array',
        minItems: 1,
        maxItems: 10,
        items: LOCODE_API_RESPONSE_DESCRIPTOR_SCHEMA,
      },
      effect: { type: 'string', enum: ['read', 'write'] },
    },
    ['parameters', 'responses', 'effect'],
  ),
  nodeKinds: texts(16, 2),
  artifactDependencies: {
    type: 'array',
    maxItems: 8,
    items: closed({
      fileId: text,
      fileType: { type: 'string', enum: ['api', 'ontology', 'db', 'document'] },
      nodeRevision: revision,
      contentRevision: revision,
      pointers: {
        type: 'array',
        minItems: 1,
        maxItems: 20,
        uniqueItems: true,
        items: { type: 'string', pattern: '^(|/.*)$', maxLength: 300 },
      },
      purpose: text,
    }),
  },
  databaseDependencies: {
    type: 'array',
    maxItems: 4,
    items: closed(
      {
        resourceId: text,
        metadataTableId: text,
        metadataFingerprint: { type: 'string', pattern: '^[a-f0-9]{64}$' },
        properties: texts(40, 1),
        purpose: text,
      },
      ['resourceId', 'metadataTableId', 'properties', 'purpose'],
    ),
  },
  acceptanceCriteria: texts(20, 1),
});

const validator = new Ajv({ allErrors: true, strict: false });
const validate = validator.compile<LocodeApiWriterWorkOrder>(LOCODE_API_WRITER_WORK_ORDER_SCHEMA);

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
  if (!order.request.path.startsWith('/') || order.request.path.includes('?'))
    throw new Error('API request path must be an absolute route without query parameters.');
  if (!order.nodeKinds.includes('start') || !order.nodeKinds.includes('end'))
    throw new Error('The selected API node contracts must include start and end.');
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
