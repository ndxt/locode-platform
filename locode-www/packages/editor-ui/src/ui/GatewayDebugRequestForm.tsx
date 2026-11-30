import { i18n, useCurrentLocale } from '@shenbi/i18n';
import React, { useContext, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import {
  Braces,
  Code2,
  FileUp,
  Loader2,
  Play,
  Plus,
  Save,
  Table2,
  Trash2,
  Wand2,
  XCircle,
} from 'lucide-react';
import type { ContextValueSchema } from '@shenbi/schema';
import {
  DEFAULT_GATEWAY_DEBUG_DRAFT,
  type GatewayDebugDraft,
  type GatewayDebugTarget,
} from '../store/executionStore';
import {
  clearGatewayDebugHistory,
  deleteGatewayDebugHistoryEntry,
  getGatewayDebugHistoryKey,
  GatewayDebugHistoryScopeContext,
  listGatewayDebugHistory,
  restoreGatewayHistoryInput,
  saveGatewayDebugHistory,
  subscribeGatewayDebugHistory,
  type GatewayDebugHistoryEntry,
} from './gatewayDebugHistory';

export type GatewayDebugDraftField = keyof GatewayDebugDraft;
type DraftField = GatewayDebugDraftField;
export type GatewayDebugFieldKind = 'json' | 'file';

export interface GatewayDebugRequestField {
  field: GatewayDebugDraftField;
  kind: GatewayDebugFieldKind;
  label: string;
  hint?: string | undefined;
  rows?: number | undefined;
  sampleFromParams?: boolean | undefined;
}

type DebugField = GatewayDebugRequestField;
type JsonEditMode = 'json' | 'kv';
type BodyMode = GatewayDebugDraft['bodyMode'];

export interface GatewayDebugRequestFormProps {
  target: GatewayDebugTarget | null;
  draft: GatewayDebugDraft;
  running?: boolean | undefined;
  compact?: boolean | undefined;
  onDraftChange: (draft: Partial<GatewayDebugDraft>) => void;
  onRun: (draft: GatewayDebugDraft) => void;
}

export interface GatewayDebugRequestControllerOptions {
  target: GatewayDebugTarget | null;
  draft: GatewayDebugDraft;
  onDraftChange: (draft: Partial<GatewayDebugDraft>) => void;
  onRun: (draft: GatewayDebugDraft) => void;
}

export interface GatewayDebugRequestController extends GatewayDebugRequestControllerOptions {
  historyAvailable: boolean;
  historyEntries: GatewayDebugHistoryEntry[];
  selectedHistoryId: string;
  errors: Record<string, string>;
  availableFields: GatewayDebugRequestField[];
  activeField: GatewayDebugDraftField;
  activeFieldConfig: GatewayDebugRequestField | undefined;
  runDisabledReason: string | undefined;
  taskType: string;
  targetLabel: string;
  route: string;
  requestBodyType: string;
  setActiveField: (field: GatewayDebugDraftField) => void;
  handleSelectHistory: (entryId: string) => void;
  handleDeleteHistory: () => void;
  handleClearHistory: () => void;
  handleSaveHistory: () => void;
  handleRun: () => void;
  handleFormatField: (field: GatewayDebugDraftField) => void;
  handleFillSample: (field: GatewayDebugRequestField) => void;
}

const TASK_TYPE_LABELS: Record<string, string> = {
  G: 'GET',
  P: 'POST',
  U: 'PUT',
  D: 'DELETE',
  T: 'TIMER',
  M: 'MESSAGE',
  S: 'MODULE',
};

const HTTP_TASK_TYPES = new Set(['G', 'P', 'U', 'D']);

function normalizeTaskType(target: GatewayDebugTarget | null): string {
  return target?.taskType?.trim() || 'G';
}

function normalizeRequestBodyType(target: GatewayDebugTarget | null): string {
  return target?.requestBodyType?.trim() || 'obj';
}

function getEffectiveRequestBodyType(
  target: GatewayDebugTarget | null,
  draft: GatewayDebugDraft,
): string {
  const requestBodyType = normalizeRequestBodyType(target);
  const taskType = normalizeTaskType(target);
  if ((taskType === 'P' || taskType === 'U') && requestBodyType === 'obj') {
    return draft.bodyMode === 'formData' ? 'formData' : 'obj';
  }
  return requestBodyType;
}

function canSelectBodyMode(target: GatewayDebugTarget | null): boolean {
  const taskType = normalizeTaskType(target);
  return (taskType === 'P' || taskType === 'U') && normalizeRequestBodyType(target) === 'obj';
}

function getTargetMethod(target: GatewayDebugTarget | null): string {
  const taskType = normalizeTaskType(target);
  return target?.method?.trim() || TASK_TYPE_LABELS[taskType] || taskType;
}

function getFieldGroups(
  target: GatewayDebugTarget | null,
  draft: GatewayDebugDraft,
): {
  primary: DebugField[];
  advanced: DebugField[];
} {
  const taskType = normalizeTaskType(target);
  const requestBodyType = getEffectiveRequestBodyType(target, draft);

  if (taskType === 'G' || taskType === 'D') {
    return {
      primary: [
        {
          field: 'query',
          kind: 'json',
          get label() {
            return i18n.t('shellChrome.debugRequest.fields.query', { ns: 'editorUi' });
          },
          get hint() {
            return i18n.t('shellChrome.debugRequest.fields.queryHint', { ns: 'editorUi' });
          },
          rows: 7,
          sampleFromParams: true,
        },
      ],
      advanced: [
        {
          field: 'headers',
          kind: 'json',
          get label() {
            return i18n.t('shellChrome.debugRequest.fields.headers', { ns: 'editorUi' });
          },
          get hint() {
            return i18n.t('shellChrome.debugRequest.fields.headersHint', { ns: 'editorUi' });
          },
        },
        {
          field: 'cookies',
          kind: 'json',
          get label() {
            return i18n.t('shellChrome.debugRequest.fields.cookies', { ns: 'editorUi' });
          },
          get hint() {
            return i18n.t('shellChrome.debugRequest.fields.cookiesHint', { ns: 'editorUi' });
          },
        },
      ],
    };
  }

  if (taskType === 'P' || taskType === 'U') {
    if (requestBodyType === 'file') {
      return {
        primary: [
          {
            field: 'fileName',
            kind: 'file',
            get label() {
              return i18n.t('shellChrome.debugRequest.fields.file', { ns: 'editorUi' });
            },
            get hint() {
              return i18n.t('shellChrome.debugRequest.fields.fileHint', { ns: 'editorUi' });
            },
          },
        ],
        advanced: [
          {
            field: 'query',
            kind: 'json',
            get label() {
              return i18n.t('shellChrome.debugRequest.fields.query', { ns: 'editorUi' });
            },
            get hint() {
              return i18n.t('shellChrome.debugRequest.fields.additionalQueryHint', {
                ns: 'editorUi',
              });
            },
            sampleFromParams: true,
          },
          {
            field: 'headers',
            kind: 'json',
            get label() {
              return i18n.t('shellChrome.debugRequest.fields.headers', { ns: 'editorUi' });
            },
            get hint() {
              return i18n.t('shellChrome.debugRequest.fields.headersHint', { ns: 'editorUi' });
            },
          },
        ],
      };
    }

    return {
      primary: [
        requestBodyType === 'formData'
          ? {
              field: 'formData',
              kind: 'json',
              get label() {
                return i18n.t('shellChrome.debugRequest.fields.formData', { ns: 'editorUi' });
              },
              get hint() {
                return i18n.t('shellChrome.debugRequest.fields.formDataHint', { ns: 'editorUi' });
              },
              rows: 9,
            }
          : {
              field: 'body',
              kind: 'json',
              get label() {
                return i18n.t('shellChrome.debugRequest.fields.body', { ns: 'editorUi' });
              },
              get hint() {
                return i18n.t('shellChrome.debugRequest.fields.bodyHint', { ns: 'editorUi' });
              },
              rows: 9,
            },
      ],
      advanced: [
        {
          field: 'query',
          kind: 'json',
          get label() {
            return i18n.t('shellChrome.debugRequest.fields.query', { ns: 'editorUi' });
          },
          get hint() {
            return i18n.t('shellChrome.debugRequest.fields.additionalQueryHint', {
              ns: 'editorUi',
            });
          },
          sampleFromParams: true,
        },
        {
          field: 'headers',
          kind: 'json',
          get label() {
            return i18n.t('shellChrome.debugRequest.fields.headers', { ns: 'editorUi' });
          },
          get hint() {
            return i18n.t('shellChrome.debugRequest.fields.headersHint', { ns: 'editorUi' });
          },
        },
        {
          field: 'cookies',
          kind: 'json',
          get label() {
            return i18n.t('shellChrome.debugRequest.fields.cookies', { ns: 'editorUi' });
          },
          get hint() {
            return i18n.t('shellChrome.debugRequest.fields.cookiesHint', { ns: 'editorUi' });
          },
        },
      ],
    };
  }

  if (taskType === 'T') {
    return {
      primary: [
        {
          field: 'timerParams',
          kind: 'json',
          get label() {
            return i18n.t('shellChrome.debugRequest.fields.timerParams', { ns: 'editorUi' });
          },
          get hint() {
            return i18n.t('shellChrome.debugRequest.fields.timerHint', { ns: 'editorUi' });
          },
          rows: 9,
          sampleFromParams: true,
        },
      ],
      advanced: [],
    };
  }

  if (taskType === 'M') {
    return {
      primary: [
        {
          field: 'message',
          kind: 'json',
          get label() {
            return i18n.t('shellChrome.debugRequest.fields.message', { ns: 'editorUi' });
          },
          get hint() {
            return i18n.t('shellChrome.debugRequest.fields.messageHint', { ns: 'editorUi' });
          },
          rows: 9,
        },
      ],
      advanced: [],
    };
  }

  return {
    primary: [
      {
        field: 'moduleParams',
        kind: 'json',
        get label() {
          return i18n.t('shellChrome.debugRequest.fields.moduleParams', { ns: 'editorUi' });
        },
        get hint() {
          return i18n.t('shellChrome.debugRequest.fields.moduleHint', { ns: 'editorUi' });
        },
        rows: 9,
        sampleFromParams: true,
      },
    ],
    advanced: [
      {
        field: 'query',
        kind: 'json',
        get label() {
          return i18n.t('shellChrome.debugRequest.fields.query', { ns: 'editorUi' });
        },
        get hint() {
          return i18n.t('shellChrome.debugRequest.fields.additionalQueryHint', { ns: 'editorUi' });
        },
        sampleFromParams: true,
      },
      {
        field: 'headers',
        kind: 'json',
        get label() {
          return i18n.t('shellChrome.debugRequest.fields.headers', { ns: 'editorUi' });
        },
        get hint() {
          return i18n.t('shellChrome.debugRequest.fields.headersHint', { ns: 'editorUi' });
        },
      },
      {
        field: 'cookies',
        kind: 'json',
        get label() {
          return i18n.t('shellChrome.debugRequest.fields.cookies', { ns: 'editorUi' });
        },
        get hint() {
          return i18n.t('shellChrome.debugRequest.fields.cookiesHint', { ns: 'editorUi' });
        },
      },
    ],
  };
}

function schemaToSampleValue(schema: ContextValueSchema | undefined): unknown {
  if (!schema) {
    return {};
  }
  if (schema.enum && schema.enum.length > 0) {
    return schema.enum[0];
  }
  if (schema.nullable) {
    return null;
  }
  switch (schema.kind) {
    case 'string':
      return '';
    case 'number':
      return 0;
    case 'boolean':
      return false;
    case 'object':
      return Object.fromEntries(
        Object.entries(schema.properties ?? {}).map(([key, child]) => [
          key,
          schemaToSampleValue(child),
        ]),
      );
    case 'array':
      return [schemaToSampleValue(schema.items)];
    case 'void':
      return null;
    case 'any':
    default:
      return {};
  }
}

function paramsSchemaToSample(paramsSchema: Record<string, ContextValueSchema> | undefined) {
  return Object.fromEntries(
    Object.entries(paramsSchema ?? {}).map(([key, schema]) => [key, schemaToSampleValue(schema)]),
  );
}

function formatJson(source: string): string {
  return JSON.stringify(JSON.parse(source || '{}'), null, 2);
}

function parseJsonObject(source: string): Record<string, unknown> | null {
  try {
    const value = JSON.parse(source || '{}');
    if (!value || typeof value !== 'object' || Array.isArray(value)) {
      return null;
    }
    return value as Record<string, unknown>;
  } catch {
    return null;
  }
}

function keyValueDisplayValue(value: unknown): string {
  if (typeof value === 'string') {
    return value;
  }
  if (value === undefined) {
    return '';
  }
  return JSON.stringify(value, null, 2);
}

function parseKeyValueDisplayValue(value: string): unknown {
  const trimmedValue = value.trim();
  if (!trimmedValue) {
    return '';
  }
  try {
    return JSON.parse(trimmedValue);
  } catch {
    return value;
  }
}

function getNextKeyValueName(source: Record<string, unknown>) {
  let index = Object.keys(source).length + 1;
  let key = `param${index}`;
  while (Object.prototype.hasOwnProperty.call(source, key)) {
    index += 1;
    key = `param${index}`;
  }
  return key;
}

function parseVisibleJsonFields(fields: DebugField[], draft: GatewayDebugDraft) {
  const errors: Record<string, string> = {};
  for (const field of fields) {
    if (field.kind !== 'json') {
      continue;
    }
    try {
      JSON.parse(String(draft[field.field] || '{}'));
    } catch {
      Object.defineProperty(errors, field.field, {
        enumerable: true,
        configurable: true,
        get: () =>
          i18n.t('shellChrome.debugRequest.fieldJsonError', { ns: 'editorUi', field: field.label }),
      });
    }
  }
  return errors;
}

function getRunDisabledReason(target: GatewayDebugTarget | null): string | undefined {
  if (target?.canRun === false) {
    return (
      target.unsupportedReason || i18n.t('shellChrome.debugRequest.unsupported', { ns: 'editorUi' })
    );
  }
  return undefined;
}

function cloneDraft(draft: GatewayDebugDraft): GatewayDebugDraft {
  return {
    ...DEFAULT_GATEWAY_DEBUG_DRAFT,
    ...draft,
    fileName: draft.fileName || '',
  };
}

export function useGatewayDebugRequestController({
  target,
  draft,
  onDraftChange,
  onRun,
}: GatewayDebugRequestControllerOptions): GatewayDebugRequestController {
  useCurrentLocale();
  const scope = useContext(GatewayDebugHistoryScopeContext);
  const historyKey = getGatewayDebugHistoryKey(scope, target);
  const targetKey =
    historyKey ?? JSON.stringify([target?.fileId, target?.taskType, target?.requestBodyType]);
  const previousTargetRef = useRef<string | null>(null);
  const [history, setHistory] = useState<{
    key: string | undefined;
    entries: GatewayDebugHistoryEntry[];
  }>({
    key: undefined,
    entries: [],
  });
  const historyEntries = historyKey && history.key === historyKey ? history.entries : [];
  const [selectedHistoryId, setSelectedHistoryId] = useState('');
  const [errors, setErrors] = useState<Record<string, string>>({});
  const fieldGroups = useMemo(() => getFieldGroups(target, draft), [draft, target]);
  const availableFields = useMemo(
    () => [...fieldGroups.primary, ...fieldGroups.advanced],
    [fieldGroups],
  );
  const [activeField, setActiveField] = useState<DraftField>(
    () => availableFields[0]?.field ?? 'query',
  );
  const runDisabledReason = getRunDisabledReason(target);
  const taskType = normalizeTaskType(target);
  const method = getTargetMethod(target);
  const route = target?.path?.trim() || '/';
  const requestBodyType = getEffectiveRequestBodyType(target, draft);
  const targetLabel = HTTP_TASK_TYPES.has(taskType)
    ? method
    : TASK_TYPE_LABELS[taskType] || taskType;

  useLayoutEffect(() => {
    const previous = previousTargetRef.current;
    if (previous === targetKey) return;
    previousTargetRef.current = targetKey;
    const entries = listGatewayDebugHistory(scope, target);
    setHistory({ key: historyKey, entries });
    setSelectedHistoryId('');
    setErrors({});
    setActiveField(availableFields[0]?.field ?? 'query');
    const emptyDraft = (Object.keys(DEFAULT_GATEWAY_DEBUG_DRAFT) as DraftField[]).every(
      (field) => draft[field] === DEFAULT_GATEWAY_DEBUG_DRAFT[field],
    );
    if (previous || (emptyDraft && entries[0])) {
      onDraftChange({
        ...DEFAULT_GATEWAY_DEBUG_DRAFT,
        ...(entries[0] ? restoreGatewayHistoryInput(entries[0].input) : {}),
      });
    }
  }, [availableFields, draft, historyKey, onDraftChange, scope, target, targetKey]);

  useEffect(() => {
    if (!historyKey) return;
    return subscribeGatewayDebugHistory(historyKey, () => {
      const entries = listGatewayDebugHistory(scope, target);
      setHistory({ key: historyKey, entries });
      setSelectedHistoryId((id) => (entries.some((entry) => entry.id === id) ? id : ''));
    });
  }, [historyKey, scope, target]);

  useEffect(() => {
    const firstField = availableFields[0]?.field ?? 'query';
    const hasActiveField = availableFields.some((field) => field.field === activeField);
    if (!hasActiveField) {
      setActiveField(firstField);
    }
  }, [activeField, availableFields]);

  const refreshHistory = (entries: GatewayDebugHistoryEntry[]) => {
    setHistory({ key: historyKey, entries });
  };

  const validateVisibleFields = () => {
    const nextErrors = parseVisibleJsonFields(availableFields, draft);
    setErrors(nextErrors);
    const firstErrorField = availableFields.find((field) => nextErrors[field.field])?.field;
    if (firstErrorField) {
      setActiveField(firstErrorField);
    }
    return Object.keys(nextErrors).length === 0;
  };

  const handleSaveHistory = () => {
    if (!validateVisibleFields()) {
      return;
    }
    const nextEntries = saveGatewayDebugHistory(scope, target, draft);
    refreshHistory(nextEntries);
    setSelectedHistoryId(nextEntries[0]?.id ?? '');
  };

  const handleRun = () => {
    if ((scope && !scope.isCurrent()) || !validateVisibleFields() || runDisabledReason) {
      return;
    }
    const nextEntries = saveGatewayDebugHistory(scope, target, draft);
    refreshHistory(nextEntries);
    setSelectedHistoryId(nextEntries[0]?.id ?? '');
    onRun(cloneDraft(draft));
  };

  const handleSelectHistory = (entryId: string) => {
    if (!scope?.isCurrent()) return;
    setSelectedHistoryId(entryId);
    const entry = historyEntries.find((item) => item.id === entryId);
    if (entry) {
      onDraftChange(restoreGatewayHistoryInput(entry.input));
      setErrors({});
    }
  };

  const handleDeleteHistory = () => {
    if (!selectedHistoryId) {
      return;
    }
    const nextEntries = deleteGatewayDebugHistoryEntry(scope, target, selectedHistoryId);
    setSelectedHistoryId('');
    refreshHistory(nextEntries);
  };

  const handleClearHistory = () => {
    setSelectedHistoryId('');
    refreshHistory(clearGatewayDebugHistory(scope, target));
  };

  const handleFormatField = (field: DraftField) => {
    try {
      onDraftChange({ [field]: formatJson(String(draft[field] || '{}')) });
      setErrors((current) => {
        const next = Object.defineProperties(
          {},
          Object.getOwnPropertyDescriptors(current),
        ) as Record<string, string>;
        delete next[field];
        return next;
      });
    } catch {
      setErrors(
        (current) =>
          Object.defineProperty(
            Object.defineProperties({}, Object.getOwnPropertyDescriptors(current)),
            field,
            {
              enumerable: true,
              configurable: true,
              get: () =>
                i18n.t('shellChrome.debugRequest.invalidFieldJson', { ns: 'editorUi', field }),
            },
          ) as Record<string, string>,
      );
    }
  };

  const handleFillSample = (field: DebugField) => {
    const sample = field.sampleFromParams ? paramsSchemaToSample(target?.paramsSchema) : {};
    onDraftChange({ [field.field]: JSON.stringify(sample, null, 2) });
    setErrors((current) => {
      const next = Object.defineProperties({}, Object.getOwnPropertyDescriptors(current)) as Record<
        string,
        string
      >;
      delete next[field.field];
      return next;
    });
  };

  const activeFieldConfig =
    availableFields.find((field) => field.field === activeField) ?? availableFields[0];

  return {
    target,
    draft,
    onDraftChange,
    onRun,
    historyEntries,
    historyAvailable: Boolean(historyKey),
    selectedHistoryId,
    errors,
    availableFields,
    activeField,
    activeFieldConfig,
    runDisabledReason,
    taskType,
    targetLabel,
    route,
    requestBodyType,
    setActiveField,
    handleSelectHistory,
    handleDeleteHistory,
    handleClearHistory,
    handleSaveHistory,
    handleRun,
    handleFormatField,
    handleFillSample,
  };
}

export function GatewayDebugRequestToolbar({
  controller,
  running = false,
  variant = 'form',
  showReason = variant === 'form',
  showRun = true,
}: {
  controller: GatewayDebugRequestController;
  running?: boolean | undefined;
  variant?: 'form' | 'header' | undefined;
  showReason?: boolean | undefined;
  showRun?: boolean | undefined;
}) {
  useCurrentLocale();
  const isHeader = variant === 'header';
  const actionButtonClass = isHeader ? 'h-7 w-7' : 'h-8 w-8';

  return (
    <div
      className={
        isHeader ? 'flex min-w-0 flex-1 flex-col' : 'shrink-0 border-b border-border-ide px-3 py-2'
      }
    >
      <div className="flex min-w-0 flex-wrap items-center gap-2">
        <span
          className={`shrink-0 rounded bg-primary/10 font-semibold text-primary ${
            isHeader ? 'px-1.5 py-0.5 text-[11px]' : 'px-2 py-1 text-[12px]'
          }`}
        >
          {controller.targetLabel}
        </span>
        <span
          className={`min-w-[56px] truncate font-mono text-[12px] text-text-secondary ${
            isHeader ? 'max-w-[180px] flex-[1_1_96px]' : 'max-w-[220px] flex-[1_1_120px]'
          }`}
        >
          {controller.route}
        </span>
        <span className="shrink-0 rounded border border-border-ide px-2 py-0.5 text-[11px] text-text-muted">
          {controller.requestBodyType}
        </span>
        <div className="hidden h-5 w-px shrink-0 bg-border-ide md:block" />
        <select
          aria-label={i18n.t('shellChrome.debugRequest.history', { ns: 'editorUi' })}
          className={`min-w-[150px] rounded border border-border-ide bg-bg-canvas px-2 text-[12px] text-text-primary outline-none focus:border-primary ${
            isHeader ? 'h-7 max-w-[260px] flex-[1_1_180px]' : 'h-8 max-w-[320px] flex-[1_1_220px]'
          }`}
          value={controller.selectedHistoryId}
          disabled={!controller.historyAvailable}
          onChange={(event) => controller.handleSelectHistory(event.target.value)}
        >
          <option value="">
            {i18n.t('shellChrome.debugRequest.selectHistory', { ns: 'editorUi' })}
          </option>
          {controller.historyEntries.map((entry) => (
            <option key={entry.id} value={entry.id}>
              {controller.targetLabel} {new Date(entry.createdAt).toLocaleTimeString()}
              {entry.input.pageNo !== undefined ? ` · pageNo=${entry.input.pageNo}` : ''}
              {entry.input.pageSize !== undefined ? ` · pageSize=${entry.input.pageSize}` : ''}
            </option>
          ))}
        </select>
        <button
          type="button"
          aria-label={i18n.t('shellChrome.debugRequest.deleteHistory', { ns: 'editorUi' })}
          onClick={controller.handleDeleteHistory}
          disabled={!controller.selectedHistoryId}
          className={`flex shrink-0 items-center justify-center rounded border border-border-ide text-text-secondary hover:bg-white/5 hover:text-red-500 disabled:cursor-not-allowed disabled:opacity-40 ${actionButtonClass}`}
          title={i18n.t('shellChrome.debugRequest.deleteHistory', { ns: 'editorUi' })}
        >
          <Trash2 size={14} />
        </button>
        <button
          type="button"
          aria-label={i18n.t('shellChrome.debugRequest.clearHistory', { ns: 'editorUi' })}
          onClick={controller.handleClearHistory}
          disabled={controller.historyEntries.length === 0}
          className={`flex shrink-0 items-center justify-center rounded border border-border-ide text-text-secondary hover:bg-white/5 hover:text-red-500 disabled:cursor-not-allowed disabled:opacity-40 ${actionButtonClass}`}
          title={i18n.t('shellChrome.debugRequest.clearHistory', { ns: 'editorUi' })}
        >
          <XCircle size={14} />
        </button>
        <button
          type="button"
          aria-label={i18n.t('shellChrome.debugRequest.saveHistory', { ns: 'editorUi' })}
          disabled={!controller.historyAvailable}
          onClick={controller.handleSaveHistory}
          className={`flex shrink-0 items-center justify-center rounded border border-border-ide text-text-secondary transition-colors hover:bg-white/5 hover:text-text-primary ${actionButtonClass}`}
          title={i18n.t('shellChrome.debugRequest.saveHistoryHint', { ns: 'editorUi' })}
        >
          <Save size={14} />
        </button>
        {showRun && (
          <GatewayDebugRunButton controller={controller} running={running} variant={variant} />
        )}
      </div>
      {showReason && controller.runDisabledReason && (
        <div className="mt-2 rounded border border-amber-500/30 bg-amber-500/10 px-2 py-1 text-[11px] text-amber-600">
          {controller.runDisabledReason}
        </div>
      )}
    </div>
  );
}

export function GatewayDebugRunButton({
  controller,
  running = false,
  variant = 'form',
}: {
  controller: GatewayDebugRequestController;
  running?: boolean | undefined;
  variant?: 'form' | 'header' | undefined;
}) {
  useCurrentLocale();
  const isHeader = variant === 'header';
  const canRun = !controller.runDisabledReason && !running;
  const runLabel = running
    ? i18n.t('shellChrome.debugRequest.running', { ns: 'editorUi' })
    : HTTP_TASK_TYPES.has(controller.taskType)
      ? i18n.t('shellChrome.debugRequest.run', { ns: 'editorUi' })
      : i18n.t('shellChrome.debugRequest.unavailable', { ns: 'editorUi' });
  const runTitle = controller.runDisabledReason || runLabel;

  return (
    <button
      type="button"
      aria-label={runLabel}
      onClick={controller.handleRun}
      disabled={!canRun}
      className={`flex shrink-0 items-center justify-center rounded bg-primary text-white shadow-sm transition-colors hover:bg-primary-hover active:bg-primary-active disabled:cursor-not-allowed disabled:opacity-50 ${
        isHeader ? 'h-8 w-8' : 'h-8 w-8'
      }`}
      title={runTitle}
    >
      {running ? <Loader2 size={14} className="animate-spin" /> : <Play size={14} />}
    </button>
  );
}

export function GatewayDebugRequestFields({
  controller,
  compact = false,
}: {
  controller: GatewayDebugRequestController;
  compact?: boolean | undefined;
}) {
  useCurrentLocale();
  const {
    activeField,
    activeFieldConfig,
    availableFields,
    draft,
    errors,
    onDraftChange,
    target,
    setActiveField,
    handleFillSample,
    handleFormatField,
  } = controller;
  const [jsonEditModes, setJsonEditModes] = useState<Partial<Record<DraftField, JsonEditMode>>>({});

  const getJsonEditMode = (field: DraftField): JsonEditMode => {
    const explicitMode = jsonEditModes[field];
    if (explicitMode) {
      return explicitMode;
    }
    return parseJsonObject(String(draft[field] || '{}')) ? 'kv' : 'json';
  };

  const setBodyMode = (mode: BodyMode) => {
    onDraftChange({ bodyMode: mode });
    setActiveField(mode === 'formData' ? 'formData' : 'body');
  };

  const setJsonEditMode = (field: DraftField, mode: JsonEditMode) => {
    if (mode === 'kv' && !parseJsonObject(String(draft[field] || '{}'))) {
      return;
    }
    setJsonEditModes((current) => ({ ...current, [field]: mode }));
  };

  const commitKeyValueObject = (field: DraftField, nextObject: Record<string, unknown>) => {
    onDraftChange({ [field]: JSON.stringify(nextObject, null, 2) });
  };

  const getKeyValueObject = (field: DraftField) => parseJsonObject(String(draft[field] || '{}'));

  const updateKeyValueKey = (field: DraftField, oldKey: string, nextKey: string) => {
    const source = getKeyValueObject(field);
    if (!source || oldKey === nextKey) {
      return;
    }
    const entries = Object.entries(source);
    const nextObject: Record<string, unknown> = {};
    for (const [key, value] of entries) {
      if (key === oldKey) {
        nextObject[nextKey] = value;
      } else {
        nextObject[key] = value;
      }
    }
    commitKeyValueObject(field, nextObject);
  };

  const updateKeyValueValue = (field: DraftField, key: string, nextValue: string) => {
    const source = getKeyValueObject(field);
    if (!source) {
      return;
    }
    commitKeyValueObject(field, {
      ...source,
      [key]: parseKeyValueDisplayValue(nextValue),
    });
  };

  const addKeyValueRow = (field: DraftField) => {
    const source = getKeyValueObject(field) ?? {};
    const nextKey = getNextKeyValueName(source);
    commitKeyValueObject(field, {
      ...source,
      [nextKey]: '',
    });
    return nextKey;
  };

  const deleteKeyValueRow = (field: DraftField, keyToDelete: string) => {
    const source = getKeyValueObject(field);
    if (!source) {
      return;
    }
    const { [keyToDelete]: _removed, ...rest } = source;
    commitKeyValueObject(field, rest);
  };

  const renderJsonField = (field: DebugField) => (
    <div key={field.field} className="flex h-full min-h-0 flex-col gap-1.5">
      <div className="flex shrink-0 items-center justify-between gap-3">
        {field.hint && <div className="text-[11px] text-text-muted">{field.hint}</div>}
        <div className="flex items-center gap-1">
          {canSelectBodyMode(target) && (field.field === 'body' || field.field === 'formData') && (
            <div className="mr-1 flex overflow-hidden rounded border border-border-ide">
              <button
                type="button"
                onClick={() => setBodyMode('json')}
                className={`flex h-7 items-center px-2 text-[11px] transition-colors ${
                  draft.bodyMode === 'json'
                    ? 'bg-primary/10 text-primary'
                    : 'text-text-secondary hover:bg-white/5 hover:text-text-primary'
                }`}
                title={i18n.t('shellChrome.debugRequest.useBody', { ns: 'editorUi' })}
              >
                {i18n.t('shellChrome.debugRequest.requestBody', { ns: 'editorUi' })}
              </button>
              <button
                type="button"
                onClick={() => setBodyMode('formData')}
                className={`flex h-7 items-center border-l border-border-ide px-2 text-[11px] transition-colors ${
                  draft.bodyMode === 'formData'
                    ? 'bg-primary/10 text-primary'
                    : 'text-text-secondary hover:bg-white/5 hover:text-text-primary'
                }`}
                title={i18n.t('shellChrome.debugRequest.useFormData', { ns: 'editorUi' })}
              >
                {i18n.t('shellChrome.debugRequest.fields.formData', { ns: 'editorUi' })}
              </button>
            </div>
          )}
          <div className="mr-1 flex overflow-hidden rounded border border-border-ide">
            <button
              type="button"
              onClick={() => setJsonEditMode(field.field, 'json')}
              className={`flex h-7 items-center gap-1 px-2 text-[11px] transition-colors ${
                getJsonEditMode(field.field) === 'json'
                  ? 'bg-primary/10 text-primary'
                  : 'text-text-secondary hover:bg-white/5 hover:text-text-primary'
              }`}
              title={i18n.t('shellChrome.debugRequest.jsonInput', { ns: 'editorUi' })}
            >
              <Code2 size={12} />
              JSON
            </button>
            <button
              type="button"
              onClick={() => setJsonEditMode(field.field, 'kv')}
              disabled={!parseJsonObject(String(draft[field.field] || '{}'))}
              className={`flex h-7 items-center gap-1 border-l border-border-ide px-2 text-[11px] transition-colors disabled:cursor-not-allowed disabled:opacity-40 ${
                getJsonEditMode(field.field) === 'kv'
                  ? 'bg-primary/10 text-primary'
                  : 'text-text-secondary hover:bg-white/5 hover:text-text-primary'
              }`}
              title={i18n.t('shellChrome.debugRequest.keyValueInput', { ns: 'editorUi' })}
            >
              <Table2 size={12} />
              {i18n.t('shellChrome.debugRequest.keyValue', { ns: 'editorUi' })}
            </button>
          </div>
          <button
            type="button"
            onClick={() => handleFillSample(field)}
            className="flex items-center gap-1 rounded border border-border-ide px-2 py-1 text-[11px] text-text-secondary hover:bg-white/5 hover:text-text-primary"
            title={i18n.t('shellChrome.debugRequest.exampleHint', { ns: 'editorUi' })}
          >
            <Wand2 size={12} />
            {i18n.t('shellChrome.debugRequest.example', { ns: 'editorUi' })}
          </button>
          <button
            type="button"
            onClick={() => handleFormatField(field.field)}
            className="flex items-center gap-1 rounded border border-border-ide px-2 py-1 text-[11px] text-text-secondary hover:bg-white/5 hover:text-text-primary"
            title={i18n.t('shellChrome.debugRequest.formatHint', { ns: 'editorUi' })}
          >
            <Braces size={12} />
            {i18n.t('shellChrome.debugRequest.format', { ns: 'editorUi' })}
          </button>
        </div>
      </div>
      {getJsonEditMode(field.field) === 'kv' ? (
        <KeyValueEditor
          field={field}
          value={getKeyValueObject(field.field)}
          onAdd={() => addKeyValueRow(field.field)}
          onKeyChange={(oldKey, nextKey) => updateKeyValueKey(field.field, oldKey, nextKey)}
          onValueChange={(key, nextValue) => updateKeyValueValue(field.field, key, nextValue)}
          onDelete={(key) => deleteKeyValueRow(field.field, key)}
        />
      ) : (
        <textarea
          id={`gateway-debug-${field.field}`}
          aria-label={field.label}
          className={`w-full flex-1 resize-none rounded border border-border-ide bg-bg-canvas p-2 font-mono text-[12px] leading-5 text-[#ce9178] outline-none transition-colors focus:border-primary ${
            compact ? 'min-h-[96px]' : 'min-h-[120px]'
          }`}
          rows={field.rows ?? (compact ? 4 : 5)}
          value={String(draft[field.field] ?? '{}')}
          onChange={(event) => onDraftChange({ [field.field]: event.target.value })}
          spellCheck={false}
        />
      )}
      {errors[field.field] && (
        <div className="shrink-0 text-[11px] text-red-500">{errors[field.field]}</div>
      )}
    </div>
  );

  const renderFileField = (field: DebugField) => (
    <div key={field.field} className="flex h-full min-h-0 flex-col gap-1.5">
      <label className="sr-only" htmlFor="gateway-debug-file">
        {field.label}
      </label>
      {field.hint && <div className="shrink-0 text-[11px] text-text-muted">{field.hint}</div>}
      <label className="flex min-h-[120px] flex-1 cursor-pointer flex-col items-center justify-center gap-2 rounded border border-dashed border-border-ide bg-bg-canvas px-3 py-4 text-text-secondary hover:border-primary/70 hover:text-text-primary">
        <FileUp size={18} />
        <span className="text-[12px]">
          {draft.fileName || i18n.t('shellChrome.debugRequest.chooseFile', { ns: 'editorUi' })}
        </span>
        <input
          id="gateway-debug-file"
          aria-label={field.label}
          type="file"
          className="hidden"
          onChange={(event) => {
            const file = event.target.files?.[0];
            onDraftChange({ fileName: file?.name ?? '' });
          }}
        />
      </label>
    </div>
  );

  const renderField = (field: DebugField) =>
    field.kind === 'file' ? renderFileField(field) : renderJsonField(field);

  return (
    <div className="flex h-full min-h-0 flex-col bg-bg-panel text-text-primary">
      <div className="flex shrink-0 gap-1 overflow-x-auto border-b border-border-ide bg-bg-canvas/40 px-3 pt-2">
        {availableFields.map((field) => {
          const active = field.field === activeField;
          const hasError = Boolean(errors[field.field]);
          return (
            <button
              key={field.field}
              type="button"
              onClick={() => setActiveField(field.field)}
              className={`relative whitespace-nowrap rounded-t px-3 py-2 text-[12px] font-medium transition-colors ${
                active
                  ? 'border border-b-bg-panel border-border-ide bg-bg-panel text-text-primary'
                  : 'border border-transparent text-text-secondary hover:bg-white/5 hover:text-text-primary'
              }`}
            >
              {field.label}
              {hasError && (
                <span className="ml-1 inline-block h-1.5 w-1.5 rounded-full bg-red-500 align-middle" />
              )}
            </button>
          );
        })}
      </div>
      {activeFieldConfig && (
        <div className="min-h-0 flex-1 overflow-hidden px-4 py-3">
          {renderField(activeFieldConfig)}
        </div>
      )}
    </div>
  );
}

function KeyValueEditor({
  field,
  value,
  onAdd,
  onKeyChange,
  onValueChange,
  onDelete,
}: {
  field: DebugField;
  value: Record<string, unknown> | null;
  onAdd: () => string | undefined;
  onKeyChange: (oldKey: string, nextKey: string) => void;
  onValueChange: (key: string, nextValue: string) => void;
  onDelete: (key: string) => void;
}) {
  useCurrentLocale();
  const [pendingFocus, setPendingFocus] = useState<{
    key: string;
    column: 'key' | 'value';
    select?: boolean;
  } | null>(null);
  const keyInputRefs = useRef<Record<string, HTMLInputElement | null>>({});
  const valueInputRefs = useRef<Record<string, HTMLInputElement | null>>({});
  const entries = value ? Object.entries(value) : [];
  const focusCell = (key: string, column: 'key' | 'value', select = false) => {
    setPendingFocus({ key, column, select });
  };
  const addAndFocusKey = () => {
    const nextKey = onAdd();
    if (nextKey) {
      focusCell(nextKey, 'key', true);
    }
  };

  useEffect(() => {
    if (!value || entries.length > 0 || pendingFocus) {
      return;
    }
    addAndFocusKey();
  }, [entries.length, pendingFocus, value]);

  useEffect(() => {
    if (!pendingFocus) {
      return;
    }

    const target =
      pendingFocus.column === 'key'
        ? keyInputRefs.current[pendingFocus.key]
        : valueInputRefs.current[pendingFocus.key];
    if (!target) {
      return;
    }

    target.focus();
    if (pendingFocus.select) {
      target.select();
    }
    setPendingFocus(null);
  }, [entries, pendingFocus]);

  const commitKeyChange = (oldKey: string, nextKey: string) => {
    const normalizedKey = nextKey.trim();
    if (!normalizedKey || normalizedKey === oldKey) {
      return;
    }
    onKeyChange(oldKey, normalizedKey);
  };

  const handleValueTab = (event: React.KeyboardEvent<HTMLInputElement>, index: number) => {
    if (event.shiftKey) {
      return;
    }
    event.preventDefault();
    const nextEntry = entries[index + 1];
    if (nextEntry) {
      focusCell(nextEntry[0], 'key', true);
      return;
    }
    addAndFocusKey();
  };

  if (!value) {
    return (
      <div className="flex min-h-[120px] flex-1 items-center justify-center rounded border border-border-ide bg-bg-canvas px-3 py-4 text-[12px] text-text-muted">
        {i18n.t('shellChrome.debugRequest.objectHint', { ns: 'editorUi' })}
      </div>
    );
  }

  return (
    <div className="flex min-h-[120px] flex-1 flex-col overflow-hidden rounded border border-border-ide bg-bg-canvas shadow-sm">
      <div className="grid shrink-0 grid-cols-[minmax(120px,0.9fr)_minmax(180px,1.4fr)_40px] border-b border-border-ide bg-bg-panel/70 text-[11px] font-medium text-text-secondary">
        <div className="px-2 py-1.5">
          {i18n.t('shellChrome.debugRequest.key', { ns: 'editorUi' })}
        </div>
        <div className="border-l border-border-ide px-2 py-1.5">
          {i18n.t('shellChrome.debugRequest.value', { ns: 'editorUi' })}
        </div>
        <div className="border-l border-border-ide px-2 py-1.5" />
      </div>
      <div className="min-h-0 flex-1 overflow-auto">
        {entries.length === 0 ? (
          <div className="flex h-full items-center justify-center px-3 py-6 text-[12px] text-text-muted">
            {i18n.t('shellChrome.debugRequest.preparing', { ns: 'editorUi' })}
          </div>
        ) : (
          entries.map(([key, entryValue], index) => (
            <div
              key={`${field.field}-${index}`}
              className="grid min-h-9 grid-cols-[minmax(120px,0.9fr)_minmax(180px,1.4fr)_40px] border-b border-border-ide transition-colors hover:bg-white/5 focus-within:bg-primary/5"
            >
              <input
                ref={(node) => {
                  keyInputRefs.current[key] = node;
                }}
                aria-label={i18n.t('shellChrome.debugRequest.fieldKey', {
                  ns: 'editorUi',
                  field: field.label,
                })}
                className="min-w-0 bg-transparent px-2 py-1.5 font-mono text-[12px] text-text-primary outline-none focus:ring-1 focus:ring-inset focus:ring-primary/60"
                value={key}
                onChange={(event) => commitKeyChange(key, event.target.value)}
                onBlur={(event) => commitKeyChange(key, event.target.value)}
                onKeyDown={(event) => {
                  if (event.key === 'Enter') {
                    event.currentTarget.blur();
                  }
                }}
                spellCheck={false}
              />
              <input
                ref={(node) => {
                  valueInputRefs.current[key] = node;
                }}
                aria-label={i18n.t('shellChrome.debugRequest.fieldValue', {
                  ns: 'editorUi',
                  field: field.label,
                })}
                className="min-w-0 border-l border-border-ide bg-transparent px-2 py-1.5 font-mono text-[12px] text-[#ce9178] outline-none focus:ring-1 focus:ring-inset focus:ring-primary/60"
                value={keyValueDisplayValue(entryValue)}
                onChange={(event) => onValueChange(key, event.target.value)}
                onKeyDown={(event) => {
                  if (event.key === 'Tab') {
                    handleValueTab(event, index);
                  }
                }}
                spellCheck={false}
              />
              <button
                type="button"
                aria-label={i18n.t('shellChrome.debugRequest.deleteField', { ns: 'editorUi', key })}
                onClick={() => onDelete(key)}
                className="flex items-center justify-center border-l border-border-ide text-text-secondary transition-colors hover:bg-red-500/10 hover:text-red-500 focus:outline-none focus:ring-1 focus:ring-inset focus:ring-red-500/50"
                title={i18n.t('shellChrome.debugRequest.delete', { ns: 'editorUi' })}
              >
                <Trash2 size={13} />
              </button>
            </div>
          ))
        )}
      </div>
      <div className="shrink-0 border-t border-border-ide p-2">
        <button
          type="button"
          onClick={addAndFocusKey}
          className="flex h-7 items-center gap-1 rounded border border-border-ide bg-bg-panel px-2 text-[11px] text-text-secondary transition-colors hover:border-primary/60 hover:bg-primary/10 hover:text-primary focus:outline-none focus:ring-1 focus:ring-primary/50"
        >
          <Plus size={12} />
          {i18n.t('shellChrome.debugRequest.add', { ns: 'editorUi' })}
        </button>
      </div>
    </div>
  );
}

export function GatewayDebugRequestForm({
  target,
  draft,
  running = false,
  compact = false,
  onDraftChange,
  onRun,
}: GatewayDebugRequestFormProps) {
  const controller = useGatewayDebugRequestController({
    target,
    draft,
    onDraftChange,
    onRun,
  });

  return (
    <div className="flex h-full min-h-0 flex-col bg-bg-panel text-text-primary">
      <GatewayDebugRequestToolbar controller={controller} running={running} />
      <GatewayDebugRequestFields controller={controller} compact={compact} />
    </div>
  );
}
