import { useCurrentLocale } from '@shenbi/i18n';
import { i18n } from '@shenbi/i18n/core';
import React, { useMemo, useState } from 'react';
import { ChevronDown, ChevronRight } from 'lucide-react';
import type {
  ContextSchemaSource,
  ContextValueSchema,
  ContextValueSchemaKind,
} from '@shenbi/schema';
import { cloneContextValueSchema } from '@shenbi/schema';
import { getContextSchemaRefSummary } from './context-schema-ref-utils';

export interface ContextSchemaField {
  name: string;
  schema: ContextValueSchema;
}

export type ContextSchemaEditorMode = 'readonly' | 'edit';

const BASE_KIND_OPTIONS: Array<{ value: ContextValueSchemaKind; label: string }> = [
  {
    value: 'string',
    get label() {
      return i18n.t('contextUi.kinds.string', { ns: 'editorUi' });
    },
  },
  {
    value: 'number',
    get label() {
      return i18n.t('contextUi.kinds.number', { ns: 'editorUi' });
    },
  },
  {
    value: 'boolean',
    get label() {
      return i18n.t('contextUi.kinds.boolean', { ns: 'editorUi' });
    },
  },
  {
    value: 'object',
    get label() {
      return i18n.t('contextUi.kinds.object', { ns: 'editorUi' });
    },
  },
  {
    value: 'array',
    get label() {
      return i18n.t('contextUi.kinds.array', { ns: 'editorUi' });
    },
  },
  {
    value: 'any',
    get label() {
      return i18n.t('contextUi.kinds.any', { ns: 'editorUi' });
    },
  },
];

const VOID_KIND_OPTION: { value: ContextValueSchemaKind; label: string } = {
  value: 'void',
  get label() {
    return i18n.t('contextUi.kinds.void', { ns: 'editorUi' });
  },
};

const fieldInputClass =
  'min-w-0 rounded border border-border-ide bg-bg-sidebar px-2 py-1 text-[11px] leading-4 outline-none focus:border-primary';
const fieldSelectClass =
  'h-[26px] rounded border border-border-ide bg-bg-sidebar px-1.5 text-[11px] leading-4 outline-none focus:border-primary';
const subtleButtonClass =
  'rounded px-1.5 py-1 text-[11px] leading-4 text-text-secondary hover:bg-text-primary/5 hover:text-text-primary';

function getKindOptions(
  allowVoid: boolean,
): Array<{ value: ContextValueSchemaKind; label: string }> {
  return allowVoid ? [VOID_KIND_OPTION, ...BASE_KIND_OPTIONS] : BASE_KIND_OPTIONS;
}

function isComplexSchema(schema: ContextValueSchema): boolean {
  return schema.kind === 'object' || schema.kind === 'array';
}

export function getContextSchemaSummary(schema: ContextValueSchema | undefined): string {
  const safeSchema = schema ?? { kind: 'any' };
  if (safeSchema.typeRef) {
    return getContextSchemaRefSummary(safeSchema);
  }
  if (safeSchema.kind === 'object') {
    const count = Object.keys(safeSchema.properties ?? {}).length;
    return i18n.t('contextUi.summary.objectFields', { ns: 'editorUi', count });
  }
  if (safeSchema.kind === 'array') {
    return `array<${safeSchema.items?.kind ?? 'any'}>`;
  }
  return safeSchema.kind;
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
  mode?: ContextSchemaEditorMode | undefined;
}

export function ContextSchemaEditor({
  value,
  onChange,
  label = i18n.t('contextUi.fields.schema', { ns: 'editorUi' }),
  allowVoid = false,
  showRootKind = true,
  source,
  className,
  mode = 'edit',
}: ContextSchemaEditorProps) {
  useCurrentLocale();
  const schema = getSchemaOrAny(value);
  const kindOptions = useMemo(() => getKindOptions(allowVoid), [allowVoid]);

  const handleKindChange = (kind: ContextValueSchemaKind) => {
    onChange(coerceContextSchemaKind(schema, kind, source));
  };

  return (
    <div className={`flex flex-col gap-1.5 text-[11px] ${className ?? ''}`}>
      {showRootKind ? (
        <label className="flex flex-col gap-1">
          <span className="text-[11px] font-medium text-text-secondary">{label}</span>
          {mode === 'edit' ? (
            <select
              value={schema.kind}
              onChange={(event) => handleKindChange(event.target.value as ContextValueSchemaKind)}
              className={fieldSelectClass}
            >
              {kindOptions.map((option) => (
                <option key={option.value} value={option.value}>
                  {option.label}
                </option>
              ))}
            </select>
          ) : (
            <div className="rounded border border-border-ide/60 bg-bg-sidebar/60 px-2 py-1 text-[11px] text-text-secondary">
              {getContextSchemaSummary(schema)}
            </div>
          )}
        </label>
      ) : null}

      {schema.kind === 'object' ? (
        <ObjectSchemaTree schema={schema} onChange={onChange} source={source} mode={mode} />
      ) : null}

      {schema.kind === 'array' ? (
        <ArraySchemaTree schema={schema} onChange={onChange} source={source} mode={mode} />
      ) : null}

      {!showRootKind && schema.kind !== 'object' && schema.kind !== 'array' ? (
        <div className="rounded border border-border-ide/50 bg-bg-sidebar/60 px-2 py-1.5 text-[11px] text-text-secondary">
          {i18n.t('contextUi.empty.childFields', { ns: 'editorUi' })}
        </div>
      ) : null}
    </div>
  );
}

function ObjectSchemaTree({
  schema,
  onChange,
  source,
  mode,
}: {
  schema: ContextValueSchema;
  onChange: (schema: ContextValueSchema) => void;
  source?: ContextSchemaSource | undefined;
  mode: ContextSchemaEditorMode;
}) {
  useCurrentLocale();
  const [expandedKeys, setExpandedKeys] = useState<Set<string>>(() => new Set());
  const [newPropertyName, setNewPropertyName] = useState('');
  const [newPropertyKind, setNewPropertyKind] = useState<ContextValueSchemaKind>('any');
  const properties = schema.properties ?? {};
  const propertyEntries = Object.entries(properties);

  const toggleExpanded = (key: string) => {
    setExpandedKeys((current) => {
      const next = new Set(current);
      if (next.has(key)) {
        next.delete(key);
      } else {
        next.add(key);
      }
      return next;
    });
  };

  const expandKey = (key: string) => {
    setExpandedKeys((current) => {
      const next = new Set(current);
      next.add(key);
      return next;
    });
  };

  const handleAddProperty = () => {
    const key = normalizeContextFieldName(newPropertyName.trim());
    if (!key || properties[key]) {
      return;
    }
    const child = createContextSchemaForKind(newPropertyKind, source);
    setNewPropertyName('');
    setNewPropertyKind('any');
    if (isComplexSchema(child)) {
      expandKey(key);
    }
    onChange(setObjectProperty(schema, key, child));
  };

  return (
    <div className="rounded border border-border-ide/60 bg-bg-sidebar/50">
      <div className="flex items-center justify-between border-b border-border-ide/50 px-2 py-1.5">
        <span className="text-[11px] font-medium text-text-secondary">
          {i18n.t('contextUi.fields.objectFields', { ns: 'editorUi' })}
        </span>
        <span className="text-[10px] text-text-secondary/70">{propertyEntries.length}</span>
      </div>

      <div className="flex flex-col">
        {propertyEntries.length === 0 ? (
          <div className="px-2 py-2 text-[11px] text-text-secondary/70">
            {i18n.t('contextUi.empty.fields', { ns: 'editorUi' })}
          </div>
        ) : null}

        {propertyEntries.map(([key, child]) => {
          const expanded = mode === 'readonly' ? isComplexSchema(child) : expandedKeys.has(key);
          return (
            <div key={key} className="border-b border-border-ide/40 last:border-b-0">
              <div className="flex min-h-[28px] items-center gap-1.5 px-2 py-1">
                {isComplexSchema(child) ? (
                  <button
                    type="button"
                    onClick={() => toggleExpanded(key)}
                    className="shrink-0 rounded p-0.5 text-text-secondary hover:bg-text-primary/5"
                    aria-label={
                      expanded
                        ? i18n.t('contextUi.actions.collapseFields', { ns: 'editorUi' })
                        : i18n.t('contextUi.actions.expandFields', { ns: 'editorUi' })
                    }
                  >
                    {expanded ? <ChevronDown size={12} /> : <ChevronRight size={12} />}
                  </button>
                ) : (
                  <span className="w-[17px] shrink-0" />
                )}

                {mode === 'edit' ? (
                  <input
                    value={key}
                    onChange={(event) =>
                      onChange(renameObjectProperty(schema, key, event.target.value))
                    }
                    className={`${fieldInputClass} flex-1 font-mono`}
                  />
                ) : (
                  <span
                    className="min-w-0 flex-1 truncate font-mono text-[11px] text-primary"
                    title={key}
                  >
                    {key}
                  </span>
                )}

                {mode === 'edit' ? (
                  <select
                    value={child.kind}
                    onChange={(event) => {
                      const nextChild = coerceContextSchemaKind(
                        child,
                        event.target.value as ContextValueSchemaKind,
                        source,
                      );
                      if (isComplexSchema(nextChild)) {
                        expandKey(key);
                      }
                      onChange(setObjectProperty(schema, key, nextChild));
                    }}
                    className={`${fieldSelectClass} w-[86px] shrink-0`}
                  >
                    {BASE_KIND_OPTIONS.map((option) => (
                      <option key={option.value} value={option.value}>
                        {option.label}
                      </option>
                    ))}
                  </select>
                ) : (
                  <span className="shrink-0 rounded bg-text-primary/[0.04] px-1.5 py-0.5 text-[10px] text-text-secondary">
                    {child.kind}
                  </span>
                )}

                {mode === 'edit' ? (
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
                    {i18n.t('contextUi.fields.required', { ns: 'editorUi' })}
                  </label>
                ) : child.required ? (
                  <span className="shrink-0 rounded bg-primary/10 px-1.5 py-0.5 text-[10px] text-primary">
                    {i18n.t('contextUi.fields.required', { ns: 'editorUi' })}
                  </span>
                ) : null}

                {mode === 'edit' ? (
                  <button
                    type="button"
                    onClick={() => onChange(setObjectProperty(schema, key, undefined))}
                    className={`${subtleButtonClass} shrink-0 hover:bg-danger-bg hover:text-danger`}
                  >
                    {i18n.t('delete', { ns: 'common' })}
                  </button>
                ) : null}
              </div>

              {expanded && isComplexSchema(child) ? (
                <div className="ml-4 border-l border-border-ide/60 py-1 pl-2 pr-2">
                  <ContextSchemaEditor
                    value={child}
                    onChange={(next) => onChange(setObjectProperty(schema, key, next))}
                    showRootKind={false}
                    source={source}
                    mode={mode}
                  />
                </div>
              ) : null}
            </div>
          );
        })}
      </div>

      {mode === 'edit' ? (
        <div className="flex gap-1.5 border-t border-border-ide/50 p-2">
          <input
            value={newPropertyName}
            onChange={(event) => setNewPropertyName(normalizeContextFieldName(event.target.value))}
            onKeyDown={(event) => {
              if (event.key === 'Enter') {
                handleAddProperty();
              }
            }}
            placeholder={i18n.t('contextUi.fields.name', { ns: 'editorUi' })}
            className={`${fieldInputClass} flex-1`}
          />
          <select
            value={newPropertyKind}
            onChange={(event) => setNewPropertyKind(event.target.value as ContextValueSchemaKind)}
            className={`${fieldSelectClass} w-[78px] shrink-0`}
          >
            {BASE_KIND_OPTIONS.map((option) => (
              <option key={option.value} value={option.value}>
                {option.label}
              </option>
            ))}
          </select>
          <button
            type="button"
            onClick={handleAddProperty}
            disabled={!newPropertyName.trim() || Boolean(properties[newPropertyName.trim()])}
            className="shrink-0 rounded bg-primary/10 px-2 py-1 text-[11px] leading-4 text-primary disabled:pointer-events-none disabled:opacity-50"
          >
            {i18n.t('contextUi.actions.add', { ns: 'editorUi' })}
          </button>
        </div>
      ) : null}
    </div>
  );
}

function ArraySchemaTree({
  schema,
  onChange,
  source,
  mode,
}: {
  schema: ContextValueSchema;
  onChange: (schema: ContextValueSchema) => void;
  source?: ContextSchemaSource | undefined;
  mode: ContextSchemaEditorMode;
}) {
  useCurrentLocale();
  const itemSchema = schema.items ?? { kind: 'any' };
  const [expanded, setExpanded] = useState(() => isComplexSchema(itemSchema));

  const handleItemKindChange = (kind: ContextValueSchemaKind) => {
    const items = coerceContextSchemaKind(itemSchema, kind, source);
    if (isComplexSchema(items)) {
      setExpanded(true);
    }
    onChange({ ...schema, items });
  };

  return (
    <div className="rounded border border-border-ide/60 bg-bg-sidebar/50">
      <div className="flex min-h-[28px] items-center gap-1.5 px-2 py-1">
        {isComplexSchema(itemSchema) ? (
          <button
            type="button"
            onClick={() => setExpanded((current) => !current)}
            className="shrink-0 rounded p-0.5 text-text-secondary hover:bg-text-primary/5"
            aria-label={
              expanded
                ? i18n.t('contextUi.actions.collapseItems', { ns: 'editorUi' })
                : i18n.t('contextUi.actions.expandItems', { ns: 'editorUi' })
            }
          >
            {expanded ? <ChevronDown size={12} /> : <ChevronRight size={12} />}
          </button>
        ) : (
          <span className="w-[17px] shrink-0" />
        )}
        <span className="min-w-0 flex-1 truncate font-mono text-[11px] text-primary">items</span>
        {mode === 'edit' ? (
          <select
            value={itemSchema.kind}
            onChange={(event) => handleItemKindChange(event.target.value as ContextValueSchemaKind)}
            className={`${fieldSelectClass} w-[86px] shrink-0`}
          >
            {BASE_KIND_OPTIONS.map((option) => (
              <option key={option.value} value={option.value}>
                {option.label}
              </option>
            ))}
          </select>
        ) : (
          <span className="shrink-0 rounded bg-text-primary/[0.04] px-1.5 py-0.5 text-[10px] text-text-secondary">
            {itemSchema.kind}
          </span>
        )}
      </div>

      {expanded && isComplexSchema(itemSchema) ? (
        <div className="ml-4 border-l border-border-ide/60 pb-2 pl-2 pr-2">
          <ContextSchemaEditor
            value={itemSchema}
            onChange={(items) => onChange({ ...schema, items })}
            showRootKind={false}
            source={source}
            mode={mode}
          />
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
  emptyLabel = i18n.t('contextUi.empty.fields', { ns: 'editorUi' }),
  addLabel = i18n.t('contextUi.actions.addField', { ns: 'editorUi' }),
  sourceForField,
}: ContextSchemaFieldListEditorProps) {
  useCurrentLocale();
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
    <div className="flex flex-col gap-1.5 text-[11px]">
      {fields.length === 0 ? (
        <span className="text-[11px] text-text-secondary/70">{emptyLabel}</span>
      ) : null}
      {fields.map((field, index) => (
        <div
          key={`${field.name}:${index}`}
          className="rounded border border-border-ide/60 bg-bg-panel/70 p-2"
        >
          <div className="mb-1.5 flex items-center gap-1.5">
            <input
              value={field.name}
              onChange={(event) => handleRenameField(index, event.target.value)}
              className={`${fieldInputClass} flex-1 font-mono`}
            />
            <button
              type="button"
              onClick={() => onChange(fields.filter((_, fieldIndex) => fieldIndex !== index))}
              className={`${subtleButtonClass} shrink-0 hover:bg-danger-bg hover:text-danger`}
            >
              {i18n.t('delete', { ns: 'common' })}
            </button>
          </div>
          <ContextSchemaEditor
            value={field.schema}
            onChange={(nextSchema) => handleChangeSchema(index, nextSchema)}
            label={i18n.t('contextUi.fields.type', { ns: 'editorUi' })}
            source={sourceForField?.(field.name)}
          />
        </div>
      ))}
      <button
        type="button"
        onClick={handleAddField}
        className="rounded border border-border-ide/70 bg-bg-sidebar px-2 py-1 text-[11px] leading-4 text-text-secondary hover:border-primary/50 hover:text-primary"
      >
        {addLabel}
      </button>
    </div>
  );
}
