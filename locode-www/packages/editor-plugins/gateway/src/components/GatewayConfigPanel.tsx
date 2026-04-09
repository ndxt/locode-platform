// ---------------------------------------------------------------------------
// GatewayConfigPanel — right-side property editor for selected gateway nodes
// ---------------------------------------------------------------------------

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { X, Variable, Code, Square, Info, Play, Plus, Trash2, Check, Database } from 'lucide-react';
import type { ContractProp } from '@shenbi/schema';
import type { GatewayNode, GatewayNodeKind } from '../types';
import { getBranchConditions, NODE_CONTRACTS } from '../types';

export interface GatewayConfigPanelProps {
  selectedNode: GatewayNode | null;
  onUpdateConfig: (nodeId: string, config: Record<string, unknown>) => void;
  onClose?: (() => void) | undefined;
  upstreamVariables?: string[] | undefined;
  /** Root-level document params (shown on start node) */
  documentParams?: Record<string, unknown> | undefined;
  /** Callback to update root-level document params */
  onDocumentParamsChange?: ((params: Record<string, unknown>) => void) | undefined;
}

// ---------------------------------------------------------------------------
// Utilities
// ---------------------------------------------------------------------------

function formatJsonValue(value: unknown): string {
  if (value === undefined || value === null) {
    return '';
  }
  if (typeof value === 'string') {
    return value;
  }
  try {
    return JSON.stringify(value, null, 2);
  } catch {
    return String(value);
  }
}

// ---------------------------------------------------------------------------
// Sub-editors for each node kind
// ---------------------------------------------------------------------------

interface EditorProps {
  config: Record<string, unknown>;
  props: Record<string, ContractProp>;
  onCommit: (patch: Record<string, unknown>) => void;
  upstreamVariables: string[];
}

function BranchEditor({ config, onCommit }: Pick<EditorProps, 'config' | 'onCommit'>) {
  const [conditions, setConditions] = useState(() => getBranchConditions(config));
  const [elseBranch, setElseBranch] = useState(config.elseBranch !== false);

  useEffect(() => {
    setConditions(getBranchConditions(config));
    setElseBranch(config.elseBranch !== false);
  }, [config]);

  const commitConditions = useCallback((nextConditions: ReturnType<typeof getBranchConditions>) => {
    const normalized = nextConditions.map((condition, index) => ({
      ...condition,
      order: index + 1,
    }));
    setConditions(normalized);
    onCommit({
      conditions: normalized,
      elseBranch,
    });
  }, [elseBranch, onCommit]);

  const updateCondition = (conditionId: string, patch: Partial<ReturnType<typeof getBranchConditions>[number]>) => {
    commitConditions(conditions.map((condition) => (
      condition.id === conditionId ? { ...condition, ...patch } : condition
    )));
  };

  const addCondition = () => {
    commitConditions([
      ...conditions,
      {
        id: `condition-${conditions.length + 1}`,
        name: `条件 ${conditions.length + 1}`,
        expression: '',
        order: conditions.length + 1,
      },
    ]);
  };

  const removeCondition = (conditionId: string) => {
    commitConditions(conditions.filter((condition) => condition.id !== conditionId));
  };

  return (
    <>
      <div className="gateway-config__params-section">
        <div className="gateway-config__params-header">
          <div className="gateway-config__params-title">
            <span>分支条件</span>
            <span className="gateway-config__params-badge">{conditions.length}</span>
          </div>
          <button
            type="button"
            onClick={addCondition}
            className="gateway-config__params-add"
          >
            <Plus size={14} strokeWidth={2} />
          </button>
        </div>

        <div className="gateway-config__params-list">
          {conditions.map((condition, index) => (
            <div key={condition.id} className="gateway-config__param-add-form">
              <FieldGroup label={`条件 ${index + 1} 名称`}>
                <input
                  type="text"
                  className="gateway-config__input"
                  value={condition.name}
                  onChange={(event) => updateCondition(condition.id, { name: event.target.value })}
                />
              </FieldGroup>
              <FieldGroup label="表达式">
                <textarea
                  className="gateway-config__textarea gateway-config__textarea--code"
                  rows={3}
                  spellCheck={false}
                  value={condition.expression}
                  onChange={(event) => updateCondition(condition.id, { expression: event.target.value })}
                />
              </FieldGroup>
              <div className="gateway-config__param-add-actions">
                <button
                  type="button"
                  onClick={() => removeCondition(condition.id)}
                  className="gateway-config__param-add-cancel"
                >
                  <Trash2 size={12} strokeWidth={2} />
                </button>
              </div>
            </div>
          ))}
        </div>
      </div>

      <FieldGroup label="否则分支">
        <label className="gateway-config__checkbox">
          <input
            type="checkbox"
            checked={elseBranch}
            onChange={(event) => {
              const checked = event.target.checked;
              setElseBranch(checked);
              onCommit({
                conditions,
                elseBranch: checked,
              });
            }}
          />
          <span>保留 else 分支出口</span>
        </label>
      </FieldGroup>
    </>
  );
}

/** Start editor: path, httpMethod */
function StartEditor({ config, props, onCommit }: EditorProps) {
  const methodDefault = (props.httpMethod?.default as string) ?? 'GET';
  const pathDefault = (props.path?.default as string) ?? '/';

  const [httpMethod, setHttpMethod] = useState((config.httpMethod as string) ?? methodDefault);
  const [path, setPath] = useState((config.path as string) ?? pathDefault);

  useEffect(() => {
    setHttpMethod((config.httpMethod as string) ?? methodDefault);
    setPath((config.path as string) ?? pathDefault);
  }, [config, methodDefault, pathDefault]);

  const commitMethod = useCallback((next: string) => onCommit({ httpMethod: next }), [onCommit]);
  const commitPath = useCallback((next: string) => onCommit({ path: next.trim() || pathDefault }), [onCommit, pathDefault]);

  const enumValues = (props.httpMethod?.enum ?? ['GET', 'POST', 'PUT', 'DELETE']) as string[];

  return (
    <>
      <FieldGroup label="HTTP 方法" {...descProp(props.httpMethod)}>
        <select
          className="gateway-config__select"
          value={httpMethod}
          onChange={(e) => {
            setHttpMethod(e.target.value);
            commitMethod(e.target.value);
          }}
        >
          {enumValues.map((v) => (
            <option key={v} value={v}>
              {v}
            </option>
          ))}
        </select>
      </FieldGroup>
      <FieldGroup label="API 路径" required {...descProp(props.path)}>
        <input
          type="text"
          className="gateway-config__input"
          value={path}
          onChange={(e) => setPath(e.target.value)}
          onBlur={(e) => commitPath(e.target.value)}
          placeholder={pathDefault}
        />
      </FieldGroup>
    </>
  );
}

/** Params editor for the Start node — mirrors PagePanel's Page Params style */
function StartParamsEditor({ params, onCommit }: {
  params: Record<string, unknown>;
  onCommit: (params: Record<string, unknown>) => void;
}) {
  const [adding, setAdding] = useState(false);
  const [newKey, setNewKey] = useState('');
  const [newVal, setNewVal] = useState('');

  const handleAdd = () => {
    if (!newKey.trim()) return;
    let parsed: unknown = newVal;
    try {
      parsed = JSON.parse(newVal);
    } catch {
      // keep as string
    }
    onCommit({ ...params, [newKey.trim()]: parsed });
    setAdding(false);
    setNewKey('');
    setNewVal('');
  };

  const handleDelete = (k: string) => {
    const next = { ...params };
    delete next[k];
    onCommit(next);
  };

  const entries = Object.entries(params);

  return (
    <div className="gateway-config__params-section">
      <div className="gateway-config__params-header">
        <div className="gateway-config__params-title">
          <Database size={13} strokeWidth={1.5} className="text-primary" />
          <span>API 参数 (Params)</span>
          {entries.length > 0 && (
            <span className="gateway-config__params-badge">{entries.length}</span>
          )}
        </div>
        <button
          type="button"
          onClick={() => setAdding(true)}
          className="gateway-config__params-add"
        >
          <Plus size={14} strokeWidth={2} />
        </button>
      </div>

      {entries.length === 0 && !adding ? (
        <div className="gateway-config__params-empty">
          暂无接口参数，点击 + 添加
        </div>
      ) : (
        <div className="gateway-config__params-list">
          {entries.map(([k, v]) => (
            <div key={k} className="gateway-config__param-item group">
              <div className="gateway-config__param-item-header">
                <div className="gateway-config__param-item-meta">
                  <span className="gateway-config__param-item-name">{k}</span>
                  <span className="gateway-config__param-item-type">object</span>
                </div>
                <button
                  type="button"
                  onClick={() => handleDelete(k)}
                  className="gateway-config__param-item-delete"
                >
                  <Trash2 size={12} strokeWidth={2} />
                </button>
              </div>
              <div className="gateway-config__param-item-value">
                {typeof v === 'object' && v !== null ? JSON.stringify(v) : String(v ?? '')}
              </div>
            </div>
          ))}

          {adding && (
            <div className="gateway-config__param-add-form">
              <input
                autoFocus
                type="text"
                placeholder="Param Name (e.g., id)"
                value={newKey}
                onChange={(e) => setNewKey(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') handleAdd();
                  if (e.key === 'Escape') setAdding(false);
                }}
                className="gateway-config__input"
              />
              <textarea
                value={newVal}
                onChange={(e) => setNewVal(e.target.value)}
                placeholder='{"type": "string", "description": "..."}'
                rows={2}
                className="gateway-config__textarea gateway-config__textarea--json"
                spellCheck={false}
              />
              <div className="gateway-config__param-add-actions">
                <button
                  type="button"
                  onClick={() => setAdding(false)}
                  className="gateway-config__param-add-cancel"
                >
                  <X size={12} strokeWidth={2} />
                </button>
                <button
                  type="button"
                  onClick={handleAdd}
                  disabled={!newKey.trim()}
                  className="gateway-config__param-add-confirm"
                >
                  <Check size={12} strokeWidth={2} />
                </button>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

/** DataDefinition editor: variableName input + JSON value textarea */
function DataDefinitionEditor({ config, props, onCommit }: EditorProps) {
  const nameDefault = (props.variableName?.default as string) ?? 'data1';
  const valueDefault = (props.value?.default as string) ?? '{}';

  const [name, setName] = useState((config.variableName as string) ?? nameDefault);
  const [jsonDraft, setJsonDraft] = useState(
    formatJsonValue(config.value ?? valueDefault),
  );
  const [jsonError, setJsonError] = useState<string | undefined>(undefined);

  useEffect(() => {
    setName((config.variableName as string) ?? nameDefault);
    setJsonDraft(formatJsonValue(config.value ?? valueDefault));
    setJsonError(undefined);
  }, [config, nameDefault, valueDefault]);

  const commitName = useCallback(
    (next: string) => {
      onCommit({ variableName: next.trim() || nameDefault });
    },
    [onCommit, nameDefault],
  );

  const commitValue = useCallback(
    (raw: string) => {
      const trimmed = raw.trim();
      if (!trimmed) {
        onCommit({ value: {} });
        setJsonError(undefined);
        return;
      }
      try {
        const parsed = JSON.parse(trimmed) as unknown;
        onCommit({ value: parsed });
        setJsonError(undefined);
      } catch {
        setJsonError('JSON 格式错误');
      }
    },
    [onCommit],
  );

  return (
    <>
      <FieldGroup label="数据集名称" required {...descProp(props.variableName)}>
        <input
          type="text"
          className="gateway-config__input"
          value={name}
          onChange={(e) => setName(e.target.value)}
          onBlur={(e) => commitName(e.target.value)}
          placeholder={nameDefault}
        />
      </FieldGroup>

      <FieldGroup label="数据内容 (JSON)" required {...descProp(props.value)}>
        <textarea
          className="gateway-config__textarea gateway-config__textarea--json"
          value={jsonDraft}
          onChange={(e) => setJsonDraft(e.target.value)}
          onBlur={(e) => commitValue(e.target.value)}
          placeholder="{}"
          rows={10}
          spellCheck={false}
        />
        {jsonError ? <div className="gateway-config__error">{jsonError}</div> : null}
      </FieldGroup>
    </>
  );
}

/** Script editor: variableName + available variables hint + code textarea */
function ScriptEditor({ config, props, onCommit, upstreamVariables }: EditorProps) {
  const nameDefault = (props.variableName?.default as string) ?? 'result1';
  const codeDefault =
    (props.code?.default as string) ??
    '// 在这里编写处理逻辑\nreturn input;';

  const [name, setName] = useState((config.variableName as string) ?? nameDefault);
  const [code, setCode] = useState((config.code as string) ?? codeDefault);

  useEffect(() => {
    setName((config.variableName as string) ?? nameDefault);
    setCode((config.code as string) ?? codeDefault);
  }, [config, nameDefault, codeDefault]);

  const commitName = useCallback(
    (next: string) => {
      onCommit({ variableName: next.trim() || nameDefault });
    },
    [onCommit, nameDefault],
  );

  const commitCode = useCallback(
    (next: string) => {
      onCommit({ code: next });
    },
    [onCommit],
  );

  return (
    <>
      <FieldGroup label="输出数据集名称" required {...descProp(props.variableName)}>
        <input
          type="text"
          className="gateway-config__input"
          value={name}
          onChange={(e) => setName(e.target.value)}
          onBlur={(e) => commitName(e.target.value)}
          placeholder={nameDefault}
        />
      </FieldGroup>

      {upstreamVariables.length > 0 ? (
        <div className="gateway-config__hint">
          <Info size={12} className="gateway-config__hint-icon" />
          <span>
            可用数据集：
            {upstreamVariables.map((v, i) => (
              <React.Fragment key={v}>
                {i > 0 ? '、' : ''}
                <code className="gateway-config__hint-var">{v}</code>
              </React.Fragment>
            ))}
          </span>
        </div>
      ) : null}

      <FieldGroup label="JavaScript 代码" required {...descProp(props.code)}>
        <textarea
          className="gateway-config__textarea gateway-config__textarea--code"
          value={code}
          onChange={(e) => setCode(e.target.value)}
          onBlur={(e) => commitCode(e.target.value)}
          placeholder={codeDefault}
          rows={14}
          spellCheck={false}
        />
      </FieldGroup>
    </>
  );
}

/** End editor: resultType select + resultDataName dropdown */
function EndEditor({ config, props, onCommit, upstreamVariables }: EditorProps) {
  const typeDefault = (props.resultType?.default as string) ?? 'data';
  const nameDefault = (props.resultDataName?.default as string) ?? '';

  const [resultType, setResultType] = useState(
    (config.resultType as string) ?? typeDefault,
  );
  const [resultDataName, setResultDataName] = useState(
    (config.resultDataName as string) ?? nameDefault,
  );

  useEffect(() => {
    setResultType((config.resultType as string) ?? typeDefault);
    setResultDataName((config.resultDataName as string) ?? nameDefault);
  }, [config, typeDefault, nameDefault]);

  const commitType = useCallback(
    (next: string) => {
      onCommit({ resultType: next });
    },
    [onCommit],
  );

  const commitDataName = useCallback(
    (next: string) => {
      onCommit({ resultDataName: next.trim() });
    },
    [onCommit],
  );

  const enumValues = (props.resultType?.enum ?? ['data', 'status', 'error']) as string[];

  return (
    <>
      <FieldGroup label="返回类型" {...descProp(props.resultType)}>
        <select
          className="gateway-config__select"
          value={resultType}
          onChange={(e) => {
            setResultType(e.target.value);
            commitType(e.target.value);
          }}
        >
          {enumValues.map((v) => (
            <option key={v} value={v}>
              {v}
            </option>
          ))}
        </select>
      </FieldGroup>

      <FieldGroup label="返回数据集" {...descProp(props.resultDataName)}>
        <select
          className="gateway-config__select"
          value={resultDataName}
          onChange={(e) => {
            setResultDataName(e.target.value);
            commitDataName(e.target.value);
          }}
        >
          <option value="">（使用输入端口的完整数据）</option>
          {upstreamVariables.map((v) => (
            <option key={v} value={v}>
              {v}
            </option>
          ))}
        </select>
      </FieldGroup>
    </>
  );
}

// ---------------------------------------------------------------------------
// Shared field wrapper
// ---------------------------------------------------------------------------

/** Helper to conditionally spread `description` for exactOptionalPropertyTypes */
function descProp(prop: ContractProp | undefined): { description: string } | Record<string, never> {
  return prop?.description ? { description: prop.description } : {};
}

interface FieldGroupProps {
  label: string;
  required?: boolean;
  description?: string;
  children: React.ReactNode;
}

function FieldGroup({ label, required, description, children }: FieldGroupProps) {
  return (
    <div className="gateway-config__field">
      <div className="gateway-config__field-header">
        <span className="gateway-config__field-label">
          {label}
          {required ? <span className="gateway-config__field-required">*</span> : null}
        </span>
      </div>
      {children}
      {description ? (
        <div className="gateway-config__field-desc">{description}</div>
      ) : null}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Icon resolver (reused from BaseNode pattern)
// ---------------------------------------------------------------------------

const kindIcons: Record<string, React.ElementType> = {
  start: Play,
  'data-definition': Variable,
  script: Code,
  end: Square,
};

// ---------------------------------------------------------------------------
// Main panel
// ---------------------------------------------------------------------------

export function GatewayConfigPanel({
  selectedNode,
  onUpdateConfig,
  onClose,
  upstreamVariables = [],
  documentParams,
  onDocumentParamsChange,
}: GatewayConfigPanelProps) {
  const panelRef = useRef<HTMLDivElement>(null);

  const kind = selectedNode?.data?.kind as GatewayNodeKind | undefined;
  const contract = kind ? NODE_CONTRACTS[kind] : undefined;
  const contractProps = contract?.props;
  const config = (selectedNode?.data?.config ?? {}) as Record<string, unknown>;

  const nodeId = selectedNode?.id;

  const handleCommit = useCallback(
    (patch: Record<string, unknown>) => {
      if (!nodeId) return;
      onUpdateConfig(nodeId, { ...config, ...patch });
    },
    [nodeId, config, onUpdateConfig],
  );

  // Decide which sub-editor to render
  const editor = useMemo(() => {
    if (!kind) {
      return null;
    }
    if (kind === 'branch') {
      return (
        <BranchEditor
          config={config}
          onCommit={handleCommit}
        />
      );
    }
    if (!contractProps) {
      return null;
    }
    const editorProps: EditorProps = {
      config,
      props: contractProps,
      onCommit: handleCommit,
      upstreamVariables,
    };

    switch (kind) {
      case 'start':
        return (
          <>
            <StartEditor {...editorProps} />
            {onDocumentParamsChange && (
              <StartParamsEditor
                params={documentParams ?? {}}
                onCommit={onDocumentParamsChange}
              />
            )}
          </>
        );
      case 'data-definition':
        return <DataDefinitionEditor {...editorProps} />;
      case 'script':
        return <ScriptEditor {...editorProps} />;
      case 'end':
        return <EndEditor {...editorProps} />;
      default:
        return null;
    }
  }, [kind, config, contractProps, handleCommit, upstreamVariables, documentParams, onDocumentParamsChange]);

  if (!selectedNode || !contract) {
    return null;
  }

  const Icon = kindIcons[kind ?? ''];
  const hasEditor = editor !== null;

  return (
    <div ref={panelRef} className="gateway-config-panel">
      {/* Header */}
      <div className="gateway-config-panel__header">
        <div className="gateway-config-panel__title-row">
          {Icon ? (
            <div
              className="gateway-config-panel__icon"
              style={{ backgroundColor: contract.color }}
            >
              <Icon size={14} color="#fff" />
            </div>
          ) : null}
          <div className="gateway-config-panel__title">
            <div className="gateway-config-panel__name">
              {selectedNode.data.label}
            </div>
            <div className="gateway-config-panel__type">{contract.displayNameKey}</div>
          </div>
        </div>
        <div className="gateway-config-panel__header-actions">
          {onClose ? (
            <button
              type="button"
              className="gateway-config-panel__close"
              onClick={onClose}
            >
              <X size={14} />
            </button>
          ) : null}
        </div>
      </div>

      {/* Body */}
      <div className="gateway-config-panel__body">
        {hasEditor ? (
          editor
        ) : (
          <div className="gateway-config-panel__empty">
            此节点暂无可配置属性
          </div>
        )}
      </div>
    </div>
  );
}
