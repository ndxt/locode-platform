// ---------------------------------------------------------------------------
// GatewayConfigPanel — right-side property editor for selected gateway nodes
// ---------------------------------------------------------------------------

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { X, Variable, Code, Square, Info, Play } from 'lucide-react';
import type { ContractProp } from '@shenbi/schema';
import type { GatewayNode, GatewayNodeKind } from '../types';
import { NODE_CONTRACTS } from '../types';

export interface GatewayConfigPanelProps {
  selectedNode: GatewayNode | null;
  onUpdateConfig: (nodeId: string, config: Record<string, unknown>) => void;
  onClose?: () => void;
  upstreamVariables?: string[];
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
    if (!kind || !contractProps) {
      return null;
    }
    const editorProps: EditorProps = {
      config,
      props: contractProps,
      onCommit: handleCommit,
      upstreamVariables,
    };

    switch (kind) {
      case 'data-definition':
        return <DataDefinitionEditor {...editorProps} />;
      case 'script':
        return <ScriptEditor {...editorProps} />;
      case 'end':
        return <EndEditor {...editorProps} />;
      default:
        return null;
    }
  }, [kind, config, contractProps, handleCommit, upstreamVariables]);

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
