export const LOCODE_PROJECT_VERSION_READ_TOOL_NAME = 'mcp__locode_project_version__read';
export const LOCODE_PROJECT_VERSION_SAVE_TOOL_NAME = 'mcp__locode_project_version__save';
export const LOCODE_PROJECT_VERSION_PUBLISH_TOOL_NAME = 'mcp__locode_project_version__publish';
export const LOCODE_FILE_VERSION_READ_TOOL_NAME = 'mcp__locode_file_version__read';
export const LOCODE_FILE_VERSION_CREATE_TOOL_NAME = 'mcp__locode_file_version__create';
export const LOCODE_FILE_VERSION_RESTORE_TOOL_NAME = 'mcp__locode_file_version__restore';

export function isProjectVersionWriteTool(name: string): boolean {
  return [
    LOCODE_PROJECT_VERSION_SAVE_TOOL_NAME,
    LOCODE_PROJECT_VERSION_PUBLISH_TOOL_NAME,
    LOCODE_FILE_VERSION_CREATE_TOOL_NAME,
  ].includes(name);
}

const nonempty = { type: 'string', minLength: 1 };
const revision = { type: 'string', pattern: '^(0|[1-9][0-9]*)$' };
const commitId = { type: 'string', pattern: '^[0-9a-f]{40}$' };
const idempotencyKey = { type: 'string', pattern: '^[!-~]{1,64}$' };
const note = { type: 'string', maxLength: 2000, pattern: '^[^\\u0000]*$' };
const target = {
  kind: { type: 'string', enum: ['page', 'api', 'flow', 'document'] },
  sourceId: { ...nonempty, maxLength: 160 },
};
const commandFields = {
  planId: { type: 'string', pattern: '^[A-Za-z0-9_-]{22}$' },
  fingerprint: { type: 'string', pattern: '^[0-9a-f]{64}$' },
  expectedRevision: revision,
  expectedGeneration: revision,
  configRevision: revision,
  expectedHead: { anyOf: [commitId, { type: 'null' }] },
  idempotencyKey,
};
const execution = {
  if: { properties: { confirmWrite: { const: true } }, required: ['confirmWrite'] },
  then: { required: ['command'] },
  else: { not: { required: ['command'] } },
};
const description =
  'Keep the original idempotencyKey and command. After a timeout or unknown result, use project_version_read for the original key; never create a new key or replay the write. Native state and syncStatus distinguish local completion from verified remote push.';

export const PROJECT_VERSION_TOOLS: Array<{
  name: string;
  description: string;
  inputSchema: {
    type: 'object';
    properties: Record<string, unknown>;
    required?: string[];
    additionalProperties: false;
    [key: string]: unknown;
  };
}> = [
  {
    name: LOCODE_PROJECT_VERSION_READ_TOOL_NAME,
    description:
      'Read project Git status, credential-free configuration, development history, releases or native operation receipts. operation requires exactly one operationId or original idempotencyKey. pending lists unresolved server operations; it does not resume them. Does not restore drafts or synchronize refs.',
    inputSchema: {
      type: 'object',
      properties: {
        view: {
          type: 'string',
          enum: ['status', 'config', 'history', 'releases', 'pending', 'operation'],
        },
        limit: { type: 'integer', minimum: 1, maximum: 100 },
        versionId: { ...nonempty, description: 'Exact release ID, only with view releases.' },
        operationId: nonempty,
        idempotencyKey,
      },
      required: ['view'],
      additionalProperties: false,
      allOf: [
        {
          if: { properties: { view: { const: 'operation' } }, required: ['view'] },
          then: {
            oneOf: [
              { required: ['operationId'], not: { required: ['idempotencyKey'] } },
              { required: ['idempotencyKey'], not: { required: ['operationId'] } },
            ],
          },
          else: {
            not: { anyOf: [{ required: ['operationId'] }, { required: ['idempotencyKey'] }] },
          },
        },
      ],
    },
  },
  ...(
    [
      [LOCODE_PROJECT_VERSION_SAVE_TOOL_NAME, false],
      [LOCODE_PROJECT_VERSION_PUBLISH_TOOL_NAME, true],
    ] as const
  ).map(([name, publish]) => ({
    name,
    description:
      (publish
        ? 'Preview an application release from existing published definitions using versionLabel and optional note. Confirm with confirmWrite:true and the exact returned plan fields in command; label/note are frozen by the plan. Archives release branch and V tag, without publishing individual APIs, pages, workflows or ontologies. '
        : 'Preview a FULL project snapshot of all backend-saved development drafts. Confirm with confirmWrite:true and the exact returned plan fields in command, adding an idempotencyKey and optional note. Saves development and pushes only if configured. Unsaved editor content is not included; artifact_commit saves a draft but does not create a Git version. ') +
      description,
    inputSchema: {
      type: 'object' as const,
      properties: {
        confirmWrite: { type: 'boolean' },
        command: {
          type: 'object',
          properties: { ...commandFields, ...(publish ? {} : { note }) },
          required: Object.keys(commandFields),
          additionalProperties: false,
        },
        ...(publish ? { versionLabel: { ...nonempty, maxLength: 200 }, note } : {}),
      },
      additionalProperties: false as const,
      allOf: [
        execution,
        ...(publish
          ? [
              {
                if: { properties: { confirmWrite: { const: true } }, required: ['confirmWrite'] },
                then: { not: { anyOf: [{ required: ['versionLabel'] }, { required: ['note'] }] } },
                else: { required: ['versionLabel'] },
              },
            ]
          : []),
      ],
    },
  })),
  {
    name: LOCODE_FILE_VERSION_READ_TOOL_NAME,
    description:
      'Read one native object development history, current saved draft, or content at an exact commitId. kind/sourceId are native identities, not a workspace node ID. content resolves the exact object through the archive manifest; no arbitrary archive paths or cross-application imports.',
    inputSchema: {
      type: 'object',
      properties: {
        ...target,
        view: { type: 'string', enum: ['history', 'current', 'content'] },
        limit: { type: 'integer', minimum: 1, maximum: 100 },
        commitId,
      },
      required: ['kind', 'sourceId', 'view'],
      additionalProperties: false,
      allOf: [
        {
          if: { properties: { view: { const: 'content' } }, required: ['view'] },
          then: { required: ['commitId'] },
          else: { not: { required: ['commitId'] } },
        },
      ],
    },
  },
  {
    name: LOCODE_FILE_VERSION_CREATE_TOOL_NAME,
    description:
      'Preview or create a development Git version for one already-saved native object and necessary directory metadata, preserving other Git objects. This is the console Create version action after saving the draft; first use artifact_commit for edited content. Default previews the saved object. Confirm with confirmWrite:true, reviewed expectedGeneration and a stable idempotencyKey. Does not publish. ' +
      description,
    inputSchema: {
      type: 'object',
      properties: {
        ...target,
        confirmWrite: { type: 'boolean' },
        expectedGeneration: revision,
        idempotencyKey,
        note,
      },
      required: ['kind', 'sourceId'],
      additionalProperties: false,
      allOf: [
        {
          if: { properties: { confirmWrite: { const: true } }, required: ['confirmWrite'] },
          then: { required: ['expectedGeneration', 'idempotencyKey'] },
        },
      ],
    },
  },
  {
    name: LOCODE_FILE_VERSION_RESTORE_TOOL_NAME,
    description:
      'Stage one selected development Git file version as a restoration draft, preserving the current native identity, module and directory. Returns an artifact stageId; use artifact_commit to save that reviewed stage. Does not immediately write the database, publish, create a Git commit, or restore the full project. Fails when the current object is absent or the archive identity/type differs.',
    inputSchema: {
      type: 'object',
      properties: { ...target, commitId },
      required: ['kind', 'sourceId', 'commitId'],
      additionalProperties: false,
    },
  },
];
