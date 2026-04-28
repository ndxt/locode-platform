import type { DiagnosticProviderContext } from '@shenbi/editor-plugin-api';
import {
  BUILTIN_STATE_PRESETS,
  ContextTypeRegistry,
  buildPresetFromTemplate,
  cloneContextValueSchema,
  createObjectContextSchema,
  isContextTypeRef,
  type ContextTypeRef,
  type ContextValueSchema,
} from '@shenbi/schema';
import { resolveGatewaySchema } from './cross-file-schema-resolver';

function isContextValueSchema(value: unknown): value is ContextValueSchema {
  return Boolean(
    value && typeof value === 'object' && typeof (value as { kind?: unknown }).kind === 'string',
  );
}

function getCommandExecutor(context: DiagnosticProviderContext) {
  return context.pluginContext?.commands?.execute;
}

function isStringArray(value: unknown): value is string[] {
  return Array.isArray(value) && value.every((item) => typeof item === 'string');
}

function toLowerCamelIdentifier(value: string): string {
  const trimmed = value.trim();
  if (!trimmed) {
    return trimmed;
  }
  if (/^[a-z$][a-zA-Z0-9$]*$/.test(trimmed)) {
    return trimmed;
  }
  const parts = trimmed
    .split(/[^a-zA-Z0-9]+/)
    .map((part) => part.trim())
    .filter(Boolean);
  if (parts.length === 0) {
    return trimmed;
  }
  const [first = '', ...rest] = parts;
  return [
    first.toLowerCase(),
    ...rest.map((part) => `${part.slice(0, 1).toUpperCase()}${part.slice(1).toLowerCase()}`),
  ].join('');
}

function getPropertyNameFromSourceDescription(description: string | undefined): string | undefined {
  if (!description) {
    return undefined;
  }
  const match = description.match(/(?:^|;\s*)property=([^;]+)/);
  return match?.[1]?.trim() || undefined;
}

export function createEditorContextTypeRegistry(
  context: DiagnosticProviderContext,
): ContextTypeRegistry {
  const registry = new ContextTypeRegistry();
  registry.addProvider({
    resolveTypeRef: async (typeRef: ContextTypeRef, currentRegistry) => {
      if (typeRef.kind === 'metadata-table') {
        const execute = getCommandExecutor(context);
        if (!execute) {
          return undefined;
        }
        const result = await Promise.resolve(
          execute('locode.database.getMetadataTableSchema', { tableId: typeRef.id }),
        ).catch(() => undefined);
        return isContextValueSchema(result) ? result : undefined;
      }

      if (typeRef.kind === 'gateway-input' || typeRef.kind === 'gateway-output') {
        const gatewaySchema = await resolveGatewaySchema(context, typeRef.id);
        if (!gatewaySchema) {
          return undefined;
        }
        if (typeRef.kind === 'gateway-input') {
          return createObjectContextSchema(gatewaySchema.inputSchema, {
            source: { type: 'request', id: gatewaySchema.fileId, label: gatewaySchema.fileName },
          });
        }
        return gatewaySchema.outputSchema
          ? cloneContextValueSchema(gatewaySchema.outputSchema)
          : undefined;
      }

      if (typeRef.kind === 'component-state') {
        const template = BUILTIN_STATE_PRESETS.find((item) => item.id === typeRef.id);
        if (!template) {
          return undefined;
        }
        let rowSchema: ContextValueSchema | undefined;
        const rowTypeRef = typeRef.params?.rowTypeRef;
        if (isContextTypeRef(rowTypeRef)) {
          rowSchema = await currentRegistry.resolveTypeRef(rowTypeRef);
        }
        if (template.requiresRowSchema && !rowSchema) {
          return undefined;
        }
        const selectedFields = typeRef.fields?.length
          ? new Set(typeRef.fields)
          : new Set(template.fields.map((field) => field.key));
        return buildPresetFromTemplate(template, selectedFields, rowSchema).schema;
      }

      return undefined;
    },
  });
  return registry;
}

export async function readContextTypeRefSnapshot(
  resolver: ContextTypeRegistry,
  typeRef: ContextTypeRef,
): Promise<ContextValueSchema | undefined> {
  const resolved = await resolver.resolveTypeRef(typeRef);
  return resolved ? cloneContextValueSchema(resolved) : undefined;
}

export function getMissingContextTypeRefFields(
  resolvedSchema: ContextValueSchema | undefined,
  typeRef: ContextTypeRef,
): string[] {
  if (!resolvedSchema || resolvedSchema.kind !== 'object' || !isStringArray(typeRef.fields)) {
    return [];
  }
  const available = new Set<string>();
  for (const [key, schema] of Object.entries(resolvedSchema.properties ?? {})) {
    const propertyName = getPropertyNameFromSourceDescription(schema.source?.description);
    available.add(key);
    available.add(toLowerCamelIdentifier(propertyName ?? key));
    if (propertyName) {
      available.add(propertyName);
    }
  }
  return typeRef.fields.filter((field) => !available.has(field));
}
