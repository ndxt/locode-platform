import Ajv, { type ErrorObject, type ValidateFunction } from 'ajv';
import { sanitizeLocodeMcpMessage } from './outputSanitizer.js';
import { sha256Hex } from './sha256.js';
import { LOCODE_ARTIFACT_TOOLS, resolveLocodeToolWireName } from './toolDefinitions.js';

export const LOCODE_TOOL_INPUT_INVALID_CODE = 'LOCODE_TOOL_INPUT_INVALID' as const;
export const LOCODE_TOOL_INPUT_DIAGNOSTIC_ENTRY_LIMIT = 8;
export const LOCODE_TOOL_INPUT_DIAGNOSTIC_KEY_LIMIT = 32;
export const LOCODE_TOOL_INPUT_DIAGNOSTIC_HASH_BUDGET_BYTES = 256 * 1024;

const ajv = new Ajv({ allErrors: true, strict: false });
const validators = new Map<string, ValidateFunction>();
const definitions = new Map(
  LOCODE_ARTIFACT_TOOLS.map((definition) => [definition.name, definition] as const),
);

export interface LocodeArtifactInputDiagnostic {
  artifactIndex: number;
  fileType: string | null;
  contentPresent: boolean;
  contentType: string;
  contentBytes: number | null;
  contentSha256: string | null;
  contentHashBudgetExceeded?: true;
}

export interface LocodeLocalFileInputDiagnostic {
  localFileIndex: number;
  pathPresent: boolean;
  pathType: string;
  codePageUseCasePresent: boolean;
  codePageUseCaseType: string;
}

export interface LocodeToolInputDiagnostic {
  code: string;
  message: string;
  serverVersion: string;
  toolName: string;
  topLevelKeyCount: number;
  topLevelKeys: string[];
  artifactCount: number | null;
  artifacts: LocodeArtifactInputDiagnostic[];
  artifactsTruncated: boolean;
  localFileCount: number | null;
  localFiles: LocodeLocalFileInputDiagnostic[];
  localFilesTruncated: boolean;
  issues: string[];
}

export interface LocodeToolInputSummary {
  topLevelKeyCount: number;
  topLevelKeys: string[];
  artifactCount: number | null;
  artifacts: LocodeArtifactInputDiagnostic[];
  artifactsTruncated: boolean;
  localFileCount: number | null;
  localFiles: LocodeLocalFileInputDiagnostic[];
  localFilesTruncated: boolean;
}

export class LocodeToolInputValidationError extends Error {
  readonly code = LOCODE_TOOL_INPUT_INVALID_CODE;
  readonly toolName: string;
  readonly issues: string[];
  readonly inputSummary: LocodeToolInputSummary;

  constructor(toolName: string, issues: string[], input: unknown) {
    const safeIssues = issues.slice(0, 4).map(sanitizeLocodeMcpMessage);
    super(
      `${LOCODE_TOOL_INPUT_INVALID_CODE}: ${resolveLocodeToolWireName(toolName)} input was rejected before Locode validation, progress reporting, activity reporting, or backend access. ${safeIssues.join('; ')}`,
    );
    this.name = 'LocodeToolInputValidationError';
    this.toolName = resolveLocodeToolWireName(toolName);
    this.issues = safeIssues;
    this.inputSummary = summarizeLocodeToolInput(input);
  }

  toDiagnostic(serverVersion: string): LocodeToolInputDiagnostic {
    return {
      code: this.code,
      message: this.message,
      serverVersion,
      toolName: this.toolName,
      ...this.inputSummary,
      issues: this.issues,
    };
  }
}

/** Validate one public MCP tool call against the same schema advertised by tools/list. */
export function validateLocodeToolInput(name: string, input: unknown): Record<string, unknown> {
  const wireName = resolveLocodeToolWireName(name);
  const definition = definitions.get(wireName);
  if (!definition) {
    throw new LocodeToolInputValidationError(name, ['unknown Locode tool name'], input);
  }
  const normalizedInput = input === undefined ? {} : input;
  let validate = validators.get(wireName);
  if (!validate) {
    validate = ajv.compile(definition.inputSchema);
    validators.set(wireName, validate);
  }
  if (!validate(normalizedInput)) {
    throw new LocodeToolInputValidationError(
      wireName,
      (validate.errors ?? []).map(formatSchemaIssue),
      normalizedInput,
    );
  }
  return normalizedInput as Record<string, unknown>;
}

export function summarizeLocodeToolInput(input: unknown): LocodeToolInputSummary {
  if (!isRecord(input)) {
    return {
      topLevelKeyCount: 0,
      topLevelKeys: [],
      artifactCount: null,
      artifacts: [],
      artifactsTruncated: false,
      localFileCount: null,
      localFiles: [],
      localFilesTruncated: false,
    };
  }
  const artifacts = Array.isArray(input.artifacts) ? input.artifacts : undefined;
  const localFiles = Array.isArray(input.localFiles) ? input.localFiles : undefined;
  const topLevelKeys = Object.keys(input).map(sanitizeLocodeMcpMessage).sort();
  const hashBudget = { remaining: LOCODE_TOOL_INPUT_DIAGNOSTIC_HASH_BUDGET_BYTES };
  return {
    topLevelKeyCount: topLevelKeys.length,
    topLevelKeys: topLevelKeys.slice(0, LOCODE_TOOL_INPUT_DIAGNOSTIC_KEY_LIMIT),
    artifactCount: artifacts?.length ?? null,
    artifacts:
      artifacts
        ?.slice(0, LOCODE_TOOL_INPUT_DIAGNOSTIC_ENTRY_LIMIT)
        .map((artifact, index) => summarizeArtifactInput(artifact, index, hashBudget)) ?? [],
    artifactsTruncated: (artifacts?.length ?? 0) > LOCODE_TOOL_INPUT_DIAGNOSTIC_ENTRY_LIMIT,
    localFileCount: localFiles?.length ?? null,
    localFiles:
      localFiles?.slice(0, LOCODE_TOOL_INPUT_DIAGNOSTIC_ENTRY_LIMIT).map(summarizeLocalFileInput) ??
      [],
    localFilesTruncated: (localFiles?.length ?? 0) > LOCODE_TOOL_INPUT_DIAGNOSTIC_ENTRY_LIMIT,
  };
}

function summarizeArtifactInput(
  artifact: unknown,
  artifactIndex: number,
  hashBudget: { remaining: number },
): LocodeArtifactInputDiagnostic {
  const record = isRecord(artifact) ? artifact : undefined;
  const contentPresent = Boolean(record && Object.prototype.hasOwnProperty.call(record, 'content'));
  const content = contentPresent ? record?.content : undefined;
  const serializedContent = contentPresent ? safelySerialize(content) : undefined;
  const contentBytes =
    serializedContent === undefined ? null : new TextEncoder().encode(serializedContent).byteLength;
  const canHash = contentBytes !== null && contentBytes <= hashBudget.remaining;
  if (canHash && contentBytes !== null) hashBudget.remaining -= contentBytes;
  return {
    artifactIndex,
    fileType:
      typeof record?.fileType === 'string'
        ? sanitizeLocodeMcpMessage(record.fileType).slice(0, 64)
        : null,
    contentPresent,
    contentType: contentPresent ? describeValueType(content) : 'missing',
    contentBytes,
    contentSha256: canHash && serializedContent !== undefined ? sha256Hex(serializedContent) : null,
    ...(contentBytes !== null && !canHash ? { contentHashBudgetExceeded: true } : {}),
  };
}

function summarizeLocalFileInput(
  reference: unknown,
  localFileIndex: number,
): LocodeLocalFileInputDiagnostic {
  const record = isRecord(reference) ? reference : undefined;
  const pathPresent = Boolean(record && Object.prototype.hasOwnProperty.call(record, 'path'));
  const codePageUseCasePresent = Boolean(
    record && Object.prototype.hasOwnProperty.call(record, 'codePageUseCase'),
  );
  return {
    localFileIndex,
    pathPresent,
    pathType: pathPresent ? describeValueType(record?.path) : 'missing',
    codePageUseCasePresent,
    codePageUseCaseType: codePageUseCasePresent
      ? describeValueType(record?.codePageUseCase)
      : 'missing',
  };
}

function safelySerialize(value: unknown): string | undefined {
  try {
    return JSON.stringify(value);
  } catch {
    return undefined;
  }
}

function describeValueType(value: unknown): string {
  if (value === null) return 'null';
  if (Array.isArray(value)) return 'array';
  return typeof value;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function formatSchemaIssue(issue: ErrorObject): string {
  const path = issue.instancePath || '$';
  if (issue.keyword === 'required') {
    const missing = (issue.params as { missingProperty?: string }).missingProperty;
    return `${path} is missing required property ${missing ?? '(unknown)'}`;
  }
  if (issue.keyword === 'additionalProperties') {
    const property = (issue.params as { additionalProperty?: string }).additionalProperty;
    return `${path} contains unsupported property ${property ?? '(unknown)'}`;
  }
  return `${path} ${issue.message ?? `failed ${issue.keyword}`}`;
}
