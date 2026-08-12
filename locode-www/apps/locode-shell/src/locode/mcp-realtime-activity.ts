import {
  parseMcpActivityEventV1,
  type McpActivityEventV1,
  type McpActivityUpdateV1,
} from '@shenbi/locode-mcp-activity';

export interface LocodeMcpActivityBatch {
  batchId: string;
  receivedAt: number;
  activities: McpActivityUpdateV1[];
}

const ACTIVITY_EVENT_KEYS: ReadonlyArray<keyof McpActivityEventV1> = [
  'schemaVersion',
  'eventId',
  'operationId',
  'phase',
  'applicationId',
  'statusScope',
  'occurredAt',
  'toolName',
  'source',
  'workspace',
  'targets',
  'primaryTargetId',
  'failure',
];

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

function parseUpdate(
  value: unknown,
  applicationId: string,
  statusScope: string,
): McpActivityUpdateV1 | undefined {
  if (!isRecord(value) || value.type !== 'mcp-activity') return undefined;
  if (
    typeof value.sequence !== 'number' ||
    !Number.isSafeInteger(value.sequence) ||
    value.sequence < 1 ||
    typeof value.detectedAt !== 'number' ||
    !Number.isFinite(value.detectedAt) ||
    typeof value.expiresAt !== 'number' ||
    !Number.isFinite(value.expiresAt) ||
    value.expiresAt <= value.detectedAt
  ) {
    return undefined;
  }
  const eventInput: Record<string, unknown> = {};
  for (const key of ACTIVITY_EVENT_KEYS) {
    if (value[key] !== undefined) eventInput[key] = value[key];
  }
  try {
    const event = parseMcpActivityEventV1(eventInput, { applicationId, statusScope });
    return {
      ...event,
      type: 'mcp-activity',
      sequence: value.sequence,
      detectedAt: value.detectedAt,
      expiresAt: value.expiresAt,
    };
  } catch {
    return undefined;
  }
}

export function readRealtimeMcpActivities(
  payload: unknown,
  expectedApplicationId: string,
  expectedStatusScope: string,
  now = Date.now(),
): McpActivityUpdateV1[] {
  if (!isRecord(payload)) return [];
  const candidates =
    payload.type === 'snapshot'
      ? payload.applicationId === expectedApplicationId &&
        payload.statusScope === expectedStatusScope &&
        Array.isArray(payload.activities)
        ? payload.activities
        : []
      : [payload];
  return candidates
    .map((candidate) => parseUpdate(candidate, expectedApplicationId, expectedStatusScope))
    .filter(
      (activity): activity is McpActivityUpdateV1 =>
        activity !== undefined && activity.expiresAt > now,
    )
    .sort((left, right) => left.sequence - right.sequence);
}

export function createLocodeMcpActivityBatch(
  activities: readonly McpActivityUpdateV1[],
  receivedAt = Date.now(),
): LocodeMcpActivityBatch | undefined {
  if (activities.length === 0) return undefined;
  return {
    batchId: `${activities[0]!.applicationId}:${activities.map((item) => item.eventId).join(',')}`,
    receivedAt,
    activities: [...activities],
  };
}
