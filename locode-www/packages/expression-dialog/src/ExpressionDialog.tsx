import { Alert, Button, Input, Modal, Tabs } from 'antd';
import {
  CalendarDays,
  CheckCircle2,
  ChevronRight,
  List,
  Play,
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
import type {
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

function normalizeVariables(variables: ExpressionVariable[]): ExpressionVariable[] {
  return variables
    .map((variable) => ({ ...variable }))
    .filter((variable) => getVariableInsertText(variable) || getVariableDisplayName(variable));
}

function renderCalculateResult(result: ExpressionDialogCalculateResult) {
  if (typeof result === 'string' || typeof result === 'number') {
    return <Alert type="info" message={result} />;
  }
  return result ?? null;
}

export function ExpressionDialog({
  value,
  defaultValue = '',
  variables,
  params,
  functionGroups = defaultExpressionFunctionGroups,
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
  const [draftValue, setDraftValue] = useState(currentValue ?? '');
  const [draftVariables, setDraftVariables] = useState<ExpressionVariable[]>(() =>
    normalizeVariables(variables ?? params ?? []),
  );
  const [activeGroupKey, setActiveGroupKey] = useState('');
  const [selectedFunction, setSelectedFunction] = useState<ExpressionFunctionItem | null>(null);
  const [confirming, setConfirming] = useState(false);
  const [calculating, setCalculating] = useState(false);
  const [calculateResult, setCalculateResult] = useState<ExpressionDialogCalculateResult>();
  const editorRef = useRef<ExpressionMonacoEditorHandle>(null);

  const activeGroup = functionGroups.find((group) => group.key === activeGroupKey) ?? null;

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
    setDraftVariables(normalizeVariables(variables ?? params ?? []));
    setSelectedFunction(null);
    setActiveGroupKey('');
    setCalculateResult(undefined);
  }, [visible, currentValue, variables, params]);

  const updateDraftValue = (nextValue: string) => {
    setDraftValue(nextValue);
    onDraftChange?.(nextValue);
  };

  const insertText = (text: string, cursorOffset = text.length) => {
    editorRef.current?.insertText(text, cursorOffset);
  };

  const insertFunction = (item: ExpressionFunctionItem) => {
    const insertValue = `${item.label}()`;
    setSelectedFunction(item);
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
    if (!onCalculate) {
      return;
    }
    setCalculating(true);
    try {
      setCalculateResult(await onCalculate({ value: draftValue, variables: draftVariables }));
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
              className={`dictionary-expression-helper__group ${
                group.key === activeGroup?.key ? 'dictionary-expression-helper__group--active' : ''
              }`}
              onClick={() => {
                setActiveGroupKey(group.key);
                setSelectedFunction(null);
              }}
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
              <button
                key={item.key}
                type="button"
                className={`dictionary-expression-helper__item ${
                  selectedFunction?.key === item.key
                    ? 'dictionary-expression-helper__item--active'
                    : ''
                }`}
                title={item.info}
                onClick={() => insertFunction(item)}
              >
                <strong>{item.label}</strong>
                <span>
                  {getFunctionSummary(item)}（{item.label}）
                </span>
                {selectedFunction?.key === item.key ? <p>{item.info}</p> : null}
              </button>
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
          const insertValue = getVariableInsertText(variable);
          const displayName = getVariableDisplayName(variable) || insertValue;
          const variableKey = String(variable.id ?? variable.key ?? variable.name ?? index);
          const typeText = String(variable.type ?? '未选择类型');
          const itemButton = (
            <button
              key={variableKey}
              type="button"
              className="dictionary-expression-variable-list__item"
              title={`插入变量 ${insertValue || displayName}`}
              onClick={() => insertText(insertValue || displayName)}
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
        footer={[
          <Button key="cancel" onClick={handleCancel}>
            {cancelText}
          </Button>,
          <Button key="confirm" type="primary" loading={confirming} onClick={() => void handleConfirm()}>
            {confirmText}
          </Button>,
        ]}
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
                {showCalculate ? (
                  <Button
                    type="primary"
                    size="large"
                    icon={<Play size={16} fill="currentColor" />}
                    title={calculateTitle}
                    loading={calculating}
                    onClick={() => void handleCalculate()}
                  >
                    {calculateText}
                  </Button>
                ) : null}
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
          {calculateResult !== undefined ? (
            <div className="dictionary-expression-calculate-result">
              {renderCalculateResult(calculateResult)}
            </div>
          ) : null}
          <Tabs
            className="dictionary-expression-tabs"
            items={[
              {
                key: 'functions',
                label: functionTabLabel,
                children: functionPanel,
              },
              {
                key: 'variables',
                label: variableTabLabel,
                children: variablePanel,
              },
            ]}
          />
        </div>
      </Modal>
    </>
  );
}
