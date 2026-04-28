import React, { useMemo, useState } from 'react';
import type { SidebarTabRenderContext } from '@shenbi/editor-plugin-api';
import { Popconfirm } from 'antd';
import { ChevronDown, ChevronRight, Edit3, Inbox, Plus, RefreshCw, Trash2, X } from 'lucide-react';
import { useFlowInspectorState, usePublishedFlowDocument } from '../flow-store';
import type { FlowDocumentSchema, FlowOrganize, FlowRole, FlowStage, FlowVariable } from '../types';

type FlowContextKey = 'variables' | 'stages' | 'roles' | 'organizes';
type FlowContextRow = FlowVariable | FlowStage | FlowRole | FlowOrganize;

interface ColumnConfig {
  key: string;
  title: string;
  className?: string | undefined;
  render?: (value: unknown, row: FlowContextRow) => React.ReactNode;
}

interface FieldConfig {
  key: string;
  label: string;
  type?: 'text' | 'number' | 'select' | undefined;
  required?: boolean | undefined;
  options?: Array<{ value: string; label: string }> | undefined;
  placeholder?: string | undefined;
}

interface SectionConfig {
  key: FlowContextKey;
  title: string;
  rowKey: string;
  columns: ColumnConfig[];
  fields: FieldConfig[];
  createDefault: (nextIndex: number) => FlowContextRow;
}

interface EditorState {
  section: SectionConfig;
  index?: number | undefined;
  draft: FlowContextRow;
  error?: string | undefined;
}

const VAR_TYPE_OPTIONS = [
  { value: 'S', label: '单值' },
  { value: 'E', label: '集合' },
];

const EXPIRE_OPTIONS = [
  { value: 'O', label: '不处理' },
  { value: 'N', label: '仅通知' },
  { value: 'C', label: '强制提交' },
  { value: 'E', label: '终止流程' },
  { value: 'A', label: '调用 API' },
];

const OPTION_LABELS = [...VAR_TYPE_OPTIONS, ...EXPIRE_OPTIONS].reduce<Record<string, string>>(
  (record, option) => {
    record[option.value] = option.label;
    return record;
  },
  {},
);

const CONTEXT_SECTIONS: SectionConfig[] = [
  {
    key: 'variables',
    title: '流程变量',
    rowKey: 'varName',
    columns: [
      { key: 'varName', title: '名称' },
      {
        key: 'varType',
        title: '类型',
        render: (value) => OPTION_LABELS[String(value ?? '')] ?? '',
      },
      { key: 'varDesc', title: '说明' },
    ],
    fields: [
      { key: 'varName', label: '名称', required: true, placeholder: '变量代码' },
      { key: 'varType', label: '类型', type: 'select', required: true, options: VAR_TYPE_OPTIONS },
      { key: 'varDesc', label: '说明', required: true, placeholder: '变量说明' },
      { key: 'defaultValue', label: '默认值', placeholder: '默认值' },
    ],
    createDefault: () => ({
      varName: '',
      varType: 'S',
      varDesc: '',
      defaultValue: '',
    }),
  },
  {
    key: 'stages',
    title: '流程阶段',
    rowKey: 'stageCode',
    columns: [
      { key: 'stageName', title: '名称' },
      { key: 'stageCode', title: '代码' },
      { key: 'timeLimit', title: '时间限制' },
      {
        key: 'expireOpt',
        title: '超时操作',
        render: (value) => OPTION_LABELS[String(value ?? '')] ?? '',
      },
      { key: 'stageOrder', title: '顺序', className: 'flow-context__cell--number' },
      { key: 'expireCallApi', title: '超时 API' },
      { key: 'warningParam', title: '预警参数' },
    ],
    fields: [
      { key: 'stageCode', label: '代码', required: true, placeholder: '阶段代码' },
      { key: 'stageName', label: '名称', required: true, placeholder: '阶段名称' },
      { key: 'timeLimit', label: '时间限制', placeholder: '如 3D4H30M' },
      { key: 'expireOpt', label: '超时操作', type: 'select', options: EXPIRE_OPTIONS },
      { key: 'stageOrder', label: '顺序', type: 'number' },
      { key: 'expireCallApi', label: '超时调用 API' },
      { key: 'warningParam', label: '预警参数', placeholder: '如 1D' },
    ],
    createDefault: (nextIndex) => ({
      stageCode: '',
      stageName: '',
      timeLimit: '',
      expireOpt: 'O',
      stageOrder: nextIndex,
      expireCallApi: '',
      warningParam: '',
    }),
  },
  {
    key: 'roles',
    title: '办件角色',
    rowKey: 'roleCode',
    columns: [
      { key: 'roleName', title: '名称' },
      { key: 'roleCode', title: '代码' },
      { key: 'formulaCode', title: '表达式' },
      { key: 'roleOrder', title: '排序', className: 'flow-context__cell--number' },
    ],
    fields: [
      { key: 'roleCode', label: '代码', required: true, placeholder: '角色代码' },
      { key: 'roleName', label: '名称', required: true, placeholder: '角色名称' },
      { key: 'formulaCode', label: '约束范围', placeholder: '表达式' },
      { key: 'roleOrder', label: '排序', type: 'number' },
    ],
    createDefault: (nextIndex) => ({
      roleCode: '',
      roleName: '',
      formulaCode: '',
      roleOrder: nextIndex,
    }),
  },
  {
    key: 'organizes',
    title: '组织角色',
    rowKey: 'roleCode',
    columns: [
      { key: 'roleName', title: '名称' },
      { key: 'roleCode', title: '代码' },
      { key: 'roleOrder', title: '排序', className: 'flow-context__cell--number' },
    ],
    fields: [
      { key: 'roleCode', label: '代码', required: true, placeholder: '组织角色代码' },
      { key: 'roleName', label: '名称', required: true, placeholder: '组织角色名称' },
      { key: 'roleOrder', label: '排序', type: 'number' },
    ],
    createDefault: (nextIndex) => ({
      roleCode: '',
      roleName: '',
      roleOrder: nextIndex,
    }),
  },
];

function getContextRows(document: FlowDocumentSchema | undefined, key: FlowContextKey) {
  const rows = document?.[key];
  return Array.isArray(rows) ? (rows as FlowContextRow[]) : [];
}

function getCellText(value: unknown) {
  if (typeof value === 'string' || typeof value === 'number') {
    return String(value);
  }
  return '';
}

function normalizeDraft(draft: FlowContextRow, fields: FieldConfig[]): FlowContextRow {
  return fields.reduce<FlowContextRow>(
    (record, field) => {
      const value = record[field.key];
      if (field.type === 'number') {
        if (value === '' || value === undefined || value === null) {
          delete record[field.key];
        } else {
          const numberValue = Number(value);
          record[field.key] = Number.isFinite(numberValue) ? numberValue : value;
        }
      } else if (typeof value === 'string') {
        record[field.key] = value.trim();
      }
      return record;
    },
    { ...draft },
  );
}

function validateDraft(draft: FlowContextRow, fields: FieldConfig[]): string | undefined {
  for (const field of fields) {
    if (!field.required) {
      continue;
    }
    const value = draft[field.key];
    if (typeof value !== 'string' || value.trim().length === 0) {
      return `${field.label} 是必填项`;
    }
  }
  return undefined;
}

export function FlowContextPanel({ context }: { context: SidebarTabRenderContext }) {
  const fileId = context.file?.id;
  const document = usePublishedFlowDocument(fileId);
  const inspectorState = useFlowInspectorState();
  const [expandedKeys, setExpandedKeys] = useState<Set<FlowContextKey>>(
    () => new Set(['variables', 'stages']),
  );
  const [editor, setEditor] = useState<EditorState | null>(null);
  const [refreshVersion, setRefreshVersion] = useState(0);
  const canEdit =
    Boolean(document) &&
    !inspectorState.readOnly &&
    inspectorState.fileId === fileId &&
    Boolean(inspectorState.onContextChange);

  const sectionRows = useMemo(() => {
    void refreshVersion;
    return CONTEXT_SECTIONS.reduce<Record<FlowContextKey, FlowContextRow[]>>(
      (record, section) => {
        record[section.key] = getContextRows(document, section.key);
        return record;
      },
      {
        variables: [],
        stages: [],
        roles: [],
        organizes: [],
      },
    );
  }, [document, refreshVersion]);

  const toggleSection = (key: FlowContextKey) => {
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

  const commitRows = (key: FlowContextKey, rows: FlowContextRow[]) => {
    inspectorState.onContextChange?.({
      [key]: rows,
    } as Pick<Partial<FlowDocumentSchema>, FlowContextKey>);
  };

  const startAdd = (section: SectionConfig) => {
    const rows = sectionRows[section.key];
    setEditor({
      section,
      draft: section.createDefault(rows.length + 1),
    });
  };

  const startEdit = (section: SectionConfig, row: FlowContextRow, index: number) => {
    setEditor({
      section,
      index,
      draft: { ...row },
    });
  };

  const removeRow = (section: SectionConfig, index: number) => {
    if (!canEdit) {
      return;
    }
    const currentRows = sectionRows[section.key];
    const rows = currentRows.filter((_, rowIndex) => rowIndex !== index);
    commitRows(section.key, rows);
  };

  const submitEditor = () => {
    if (!editor || !canEdit) {
      return;
    }
    const error = validateDraft(editor.draft, editor.section.fields);
    if (error) {
      setEditor({ ...editor, error });
      return;
    }
    const nextRow = normalizeDraft(editor.draft, editor.section.fields);
    const rows = [...sectionRows[editor.section.key]];
    if (typeof editor.index === 'number') {
      rows[editor.index] = nextRow;
    } else {
      rows.push(nextRow);
    }
    commitRows(editor.section.key, rows);
    setEditor(null);
  };

  if (!document) {
    return (
      <div className="flow-context">
        <div className="flow-outline__empty">打开流程文件后显示上下文配置</div>
      </div>
    );
  }

  return (
    <div className="flow-context">
      {CONTEXT_SECTIONS.map((section) => {
        const rows = sectionRows[section.key];
        const expanded = expandedKeys.has(section.key);
        return (
          <section key={section.key} className="flow-context__section">
            <div className="flow-context__section-header" onClick={() => toggleSection(section.key)}>
              <button
                type="button"
                className="flow-context__section-toggle"
                aria-expanded={expanded}
              >
                {expanded ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
                <span>{section.title}</span>
              </button>
              <div className="flow-context__section-actions">
                <button
                  type="button"
                  className="flow-context__text-button flow-context__text-button--primary"
                  title="新增"
                  aria-label={`新增${section.title}`}
                  disabled={!canEdit}
                  onClick={(event) => {
                    event.stopPropagation();
                    startAdd(section);
                  }}
                >
                  <Plus size={13} />
                </button>
                <button
                  type="button"
                  className="flow-context__text-button"
                  title="刷新"
                  aria-label={`刷新${section.title}`}
                  onClick={(event) => {
                    event.stopPropagation();
                    setRefreshVersion((version) => version + 1);
                  }}
                >
                  <RefreshCw size={13} />
                </button>
              </div>
            </div>
            {expanded ? (
              <div className="flow-context__table-wrap">
                <table className="flow-context__table">
                  <thead>
                    <tr>
                      {section.columns.map((column) => (
                        <th key={column.key}>{column.title}</th>
                      ))}
                      <th className="flow-context__operation-head">操作</th>
                    </tr>
                  </thead>
                  <tbody>
                    {rows.length > 0 ? (
                      rows.map((row, rowIndex) => {
                        const key =
                          getCellText(row[section.rowKey]) || `${section.key}-${rowIndex}`;
                        return (
                          <tr key={key}>
                            {section.columns.map((column) => (
                              <td key={column.key} className={column.className}>
                                {column.render
                                  ? column.render(row[column.key], row)
                                  : getCellText(row[column.key])}
                              </td>
                            ))}
                            <td className="flow-context__operation-cell">
                              <div className="flow-context__operation-actions">
                                <button
                                  type="button"
                                  className="flow-context__icon-button"
                                  title="编辑"
                                  disabled={!canEdit}
                                  onClick={() => startEdit(section, row, rowIndex)}
                                >
                                  <Edit3 size={13} />
                                </button>
                                <Popconfirm
                                  title={`确定删除${section.title}「${
                                    getCellText(row[section.rowKey]) ||
                                    getCellText(row[section.columns[0]?.key ?? '']) ||
                                    section.title
                                  }」吗？`}
                                  okText="删除"
                                  cancelText="取消"
                                  okButtonProps={{ danger: true, size: 'small' }}
                                  cancelButtonProps={{ size: 'small' }}
                                  placement="left"
                                  disabled={!canEdit}
                                  onConfirm={() => removeRow(section, rowIndex)}
                                >
                                  <button
                                    type="button"
                                    className="flow-context__icon-button flow-context__icon-button--danger"
                                    title="删除"
                                    disabled={!canEdit}
                                  >
                                    <Trash2 size={13} />
                                  </button>
                                </Popconfirm>
                              </div>
                            </td>
                          </tr>
                        );
                      })
                    ) : (
                      <tr>
                        <td colSpan={section.columns.length + 1}>
                          <div className="flow-context__empty">
                            <Inbox size={34} />
                            <span>暂无数据</span>
                          </div>
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
            ) : null}
          </section>
        );
      })}
      {editor ? (
        <div className="flow-context-modal" role="dialog" aria-modal="true">
          <div className="flow-context-modal__panel">
            <div className="flow-context-modal__header">
              <span>
                {typeof editor.index === 'number' ? '编辑' : '新增'}
                {editor.section.title}
              </span>
              <button type="button" title="关闭" onClick={() => setEditor(null)}>
                <X size={14} />
              </button>
            </div>
            <div className="flow-context-modal__body">
              {editor.section.fields.map((field) => {
                const value = editor.draft[field.key];
                const stringValue =
                  typeof value === 'string' || typeof value === 'number' ? String(value) : '';
                return (
                  <label key={field.key} className="flow-context-modal__field">
                    <span>
                      {field.label}
                      {field.required ? <b>*</b> : null}
                    </span>
                    {field.type === 'select' ? (
                      <select
                        value={stringValue}
                        disabled={!canEdit}
                        onChange={(event) =>
                          setEditor({
                            ...editor,
                            error: undefined,
                            draft: {
                              ...editor.draft,
                              [field.key]: event.target.value,
                            },
                          })
                        }
                      >
                        <option value="">未设置</option>
                        {(field.options ?? []).map((option) => (
                          <option key={option.value} value={option.value}>
                            {option.label}
                          </option>
                        ))}
                      </select>
                    ) : (
                      <input
                        type={field.type === 'number' ? 'number' : 'text'}
                        value={stringValue}
                        placeholder={field.placeholder}
                        disabled={!canEdit}
                        onChange={(event) =>
                          setEditor({
                            ...editor,
                            error: undefined,
                            draft: {
                              ...editor.draft,
                              [field.key]: event.target.value,
                            },
                          })
                        }
                      />
                    )}
                  </label>
                );
              })}
              {editor.error ? (
                <div className="flow-context-modal__error">{editor.error}</div>
              ) : null}
            </div>
            <div className="flow-context-modal__footer">
              <button type="button" onClick={() => setEditor(null)}>
                取消
              </button>
              <button type="button" disabled={!canEdit} onClick={submitEditor}>
                确定
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}
