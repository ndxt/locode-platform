import type { ContextSchemaTypeResolver, ContextTypeRef, ContextValueSchema } from './context';
import { cloneContextTypeRef, cloneContextValueSchema, getContextTypeRefKey } from './context';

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

export interface ContextTypeCatalogEntry {
  ref: ContextTypeRef;
  label: string;
  description?: string | undefined;
  groupLabel?: string | undefined;
  schema?: ContextValueSchema | undefined;
}

export interface ContextTypeCatalogProvider {
  listTypes?: (() => ContextTypeCatalogEntry[] | Promise<ContextTypeCatalogEntry[]>) | undefined;
  resolveTypeRef?:
    | ((
        typeRef: ContextTypeRef,
        registry: ContextTypeRegistry,
      ) => ContextValueSchema | undefined | Promise<ContextValueSchema | undefined>)
    | undefined;
}

function getBaseTypeRefKey(typeRef: ContextTypeRef): string {
  const { fields: _fields, ...baseTypeRef } = typeRef;
  return getContextTypeRefKey(baseTypeRef);
}

export class ContextTypeRegistry implements ContextSchemaTypeResolver {
  private readonly schemas = new Map<string, ContextValueSchema>();

  private readonly typeSchemas = new Map<string, ContextValueSchema>();

  private readonly typeEntries = new Map<string, ContextTypeCatalogEntry>();

  private readonly providers: ContextTypeCatalogProvider[] = [];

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
    this.typeSchemas.clear();
    this.typeEntries.clear();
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

  registerType(entry: ContextTypeCatalogEntry, schema?: ContextValueSchema | undefined): void {
    const ref = cloneContextTypeRef(entry.ref);
    const key = getContextTypeRefKey(ref);
    const baseKey = getBaseTypeRefKey(ref);
    this.typeEntries.set(key, {
      ...entry,
      ref,
      ...(entry.schema ? { schema: cloneContextValueSchema(entry.schema) } : {}),
    });
    const schemaToStore = schema ?? entry.schema;
    if (schemaToStore) {
      this.typeSchemas.set(baseKey, cloneContextValueSchema(schemaToStore));
    }
  }

  unregisterType(typeRef: ContextTypeRef): void {
    const key = getContextTypeRefKey(typeRef);
    const baseKey = getBaseTypeRefKey(typeRef);
    this.typeEntries.delete(key);
    this.typeSchemas.delete(key);
    this.typeSchemas.delete(baseKey);
  }

  invalidateType(typeRef?: ContextTypeRef | undefined): void {
    if (!typeRef) {
      this.typeSchemas.clear();
      return;
    }
    this.typeSchemas.delete(getContextTypeRefKey(typeRef));
    this.typeSchemas.delete(getBaseTypeRefKey(typeRef));
  }

  addProvider(provider: ContextTypeCatalogProvider): void {
    this.providers.push(provider);
  }

  async listTypes(): Promise<ContextTypeCatalogEntry[]> {
    const entries = [...this.typeEntries.values()].map((entry) => ({
      ...entry,
      ref: cloneContextTypeRef(entry.ref),
      ...(entry.schema ? { schema: cloneContextValueSchema(entry.schema) } : {}),
    }));
    for (const provider of this.providers) {
      const providedEntries = await provider.listTypes?.();
      for (const entry of providedEntries ?? []) {
        entries.push({
          ...entry,
          ref: cloneContextTypeRef(entry.ref),
          ...(entry.schema ? { schema: cloneContextValueSchema(entry.schema) } : {}),
        });
      }
    }
    return entries;
  }

  async resolveTypeRef(typeRef: ContextTypeRef): Promise<ContextValueSchema | undefined> {
    const key = getContextTypeRefKey(typeRef);
    const baseKey = getBaseTypeRefKey(typeRef);
    const cached = this.typeSchemas.get(key) ?? this.typeSchemas.get(baseKey);
    if (cached) {
      return cloneContextValueSchema(cached);
    }
    const entry = this.typeEntries.get(key);
    if (entry?.schema) {
      return cloneContextValueSchema(entry.schema);
    }
    for (const provider of this.providers) {
      const resolved = await provider.resolveTypeRef?.(typeRef, this);
      if (resolved) {
        this.typeSchemas.set(baseKey, cloneContextValueSchema(resolved));
        return cloneContextValueSchema(resolved);
      }
    }
    return undefined;
  }
}
