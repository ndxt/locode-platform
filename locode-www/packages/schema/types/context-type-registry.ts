import type { ContextValueSchema } from './context';
import { cloneContextValueSchema } from './context';

export interface DictSchemaEntry {
  value: string | number | boolean;
  label?: string | undefined;
}

export interface DictSchemaProvider {
  readDictEntries(dictCode: string): Promise<DictSchemaEntry[] | undefined>;
}

export interface SystemContextSchemaProvider {
  readSystemContextSchema(type: string): Promise<ContextValueSchema | undefined>;
}

export interface ContextTypeRegistryOptions {
  dictProvider?: DictSchemaProvider | undefined;
  systemProvider?: SystemContextSchemaProvider | undefined;
}

export class ContextTypeRegistry {
  private readonly schemas = new Map<string, ContextValueSchema>();

  private readonly dictProvider?: DictSchemaProvider | undefined;

  private readonly systemProvider?: SystemContextSchemaProvider | undefined;

  constructor(options: ContextTypeRegistryOptions = {}) {
    this.dictProvider = options.dictProvider;
    this.systemProvider = options.systemProvider;
  }

  register(customType: string, schema: ContextValueSchema): void {
    const key = customType.trim();
    if (!key) {
      return;
    }
    this.schemas.set(key, cloneContextValueSchema(schema));
  }

  unregister(customType: string): void {
    this.schemas.delete(customType);
  }

  clear(): void {
    this.schemas.clear();
  }

  get(customType: string): ContextValueSchema | undefined {
    const schema = this.schemas.get(customType);
    return schema ? cloneContextValueSchema(schema) : undefined;
  }

  async resolve(customType: string): Promise<ContextValueSchema | undefined> {
    const registered = this.get(customType);
    if (registered) {
      return registered;
    }
    if (customType.startsWith('dict:')) {
      const dictCode = customType.slice('dict:'.length).trim();
      const entries = dictCode ? await this.dictProvider?.readDictEntries(dictCode) : undefined;
      if (!entries || entries.length === 0) {
        return {
          kind: 'string',
          customType,
          source: { type: 'dict', id: dictCode },
        };
      }
      return {
        kind: 'string',
        customType,
        enum: entries.map((entry) => entry.value),
        source: { type: 'dict', id: dictCode },
      };
    }
    if (customType.startsWith('session:')) {
      return this.systemProvider?.readSystemContextSchema(customType);
    }
    return undefined;
  }
}
