import React, { useMemo, useState } from 'react';
import type { ContextSchemaSource, ContextValueSchema, ContextValueSchemaKind } from '@shenbi/schema';
import { cloneContextValueSchema } from '@shenbi/schema';

export interface ContextSchemaField {
  name: string;
  schema: ContextValueSchema;
}

const BASE_KIND_OPTIONS: Array<{ value: ContextValueSchemaKind; label: string }> = [
  { value: 'string', label: 'String' },
  { value: 'number', label: 'Number' },
  { value: 'boolean', label: 'Boolean' },
  { value: 'object', label: 'Object' },
  { value: 'array', label: 'Array' },
  { value: 'any', label: 'Any' },
];

const VOID_KIND_OPTION: { value: ContextValueSchemaKind; label: string } = {
  value: 'void',
  label: 'Void',
};

function getKindOptions(allowVoid: boolean): Array<{ value: ContextValueSchemaKind; label: string }> {
  return allowVoid ? [VOID_KIND_OPTION, ...BASE_KIND_OPTIONS] : BASE_KIND_OPTIONS;
}

export function createContextSchemaForKind(
  kind: ContextValueSchemaKind,
  source?: ContextSchemaSource | undefined,
): ContextValueSchema {
  if (kind === 'object') {
    return {
      kind,
      properties: {},
      ...(source ? { source } : {}),
    };
  }
  if (kind === 'array') {
    return {
      kind,
      items: {
        kind: 'any',
        ...(source ? { source } : {}),
      },
      ...(source ? { source } : {}),
    };
  }
  return {
    kind,
    ...(source ? { source } : {}),
  };
}

export function normalizeContextFieldName(raw: string): string {
  return raw.replace(/[^a-zA-Z0-9_]/g, '');
}

function coerceContextSchemaKind(
  current: ContextValueSchema | undefined,
  kind: ContextValueSchemaKind,
  source?: ContextSchemaSource | undefined,
): ContextValueSchema {
  if (current?.kind === kind) {
    return cloneContextValueSchema(current);
  }
  return createContextSchemaForKind(kind, source ?? current?.source);
}

function getSchemaOrAny(schema: ContextValueSchema | undefined): ContextValueSchema {
  return schema ? cloneContextValueSchema(schema) : { kind: 'any' };
}

function setObjectProperty(
  schema: ContextValueSchema,
  key: string,
  value: ContextValueSchema | undefined,
): ContextValueSchema {
  const properties = { ...(schema.properties ?? {}) };
  if (value) {
    properties[key] = value;
  } else {
    delete properties[key];
  }
  return {
    ...schema,
    kind: 'object',
    properties,
  };
}

function renameObjectProperty(
  schema: ContextValueSchema,
  fromKey: string,
  toKey: string,
): ContextValueSchema {
  const nextKey = normalizeContextFieldName(toKey);
  if (!nextKey || nextKey === fromKey || schema.properties?.[nextKey]) {
    return schema;
  }
  const properties = { ...(schema.properties ?? {}) };
  const value = properties[fromKey];
  delete properties[fromKey];
  if (value) {
    properties[nextKey] = value;
  }
  return {
    ...schema,
    properties,
  };
}

export interface ContextSchemaEditorProps {
  value?: ContextValueSchema | undefined;
  onChange: (schema: ContextValueSchema) => void;
  label?: string | undefined;
  allowVoid?: boolean | undefined;
  showRootKind?: boolean | undefined;
  source?: ContextSchemaSource | undefined;
  className?: string | undefined;
}

export function ContextSchemaEditor({
  value,
  onChange,
  label = 'Schema',
  allowVoid = false,
  showRootKind = true,
  source,
  className,
}: ContextSchemaEditorProps) {
  const schema = getSchemaOrAny(value);
  const kindOptions = useMemo(() => getKindOptions(allowVoid), [allowVoid]);
  const [newPropertyName, setNewPropertyName] = useState('');

  const handleKindChange = (kind: ContextValueSchemaKind) => {
    onChange(coerceContextSchemaKind(schema, kind, source));
  };

  const handleAddProperty = () => {
    const key = normalizeContextFieldName(newPropertyName.trim());
    if (!key || schema.properties?.[key]) {
      return;
    }
    setNewPropertyName('');
    onChange(setObjectProperty(schema, key, createContextSchemaForKind('any', source)));
  };

  return (
    <div className={`flex flex-col gap-2 ${className ?? ''}`}>
      {showRootKind ? (
        <label className="flex flex-col gap-1.5">
          <span className="text-[11px] font-medium text-text-secondary">{label}</span>
          <select
            value={schema.kind}
            onChange={(event) => handleKindChange(event.target.value as ContextValueSchemaKind)}
            className="bg-bg-sidebar border border-border-ide rounded px-2 py-1.5 text-[12px] outline-none focus:border-primary"
          >
            {kindOptions.map((option) => (
              <option key={option.value} value={option.value}>
                {option.label}
              </option>
            ))}
          </select>
        </label>
      ) : null}

      {schema.kind === 'object' ? (
        <div className="flex flex-col gap-2 rounded-md border border-border-ide/60 bg-bg-sidebar/60 p-2">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-medium text-text-secondary">Object Fields</span>
            <span className="text-[10px] text-text-secondary/70">
              {Object.keys(schema.properties ?? {}).length}
            </span>
          </div>
          <div className="flex flex-col gap-2">
            {Object.entries(schema.properties ?? {}).map(([key, child]) => (
              <div key={key} className="rounded border border-border-ide/50 bg-bg-panel/60 p-2">
                <div className="mb-2 flex items-center gap-2">
                  <input
                    value={key}
                    onChange={(event) => onChange(renameObjectProperty(schema, key, event.target.value))}
                    className="min-w-0 flex-1 rounded border border-border-ide bg-bg-sidebar px-2 py-1 text-[12px] font-mono outline-none focus:border-primary"
                  />
                  <label className="flex shrink-0 items-center gap-1 text-[10px] text-text-secondary">
                    <input
                      type="checkbox"
                      checked={Boolean(child.required)}
                      onChange={(event) => {
                        onChange(
                          setObjectProperty(schema, key, {
                            ...child,
                            required: event.target.checked,
                          }),
                        );
                      }}
                    />
                    required
                  </label>
                  <button
                    type="button"
                    onClick={() => onChange(setObjectProperty(schema, key, undefined))}
                    className="shrink-0 rounded px-1.5 py-1 text-[11px] text-text-secondary hover:bg-danger-bg hover:text-danger"
                  >
                    删除
                  </button>
                </div>
                <ContextSchemaEditor
                  value={child}
                  onChange={(next) => onChange(setObjectProperty(schema, key, next))}
                  label="Field Type"
                  source={source}
                />
              </div>
            ))}
          </div>
          <div className="flex gap-2">
            <input
              value={newPropertyName}
              onChange={(event) => setNewPropertyName(normalizeContextFieldName(event.target.value))}
              onKeyDown={(event) => {
                if (event.key === 'Enter') {
                  handleAddProperty();
                }
              }}
              placeholder="字段名"
              className="min-w-0 flex-1 rounded border border-border-ide bg-bg-panel px-2 py-1.5 text-[12px] outline-none focus:border-primary"
            />
            <button
              type="button"
              onClick={handleAddProperty}
              disabled={!newPropertyName.trim() || Boolean(schema.properties?.[newPropertyName.trim()])}
              className="rounded bg-primary/10 px-2 py-1.5 text-[12px] text-primary disabled:pointer-events-none disabled:opacity-50"
            >
              添加
            </button>
          </div>
        </div>
      ) : null}

      {schema.kind === 'array' ? (
        <div className="flex flex-col gap-2 rounded-md border border-border-ide/60 bg-bg-sidebar/60 p-2">
          <span className="text-[11px] font-medium text-text-secondary">Array Item</span>
          <ContextSchemaEditor
            value={schema.items ?? { kind: 'any' }}
            onChange={(items) => onChange({ ...schema, items })}
            label="Item Type"
            source={source}
          />
        </div>
      ) : null}

      {!showRootKind && schema.kind !== 'object' && schema.kind !== 'array' ? (
        <div className="rounded-md border border-border-ide/50 bg-bg-sidebar/60 px-2 py-2 text-[11px] text-text-secondary">
          当前类型没有子字段。
        </div>
      ) : null}
    </div>
  );
}

export interface ContextSchemaFieldListEditorProps {
  fields: ContextSchemaField[];
  onChange: (fields: ContextSchemaField[]) => void;
  emptyLabel?: string | undefined;
  addLabel?: string | undefined;
  sourceForField?: ((name: string) => ContextSchemaSource | undefined) | undefined;
}

export function ContextSchemaFieldListEditor({
  fields,
  onChange,
  emptyLabel = '暂无字段',
  addLabel = '添加字段',
  sourceForField,
}: ContextSchemaFieldListEditorProps) {
  const handleAddField = () => {
    let index = fields.length + 1;
    let name = `param${index}`;
    const names = new Set(fields.map((field) => field.name));
    while (names.has(name)) {
      index += 1;
      name = `param${index}`;
    }
    onChange([
      ...fields,
      {
        name,
        schema: createContextSchemaForKind('any', sourceForField?.(name)),
      },
    ]);
  };

  const handleRenameField = (index: number, rawName: string) => {
    const nextName = normalizeContextFieldName(rawName);
    if (!nextName) {
      return;
    }
    if (fields.some((field, fieldIndex) => fieldIndex !== index && field.name === nextName)) {
      return;
    }
    onChange(
      fields.map((field, fieldIndex) =>
        fieldIndex === index
          ? {
              name: nextName,
              schema: {
                ...field.schema,
                ...(sourceForField?.(nextName) ? { source: sourceForField(nextName) } : {}),
              },
            }
          : field,
      ),
    );
  };

  const handleChangeSchema = (index: number, schema: ContextValueSchema) => {
    onChange(
      fields.map((field, fieldIndex) =>
        fieldIndex === index
          ? {
              ...field,
              schema: {
                ...schema,
                ...(sourceForField?.(field.name) ? { source: sourceForField(field.name) } : {}),
              },
            }
          : field,
      ),
    );
  };

  return (
    <div className="flex flex-col gap-2">
      {fields.length === 0 ? (
        <span className="text-[11px] text-text-secondary/70">{emptyLabel}</span>
      ) : null}
      {fields.map((field, index) => (
        <div key={`${field.name}:${index}`} className="rounded-md border border-border-ide/60 bg-bg-panel/70 p-2">
          <div className="mb-2 flex items-center gap-2">
            <input
              value={field.name}
              onChange={(event) => handleRenameField(index, event.target.value)}
              className="min-w-0 flex-1 rounded border border-border-ide bg-bg-sidebar px-2 py-1 text-[12px] font-mono outline-none focus:border-primary"
            />
            <button
              type="button"
              onClick={() => onChange(fields.filter((_, fieldIndex) => fieldIndex !== index))}
              className="shrink-0 rounded px-1.5 py-1 text-[11px] text-text-secondary hover:bg-danger-bg hover:text-danger"
            >
              删除
            </button>
          </div>
          <ContextSchemaEditor
            value={field.schema}
            onChange={(nextSchema) => handleChangeSchema(index, nextSchema)}
            label="Type"
            source={sourceForField?.(field.name)}
          />
        </div>
      ))}
      <button
        type="button"
        onClick={handleAddField}
        className="rounded border border-border-ide/70 bg-bg-sidebar px-2 py-1.5 text-[12px] text-text-secondary hover:border-primary/50 hover:text-primary"
      >
        {addLabel}
      </button>
    </div>
  );
}
