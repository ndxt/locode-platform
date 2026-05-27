import { Alert, Button, Input, Modal, Tabs, Tooltip } from 'antd';
import {
  CalendarDays,
  CheckCircle2,
  ChevronRight,
  List,
  SquareAsterisk,
  SquareSigma,
  Star,
  Type,
  Variable,
} from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { expressionFunctionGroups as defaultExpressionFunctionGroups } from './expression-functions';
import { ExpressionMonacoEditor } from './ExpressionMonacoEditor';
import { getExpressionCalculateService, defaultExpressionCalculate } from './calculate-service';
import type {
  ExpressionCustomFunctionGroup,
  ExpressionDialogCalculateResult,
  ExpressionDialogProps,
  ExpressionFunctionGroup,
  ExpressionFunctionItem,
  ExpressionMonacoEditorHandle,
  ExpressionVariable,
} from './types';

const DEFAULT_EXPRESSION_OPERATORS = [
  '+',
  '-',
  '*',
  '/',
  'and',
  'or',
  'not',
  'true',
  'false',
  '=',
  '<>',
  '<',
  '>',
  '<=',
  '>=',
  '(',
  ')',
  '[',
  ']',
];

const DEFAULT_CHECK_VARIABLE: ExpressionVariable = {
  key: 'checkValue',
  name: '校验值',
  type: 'checkValue',
  value: '',
  insertText: 'checkValue',
};

const FUNCTION_GROUP_META: Record<string, { icon: LucideIcon; tone: string }> = {
  数值计算: { icon: SquareSigma, tone: 'blue' },
  字符串计算: { icon: Type, tone: 'green' },
  数组计算: { icon: List, tone: 'purple' },
  日期计算: { icon: CalendarDays, tone: 'orange' },
  选择函数: { icon: Star, tone: 'blue' },
};

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function getFunctionSummary(item: ExpressionFunctionItem): string {
  return item.title.replace(new RegExp(`（${escapeRegExp(item.label)}）$`), '');
}

function getFunctionGroupMeta(group: ExpressionFunctionGroup) {
  return FUNCTION_GROUP_META[group.title] ?? { icon: SquareAsterisk, tone: 'blue' };
}

function getOperatorInsertText(operator: string): string {
  if (/^[a-z]+$/i.test(operator) || /^[+\-*/=<>]+$/.test(operator)) {
    return ` ${operator} `;
  }
  return operator;
}

function getVariableInsertText(variable: ExpressionVariable): string {
  return String(variable.insertText ?? variable.key ?? variable.name ?? variable.label ?? '').trim();
}

function getVariableDisplayName(variable: ExpressionVariable): string {
  return String(variable.name ?? variable.label ?? variable.key ?? variable.insertText ?? '').trim();
}

function normalizeCallableName(value: string): string {
  return value.trim().replace(/\(\)$/, '');
}

function isCheckValueVariable(variable: ExpressionVariable): boolean {
  return [variable.key, variable.insertText, variable.name, variable.label].some(
    (value) => normalizeCallableName(String(value ?? '')) === DEFAULT_CHECK_VARIABLE.key,
  );
}

function normalizeVariables(
  variables: ExpressionVariable[],
  includeDefaultCheckValue: boolean,
): ExpressionVariable[] {
  const normalizedVariables = variables
    .map((variable) => ({ ...variable }))
    .filter((variable) => getVariableInsertText(variable) || getVariableDisplayName(variable));

  if (!includeDefaultCheckValue || normalizedVariables.some(isCheckValueVariable)) {
    return normalizedVariables;
  }

  return [{ ...DEFAULT_CHECK_VARIABLE }, ...normalizedVariables];
}

function getVariableCallableName(variable: ExpressionVariable): string {
  return normalizeCallableName(getVariableInsertText(variable) || getVariableDisplayName(variable));
}

function getVariableCallInsert(variable: ExpressionVariable): { text: string; cursorOffset: number } {
  const callableName = getVariableCallableName(variable);
  if (callableName.endsWith('()')) {
    return { text: callableName, cursorOffset: callableName.length - 1 };
  }
  return { text: `${callableName}()`, cursorOffset: callableName.length + 1 };
}

function renderCalculateResult(result: ExpressionDialogCalculateResult) {
  if (typeof result === 'string' || typeof result === 'number') {
    return <Alert type="info" title={result} />;
  }
  return result ?? null;
}

function buildCustomGroupTabItems(
  group: ExpressionCustomFunctionGroup,
  onInsert: (item: ExpressionFunctionItem) => void,
  selectedKey: string | null,
): React.ReactNode {
  return (
    <div className="dictionary-expression-helper">
      <div className="dictionary-expression-helper__detail dictionary-expression-helper__detail--full">
        <div className="dictionary-expression-helper__items">
          {group.items.map((item) => (
            <Tooltip key={item.key} title={item.info} placement="top">
              <button
                type="button"
                className={`dictionary-expression-helper__item ${item.key === selectedKey ? 'dictionary-expression-helper__item--active' : ''
                  }`}
                onClick={() => onInsert(item)}
              >
                <strong>{item.label}</strong>
                <span>
                  {getFunctionSummary(item)}（{item.label}）
                </span>
              </button>
            </Tooltip>
          ))}
        </div>
      </div>
    </div>
  );
}

export function ExpressionDialog({
  value,
  defaultValue = '',
  variables,
  params,
  functionGroups = defaultExpressionFunctionGroups,
  customFunctionGroups,
  operators = DEFAULT_EXPRESSION_OPERATORS,
  variableValueEditable = false,
  variableValuePlaceholder = '请输入',
  open,
  defaultOpen = false,
  disabled = false,
  readOnly,
  readonly,
  placeholder = '请输入表达式',
  rows = 3,
  title = '规则表达式',
  description = '通过函数、变量和运算符快速构建条件表达式',
  modalWidth = 1160,
  modalClassName = '',
  editorHeight = 186,
  trigger,
  showTrigger = true,
  triggerClassName = '',
  triggerStyle,
  confirmText = '确定',
  cancelText = '取消',
  calculateText = '计算',
  showCalculate = true,
  calculateTitle = '当前版本暂不执行计算预览',
  functionTabLabel = '函数',
  variableTabLabel = '变量',
  includeDefaultCheckValue = true,
  emptyVariablesText = '暂无可用变量，请先填写参数名称。',
  emptyFunctionTitle = '请选择函数查看说明与示例',
  emptyFunctionDescription = '在左侧选择函数，查看函数说明、参数及使用示例，将函数插入到表达式中。',
  onOpenChange,
  onDraftChange,
  onVariablesChange,
  onChange,
  onConfirm,
  onCancel,
  onCalculate,
}: ExpressionDialogProps) {
  const resolvedReadOnly = readOnly ?? readonly ?? false;
  const controlledValue = value !== undefined;
  const [internalValue, setInternalValue] = useState(defaultValue);
  const currentValue = controlledValue ? value : internalValue;
  const [internalOpen, setInternalOpen] = useState(defaultOpen);
  const visible = open ?? internalOpen;
  const customVariables = variables ?? params;
  const showVariableTab = customVariables !== undefined;
  const [draftValue, setDraftValue] = useState(currentValue ?? '');
  const [draftVariables, setDraftVariables] = useState<ExpressionVariable[]>(() =>
    normalizeVariables(customVariables ?? [], includeDefaultCheckValue),
  );
  const [activeGroupKey, setActiveGroupKey] = useState('');
  const [selectedCustomFunction, setSelectedCustomFunction] = useState<string | null>(null);
  const [confirming, setConfirming] = useState(false);
  const [calculating, setCalculating] = useState(false);
  const [calculateResult, setCalculateResult] = useState<ExpressionDialogCalculateResult>();
  const editorRef = useRef<ExpressionMonacoEditorHandle>(null);

  const activeGroup = functionGroups.find((group) => group.key === activeGroupKey) ?? null;
  const hasCustomGroups = customFunctionGroups && customFunctionGroups.length > 0;
  const allCustomItems = hasCustomGroups
    ? customFunctionGroups.flatMap((g) => g.items)
    : [];

  const setVisible = (nextOpen: boolean) => {
    if (open === undefined) {
      setInternalOpen(nextOpen);
    }
    onOpenChange?.(nextOpen);
  };

  useEffect(() => {
    if (!visible) {
      return;
    }
    setDraftValue(currentValue ?? '');
    setDraftVariables(normalizeVariables(customVariables ?? [], includeDefaultCheckValue));
    setSelectedCustomFunction(null);
    setActiveGroupKey('');
    setCalculateResult(undefined);
  }, [visible, currentValue, customVariables, includeDefaultCheckValue]);

  const updateDraftValue = (nextValue: string) => {
    setDraftValue(nextValue);
    onDraftChange?.(nextValue);
  };

  const insertText = (text: string, cursorOffset = text.length) => {
    editorRef.current?.insertText(text, cursorOffset);
  };

  const insertFunction = (item: ExpressionFunctionItem) => {
    const insertValue = `${item.label}()`;
    insertText(insertValue, item.label.length + 1);
  };

  const insertVariable = (variable: ExpressionVariable) => {
    const insertValue = getVariableCallableName(variable);
    if (!insertValue) {
      return;
    }
    const variableInsert = getVariableCallInsert(variable);
    insertText(variableInsert.text, variableInsert.cursorOffset);
  };

  const insertCustomFunction = (item: ExpressionFunctionItem) => {
    const insertValue = `${item.label}()`;
    setSelectedCustomFunction(item.key);
    insertText(insertValue, item.label.length + 1);
  };

  const updateVariable = (index: number, patch: Partial<ExpressionVariable>) => {
    setDraftVariables((previous) => {
      const nextVariables = previous.map((variable, variableIndex) =>
        variableIndex === index ? { ...variable, ...patch } : variable,
      );
      onVariablesChange?.(nextVariables);
      return nextVariables;
    });
  };

  const handleOpen = () => {
    if (disabled || resolvedReadOnly) {
      return;
    }
    setVisible(true);
  };

  const handleCancel = () => {
    onCancel?.();
    setVisible(false);
  };

  const handleConfirm = async () => {
    setConfirming(true);
    try {
      if (!controlledValue) {
        setInternalValue(draftValue);
      }
      onChange?.(draftValue);
      await onConfirm?.(draftValue);
      setVisible(false);
    } finally {
      setConfirming(false);
    }
  };

  const handleCalculate = async () => {
    const calculateFn = onCalculate ?? getExpressionCalculateService() ?? defaultExpressionCalculate;
    setCalculating(true);
    try {
      setCalculateResult(await calculateFn({ value: draftValue, variables: draftVariables }));
    } finally {
      setCalculating(false);
    }
  };

  const functionPanel = (
    <div className="dictionary-expression-helper">
      <div className="dictionary-expression-helper__groups">
        {functionGroups.map((group) => {
          const meta = getFunctionGroupMeta(group);
          const GroupIcon = meta.icon;
          return (
            <button
              key={group.key}
              type="button"
              className={`dictionary-expression-helper__group ${group.key === activeGroup?.key ? 'dictionary-expression-helper__group--active' : ''
                }`}
              onClick={() => { setActiveGroupKey(group.key); }}
            >
              <span
                className={`dictionary-expression-helper__group-icon dictionary-expression-helper__group-icon--${meta.tone}`}
              >
                <GroupIcon size={15} />
              </span>
              <span>{group.title}</span>
              <ChevronRight size={16} />
            </button>
          );
        })}
      </div>
      <div className="dictionary-expression-helper__detail">
        {activeGroup ? (
          <div className="dictionary-expression-helper__items">
            {activeGroup.children.map((item) => (
              <Tooltip key={item.key} title={item.info} placement="top">
                <button
                  type="button"
                  className="dictionary-expression-helper__item"
                  onClick={() => insertFunction(item)}
                >
                  <strong>{item.label}</strong>
                  <span>
                    {getFunctionSummary(item)}（{item.label}）
                  </span>
                </button>
              </Tooltip>
            ))}
          </div>
        ) : (
          <div className="dictionary-expression-helper__empty">
            <div className="dictionary-expression-helper__empty-figure">
              <span>fx</span>
              <i />
              <i />
              <i />
            </div>
            <strong>{emptyFunctionTitle}</strong>
            <p>{emptyFunctionDescription}</p>
          </div>
        )}
      </div>
    </div>
  );

  const variablePanel = (
    <div className="dictionary-expression-variable-list">
      {draftVariables.length > 0 ? (
        draftVariables.map((variable, index) => {
          const insertValue = getVariableCallableName(variable);
          const displayName = getVariableDisplayName(variable) || insertValue;
          const variableKey = String(variable.id ?? variable.key ?? variable.name ?? index);
          const typeText = String(variable.type ?? '未选择类型');
          const variableInsert = getVariableCallInsert(variable);
          const itemButton = (
            <button
              key={variableKey}
              type="button"
              className="dictionary-expression-variable-list__item"
              title={`插入变量 ${variableInsert.text}`}
              onClick={() => insertVariable(variable)}
            >
              <Variable size={14} />
              <strong>{displayName}</strong>
              <span>{typeText}</span>
            </button>
          );
          if (!variableValueEditable) {
            return itemButton;
          }
          return (
            <div key={variableKey} className="dictionary-expression-variable-list__editable-item">
              {itemButton}
              <Input
                size="small"
                value={String(variable.value ?? '')}
                placeholder={variableValuePlaceholder}
                onClick={(event) => event.stopPropagation()}
                onChange={(event) => updateVariable(index, { value: event.target.value })}
              />
            </div>
          );
        })
      ) : (
        <div className="expression-dialog-empty">{emptyVariablesText}</div>
      )}
    </div>
  );

  const triggerNode = (() => {
    if (!showTrigger) {
      return null;
    }
    if (typeof trigger === 'function') {
      return trigger({
        value: currentValue ?? '',
        placeholder,
        disabled,
        readOnly: resolvedReadOnly,
        openDialog: handleOpen,
      });
    }
    if (trigger) {
      return (
        <span className="expression-dialog-trigger" onClick={handleOpen}>
          {trigger}
        </span>
      );
    }
    return (
      <textarea
        value={currentValue ?? ''}
        readOnly
        disabled={disabled}
        rows={rows}
        placeholder={placeholder}
        className={`expression-dialog-trigger-textarea ${triggerClassName}`.trim()}
        style={triggerStyle}
        onClick={handleOpen}
      />
    );
  })();

  return (
    <>
      {triggerNode}
      <Modal
        mask={{ blur: true, closable: false }}
        width={modalWidth}
        centered
        className={`dictionary-expression-modal ${modalClassName}`.trim()}
        title={
          <div className="dictionary-expression-dialog__title">
            <strong>{title}</strong>
            {description ? <span>{description}</span> : null}
          </div>
        }
        open={visible}
        confirmLoading={confirming}
        onCancel={handleCancel}
        footer={
          <div className="dictionary-expression-modal-footer">
            {calculateResult !== undefined ? (
              <div className="dictionary-expression-calculate-result">
                {renderCalculateResult(calculateResult)}
              </div>
            ) : null}
            <div className="dictionary-expression-modal-footer__buttons">
              <Button onClick={handleCancel}>
                {cancelText}
              </Button>
              {showCalculate && (
                <Button
                  className="dictionary-expression-footer-calculate"
                  title={calculateTitle}
                  loading={calculating}
                  onClick={() => void handleCalculate()}
                >
                  {calculateText}
                </Button>
              )}
              <Button type="primary" loading={confirming} onClick={() => void handleConfirm()}>
                {confirmText}
              </Button>
            </div>
          </div>
        }
      >
        <div className="dictionary-expression-dialog">
          <div className="dictionary-expression-builder">
            <div className="dictionary-expression-editor-shell">
              <ExpressionMonacoEditor
                ref={editorRef}
                value={draftValue}
                onChange={updateDraftValue}
                height={editorHeight}
                readOnly={resolvedReadOnly}
              />
              <div className="dictionary-expression-editor-status">
                <span
                  className={
                    draftValue.trim()
                      ? 'dictionary-expression-editor-status__valid'
                      : 'dictionary-expression-editor-status__muted'
                  }
                >
                  <CheckCircle2 size={16} />
                  {draftValue.trim() ? '表达式有效' : '请输入表达式'}
                </span>
                <span className="dictionary-expression-editor-status__shortcut">
                  Ctrl + Enter 换行
                </span>
              </div>
            </div>
            <div className="dictionary-expression-operators" aria-label="表达式运算符">
              {operators.map((operator) => (
                <button
                  key={operator}
                  type="button"
                  title={`插入 ${operator}`}
                  onClick={() => insertText(getOperatorInsertText(operator))}
                >
                  {operator}
                </button>
              ))}
            </div>
          </div>
          <Tabs
            className="dictionary-expression-tabs"
            items={[
              {
                key: 'functions',
                label: functionTabLabel,
                children: functionPanel,
              },
              ...(hasCustomGroups
                ? customFunctionGroups!.map((group) => ({
                  key: group.title,
                  label: group.title,
                  children: buildCustomGroupTabItems(
                    group,
                    insertCustomFunction,
                    selectedCustomFunction,
                  ),
                }))
                : []),
              ...(showVariableTab
                ? [
                  {
                    key: 'variables',
                    label: variableTabLabel,
                    children: variablePanel,
                  },
                ]
                : []),
            ]}
          />
        </div>
      </Modal>
    </>
  );
}
