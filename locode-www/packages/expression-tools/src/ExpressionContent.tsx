import { expressionToolsText } from './i18n';
import { useCurrentLocale } from '@shenbi/i18n';
import { Input, Tabs, Tooltip } from 'antd';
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
import { forwardRef, useEffect, useImperativeHandle, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { MonacoContent, type MonacoContentHandle } from '@shenbi/monaco-tools';
import { expressionFunctionGroups as defaultExpressionFunctionGroups } from './expression-functions';
import type {
  ExpressionContentHandle,
  ExpressionContentProps,
  ExpressionCustomFunctionGroup,
  ExpressionFunctionGroup,
  ExpressionFunctionItem,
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
  get name() {
    return expressionToolsText('validationValue');
  },
  type: 'checkValue',
  value: '',
  insertText: 'checkValue',
};

const FUNCTION_GROUP_META: Record<string, { icon: LucideIcon; tone: string }> = {
  '0-1': { icon: SquareSigma, tone: 'blue' },
  '0-2': { icon: Type, tone: 'green' },
  '0-3': { icon: List, tone: 'purple' },
  '0-4': { icon: CalendarDays, tone: 'orange' },
  '0-5': { icon: Star, tone: 'blue' },
};

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function getFunctionSummary(item: ExpressionFunctionItem): string {
  return item.title.replace(new RegExp(`[（(]${escapeRegExp(item.label)}[）)]$`), '').trim();
}

function getFunctionGroupMeta(group: ExpressionFunctionGroup) {
  return FUNCTION_GROUP_META[group.key] ?? { icon: SquareAsterisk, tone: 'blue' };
}

function getOperatorInsertText(operator: string): string {
  if (/^[a-z]+$/i.test(operator) || /^[+\-*/=<>]+$/.test(operator)) {
    return ` ${operator} `;
  }
  return operator;
}

function getVariableInsertText(variable: ExpressionVariable): string {
  return String(
    variable.insertText ?? variable.key ?? variable.name ?? variable.label ?? '',
  ).trim();
}

function getVariableDisplayName(variable: ExpressionVariable): string {
  return String(
    variable.name ?? variable.label ?? variable.key ?? variable.insertText ?? '',
  ).trim();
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

function getVariableCallInsert(variable: ExpressionVariable): {
  text: string;
  cursorOffset: number;
} {
  const callableName = getVariableCallableName(variable);
  if (callableName.endsWith('()')) {
    return { text: callableName, cursorOffset: callableName.length - 1 };
  }
  return { text: `${callableName}()`, cursorOffset: callableName.length + 1 };
}

function buildCustomGroupTabItems(
  group: ExpressionCustomFunctionGroup,
  onInsert: (item: ExpressionFunctionItem) => void,
  selectedKey: string | null,
): ReactNode {
  return (
    <div className="expression-tools-helper">
      <div className="expression-tools-helper__detail expression-tools-helper__detail--full">
        <div className="expression-tools-helper__items">
          {group.items.map((item) => (
            <Tooltip key={item.key} title={item.info} placement="top">
              <button
                type="button"
                className={`expression-tools-helper__item ${
                  item.key === selectedKey ? 'expression-tools-helper__item--active' : ''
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

export const ExpressionContent = forwardRef<ExpressionContentHandle, ExpressionContentProps>(
  function ExpressionContent(
    {
      value,
      defaultValue = '',
      variables,
      params,
      customFunctionGroups,
      variableValueEditable = false,
      variableValuePlaceholder = expressionToolsText('enterAValue'),
      readOnly,
      readonly,
      includeDefaultCheckValue = true,
      onDraftChange,
      onVariablesChange,
    },
    ref,
  ) {
    useCurrentLocale();
    const resolvedReadOnly = readOnly ?? readonly ?? false;
    const controlledValue = value !== undefined;
    const [internalValue, setInternalValue] = useState(defaultValue);
    const currentValue = controlledValue ? value : internalValue;
    const customVariables = variables ?? params;
    const showVariableTab = customVariables !== undefined;
    const [draftValue, setDraftValue] = useState(currentValue ?? '');
    const [draftVariables, setDraftVariables] = useState<ExpressionVariable[]>(() =>
      normalizeVariables(customVariables ?? [], includeDefaultCheckValue),
    );
    const [activeGroupKey, setActiveGroupKey] = useState('');
    const [selectedCustomFunction, setSelectedCustomFunction] = useState<string | null>(null);
    const editorRef = useRef<MonacoContentHandle>(null);
    const functionGroups = defaultExpressionFunctionGroups;
    const operators = DEFAULT_EXPRESSION_OPERATORS;
    const editorHeight = 186;

    useEffect(() => {
      setDraftValue(currentValue ?? '');
    }, [currentValue]);

    useImperativeHandle(
      ref,
      () => ({
        getDraftValue() {
          return draftValue;
        },
        getDraftVariables() {
          return draftVariables;
        },
        commitDraft(nextValue = draftValue, nextVariables = draftVariables) {
          if (!controlledValue) {
            setInternalValue(nextValue);
          }
          setDraftValue(nextValue);
          setDraftVariables(nextVariables);
        },
      }),
      [controlledValue, draftValue, draftVariables],
    );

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
      insertText(insertValue, insertValue.length);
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

    const activeGroup = functionGroups.find((group) => group.key === activeGroupKey) ?? null;
    const hasCustomGroups = customFunctionGroups && customFunctionGroups.length > 0;

    const functionPanel = (
      <div className="expression-tools-helper">
        <div className="expression-tools-helper__groups">
          {functionGroups.map((group) => {
            const meta = getFunctionGroupMeta(group);
            const GroupIcon = meta.icon;
            return (
              <button
                key={group.key}
                type="button"
                className={`expression-tools-helper__group ${
                  group.key === activeGroup?.key ? 'expression-tools-helper__group--active' : ''
                }`}
                onClick={() => {
                  setActiveGroupKey(group.key);
                }}
              >
                <span
                  className={`expression-tools-helper__group-icon expression-tools-helper__group-icon--${meta.tone}`}
                >
                  <GroupIcon size={15} />
                </span>
                <span>{group.title}</span>
                <ChevronRight size={16} />
              </button>
            );
          })}
        </div>
        <div className="expression-tools-helper__detail">
          {activeGroup ? (
            <div className="expression-tools-helper__items">
              {activeGroup.children.map((item) => (
                <Tooltip key={item.key} title={item.info} placement="top">
                  <button
                    type="button"
                    className="expression-tools-helper__item"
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
            <div className="expression-tools-helper__empty">
              <div className="expression-tools-helper__empty-figure">
                <span>fx</span>
                <i />
                <i />
                <i />
              </div>
              <strong>{expressionToolsText('selectAFunctionToViewItsDescription')}</strong>
              <p>{expressionToolsText('selectAFunctionOnTheLeftTo')}</p>
            </div>
          )}
        </div>
      </div>
    );

    const variablePanel = (
      <div className="expression-tools-variable-list">
        {draftVariables.length > 0 ? (
          draftVariables.map((variable, index) => {
            const insertValue = getVariableCallableName(variable);
            const displayName = getVariableDisplayName(variable) || insertValue;
            const variableKey = String(variable.id ?? variable.key ?? variable.name ?? index);
            const typeText = String(variable.type ?? expressionToolsText('noTypeSelected'));
            const variableInsert = getVariableCallInsert(variable);
            const itemButton = (
              <button
                key={variableKey}
                type="button"
                className="expression-tools-variable-list__item"
                title={expressionToolsText('insertVariable', { value0: variableInsert.text })}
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
              <div key={variableKey} className="expression-tools-variable-list__editable-item">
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
          <div className="expression-tools-empty">
            {expressionToolsText('noVariablesAvailableEnterParameterNamesFirst')}
          </div>
        )}
      </div>
    );

    return (
      <div className="expression-tools">
        <div className="expression-tools-builder">
          <div className="expression-tools-editor-shell">
            <MonacoContent
              ref={editorRef}
              value={draftValue}
              onChange={updateDraftValue}
              height={editorHeight}
              language="validation-expression"
              readOnly={resolvedReadOnly}
            />
            <div className="expression-tools-editor-status">
              <span
                className={
                  draftValue.trim()
                    ? 'expression-tools-editor-status__valid'
                    : 'expression-tools-editor-status__muted'
                }
              >
                <CheckCircle2 size={16} />
                {draftValue.trim()
                  ? expressionToolsText('expressionIsValid')
                  : expressionToolsText('enterExpression')}
              </span>
              <span className="expression-tools-editor-status__shortcut">
                {expressionToolsText('ctrlEnterAddsALineBreak')}
              </span>
            </div>
          </div>
          <div
            className="expression-tools-operators"
            aria-label={expressionToolsText('expressionOperators')}
          >
            {operators.map((operator) => (
              <button
                key={operator}
                type="button"
                title={expressionToolsText('insertValue', { value0: operator })}
                onClick={() => insertText(getOperatorInsertText(operator))}
              >
                {operator}
              </button>
            ))}
          </div>
        </div>
        <Tabs
          className="expression-tools-tabs"
          items={[
            {
              key: 'functions',
              label: expressionToolsText('functions'),
              children: functionPanel,
            },
            ...(hasCustomGroups
              ? customFunctionGroups!.map((group) => ({
                  key: group.key ?? group.title,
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
                    label: expressionToolsText('variables'),
                    children: variablePanel,
                  },
                ]
              : []),
          ]}
        />
      </div>
    );
  },
);
