export const LOCODE_CONTEXT_GET_TOOL_NAME = 'mcp__locode_context__get';
export const LOCODE_FILE_READ_TOOL_NAME = 'mcp__locode_file__read';
export const LOCODE_ARTIFACT_VALIDATE_TOOL_NAME = 'mcp__locode_artifact__validate';
export const LOCODE_ARTIFACT_STAGE_TOOL_NAME = 'mcp__locode_artifact__stage';
export const LOCODE_ARTIFACT_COMMIT_TOOL_NAME = 'mcp__locode_artifact__commit';

type ToolInputSchema = {
  type: 'object';
  properties?: Record<string, unknown>;
  required?: string[];
  additionalProperties?: boolean;
  [key: string]: unknown;
};

export const LOCODE_ARTIFACT_TOOLS = [
  {
    name: LOCODE_CONTEXT_GET_TOOL_NAME,
    description:
      'Read Locode application context, modules, current page/api/flow drafts, default module ids, and available locode skills.',
    inputSchema: { type: 'object', properties: {}, additionalProperties: false },
  },
  {
    name: LOCODE_FILE_READ_TOOL_NAME,
    description: 'Read a Locode page/api/flow draft as editor JSON by fileId or path.',
    inputSchema: {
      type: 'object',
      properties: {
        fileId: { type: 'string' },
        path: { type: 'string' },
        fileType: { enum: ['page', 'mobile', 'api', 'flow'] },
      },
      additionalProperties: false,
    },
  },
  {
    name: LOCODE_ARTIFACT_VALIDATE_TOOL_NAME,
    description: 'Validate generated Locode page/api/flow JSON without writing backend drafts.',
    inputSchema: artifactBatchInputSchema(),
  },
  {
    name: LOCODE_ARTIFACT_STAGE_TOOL_NAME,
    description:
      'Stage generated Locode page/api/flow JSON for review. This validates and stores an in-memory stage, but does not write backend drafts.',
    inputSchema: artifactBatchInputSchema(),
  },
  {
    name: LOCODE_ARTIFACT_COMMIT_TOOL_NAME,
    description:
      'Commit a previously staged Locode page/api/flow artifact batch to backend drafts after user confirmation.',
    inputSchema: {
      type: 'object',
      properties: {
        stageId: { type: 'string' },
      },
      required: ['stageId'],
      additionalProperties: false,
    },
  },
] satisfies Array<{
  name: string;
  description: string;
  inputSchema: ToolInputSchema;
}>;

function artifactBatchInputSchema(): ToolInputSchema {
  return {
    type: 'object',
    properties: {
      artifacts: {
        type: 'array',
        minItems: 1,
        items: {
          type: 'object',
          properties: {
            fileType: { enum: ['page', 'mobile', 'api', 'flow'] },
            fileId: { type: 'string' },
            name: { type: 'string' },
            moduleId: { type: 'string' },
            path: { type: 'string' },
            content: { type: 'object' },
          },
          required: ['fileType', 'content'],
          additionalProperties: false,
        },
      },
    },
    required: ['artifacts'],
    additionalProperties: false,
  };
}
