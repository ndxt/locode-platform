import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Braces, FileUp, Loader2, Play, Save, Trash2, Wand2, XCircle } from 'lucide-react';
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
  listGatewayDebugHistory,
  saveGatewayDebugHistory,
  type GatewayDebugHistoryEntry,
} from './gatewayDebugHistory';

type DraftField = keyof GatewayDebugDraft;
type FieldKind = 'json' | 'file';

interface DebugField {
  field: DraftField;
  kind: FieldKind;
  label: string;
  hint?: string | undefined;
  rows?: number | undefined;
  sampleFromParams?: boolean | undefined;
}

export interface GatewayDebugRequestFormProps {
  target: GatewayDebugTarget | null;
  draft: GatewayDebugDraft;
  running?: boolean | undefined;
  compact?: boolean | undefined;
  onDraftChange: (draft: Partial<GatewayDebugDraft>) => void;
  onRun: (draft: GatewayDebugDraft) => void;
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

function getTargetMethod(target: GatewayDebugTarget | null): string {
  const taskType = normalizeTaskType(target);
  return target?.method?.trim() || TASK_TYPE_LABELS[taskType] || taskType;
}

function getFieldGroups(target: GatewayDebugTarget | null): {
  primary: DebugField[];
  advanced: DebugField[];
} {
  const taskType = normalizeTaskType(target);
  const requestBodyType = normalizeRequestBodyType(target);

  if (taskType === 'G' || taskType === 'D') {
    return {
      primary: [
        {
          field: 'query',
          kind: 'json',
          label: 'Query Params',
          hint: '请求查询参数 JSON',
          rows: 7,
          sampleFromParams: true,
        },
      ],
      advanced: [
        { field: 'urlParams', kind: 'json', label: 'URL Params', hint: '路径占位参数 JSON' },
        { field: 'headers', kind: 'json', label: 'Headers', hint: '请求头 JSON' },
        { field: 'cookies', kind: 'json', label: 'Cookies', hint: 'Cookie JSON' },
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
            label: 'File',
            hint: '仅保留文件名提示，真实 File 不写入本地历史',
          },
        ],
        advanced: [
          {
            field: 'query',
            kind: 'json',
            label: 'Query Params',
            hint: '附加查询参数 JSON',
            sampleFromParams: true,
          },
          { field: 'headers', kind: 'json', label: 'Headers', hint: '请求头 JSON' },
        ],
      };
    }

    return {
      primary: [{ field: 'body', kind: 'json', label: 'Body JSON', hint: '请求体 JSON', rows: 9 }],
      advanced: [
        {
          field: 'query',
          kind: 'json',
          label: 'Query Params',
          hint: '附加查询参数 JSON',
          sampleFromParams: true,
        },
        { field: 'headers', kind: 'json', label: 'Headers', hint: '请求头 JSON' },
        { field: 'cookies', kind: 'json', label: 'Cookies', hint: 'Cookie JSON' },
      ],
    };
  }

  if (taskType === 'T') {
    return {
      primary: [
        {
          field: 'timerParams',
          kind: 'json',
          label: 'Timer Params',
          hint: '定时触发入参 JSON',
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
          label: 'Message JSON',
          hint: '消息触发内容 JSON',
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
        label: 'Module Params',
        hint: '子路由调用参数 JSON',
        rows: 9,
        sampleFromParams: true,
      },
    ],
    advanced: [
      {
        field: 'query',
        kind: 'json',
        label: 'Query Params',
        hint: '附加查询参数 JSON',
        sampleFromParams: true,
      },
      { field: 'headers', kind: 'json', label: 'Headers', hint: '请求头 JSON' },
      { field: 'cookies', kind: 'json', label: 'Cookies', hint: 'Cookie JSON' },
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

function parseVisibleJsonFields(fields: DebugField[], draft: GatewayDebugDraft) {
  const errors: Record<string, string> = {};
  for (const field of fields) {
    if (field.kind !== 'json') {
      continue;
    }
    try {
      JSON.parse(String(draft[field.field] || '{}'));
    } catch {
      errors[field.field] = `${field.label} JSON 格式错误`;
    }
  }
  return errors;
}

function getRunDisabledReason(target: GatewayDebugTarget | null): string | undefined {
  if (target?.canRun === false) {
    return target.unsupportedReason || '当前接口暂不支持远端调试执行';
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

export function GatewayDebugRequestForm({
  target,
  draft,
  running = false,
  compact = false,
  onDraftChange,
  onRun,
}: GatewayDebugRequestFormProps) {
  const historyKey = useMemo(() => getGatewayDebugHistoryKey(target), [target]);
  const previousHistoryKeyRef = useRef<string | null>(null);
  const [historyEntries, setHistoryEntries] = useState<GatewayDebugHistoryEntry[]>(() =>
    listGatewayDebugHistory(target),
  );
  const [selectedHistoryId, setSelectedHistoryId] = useState('');
  const [errors, setErrors] = useState<Record<string, string>>({});
  const fieldGroups = useMemo(() => getFieldGroups(target), [target]);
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
  const canRun = !runDisabledReason && !running;

  useEffect(() => {
    const nextEntries = listGatewayDebugHistory(target);
    setHistoryEntries(nextEntries);
    setSelectedHistoryId('');

    const isFirstHistoryKey = previousHistoryKeyRef.current === null;
    const isChangedHistoryKey =
      previousHistoryKeyRef.current !== null && previousHistoryKeyRef.current !== historyKey;
    if (isFirstHistoryKey || isChangedHistoryKey) {
      previousHistoryKeyRef.current = historyKey;
      setActiveField(availableFields[0]?.field ?? 'query');
      if (nextEntries[0]?.draft) {
        onDraftChange(cloneDraft(nextEntries[0].draft));
      } else if (isChangedHistoryKey) {
        onDraftChange(DEFAULT_GATEWAY_DEBUG_DRAFT);
      }
    }
  }, [availableFields, historyKey, onDraftChange, target]);

  useEffect(() => {
    const firstField = availableFields[0]?.field ?? 'query';
    const hasActiveField = availableFields.some((field) => field.field === activeField);
    if (!hasActiveField) {
      setActiveField(firstField);
    }
  }, [activeField, availableFields]);

  const refreshHistory = (nextEntries?: GatewayDebugHistoryEntry[]) => {
    setHistoryEntries(nextEntries ?? listGatewayDebugHistory(target));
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
    const nextEntries = saveGatewayDebugHistory(target, cloneDraft(draft));
    refreshHistory(nextEntries);
    setSelectedHistoryId(nextEntries[0]?.id ?? '');
  };

  const handleRun = () => {
    if (!validateVisibleFields() || runDisabledReason) {
      return;
    }
    const nextEntries = saveGatewayDebugHistory(target, cloneDraft(draft));
    refreshHistory(nextEntries);
    setSelectedHistoryId(nextEntries[0]?.id ?? '');
    onRun(cloneDraft(draft));
  };

  const handleSelectHistory = (entryId: string) => {
    setSelectedHistoryId(entryId);
    const entry = historyEntries.find((item) => item.id === entryId);
    if (entry) {
      onDraftChange(cloneDraft(entry.draft));
      setErrors({});
    }
  };

  const handleDeleteHistory = () => {
    if (!selectedHistoryId) {
      return;
    }
    const nextEntries = deleteGatewayDebugHistoryEntry(target, selectedHistoryId);
    setSelectedHistoryId('');
    refreshHistory(nextEntries);
  };

  const handleClearHistory = () => {
    setSelectedHistoryId('');
    refreshHistory(clearGatewayDebugHistory(target));
  };

  const handleFormatField = (field: DraftField) => {
    try {
      onDraftChange({ [field]: formatJson(String(draft[field] || '{}')) });
      setErrors((current) => {
        const { [field]: _removed, ...rest } = current;
        return rest;
      });
    } catch {
      setErrors((current) => ({ ...current, [field]: `${field} JSON 格式错误` }));
    }
  };

  const handleFillSample = (field: DebugField) => {
    const sample = field.sampleFromParams ? paramsSchemaToSample(target?.paramsSchema) : {};
    onDraftChange({ [field.field]: JSON.stringify(sample, null, 2) });
    setErrors((current) => {
      const { [field.field]: _removed, ...rest } = current;
      return rest;
    });
  };

  const renderJsonField = (field: DebugField) => (
    <div key={field.field} className="space-y-1.5">
      <div className="flex items-center justify-between gap-3">
        <label
          htmlFor={`gateway-debug-${field.field}`}
          className="text-[12px] font-semibold text-text-secondary"
        >
          {field.label}
        </label>
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={() => handleFillSample(field)}
            className="flex items-center gap-1 rounded border border-border-ide px-2 py-1 text-[11px] text-text-secondary hover:bg-white/5 hover:text-text-primary"
            title="从接口参数 schema 生成默认样例"
          >
            <Wand2 size={12} />
            样例
          </button>
          <button
            type="button"
            onClick={() => handleFormatField(field.field)}
            className="flex items-center gap-1 rounded border border-border-ide px-2 py-1 text-[11px] text-text-secondary hover:bg-white/5 hover:text-text-primary"
            title="格式化 JSON"
          >
            <Braces size={12} />
            格式化
          </button>
        </div>
      </div>
      {field.hint && <div className="text-[11px] text-text-muted">{field.hint}</div>}
      <textarea
        id={`gateway-debug-${field.field}`}
        aria-label={field.label}
        className="w-full resize-y rounded border border-border-ide bg-bg-canvas p-2 font-mono text-[12px] leading-5 text-[#ce9178] outline-none transition-colors focus:border-primary"
        rows={field.rows ?? (compact ? 4 : 5)}
        value={String(draft[field.field] ?? '{}')}
        onChange={(event) => onDraftChange({ [field.field]: event.target.value })}
        spellCheck={false}
      />
      {errors[field.field] && <div className="text-[11px] text-red-500">{errors[field.field]}</div>}
    </div>
  );

  const renderFileField = (field: DebugField) => (
    <div key={field.field} className="space-y-1.5">
      <label className="text-[12px] font-semibold text-text-secondary" htmlFor="gateway-debug-file">
        {field.label}
      </label>
      {field.hint && <div className="text-[11px] text-text-muted">{field.hint}</div>}
      <label className="flex min-h-[84px] cursor-pointer flex-col items-center justify-center gap-2 rounded border border-dashed border-border-ide bg-bg-canvas px-3 py-4 text-text-secondary hover:border-primary/70 hover:text-text-primary">
        <FileUp size={18} />
        <span className="text-[12px]">{draft.fileName || '选择文件'}</span>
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

  const activeFieldConfig =
    availableFields.find((field) => field.field === activeField) ?? availableFields[0];

  return (
    <div className="flex h-full min-h-0 flex-col bg-bg-panel text-text-primary">
      <div className="flex shrink-0 flex-wrap items-center gap-2 border-b border-border-ide px-4 py-3">
        <span className="rounded bg-primary/10 px-2 py-1 text-[12px] font-semibold text-primary">
          {TASK_TYPE_LABELS[taskType] || taskType}
        </span>
        <span className="font-mono text-[12px] text-text-primary">{method}</span>
        <span className="min-w-0 flex-1 truncate font-mono text-[12px] text-text-secondary">
          {route}
        </span>
        <span className="rounded border border-border-ide px-2 py-1 text-[11px] text-text-muted">
          {normalizeRequestBodyType(target)}
        </span>
      </div>

      <div className="flex shrink-0 items-center gap-2 border-b border-border-ide px-4 py-2">
        <select
          aria-label="调试历史"
          className="min-w-0 flex-1 rounded border border-border-ide bg-bg-canvas px-2 py-1.5 text-[12px] text-text-primary outline-none focus:border-primary"
          value={selectedHistoryId}
          onChange={(event) => handleSelectHistory(event.target.value)}
        >
          <option value="">选择历史输入</option>
          {historyEntries.map((entry) => (
            <option key={entry.id} value={entry.id}>
              {entry.label}
            </option>
          ))}
        </select>
        <button
          type="button"
          aria-label="删除选中历史"
          onClick={handleDeleteHistory}
          disabled={!selectedHistoryId}
          className="rounded border border-border-ide p-1.5 text-text-secondary hover:bg-white/5 hover:text-red-500 disabled:cursor-not-allowed disabled:opacity-40"
          title="删除选中历史"
        >
          <Trash2 size={14} />
        </button>
        <button
          type="button"
          aria-label="清空当前接口历史"
          onClick={handleClearHistory}
          disabled={historyEntries.length === 0}
          className="rounded border border-border-ide p-1.5 text-text-secondary hover:bg-white/5 hover:text-red-500 disabled:cursor-not-allowed disabled:opacity-40"
          title="清空当前接口历史"
        >
          <XCircle size={14} />
        </button>
      </div>

      <div className="flex min-h-0 flex-1 flex-col">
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
          <div className="min-h-0 flex-1 overflow-y-auto px-4 py-3">
            {renderField(activeFieldConfig)}
          </div>
        )}
      </div>

      <div className="shrink-0 space-y-2 border-t border-border-ide px-4 py-3">
        {runDisabledReason && (
          <div className="rounded border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-[12px] text-amber-600">
            {runDisabledReason}
          </div>
        )}
        <div className="flex gap-2">
          <button
            type="button"
            onClick={handleSaveHistory}
            className="flex items-center justify-center gap-1.5 rounded border border-border-ide px-3 py-1.5 text-[12px] font-medium text-text-secondary transition-colors hover:bg-white/5 hover:text-text-primary"
          >
            <Save size={14} />
            保存历史
          </button>
          <button
            type="button"
            onClick={handleRun}
            disabled={!canRun}
            className="flex flex-1 items-center justify-center gap-1.5 rounded bg-primary px-3 py-1.5 text-[12px] font-medium text-white transition-colors hover:bg-primary-hover active:bg-primary-active disabled:cursor-not-allowed disabled:opacity-50"
            title={runDisabledReason}
          >
            {running ? <Loader2 size={14} className="animate-spin" /> : <Play size={14} />}
            {running ? '执行中...' : HTTP_TASK_TYPES.has(taskType) ? '开始运行' : '暂不可运行'}
          </button>
        </div>
      </div>
    </div>
  );
}
