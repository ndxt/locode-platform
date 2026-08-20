import Ajv, { type ErrorObject, type ValidateFunction } from 'ajv';

import { MODEL_MALFORMED_TOOL_CALL_CODE, StructuredModelError } from '../adapters/modelErrors.js';
import type { RuntimeToolCall, RuntimeToolSchema } from '../protocol/tools.js';

export const TOOL_INPUT_SCHEMA_INVALID_CODE = 'TOOL_INPUT_SCHEMA_INVALID';
export const TOOL_INPUT_RECOVERY_EXHAUSTED_CODE = 'TOOL_INPUT_RECOVERY_EXHAUSTED';

export type ToolInputAdmissionErrorCode =
  | typeof MODEL_MALFORMED_TOOL_CALL_CODE
  | typeof TOOL_INPUT_SCHEMA_INVALID_CODE
  | typeof TOOL_INPUT_RECOVERY_EXHAUSTED_CODE;

export class ToolInputAdmissionError extends StructuredModelError {
  readonly toolName: string;
  readonly issues: string[];

  constructor(input: {
    code: ToolInputAdmissionErrorCode;
    toolName: string;
    issues: string[];
    message?: string;
    retryable?: boolean;
  }) {
    const issues = input.issues.slice(0, 4);
    super({
      code: input.code,
      message:
        input.message ??
        `Tool input for "${input.toolName}" was rejected: ${issues.join('; ') || 'invalid input'}.`,
      source: 'model',
      retryable: input.retryable ?? input.code !== TOOL_INPUT_RECOVERY_EXHAUSTED_CODE,
      details: {
        toolName: input.toolName,
        issues,
      },
    });
    this.name = 'ToolInputAdmissionError';
    this.toolName = input.toolName;
    this.issues = issues;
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
  } catch {
    throw new ToolInputAdmissionError({
      code: MODEL_MALFORMED_TOOL_CALL_CODE,
      toolName,
      issues: ['the streamed tool arguments were not valid JSON'],
      message: `Model produced malformed JSON arguments for tool "${toolName}". No tool was executed.`,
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
  });
}

export function toolInputRecoveryMessage(
  error: ToolInputAdmissionError,
  attempt: number,
  maxAttempts: number,
): string {
  const issueText = error.issues.join('; ') || 'input did not match the tool schema';
  return [
    `The previous call to "${error.toolName}" was rejected before execution (${error.code}).`,
    `Problem: ${issueText}.`,
    `Retry ${attempt}/${maxAttempts}: call the tool again with fields matching its declared JSON schema.`,
    'Do not use _raw and do not quote the whole JSON payload. Large payloads are supported; send complete JSON with the declared fields, splitting only at complete artifact boundaries when useful.',
  ].join(' ');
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
  return errors.slice(0, 4).map((error) => {
    const path = error.instancePath || '/';
    if (error.keyword === 'required') {
      const missing = readString(error.params, 'missingProperty');
      return `${path} is missing required field${missing ? ` "${missing}"` : ''}`;
    }
    if (error.keyword === 'additionalProperties') {
      const property = readString(error.params, 'additionalProperty');
      return `${path} contains unsupported field${property ? ` "${property}"` : ''}`;
    }
    return `${path} ${error.message ?? `failed ${error.keyword} validation`}`;
  });
}

function readString(value: Record<string, unknown>, key: string): string | undefined {
  const field = value[key];
  return typeof field === 'string' ? field : undefined;
}
