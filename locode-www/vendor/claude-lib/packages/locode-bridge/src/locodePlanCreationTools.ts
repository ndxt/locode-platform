import { isMarkdownDocType } from '@shenbi/schema';
import type { RuntimeTool, ToolExecutionContext } from '@local/claude-code-agent-runtime/browser';
import {
  artifactDiffDigest,
  type LocodeArtifactService,
} from '@local/claude-code-agent-locode-mcp/browser';

export const LOCODE_PLAN_HOST_CREATE_TOOL_NAME = 'mcp__locode_plan_host__create_plan';

export interface LocodePlanDocumentCreateInput {
  path: string;
  source: string;
  expectedAbsent: true;
}

export interface LocodeCreatedPlanDocument {
  documentId: string;
  path: string;
  /** Local creation succeeded but its existing synchronization operation needs attention. */
  warning?: string;
}

export type LocodePlanDocumentCreator = (
  input: LocodePlanDocumentCreateInput,
) => Promise<LocodeCreatedPlanDocument>;

export function parseLocodePlanCreateInput(input: unknown): LocodePlanDocumentCreateInput {
  if (!input || typeof input !== 'object' || Array.isArray(input))
    throw new Error('Plan creation requires path, source and expectedAbsent: true.');
  const value = input as Record<string, unknown>;
  if (Object.keys(value).some((key) => !['path', 'source', 'expectedAbsent'].includes(key)))
    throw new Error('Plan creation accepts only path, source and expectedAbsent.');
  if (
    typeof value.path !== 'string' ||
    value.path !== value.path.trim() ||
    !value.path.endsWith('.md') ||
    /[\\:\u0000-\u001f]/.test(value.path) ||
    value.path.split('/').some((segment) => !segment || segment === '.' || segment === '..')
  )
    throw new Error(
      'Use an exact project-relative .md path without an absolute root or traversal.',
    );
  if (typeof value.source !== 'string' || !value.source.trim() || value.expectedAbsent !== true)
    throw new Error('A complete Markdown source and expectedAbsent: true are required.');
  return { path: value.path, source: value.source, expectedAbsent: true };
}

export function createLocodePlanCreationTools(options: {
  createPlanDocument?: LocodePlanDocumentCreator;
  readPlanDocument?: (documentId: string) => ReturnType<LocodeArtifactService['readFile']>;
}): RuntimeTool[] {
  const { createPlanDocument, readPlanDocument } = options;
  if (!createPlanDocument || !readPlanDocument) return [];
  return [
    {
      name: LOCODE_PLAN_HOST_CREATE_TOOL_NAME,
      description:
        'Create a new ordinary Markdown development plan at an explicitly chosen project-relative ' +
        '.md path with docType plan. Requires expectedAbsent true and root-session permission. ' +
        'Never overwrites or retypes an existing file. Ordinary Write still creates requirements. ' +
        'Returns the original documentId; saved is true only after independent native readback. ' +
        'If synchronization is pending, read that same ID with file_read and inspect the original ' +
        'workspace operation; never repeat create or allocate another ID. Update existing plans ' +
        'with ordinary Read/Edit and native file_read. Creation does not authorize implementation.',
      searchTerms: ['plan', 'development plan', 'create plan', '研发计划', '开发计划', '新建计划'],
      inputSchema: {
        type: 'object',
        properties: {
          path: { type: 'string', minLength: 1, description: 'Exact project-relative .md path.' },
          source: {
            type: 'string',
            minLength: 1,
            description: 'Complete ordinary Markdown source.',
          },
          expectedAbsent: { type: 'boolean', const: true },
        },
        required: ['path', 'source', 'expectedAbsent'],
        additionalProperties: false,
      },
      effects: {
        workspace: 'write',
        external: 'write',
        workspaceLease: 'manual',
        workspaceWriteTargets: (input) => [parseLocodePlanCreateInput(input).path],
      },
      async *execute(input, context) {
        if (context.agentId)
          return failure(
            'Only the root session may create a development plan.',
            'PLAN_CREATE_ROOT_ONLY',
          );
        let value: LocodePlanDocumentCreateInput;
        try {
          value = parseLocodePlanCreateInput(input);
        } catch (error) {
          return failure(message(error), 'PLAN_CREATE_INPUT_INVALID');
        }
        const workspace = context.services.workspace;
        const fullPath = await workspace.resolvePath(value.path, workspace.cwd());
        if ((await workspace.readTextWithMetadata(fullPath)).exists)
          return failure(
            'The target already exists. Read its identity and type; do not repeat create.',
            'PLAN_CREATE_EXISTS',
          );
        const decision = yield* context.services.permissionChannel.request({
          requestId: `${context.toolUseId}-create-plan`,
          toolUseId: context.toolUseId,
          toolName: LOCODE_PLAN_HOST_CREATE_TOOL_NAME,
          input: value,
          message: `Create development plan ${value.path}`,
          preview: { plan: value.source },
        });
        if (decision.behavior === 'deny')
          return failure(decision.message ?? 'Plan creation was declined.', 'PLAN_CREATE_DENIED');
        try {
          if (decision.behavior === 'allow_with_modified_content') {
            if (decision.filePath !== fullPath && decision.filePath !== value.path)
              return failure(
                'Modified content must retain the approved plan path.',
                'PLAN_CREATE_INPUT_INVALID',
              );
            value = parseLocodePlanCreateInput({ ...value, source: decision.newContent });
          } else if (decision.behavior === 'allow') {
            if (decision.updatedInput !== undefined) {
              const updated = parseLocodePlanCreateInput(decision.updatedInput);
              if (updated.path !== value.path)
                return failure(
                  'Changing the plan path requires a new permission request.',
                  'PLAN_CREATE_INPUT_INVALID',
                );
              value = updated;
            }
          } else
            return failure(
              'Plan creation requires an explicit allow decision.',
              'PLAN_CREATE_DENIED',
            );
        } catch (error) {
          return failure(message(error), 'PLAN_CREATE_INPUT_INVALID');
        }

        let created: LocodeCreatedPlanDocument;
        try {
          context.services.abortSignal.throwIfAborted();
          const release = await context.acquireWorkspaceWriter?.([fullPath]);
          try {
            context.services.abortSignal.throwIfAborted();
            created = await createPlanDocument(value);
          } finally {
            release?.();
          }
        } catch (error) {
          return failure(message(error), 'PLAN_CREATE_NOT_CONFIRMED');
        }
        const data = {
          created: true,
          saved: false,
          docType: 'plan',
          documentId: created.documentId,
          path: created.path,
        };
        yield {
          type: 'file_write_applied',
          toolUseId: context.toolUseId,
          filePath: fullPath,
          mode: 'create',
          structuredPatch: [
            {
              oldStart: 1,
              oldLines: 0,
              newStart: 1,
              newLines: value.source.split('\n').length,
              lines: value.source.split('\n').map((line) => `+${line}`),
            },
          ],
          userModified: decision.behavior === 'allow_with_modified_content',
        };
        // createFile already owns the durable Outbox operation. These retries are read-only;
        // never flush unrelated drafts or stage/commit a second creation operation.
        let readError = created.warning ?? 'Native readback has not completed.';
        for (let attempt = 0; attempt < 3; attempt += 1) {
          if (context.services.abortSignal.aborted) break;
          if (attempt) await waitForReadback(context);
          if (context.services.abortSignal.aborted) break;
          try {
            const record = await readPlanDocument(created.documentId);
            if (
              record.ref.fileId !== created.documentId ||
              !isMarkdownDocType(record.ref.docType) ||
              record.ref.raw.docType !== 'plan' ||
              record.source !== value.source
            )
              return {
                ...failure(
                  JSON.stringify({
                    ...data,
                    reason: 'The saved plan differs from the approved identity or source.',
                    nextAction:
                      'Read and compare this original documentId without overwriting or repeating create.',
                  }),
                  'PLAN_CREATE_READBACK_CONFLICT',
                ),
                data,
              };
            const digest = await artifactDiffDigest(record.source);
            return {
              content: JSON.stringify({
                ...data,
                saved: true,
                identity: { fileId: record.ref.fileId, docType: record.ref.docType },
                digest,
              }),
              data: {
                ...data,
                saved: true,
                identity: { fileId: record.ref.fileId, docType: record.ref.docType },
                digest,
              },
            };
          } catch (error) {
            readError = message(error);
          }
        }
        return {
          ...failure(
            JSON.stringify({
              ...data,
              synchronization: 'pending',
              reason: readError,
              nextAction:
                'Platform save is not confirmed. Preserve this documentId and its original Outbox operation. Read the same ID with file_read; do not repeat create.',
            }),
            'PLAN_CREATE_PENDING_SYNC',
          ),
          data: { ...data, synchronization: 'pending', reason: readError },
        };
      },
    },
  ];
}

function failure(content: string, errorCode: string) {
  return { isError: true, content, errorCode };
}

function message(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

async function waitForReadback(context: ToolExecutionContext): Promise<void> {
  await new Promise<void>((resolve) => {
    const signal = context.services.abortSignal;
    const finish = () => {
      clearTimeout(timer);
      signal.removeEventListener('abort', finish);
      resolve();
    };
    const timer = setTimeout(finish, 150);
    signal.addEventListener('abort', finish, { once: true });
    if (signal.aborted) finish();
  });
}
