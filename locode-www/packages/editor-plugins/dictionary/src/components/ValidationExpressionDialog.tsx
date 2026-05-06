import { Button, Modal, Tabs } from 'antd';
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
import { useEffect, useMemo, useRef, useState } from 'react';
import { expressionFunctionGroups } from '../expression-functions';
import type { ExpressionFunctionGroup, ExpressionFunctionItem } from '../expression-functions';
import { ValidationExpressionMonacoEditor } from './ValidationExpressionMonacoEditor';
import type { ValidationExpressionMonacoEditorHandle } from './ValidationExpressionMonacoEditor';

const EXPRESSION_OPERATORS = [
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

interface ValidationExpressionVariable {
  id: string;
  name: string;
  type: string;
}

interface ValidationExpressionDialogProps {
  open: boolean;
  value: string;
  variables: ValidationExpressionVariable[];
  onCancel: () => void;
  onConfirm: (value: string) => void;
}

function getFunctionSummary(item: ExpressionFunctionItem): string {
  return item.title.replace(new RegExp(`（${item.label}）$`), '');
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

export function ValidationExpressionDialog({
  open,
  value,
  variables,
  onCancel,
  onConfirm,
}: ValidationExpressionDialogProps) {
  const [draftValue, setDraftValue] = useState(value);
  const [activeGroupKey, setActiveGroupKey] = useState('');
  const [selectedFunction, setSelectedFunction] = useState<ExpressionFunctionItem | null>(null);
  const editorRef = useRef<ValidationExpressionMonacoEditorHandle>(null);

  const availableVariables = useMemo(
    () => variables.filter((variable) => variable.name.trim()),
    [variables],
  );
  const activeGroup =
    expressionFunctionGroups.find((group) => group.key === activeGroupKey) ?? null;

  useEffect(() => {
    if (!open) {
      return;
    }
    setDraftValue(value);
    setSelectedFunction(null);
    setActiveGroupKey('');
  }, [open, value]);

  const insertText = (text: string, cursorOffset = text.length) => {
    editorRef.current?.insertText(text, cursorOffset);
  };

  const insertFunction = (item: ExpressionFunctionItem) => {
    const insertValue = `${item.label}()`;
    setSelectedFunction(item);
    insertText(insertValue, item.label.length + 1);
  };

  const functionPanel = (
    <div className="dictionary-expression-helper">
      <div className="dictionary-expression-helper__groups">
        {expressionFunctionGroups.map((group) => {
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
            <strong>请选择函数查看说明与示例</strong>
            <p>在左侧选择函数，查看函数说明、参数及使用示例，将函数插入到表达式中。</p>
          </div>
        )}
      </div>
    </div>
  );

  const variablePanel = (
    <div className="dictionary-expression-variable-list">
      {availableVariables.length > 0 ? (
        availableVariables.map((variable) => (
          <button
            key={variable.id}
            type="button"
            className="dictionary-expression-variable-list__item"
            title={`插入变量 ${variable.name}`}
            onClick={() => insertText(variable.name)}
          >
            <Variable size={14} />
            <strong>{variable.name}</strong>
            <span>{variable.type || '未选择类型'}</span>
          </button>
        ))
      ) : (
        <div className="dictionary-empty">暂无可用变量，请先填写参数名称。</div>
      )}
    </div>
  );

  return (
    <Modal
      width={1160}
      centered
      className="dictionary-expression-modal"
      title={
        <div className="dictionary-expression-dialog__title">
          <strong>规则表达式</strong>
          <span>通过函数、变量和运算符快速构建条件表达式</span>
        </div>
      }
      open={open}
      onCancel={onCancel}
      footer={[
        <Button key="cancel" onClick={onCancel}>
          取消
        </Button>,
        <Button key="confirm" type="primary" onClick={() => onConfirm(draftValue)}>
          确定
        </Button>,
      ]}
    >
      <div className="dictionary-expression-dialog">
        <div className="dictionary-expression-builder">
          <div className="dictionary-expression-editor-shell">
            <ValidationExpressionMonacoEditor
              ref={editorRef}
              value={draftValue}
              onChange={setDraftValue}
              height={186}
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
              <Button
                type="primary"
                size="large"
                icon={<Play size={16} fill="currentColor" />}
                title="当前版本暂不执行计算预览"
              >
                计算
              </Button>
            </div>
          </div>
          <div className="dictionary-expression-operators" aria-label="表达式运算符">
            {EXPRESSION_OPERATORS.map((operator) => (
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
              label: '函数',
              children: functionPanel,
            },
            {
              key: 'variables',
              label: '变量',
              children: variablePanel,
            },
          ]}
        />
      </div>
    </Modal>
  );
}
