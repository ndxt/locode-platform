import type { PluginContext } from '@shenbi/editor-plugin-api';
import type { ContextValueSchema } from '@shenbi/schema';
import type { GatewayDocumentSchema } from './types';

/** Metadata schemas serve the context editor; document diagnostics never query metadata. */
export async function resolveGatewayNodeSchemas(
  context: PluginContext,
  document: GatewayDocumentSchema,
): Promise<Record<string, ContextValueSchema>> {
  const execute = context.commands?.execute;
  if (!execute) return {};
  const requests = new Map<string, Promise<ContextValueSchema | undefined>>();
  const readSchema = (tableId: string) => {
    let request = requests.get(tableId);
    if (!request) {
      request = Promise.resolve()
        .then(() => execute('locode.database.getMetadataTableSchema', { tableId }))
        .then((value) =>
          value &&
          typeof value === 'object' &&
          typeof (value as { kind?: unknown }).kind === 'string'
            ? (value as ContextValueSchema)
            : undefined,
        )
        .catch(() => undefined);
      requests.set(tableId, request);
    }
    return request;
  };
  const entries = await Promise.all(
    document.nodes.map(async (node) => {
      const tableId = node.config.tableId;
      if (node.kind !== 'query' || typeof tableId !== 'string' || !tableId.trim()) return undefined;
      const schema = await readSchema(tableId.trim());
      return schema ? ([node.id, schema] as const) : undefined;
    }),
  );
  return Object.fromEntries(
    entries.filter((entry): entry is readonly [string, ContextValueSchema] => Boolean(entry)),
  );
}
