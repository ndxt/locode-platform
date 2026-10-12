import type { RuntimeTool } from '@local/claude-code-agent-runtime/browser';
import type { LocodeAgentActiveFile } from './plugin.js';

export const LOCODE_DB_HOST_GET_SELECTION_TOOL_NAME = 'mcp__locode_db_host__get_selection';
export const LOCODE_DB_HOST_LIST_DESIGN_DOCUMENTS_TOOL_NAME =
  'mcp__locode_db_host__list_design_documents';

/** Read-only editor context. Business DB operations use the canonical artifact service. */
export interface LocodeDatabaseMcpToolBridge {
  executeCommand(commandId: string, payload?: unknown): Promise<unknown> | unknown;
  getActiveFile?: (() => LocodeAgentActiveFile | undefined) | undefined;
}

export function createLocodeDatabaseMcpTools(
  bridge: LocodeDatabaseMcpToolBridge | undefined,
  canonicalWritesAvailable: boolean,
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
        'Read the current editor database/document selection. Database resourceId and design docId are separate identities; this UI context does not select a default, authorize a write, or attach a table. Use canonical DB tools for shared drafts and artifact stage/commit for the explicitly chosen design document.',
      inputSchema: { type: 'object', properties: {}, additionalProperties: false },
      effects: { workspace: 'read', external: 'none' },
      async *execute() {
        const active = bridge.getActiveFile?.() as
          | (LocodeAgentActiveFile & {
              resourceId?: string;
              docId?: string;
              selectionSource?: string;
            })
          | undefined;
        const selected = active
          ? {
              fileId: active.fileId,
              resourceId: active.resourceId,
              docId: active.docId,
              selectionSource: active.selectionSource,
            }
          : undefined;
        const data = { ...availability, selected: selected ?? null };
        return { content: JSON.stringify(data), data };
      },
    },
    {
      name: LOCODE_DB_HOST_LIST_DESIGN_DOCUMENTS_TOOL_NAME,
      description:
        'List table-design documents through the current editor application. Read-only UI discovery; it does not choose a document or modify database drafts/membership/layout. Resolve multiple candidates with the developer before writing an explicitly selected document.',
      inputSchema: { type: 'object', properties: {}, additionalProperties: false },
      effects: { workspace: 'none', external: 'read' },
      async *execute() {
        try {
          const documents = await bridge.executeCommand('locode.database.listTableDesignDocuments');
          const data = { ...availability, documents };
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
  ];
}
