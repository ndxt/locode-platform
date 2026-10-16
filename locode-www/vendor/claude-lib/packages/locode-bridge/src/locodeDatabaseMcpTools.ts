import type { RuntimeTool } from '@local/claude-code-agent-runtime/browser';
import type { LocodeArtifactService } from '@local/claude-code-agent-locode-mcp/browser';
import {
  isLocodeDatabaseSnapshotReference,
  type LocodeWorkspaceAdapter,
} from './locodeWorkspaceAdapter.js';
import { discoverLocodeDatabaseTargets } from './locodeDatabaseAutoHydrate.js';
import type {
  LocodeDatabaseTargetInput,
  LocodeDatabaseTargetStore,
} from './locodeDatabaseTargetStore.js';

export const LOCODE_DB_HOST_GET_SELECTION_TOOL_NAME = 'mcp__locode_db_host__get_selection';
export const LOCODE_DB_HOST_LIST_DESIGN_DOCUMENTS_TOOL_NAME =
  'mcp__locode_db_host__list_design_documents';
export const LOCODE_DB_HOST_SELECT_TARGETS_TOOL_NAME = 'mcp__locode_db_host__select_targets';

/** Catalog read port. The production host supplies native service reads, not UI cleanup commands. */
export interface LocodeDatabaseMcpToolBridge {
  executeCommand(commandId: string, payload?: unknown): Promise<unknown> | unknown;
}

export function createLocodeDatabaseMcpTools(
  bridge: LocodeDatabaseMcpToolBridge | undefined,
  canonicalWritesAvailable: boolean,
  targets?: LocodeDatabaseTargetStore,
): RuntimeTool[] {
  if (!bridge) return [];
  const availability = {
    canonicalWritesAvailable,
    ...(!canonicalWritesAvailable
      ? {
          unavailableReason:
            'Canonical database service is unavailable. Database writes are not registered.',
        }
      : {}),
  };
  return [
    {
      name: LOCODE_DB_HOST_GET_SELECTION_TOOL_NAME,
      description:
        "Read fresh independent database resource and tableDesign document candidates and this session's confirmed choices. Each unique candidate may be used automatically; multiple candidates require select_targets after developer clarification. Invalid explicit choices never fall back. If document is create-required, use mcp__locode_db__stage_design_document with name, native moduleId and expectedNoDesignDocuments:true, then original artifact commit and native readback. Discovery never creates a document/table or authorizes writes.",
      inputSchema: { type: 'object', properties: {}, additionalProperties: false },
      effects: { workspace: 'none', external: 'read' },
      async *execute(_input, context) {
        try {
          if (!canonicalWritesAvailable) {
            const data = { ...availability, selectionAvailable: false, selected: null };
            return { content: JSON.stringify(data), data };
          }
          const current = targets
            ? await targets.read(rootSessionId(context))
            : await discoverLocodeDatabaseTargets(bridge);
          const data = {
            ...availability,
            ...current,
            selectionAvailable: Boolean(targets),
            selected: {
              resourceId: current.resource.status === 'selected' ? current.resource.id : null,
              docId: current.document.status === 'selected' ? current.document.id : null,
            },
          };
          return { content: JSON.stringify(data), data };
        } catch (error) {
          return failure(error);
        }
      },
    },
    {
      name: LOCODE_DB_HOST_LIST_DESIGN_DOCUMENTS_TOOL_NAME,
      description:
        'List native table-design document candidates for the current application, independently of database resources. Read-only discovery; it does not choose a document or modify drafts/membership/layout. Resolve multiple candidates with the developer before writing a selected document.',
      inputSchema: { type: 'object', properties: {}, additionalProperties: false },
      effects: { workspace: 'none', external: 'read' },
      async *execute(_input, context) {
        try {
          if (!canonicalWritesAvailable) {
            const documents = await bridge!.executeCommand(
              'locode.database.listTableDesignDocuments',
            );
            const data = { ...availability, documents, selectionAvailable: false };
            return { content: JSON.stringify(data), data };
          }
          const current = targets
            ? await targets.read(rootSessionId(context))
            : await discoverLocodeDatabaseTargets(bridge);
          const data = { ...availability, ...current };
          return { content: JSON.stringify(data), data };
        } catch (error) {
          const message = error instanceof Error ? error.message : String(error);
          return {
            content: `Editor database document discovery failed: ${message}`,
            isError: true,
          };
        }
      },
    },
    ...(targets && canonicalWritesAvailable
      ? [
          {
            name: LOCODE_DB_HOST_SELECT_TARGETS_TOOL_NAME,
            description:
              "Confirm explicit database resourceId and/or tableDesign docId for this root session. The two choices are independent; never infer them from defaults, active tabs or document resources. Read the plan first when source.kind=plan; it must be this session's ready binding. Clarify conflicting choices, then use replaceExisting:true only for an explicitly confirmed change. Permission confirms targets only, not subsequent DB, document or DDL writes. Omitted axes retain their prior choice.",
            inputSchema: {
              type: 'object' as const,
              properties: {
                resourceId: { type: 'string', minLength: 1 },
                docId: { type: 'string', minLength: 1 },
                source: {
                  oneOf: [
                    {
                      type: 'object',
                      properties: { kind: { const: 'session' } },
                      required: ['kind'],
                      additionalProperties: false,
                    },
                    {
                      type: 'object',
                      properties: {
                        kind: { const: 'plan' },
                        planDocId: { type: 'string', minLength: 1 },
                      },
                      required: ['kind', 'planDocId'],
                      additionalProperties: false,
                    },
                  ],
                },
                replaceExisting: { type: 'boolean' },
              },
              required: ['source'],
              anyOf: [{ required: ['resourceId'] }, { required: ['docId'] }],
              additionalProperties: false,
            },
            effects: { workspace: 'write' as const, external: 'none' as const },
            async *execute(input: unknown, context: Parameters<RuntimeTool['execute']>[1]) {
              if (context.agentId)
                return failure(new Error('Only the root session may confirm database targets.'));
              try {
                const value = parseLocodeDatabaseTargetInput(input);
                const prepared = await targets.prepare(context.services.sessionId, value);
                const decision = yield* context.services.permissionChannel.request({
                  requestId: context.toolUseId + '-database-targets',
                  toolUseId: context.toolUseId,
                  toolName: LOCODE_DB_HOST_SELECT_TARGETS_TOOL_NAME,
                  input: prepared.input,
                  forceAsk: true,
                  message: `Confirm database ${prepared.review.resource?.serviceName ?? ''} (${prepared.review.resource?.serviceId ?? 'unresolved'}) and ER ${prepared.review.document?.docName ?? ''} (${prepared.review.document?.docId ?? 'unresolved'}), source: ${value.source.kind}${value.source.kind === 'plan' ? ' ' + value.source.planDocId : ''}. Target selection only; subsequent writes require their own authorization.`,
                  preview: { databaseTargets: JSON.stringify(prepared.review, null, 2) },
                });
                if (
                  decision.behavior !== 'allow' ||
                  (decision.updatedInput !== undefined &&
                    JSON.stringify(decision.updatedInput) !== JSON.stringify(prepared.input))
                )
                  return failure(
                    new Error(
                      'Database target confirmation was declined or changed. Review a new selection.',
                    ),
                  );
                context.services.abortSignal.throwIfAborted();
                const current = await targets.confirm(
                  context.services.sessionId,
                  prepared,
                  context.services.abortSignal,
                );
                const data = { ...availability, ...current, saved: true };
                return { content: JSON.stringify(data), data };
              } catch (error) {
                return failure(error);
              }
            },
          },
        ]
      : []),
  ];
}

export function parseLocodeDatabaseTargetInput(input: unknown): LocodeDatabaseTargetInput {
  if (!input || typeof input !== 'object' || Array.isArray(input))
    throw new Error('Explicit targets and source are required.');
  const value = input as Record<string, unknown>;
  if (
    Object.keys(value).some(
      (key) => !['resourceId', 'docId', 'source', 'replaceExisting'].includes(key),
    ) ||
    (!value.resourceId && !value.docId)
  )
    throw new Error('Select resourceId and/or docId; unknown fields are not allowed.');
  for (const key of ['resourceId', 'docId'])
    if (
      value[key] !== undefined &&
      (typeof value[key] !== 'string' || !value[key].trim() || value[key] !== value[key].trim())
    )
      throw new Error('Target IDs must be nonempty exact strings.');
  const source = value.source as Record<string, unknown> | undefined;
  if (
    !source ||
    typeof source !== 'object' ||
    Array.isArray(source) ||
    (source.kind !== 'session' && source.kind !== 'plan') ||
    Object.keys(source).some(
      (key) => !(source.kind === 'plan' ? ['kind', 'planDocId'] : ['kind']).includes(key),
    ) ||
    (source.kind === 'plan' &&
      (typeof source.planDocId !== 'string' ||
        !source.planDocId.trim() ||
        source.planDocId !== source.planDocId.trim())) ||
    (value.replaceExisting !== undefined && typeof value.replaceExisting !== 'boolean')
  )
    throw new Error('Source must be session or an explicitly selected planDocId.');
  return value as unknown as LocodeDatabaseTargetInput;
}

function failure(error: unknown) {
  return { content: error instanceof Error ? error.message : String(error), isError: true };
}

function rootSessionId(context: Parameters<RuntimeTool['execute']>[1]) {
  const id = context.agentId ? context.trace?.rootSessionId : context.services.sessionId;
  if (!id) throw new Error('Trusted root session identity is required for database targets.');
  return id;
}

/** Keep canonical permissions/native receipts intact while preventing an unresolved DB write target. */
export function withLocodeDatabaseTargets(
  tool: RuntimeTool,
  targets: LocodeDatabaseTargetStore,
  resolveNativeReference?: LocodeWorkspaceAdapter['resolveArtifactReference'],
): RuntimeTool {
  if (tool.name === 'Write' || tool.name === 'Edit') {
    return {
      ...tool,
      async *execute(input, context) {
        const workspace = context.services.workspace;
        const guardedWorkspace = new Proxy(workspace, {
          get(target, key) {
            if (key === 'writeTextAtomic')
              return async (...args: Parameters<typeof workspace.writeTextAtomic>) => {
                const [path] = args;
                if (isLocodeDatabaseSnapshotReference(path))
                  throw new Error(
                    'Hidden database snapshots are read-only context, not native ER write targets.',
                  );
                if (/\.db\.json$/i.test(path)) {
                  context.services.abortSignal.throwIfAborted();
                  const source = await workspace.readTextWithMetadata(path);
                  if (!source.exists)
                    throw new Error(
                      'Create the first native ER through stage_design_document; ordinary Write cannot create a database design.',
                    );
                  if (!resolveNativeReference)
                    throw new Error(
                      'Database design writes require native workspace identity resolution.',
                    );
                  const reference = await resolveNativeReference(path, source, false);
                  const current = await targets.read(rootSessionId(context));
                  if (
                    current.document.status !== 'selected' ||
                    reference.fileId !== current.document.id
                  )
                    throw new Error(
                      'This file is not the selected native design docId. Review database targets before writing.',
                    );
                  context.services.abortSignal.throwIfAborted();
                }
                return await workspace.writeTextAtomic(...args);
              };
            const value = Reflect.get(target, key, target);
            return typeof value === 'function' ? value.bind(target) : value;
          },
        });
        return yield* tool.execute(input, {
          ...context,
          services: { ...context.services, workspace: guardedWorkspace },
        });
      },
    };
  }
  const dbWrite =
    tool.name.startsWith('mcp__locode_db__') &&
    tool.name !== 'mcp__locode_db__stage_design_document';
  if (!dbWrite && tool.name !== 'mcp__locode_artifact__stage') return tool;
  return {
    ...tool,
    async *execute(input, context) {
      const value = input && typeof input === 'object' ? (input as Record<string, unknown>) : {};
      const confirmed =
        value.confirmWrite === true ||
        (tool.name === 'mcp__locode_db__publish_table' && value.confirmPublish === true);
      const paths = Array.isArray(value.paths) ? value.paths : [];
      const dbPaths = paths.filter(
        (entry) =>
          entry &&
          typeof entry === 'object' &&
          typeof entry.path === 'string' &&
          entry.path.endsWith('.db.json'),
      );
      if ((dbWrite && confirmed) || dbPaths.length) {
        try {
          const current = await targets.read(rootSessionId(context));
          if (dbWrite && confirmed) {
            if (
              current.resource.status !== 'selected' ||
              (value.resourceId !== undefined && value.resourceId !== current.resource.id)
            )
              throw new Error('Resolve and confirm this database resource target before writing.');
            if (
              tool.name === 'mcp__locode_db__create_draft_table' &&
              current.document.status !== 'selected'
            )
              throw new Error('Resolve the design document before creating a new shared table.');
          }
          if (
            dbPaths.some(
              (entry) =>
                current.document.status !== 'selected' || entry.fileId !== current.document.id,
            )
          )
            throw new Error('Artifact stage must retain the selected native design docId.');
        } catch (error) {
          return failure(error);
        }
      }
      return yield* tool.execute(input, context);
    },
  };
}

/** Called by the canonical executor after its permission wait and before dispatching a native write. */
export async function beforeLocodeDatabaseWrite(
  name: string,
  input: unknown,
  context: Parameters<RuntimeTool['execute']>[1],
  targets: LocodeDatabaseTargetStore,
  service: Pick<LocodeArtifactService, 'readStagedDatabaseTargets'>,
) {
  const value = input && typeof input === 'object' ? (input as Record<string, unknown>) : {};
  if (name === 'mcp__locode_artifact__commit') {
    if (typeof value.stageId !== 'string') return; // Canonical input validation owns this diagnostic.
    const staged = await service.readStagedDatabaseTargets(value.stageId);
    // These paths perform only recovery/acknowledgment of the frozen original operation.
    if (staged.receiptOnly || !staged.docIds.length || staged.firstDesign) return;
    const current = await targets.read(rootSessionId(context));
    if (
      current.document.status !== 'selected' ||
      staged.docIds.some((id) => id !== current.document.id)
    )
      throw new Error(
        'The staged design document no longer matches this session target. Review the original stage and selection.',
      );
    // resources[] includes unchanged sources in other DBs. Native source validation preserves them;
    // it must not be narrowed to the one DB currently selected for shared-table writes.
    return;
  }
  if (
    !name.startsWith('mcp__locode_db__') ||
    !(
      value.confirmWrite === true ||
      (name === 'mcp__locode_db__publish_table' && value.confirmPublish === true)
    )
  )
    return;
  const current = await targets.read(rootSessionId(context));
  if (
    current.resource.status !== 'selected' ||
    (value.resourceId !== undefined && value.resourceId !== current.resource.id)
  )
    throw new Error(
      'The confirmed database target changed before dispatch. Read and review again.',
    );
  if (name === 'mcp__locode_db__create_draft_table' && current.document.status !== 'selected')
    throw new Error('A valid design document must be selected before creating a new shared table.');
}
