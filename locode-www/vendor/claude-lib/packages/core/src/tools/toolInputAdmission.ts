import Ajv, { type ErrorObject, type ValidateFunction } from 'ajv';

import {
  MODEL_MALFORMED_TOOL_CALL_CODE,
  MODEL_TOOL_CALL_ASSEMBLY_CONFLICT_CODE,
  StructuredModelError,
  createToolCallAssemblyDiagnostics,
} from '../adapters/modelErrors.js';
import type { RuntimeToolCall, RuntimeToolSchema } from '../protocol/tools.js';

export const TOOL_INPUT_SCHEMA_INVALID_CODE = 'TOOL_INPUT_SCHEMA_INVALID';
export const TOOL_INPUT_RECOVERY_EXHAUSTED_CODE = 'TOOL_INPUT_RECOVERY_EXHAUSTED';
export const MODEL_TOOL_IDENTITY_MISSING_CODE = 'MODEL_TOOL_IDENTITY_MISSING';

export type ToolInputAdmissionErrorCode =
  | typeof MODEL_MALFORMED_TOOL_CALL_CODE
  | typeof MODEL_TOOL_IDENTITY_MISSING_CODE
  | typeof MODEL_TOOL_CALL_ASSEMBLY_CONFLICT_CODE
  | typeof TOOL_INPUT_SCHEMA_INVALID_CODE
  | typeof TOOL_INPUT_RECOVERY_EXHAUSTED_CODE;

export class ToolInputAdmissionError extends StructuredModelError {
  readonly toolName: string;
  readonly issues: string[];
  readonly issueCount: number;
  readonly issuesTruncated: boolean;
  readonly primaryErrorCode: string;
  readonly recoveryGroupId?: string;

  constructor(input: {
    code: ToolInputAdmissionErrorCode;
    toolName: string;
    issues: string[];
    issueCount?: number;
    message?: string;
    retryable?: boolean;
    primaryErrorCode?: string;
    recoveryGroupId?: string;
    diagnosticDetails?: Record<string, unknown>;
  }) {
    const issues = input.issues.slice(0, 4);
    const issueCount = input.issueCount ?? input.issues.length;
    if (!Number.isSafeInteger(issueCount) || issueCount < input.issues.length)
      throw new RangeError('Tool input issueCount must cover every supplied issue.');
    const issuesTruncated = issueCount > issues.length;
    const primaryErrorCode = input.primaryErrorCode ?? input.code;
    super({
      code: input.code,
      message:
        (input.message ??
          `Tool input for "${input.toolName}" was rejected: ${issues.join('; ') || 'invalid input'}.`) +
        (issuesTruncated ? ` Showing ${issues.length} of ${issueCount} schema issues.` : ''),
      source: 'model',
      retryable: input.retryable ?? input.code !== TOOL_INPUT_RECOVERY_EXHAUSTED_CODE,
      details: {
        ...input.diagnosticDetails,
        toolName: input.toolName,
        issues,
        issueCount,
        issuesTruncated,
        primaryErrorCode,
        ...(input.recoveryGroupId ? { recoveryGroupId: input.recoveryGroupId } : {}),
      },
    });
    this.name = 'ToolInputAdmissionError';
    this.toolName = input.toolName;
    this.issues = issues;
    this.issueCount = issueCount;
    this.issuesTruncated = issuesTruncated;
    this.primaryErrorCode = primaryErrorCode;
    this.recoveryGroupId = input.recoveryGroupId;
  }
}

const validator = new Ajv({
  allErrors: true,
  strict: false,
});
const schemaValidators = new WeakMap<object, ValidateFunction>();

export function isToolInputAdmissionError(error: unknown): error is ToolInputAdmissionError {
  if (error instanceof ToolInputAdmissionError) return true;
  if (!error || typeof error !== 'object') return false;
  const value = error as Record<string, unknown>;
  return (
    value.name === 'ToolInputAdmissionError' &&
    typeof value.code === 'string' &&
    typeof value.toolName === 'string' &&
    Array.isArray(value.issues)
  );
}

export function isRawToolInput(input: unknown): boolean {
  return Boolean(
    input &&
    typeof input === 'object' &&
    !Array.isArray(input) &&
    Object.prototype.hasOwnProperty.call(input, '_raw'),
  );
}

export function parseRuntimeToolInput(toolName: string, inputText: string): unknown {
  const source = inputText.trim();
  if (!source) return {};
  try {
    return JSON.parse(source);
  } catch (error) {
    const diagnostics = createToolCallAssemblyDiagnostics({
      toolName,
      argumentsText: source,
      conflictType: 'tool_call_json_invalid',
      jsonError: error,
    });
    throw new ToolInputAdmissionError({
      code: MODEL_MALFORMED_TOOL_CALL_CODE,
      toolName,
      issues: ['the streamed tool arguments were not valid JSON'],
      message: `Model produced malformed JSON arguments for tool "${toolName}". No tool was executed.`,
      diagnosticDetails: { ...diagnostics },
    });
  }
}

export function admitRuntimeToolCall<TCall extends RuntimeToolCall>(
  toolCall: TCall,
  tools: readonly RuntimeToolSchema[],
): TCall {
  if (isRawToolInput(toolCall.input)) {
    throw new ToolInputAdmissionError({
      code: TOOL_INPUT_SCHEMA_INVALID_CODE,
      toolName: toolCall.name,
      issues: ['top-level "_raw" wrappers are not executable tool input'],
    });
  }

  const tool = tools.find((candidate) => candidate.name === toolCall.name);
  if (!tool) {
    throw new ToolInputAdmissionError({
      code: TOOL_INPUT_SCHEMA_INVALID_CODE,
      toolName: toolCall.name,
      issues: ['tool is not available in this turn'],
    });
  }

  const validate = validatorFor(tool);
  if (validate(toolCall.input)) return toolCall;

  throw new ToolInputAdmissionError({
    code: TOOL_INPUT_SCHEMA_INVALID_CODE,
    toolName: toolCall.name,
    issues: formatValidationIssues(validate.errors),
    issueCount: validate.errors?.length || 1,
  });
}

export function toolInputRecoveryMessage(
  error: ToolInputAdmissionError,
  attempt: number,
  maxAttempts: number,
): string {
  const issueText = error.issues.join('; ') || 'input did not match the tool schema';
  const directedInstruction = isLocodePageSubmitToolName(error.toolName)
    ? 'Call only this tool with {"page": <complete PageSchema object>}. The runtime binds the target path and work order. Do not send path, work_order_hash, artifacts, content, localFiles, or _raw.'
    : isEmbeddedLocodeArtifactPathToolName(error.toolName)
      ? `Call only this tool with short workspace paths, for example {"paths":["/workspace/module/file.page.json"]}. The complete JSON or TSX must already be in those workspace files. Do not send artifacts, content, localFiles, _raw, or the file body in tool arguments.`
      : 'Call only this tool with fields matching its declared JSON schema. Do not use _raw or quote the whole JSON payload.';
  return [
    `The previous call to "${error.toolName}" was rejected before execution (${error.code}).`,
    `Problem: ${issueText}.${error.issuesTruncated ? ` Showing ${error.issues.length} of ${error.issueCount} schema issues.` : ''}`,
    `Directed retry ${attempt}/${maxAttempts}: ${directedInstruction}`,
    'Only the rejected tool is available during this retry and tool choice is required. Do not switch tools or continue unrelated work.',
  ].join(' ');
}

export function resolveToolInputRecoveryTarget(
  error: ToolInputAdmissionError,
  tools: readonly RuntimeToolSchema[],
): RuntimeToolSchema | undefined {
  if (!error.retryable || !hasStableToolIdentity(error.toolName)) return undefined;
  return tools.find((tool) => tool.name === error.toolName);
}

export function assertDirectedToolInputRecoveryCalls(
  toolCalls: readonly RuntimeToolCall[],
  targetToolName: string,
): void {
  if (toolCalls.length !== 1) {
    throw new ToolInputAdmissionError({
      code: TOOL_INPUT_SCHEMA_INVALID_CODE,
      toolName: targetToolName,
      issues: [
        toolCalls.length === 0
          ? 'directed recovery did not return a tool call'
          : `directed recovery returned ${toolCalls.length} tool calls; exactly one is required`,
      ],
      retryable: false,
    });
  }
  const actualToolName = toolCalls[0]?.name;
  if (actualToolName !== targetToolName) {
    throw new ToolInputAdmissionError({
      code: TOOL_INPUT_SCHEMA_INVALID_CODE,
      toolName: targetToolName,
      issues: [
        `directed recovery called ${
          hasStableToolIdentity(actualToolName) ? `"${actualToolName}"` : 'a tool without identity'
        } instead of "${targetToolName}"`,
      ],
      retryable: false,
    });
  }
}

function hasStableToolIdentity(toolName: unknown): toolName is string {
  if (typeof toolName !== 'string' || !toolName.trim()) return false;
  const normalized = toolName.trim().toLowerCase();
  return (
    normalized !== 'unknown' &&
    normalized !== 'unknown tool' &&
    normalized !== '<unknown>' &&
    normalized !== '<missing>'
  );
}

function isLocodePageSubmitToolName(name: string): boolean {
  return name.endsWith('locode_page__submit');
}

function isEmbeddedLocodeArtifactPathToolName(name: string): boolean {
  return (
    name.endsWith('locode_artifact__validate') ||
    name.endsWith('locode_artifact__diff') ||
    name.endsWith('locode_artifact__stage')
  );
}

function validatorFor(tool: RuntimeToolSchema): ValidateFunction {
  const schema = tool.inputSchema;
  if (!schema || typeof schema !== 'object' || Array.isArray(schema)) {
    throw new ToolInputAdmissionError({
      code: TOOL_INPUT_SCHEMA_INVALID_CODE,
      toolName: tool.name,
      issues: ['the declared tool input schema is not an object'],
      retryable: false,
    });
  }
  const cached = schemaValidators.get(schema);
  if (cached) return cached;
  try {
    const compiled = validator.compile(schema);
    schemaValidators.set(schema, compiled);
    return compiled;
  } catch {
    throw new ToolInputAdmissionError({
      code: TOOL_INPUT_SCHEMA_INVALID_CODE,
      toolName: tool.name,
      issues: ['the declared tool input schema could not be compiled'],
      retryable: false,
    });
  }
}

function formatValidationIssues(errors: ErrorObject[] | null | undefined): string[] {
  if (!errors?.length) return ['input did not match the declared JSON schema'];
  return errors.slice(0, 4).map(formatToolInputValidationIssue);
}

/** Schema-only repair hints: never include the rejected argument or silently normalize it. */
export function formatToolInputValidationIssue(error: ErrorObject): string {
  const path = error.instancePath || '/';
  if (error.keyword === 'required') {
    const missing = readString(error.params, 'missingProperty');
    return `${path} is missing required field${missing ? ` "${missing}"` : ''}`;
  }
  if (error.keyword === 'additionalProperties') {
    const property = readString(error.params, 'additionalProperty');
    return `${path} contains unsupported field${property ? ` "${property}"` : ''}`;
  }
  if (error.keyword === 'enum' && Array.isArray(error.params.allowedValues)) {
    const values: unknown[] = error.params.allowedValues;
    const shortPrimitives = values.length <= 8 && values.every(isShortSchemaPrimitive);
    const choices = shortPrimitives ? JSON.stringify(values) : undefined;
    if (choices && choices.length <= 256) return `${path} must be one of ${choices}`;
    return `${path} must match one of ${values.length} declared enum values; see the tool input schema`;
  }
  if (error.keyword === 'const') {
    const value: unknown = error.params.allowedValue;
    const literal = isShortSchemaPrimitive(value) ? JSON.stringify(value) : undefined;
    if (literal && literal.length <= 256) return `${path} must equal ${literal}`;
    return `${path} must match the declared constant; see the tool input schema`;
  }
  return `${path} ${error.message ?? `failed ${error.keyword} validation`}`;
}

function isShortSchemaPrimitive(value: unknown): boolean {
  return (
    value === null ||
    typeof value === 'boolean' ||
    (typeof value === 'number' && Number.isFinite(value)) ||
    (typeof value === 'string' && value.length <= 80)
  );
}

function readString(value: Record<string, unknown>, key: string): string | undefined {
  const field = value[key];
  return typeof field === 'string' ? field : undefined;
}
