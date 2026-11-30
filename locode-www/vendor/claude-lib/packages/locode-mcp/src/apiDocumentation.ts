import type { LocodeApiReviewedMetadata } from './types.js';
import Ajv from 'ajv';
import { compileAgentForm, truncateGatewayApiDescription } from '@shenbi/schema';
import { isRecord, parseOptionalJsonObject } from './utils.js';
import type { LocodeBackendClient } from './client.js';

/** The native HTTP task types; other triggers do not declare an HTTP method. */
export function gatewayMethodFromTaskType(
  value: unknown,
): 'GET' | 'POST' | 'PUT' | 'DELETE' | null {
  switch (typeof value === 'string' ? value.toUpperCase() : undefined) {
    case 'G':
      return 'GET';
    case 'P':
      return 'POST';
    case 'U':
      return 'PUT';
    case 'D':
      return 'DELETE';
    default:
      return null;
  }
}

/** Reads one chosen native definition, without contract inference or input validation. */
export async function readNativeApiDefinition(
  client: LocodeBackendClient,
  fileId: string,
  mode: 'draft' | 'published',
  applicationId?: string,
): Promise<Record<string, unknown>> {
  const definition = await client.request<unknown>(
    `/dde/info/${mode}/${encodeURIComponent(fileId)}`,
    applicationId ? { resourceScope: { applicationId, kind: 'resource' } } : {},
  );
  return checkedApiDefinition(definition, fileId, applicationId);
}

function checkedApiDefinition(definition: unknown, fileId: string, applicationId?: string) {
  if (!isRecord(definition) || Object.keys(definition).length === 0)
    throw Object.assign(new Error('Selected native API definition is unavailable.'), {
      failureKind: 'protocol',
    });
  if (
    definition.optApiId !== fileId ||
    typeof definition.applicationId !== 'string' ||
    !definition.applicationId ||
    (applicationId !== undefined && definition.applicationId !== applicationId)
  )
    throw Object.assign(
      new Error('Native API identity or application differs from the requested API.'),
      { failureKind: 'protocol' },
    );
  return definition;
}

export async function readDraftAgentForm(
  client: LocodeBackendClient,
  fileId: string,
  applicationId: string,
) {
  const result = await client.request<Record<string, unknown>>(
    `/dde/info/draft/${encodeURIComponent(fileId)}`,
    {
      resourceScope: { applicationId, kind: 'resource' },
      query: { include: 'agent-input-schema' },
    },
  );
  const draft = checkedApiDefinition(result?.draft, fileId, applicationId);
  const schemaError = result.agentInputSchemaError;
  if (
    isRecord(schemaError) &&
    typeof schemaError.reason === 'string' &&
    typeof schemaError.path === 'string'
  )
    return {
      draft,
      agentForm: { supported: false as const, reason: schemaError.reason, path: schemaError.path },
    };
  if (!isRecord(result.agentInputSchema))
    throw new Error('Draft contract read did not return an agent input schema.');
  const compiled = compileAgentForm(result.agentInputSchema);
  return { draft, agentForm: compiled.supported ? { supported: true as const } : compiled };
}

const nonblankText = { type: 'string', minLength: 1, pattern: '\\S' };

/** Shared by model-facing work orders, metadata saves and native descriptor validation. */
export const LOCODE_API_PARAMETER_DESCRIPTOR_SCHEMA = {
  type: 'object',
  properties: {
    paramName: nonblankText,
    paramIn: { type: 'string', enum: ['query', 'path', 'cookie', 'header'] },
  },
  required: ['paramName'],
  additionalProperties: true,
};

export const LOCODE_API_RESPONSE_DESCRIPTOR_SCHEMA = {
  type: 'object',
  properties: { statusCode: nonblankText },
  required: ['statusCode'],
  additionalProperties: true,
};

const descriptorValidator = new Ajv({ allErrors: true, strict: false });
const validateDescriptors = {
  params: descriptorValidator.compile(LOCODE_API_PARAMETER_DESCRIPTOR_SCHEMA),
  responses: descriptorValidator.compile(LOCODE_API_RESPONSE_DESCRIPTOR_SCHEMA),
};

const extKeys = ['params', 'requestBody', 'responses'] as const;
const textKeys = ['optDesc', 'fakeData'] as const;
const metadataKeys = [...extKeys, ...textKeys];
const owns = (value: object, key: string): boolean =>
  Object.prototype.hasOwnProperty.call(value, key);

export function readReviewedApiMetadata(value: unknown): LocodeApiReviewedMetadata {
  if (!isRecord(value) || Object.keys(value).length === 0) {
    throw new Error(
      'reviewedMetadata with at least one canonical field is required. Read api_read_contract_context, review its canonicalMetadata and inference, then submit only approved fields.',
    );
  }
  for (const key of Object.keys(value)) {
    if (!metadataKeys.includes(key as (typeof metadataKeys)[number])) {
      throw new Error(`Unsupported reviewedMetadata field: ${key}.`);
    }
  }
  for (const key of ['params', 'responses'] as const) {
    if (owns(value, key) && (!Array.isArray(value[key]) || !value[key].every(isRecord))) {
      throw new Error(`reviewedMetadata.${key} must be an array of canonical descriptor objects.`);
    }
  }
  if (owns(value, 'requestBody') && value.requestBody !== null && !isRecord(value.requestBody)) {
    throw new Error('reviewedMetadata.requestBody must be an object or null.');
  }
  for (const key of textKeys) {
    if (owns(value, key) && typeof value[key] !== 'string') {
      throw new Error(`reviewedMetadata.${key} must be a string; use an empty string to clear it.`);
    }
  }
  for (const key of ['params', 'responses'] as const) {
    const validate = validateDescriptors[key];
    for (const descriptor of (value[key] ?? []) as Array<Record<string, unknown>>) {
      if (!validate(descriptor))
        throw new Error(
          `Invalid reviewedMetadata.${key} descriptor: ${descriptorValidator.errorsText(validate.errors)}.`,
        );
    }
  }
  return {
    ...structuredClone(value),
    ...(typeof value.optDesc === 'string'
      ? { optDesc: truncateGatewayApiDescription(value.optDesc) }
      : {}),
  } as LocodeApiReviewedMetadata;
}

export function readApiExtProps(draft: Record<string, unknown>): Record<string, unknown> {
  if (draft.extProps === undefined || draft.extProps === null || draft.extProps === '') return {};
  const extProps = parseOptionalJsonObject(draft.extProps);
  if (!extProps)
    throw new Error('API draft extProps is not a valid JSON object; no metadata was overwritten.');
  return extProps;
}

export function readCanonicalApiMetadata(draft: Record<string, unknown>): Record<string, unknown> {
  const extProps = readApiExtProps(draft);
  return {
    ...Object.fromEntries(
      extKeys.filter((key) => owns(extProps, key)).map((key) => [key, extProps[key]]),
    ),
    ...Object.fromEntries(
      textKeys.filter((key) => owns(draft, key)).map((key) => [key, draft[key]]),
    ),
  };
}

export function mergeReviewedApiMetadata(
  draft: Record<string, unknown>,
  metadata: LocodeApiReviewedMetadata,
): Record<string, unknown> {
  const extProps = { ...readApiExtProps(draft) };
  for (const key of extKeys) {
    if (!owns(metadata, key)) continue;
    // JSON persistence/transport may omit null map entries. An explicit null clears
    // the canonical request-body field rather than depending on null retention.
    if (key === 'requestBody' && metadata[key] === null) delete extProps[key];
    else extProps[key] = metadata[key];
  }
  const updated: Record<string, unknown> = {
    ...draft,
    extProps,
    ...Object.fromEntries(
      textKeys.filter((key) => owns(metadata, key)).map((key) => [key, metadata[key]]),
    ),
  };
  if (typeof updated.optDesc === 'string') {
    updated.optDesc = truncateGatewayApiDescription(updated.optDesc);
    const schemaProps = parseOptionalJsonObject(updated.schemaProps);
    if (schemaProps) {
      const next = { ...schemaProps };
      if (isRecord(next.gatewayEditorDocument) && isRecord(next.gatewayEditorDocument.meta)) {
        next.gatewayEditorDocument = {
          ...next.gatewayEditorDocument,
          meta: { ...next.gatewayEditorDocument.meta, optDesc: updated.optDesc },
        };
      }
      if (isRecord(next.meta) && owns(next.meta, 'optDesc')) {
        next.meta = { ...next.meta, optDesc: updated.optDesc };
      }
      updated.schemaProps = next;
    }
  }
  return updated;
}

function canonicalJson(value: unknown): string | undefined {
  return JSON.stringify(value, (_key, item: unknown) =>
    isRecord(item)
      ? Object.fromEntries(
          Object.keys(item)
            .sort()
            .map((key) => [key, item[key]]),
        )
      : item,
  );
}

export function verifyApiMetadataReadback(
  expected: Record<string, unknown>,
  actual: unknown,
): asserts actual is Record<string, unknown> {
  if (!isRecord(actual) || actual.optApiId !== expected.optApiId) {
    throw new Error(
      'API metadata readback did not return the expected draft identity. Read the draft before retrying.',
    );
  }
  if (canonicalJson(readApiExtProps(expected)) !== canonicalJson(readApiExtProps(actual))) {
    throw new Error(
      'API draft extProps readback differs from the reviewed save. Read the draft before retrying.',
    );
  }
  for (const key of textKeys) {
    if (owns(expected, key) && canonicalJson(expected[key]) !== canonicalJson(actual[key])) {
      throw new Error(
        `API draft ${key} readback differs from the reviewed save. Read the draft before retrying.`,
      );
    }
  }
}
