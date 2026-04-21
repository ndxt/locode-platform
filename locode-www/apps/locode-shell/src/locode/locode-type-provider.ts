import type {
  ContextValueSchema,
  DictSchemaProvider,
  SystemContextSchemaProvider,
} from '@shenbi/schema';
import { ContextTypeRegistry, createObjectContextSchema } from '@shenbi/schema';

export interface LocodeSystemTypeOptions {
  dictProvider?: DictSchemaProvider | undefined;
  sessionSchema?: ContextValueSchema | undefined;
}

function createDefaultSessionSchema(): ContextValueSchema {
  return createObjectContextSchema(
    {
      userCode: { kind: 'string', required: true },
      userName: { kind: 'string', required: true },
      topUnit: { kind: 'string' },
      unitCode: { kind: 'string' },
      roles: { kind: 'array', items: { kind: 'string' } },
    },
    {
      allowUnknownChildren: true,
      customType: 'session:user',
      source: { type: 'system', id: 'session:user', label: 'Session User' },
    },
  );
}

export function registerLocodeSystemTypes(
  registry: ContextTypeRegistry,
  options: LocodeSystemTypeOptions = {},
): void {
  registry.register('session:user', options.sessionSchema ?? createDefaultSessionSchema());
}

export function createLocodeContextTypeRegistry(
  options: LocodeSystemTypeOptions = {},
): ContextTypeRegistry {
  const systemProvider: SystemContextSchemaProvider = {
    readSystemContextSchema: async (type) => {
      if (type === 'session:user') {
        return options.sessionSchema ?? createDefaultSessionSchema();
      }
      return undefined;
    },
  };
  const registry = new ContextTypeRegistry({
    ...(options.dictProvider ? { dictProvider: options.dictProvider } : {}),
    systemProvider,
  });
  registerLocodeSystemTypes(registry, options);
  return registry;
}
