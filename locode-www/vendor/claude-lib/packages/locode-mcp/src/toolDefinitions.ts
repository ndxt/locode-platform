export const LOCODE_CONTEXT_GET_TOOL_NAME = 'mcp__locode_context__get';
export const LOCODE_FILE_READ_TOOL_NAME = 'mcp__locode_file__read';
export const LOCODE_ARTIFACT_VALIDATE_TOOL_NAME = 'mcp__locode_artifact__validate';
export const LOCODE_ARTIFACT_STAGE_TOOL_NAME = 'mcp__locode_artifact__stage';
export const LOCODE_ARTIFACT_COMMIT_TOOL_NAME = 'mcp__locode_artifact__commit';
export const LOCODE_MENU_LIST_TOOL_NAME = 'mcp__locode_menu__list';
export const LOCODE_MENU_VALIDATE_TOOL_NAME = 'mcp__locode_menu__validate';
export const LOCODE_MENU_STAGE_TOOL_NAME = 'mcp__locode_menu__stage';
export const LOCODE_MENU_COMMIT_TOOL_NAME = 'mcp__locode_menu__commit';
export const LOCODE_FILE_TREE_LIST_TOOL_NAME = 'mcp__locode_file_tree__list';
export const LOCODE_FILE_OPERATION_VALIDATE_TOOL_NAME = 'mcp__locode_file_operation__validate';
export const LOCODE_FILE_OPERATION_STAGE_TOOL_NAME = 'mcp__locode_file_operation__stage';
export const LOCODE_FILE_OPERATION_COMMIT_TOOL_NAME = 'mcp__locode_file_operation__commit';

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
  {
    name: LOCODE_MENU_LIST_TOOL_NAME,
    description:
      'Read the current Locode application menu tree from /app/module/list/{applicationId}?onlyMenu=true.',
    inputSchema: { type: 'object', properties: {}, additionalProperties: false },
  },
  {
    name: LOCODE_MENU_VALIDATE_TOOL_NAME,
    description:
      'Validate a Locode menu operation batch without writing backend data. Supports create, update, delete, move, and sort.',
    inputSchema: menuBatchInputSchema(),
  },
  {
    name: LOCODE_MENU_STAGE_TOOL_NAME,
    description:
      'Stage a Locode menu operation batch for review. This validates and stores an in-memory stage, but does not write backend data.',
    inputSchema: menuBatchInputSchema(),
  },
  {
    name: LOCODE_MENU_COMMIT_TOOL_NAME,
    description:
      'Commit a previously staged Locode menu operation batch to the backend after user confirmation.',
    inputSchema: {
      type: 'object',
      properties: {
        stageId: { type: 'string' },
      },
      required: ['stageId'],
      additionalProperties: false,
    },
  },
  {
    name: LOCODE_FILE_TREE_LIST_TOOL_NAME,
    description:
      'Read the current Locode shared file tree nodes, including directory/file node ids and paths for file operations.',
    inputSchema: { type: 'object', properties: {}, additionalProperties: false },
  },
  {
    name: LOCODE_FILE_OPERATION_VALIDATE_TOOL_NAME,
    description:
      'Validate a Locode file tree operation batch without writing backend data. Supports rename, move, and copy.',
    inputSchema: fileOperationBatchInputSchema(),
  },
  {
    name: LOCODE_FILE_OPERATION_STAGE_TOOL_NAME,
    description:
      'Stage a Locode file tree operation batch for review. This validates and stores an in-memory stage, but does not write backend data.',
    inputSchema: fileOperationBatchInputSchema(),
  },
  {
    name: LOCODE_FILE_OPERATION_COMMIT_TOOL_NAME,
    description:
      'Commit a previously staged Locode file tree operation batch to backend drafts and the shared fileTree manifest after user confirmation.',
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

function fileOperationBatchInputSchema(): ToolInputSchema {
  return {
    type: 'object',
    properties: {
      operations: {
        type: 'array',
        minItems: 1,
        items: {
          type: 'object',
          properties: {
            action: { enum: ['rename', 'move', 'copy'] },
            nodeId: { type: 'string' },
            path: { type: 'string' },
            newName: { type: 'string' },
            targetParentId: { anyOf: [{ type: 'string' }, { type: 'null' }] },
            targetParentPath: { type: 'string' },
            afterNodeId: { anyOf: [{ type: 'string' }, { type: 'null' }] },
          },
          required: ['action'],
          additionalProperties: false,
        },
      },
    },
    required: ['operations'],
    additionalProperties: false,
  };
}

function menuBatchInputSchema(): ToolInputSchema {
  return {
    type: 'object',
    properties: {
      operations: {
        type: 'array',
        minItems: 1,
        items: {
          type: 'object',
          properties: {
            action: { enum: ['create', 'update', 'delete', 'move', 'sort'] },
            moduleId: { type: 'string' },
            moduleName: { type: 'string' },
            parentId: { anyOf: [{ type: 'string' }, { type: 'null' }] },
            pageCode: { type: 'string' },
            orderInd: { type: 'number' },
            iconUri: { type: 'string' },
            visible: { type: 'boolean' },
            index: { type: 'number' },
            orderedModuleIds: {
              type: 'array',
              items: { type: 'string' },
            },
          },
          required: ['action'],
          additionalProperties: false,
        },
      },
    },
    required: ['operations'],
    additionalProperties: false,
  };
}
