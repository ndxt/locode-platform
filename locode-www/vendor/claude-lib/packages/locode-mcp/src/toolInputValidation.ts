import Ajv, { type ErrorObject, type ValidateFunction } from 'ajv';
import {
  LOCODE_INTERNAL_TOOLS,
  resolveLegacyLocodeToolName,
  resolveLocodeToolWireName,
} from './toolDefinitions.js';

export const LOCODE_TOOL_INPUT_INVALID_CODE = 'LOCODE_TOOL_INPUT_INVALID' as const;

const ajv = new Ajv({ allErrors: true, strict: false });
const validators = new Map<string, ValidateFunction>();
const definitions = new Map(
  LOCODE_INTERNAL_TOOLS.map((definition) => [definition.name, definition] as const),
);

export class LocodeToolInputValidationError extends Error {
  readonly code = LOCODE_TOOL_INPUT_INVALID_CODE;
  readonly toolName: string;
  readonly issues: string[];

  constructor(toolName: string, issues: string[]) {
    const safeIssues = issues.slice(0, 4);
    super(
      `${LOCODE_TOOL_INPUT_INVALID_CODE}: ${resolveLocodeToolWireName(toolName)} input was rejected before Locode validation, activity reporting, or backend access. ${safeIssues.join('; ')}`,
    );
    this.name = 'LocodeToolInputValidationError';
    this.toolName = resolveLocodeToolWireName(toolName);
    this.issues = safeIssues;
  }
}

/** Validate one public MCP tool call against the same schema advertised by tools/list. */
export function validateLocodeToolInput(name: string, input: unknown): Record<string, unknown> {
  const legacyName = resolveLegacyLocodeToolName(name);
  const definition = definitions.get(legacyName);
  if (!definition) {
    throw new LocodeToolInputValidationError(name, ['unknown Locode tool name']);
  }
  const normalizedInput = input === undefined ? {} : input;
  let validate = validators.get(legacyName);
  if (!validate) {
    validate = ajv.compile(definition.inputSchema);
    validators.set(legacyName, validate);
  }
  if (!validate(normalizedInput)) {
    throw new LocodeToolInputValidationError(
      legacyName,
      (validate.errors ?? []).map(formatSchemaIssue),
    );
  }
  return normalizedInput as Record<string, unknown>;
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
