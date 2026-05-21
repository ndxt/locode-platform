import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { SidebarTabRenderContext } from '@shenbi/editor-plugin-api';
import { App, Popconfirm, Table } from 'antd';
import type { ColumnsType } from 'antd/es/table';
import {
  ChevronDown,
  ChevronRight,
  Edit3,
  Inbox,
  Loader2,
  Plus,
  RefreshCw,
  Trash2,
  X,
} from 'lucide-react';
import {
  getPublishedFlowDocument,
  publishFlowDocument,
  useFlowInspectorState,
  usePublishedFlowDocument,
} from '../flow-store';
import { useFlowHostAdapter } from '../hooks/useFlowHostAdapter';
import type { FlowDocumentSchema, FlowOrganize, FlowRole, FlowStage, FlowVariable } from '../types';
import {
  buildBusinessOptions,
  queryBusinessOptions,
} from '../components/FlowBusinessField';
import {
  invalidateFlowContextSnapshot,
  loadFlowContextSnapshot,
  type FlowContextSnapshot,
} from './flow-context-data';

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
  type?: 'text' | 'number' | 'select';
  required?: boolean | undefined;
  options?: Array<{ value: string; label: string }> | undefined;
  placeholder?: string | undefined;
  source?: 'api' | undefined;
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

function getVisibleFields(section: SectionConfig, draft: FlowContextRow): FieldConfig[] {
  if (section.key !== 'stages') return section.fields;
  const expireOpt = String(draft.expireOpt ?? 'O');
  const showWarning = expireOpt !== 'O';
  const showApi = expireOpt === 'A';
  return section.fields.filter((field) => {
    if (field.key === 'warningParam' && !showWarning) return false;
    if (field.key === 'expireCallApi' && !showApi) return false;
    return true;
  });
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
      { key: 'timeLimit', title: '期限设置' },
      {
        key: 'expireOpt',
        title: '逾期处理',
        render: (value) => {
          const map: Record<string, string> = { O: '不处理', N: '仅通知', C: '强制提交', E: '终止流程', A: '调用 API' };
          return map[String(value ?? '')] ?? '';
        },
      },
    ],
    fields: [
      { key: 'stageCode', label: '代码', required: true, placeholder: '阶段代码' },
      { key: 'stageName', label: '名称', required: true, placeholder: '阶段名称' },
      { key: 'stageOrder', label: '顺序', type: 'number' },
      { key: 'timeLimit', label: '期限设置', placeholder: '如 3D4H30M' },
      {
        key: 'expireOpt',
        label: '逾期处理',
        type: 'select',
        options: EXPIRE_OPTIONS,
      },
      { key: 'warningParam', label: '提前预警时间', placeholder: '如 3D4H30M', required: true },
      { key: 'expireCallApi', label: '接口 API', source: 'api', required: true },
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

function buildRequiredEmptyLabel(label: string): string {
  return `请选择${label}`;
}

function pickContextRows(snapshot: FlowContextSnapshot, key: FlowContextKey): FlowContextRow[] {
  return snapshot[key].map((row) => ({ ...row })) as FlowContextRow[];
}

function buildTableColumns(
  section: SectionConfig,
  rows: FlowContextRow[],
  canEdit: boolean,
  startEdit: (section: SectionConfig, row: FlowContextRow, index: number) => void,
  removeRow: (section: SectionConfig, index: number) => void,
): ColumnsType<FlowContextRow> {
  const dataColumns = section.columns.map((column) => {
    const col: ColumnsType<FlowContextRow>[number] = {
      title: column.title,
      dataIndex: column.key,
      ellipsis: true,
    };
    if (column.className) {
      col.className = column.className;
    }
    if (column.render) {
      col.render = (value: unknown, row: FlowContextRow) => column.render!(value, row);
    } else {
      col.render = (value: unknown) => getCellText(value);
    }
    return col;
  });

  const operationColumn: ColumnsType<FlowContextRow>[number] = {
    title: '操作',
    key: '_operation',
    className: 'flow-context__operation-head',
    render: (_: unknown, row: FlowContextRow) => {
      const rowIndex = rows.indexOf(row);
      return (
        <div className="flow-context__operation-cell">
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
        </div>
      );
    },
  };

  return [...dataColumns, operationColumn];
}

export function FlowContextPanel({ context }: { context: SidebarTabRenderContext }) {
  const { message } = App.useApp();
  const fileId = context.file?.id;
  const document = usePublishedFlowDocument(fileId);
  const inspectorState = useFlowInspectorState();
  const pluginContext = context.environment.pluginContext;
  const {
    moduleId,
    disabledReason,
    loadingMap,
    listVariables,
    createVariable,
    updateVariable,
    deleteVariable,
    listStages,
    createStage,
    updateStage,
    deleteStage,
    listRoles,
    createRole,
    updateRole,
    deleteRole,
    listOrganizes,
    createOrganize,
    updateOrganize,
    deleteOrganize,
  } = useFlowHostAdapter(pluginContext);

  const [expandedKeys, setExpandedKeys] = useState<Set<FlowContextKey>>(
    () => new Set(['variables', 'stages', 'roles', 'organizes']),
  );
  const [editor, setEditor] = useState<EditorState | null>(null);
  const [refreshKeys, setRefreshKeys] = useState<Record<FlowContextKey, number>>({
    variables: 0,
    stages: 0,
    roles: 0,
    organizes: 0,
  });
  const [localData, setLocalData] = useState<Record<FlowContextKey, FlowContextRow[]>>({
    variables: [],
    stages: [],
    roles: [],
    organizes: [],
  });
  const loadedRef = useRef(false);
  const lastRefreshKeysRef = useRef(refreshKeys);

  const canEditDocument =
    Boolean(document) && !inspectorState.readOnly && inspectorState.fileId === fileId;

  const canEdit = Boolean(moduleId) && canEditDocument;

  const publishContextRows = useCallback(
    (key: FlowContextKey, rows: FlowContextRow[]) => {
      setLocalData((prev) => ({ ...prev, [key]: rows }));
      if (fileId && document) {
        publishFlowDocument(fileId, {
          ...(getPublishedFlowDocument(fileId) ?? document),
          [key]: rows,
        } as FlowDocumentSchema);
      }
    },
    [document, fileId],
  );

  const loadSectionData = useCallback(
    async (key: FlowContextKey) => {
      if (!moduleId) {
        return;
      }

      try {
        let rows: FlowContextRow[] = [];
        switch (key) {
          case 'variables':
            rows = (await listVariables()) as FlowContextRow[];
            break;
          case 'stages':
            rows = (await listStages()) as FlowContextRow[];
            break;
          case 'roles':
            rows = (await listRoles()) as FlowContextRow[];
            break;
          case 'organizes':
            rows = (await listOrganizes()) as FlowContextRow[];
            break;
        }
        publishContextRows(key, rows);
      } catch (error) {
        message.error(`加载${CONTEXT_SECTIONS.find((s) => s.key === key)?.title}失败`);
      }
    },
    [moduleId, listVariables, listStages, listRoles, listOrganizes, publishContextRows],
  );

  const loadAllContextData = useCallback(
    async (force = false) => {
      if (!moduleId) {
        return;
      }
      try {
        const snapshot = await loadFlowContextSnapshot(pluginContext, { force });
        if (!snapshot) {
          return;
        }
        const nextData = {
          variables: pickContextRows(snapshot, 'variables'),
          stages: pickContextRows(snapshot, 'stages'),
          roles: pickContextRows(snapshot, 'roles'),
          organizes: pickContextRows(snapshot, 'organizes'),
        };
        setLocalData(nextData);
        if (fileId && document) {
          publishFlowDocument(fileId, {
            ...(getPublishedFlowDocument(fileId) ?? document),
            ...nextData,
          } as FlowDocumentSchema);
        }
      } catch (error) {
        message.error('加载流程上下文失败');
      }
    },
    [document, fileId, moduleId, pluginContext],
  );

  useEffect(() => {
    if (!document || !moduleId) {
      loadedRef.current = false;
      lastRefreshKeysRef.current = refreshKeys;
      return;
    }
    if (loadedRef.current) {
      return;
    }
    loadedRef.current = true;

    void loadAllContextData();
  }, [document, moduleId, loadAllContextData, refreshKeys]);

  useEffect(() => {
    if (!document || !moduleId) {
      lastRefreshKeysRef.current = refreshKeys;
      return;
    }

    const previous = lastRefreshKeysRef.current;
    if (refreshKeys.variables !== previous.variables) {
      void loadSectionData('variables');
    }
    if (refreshKeys.stages !== previous.stages) {
      void loadSectionData('stages');
    }
    if (refreshKeys.roles !== previous.roles) {
      void loadSectionData('roles');
    }
    if (refreshKeys.organizes !== previous.organizes) {
      void loadSectionData('organizes');
    }

    lastRefreshKeysRef.current = refreshKeys;
  }, [document, moduleId, refreshKeys, loadSectionData]);

  const sectionRows = useMemo(() => {
    return localData;
  }, [localData]);

  const apiOptions = useMemo(() => {
    const options = queryBusinessOptions(pluginContext, 'api', undefined, undefined);
    return buildBusinessOptions(options, '', 'api');
  }, [pluginContext]);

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

  const commitRows = async (key: FlowContextKey, rows: FlowContextRow[]) => {
    if (!moduleId) {
      message.warning(disabledReason || '未找到流程模块');
      return;
    }

    try {
      switch (key) {
        case 'variables':
          await Promise.all(rows.map((row) => updateVariable(row as FlowVariable)));
          break;
        case 'stages':
          await Promise.all(rows.map((row) => updateStage(row as FlowStage)));
          break;
        case 'roles':
          await Promise.all(rows.map((row) => updateRole(row as FlowRole)));
          break;
        case 'organizes':
          await Promise.all(rows.map((row) => updateOrganize(row as FlowOrganize)));
          break;
      }
      invalidateFlowContextSnapshot(moduleId);
      message.success('保存成功');
      publishContextRows(key, rows);
    } catch (error) {
      message.error('保存失败');
    }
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

  const removeRow = async (section: SectionConfig, index: number) => {
    if (!canEdit || !moduleId) {
      return;
    }
    const currentRows = sectionRows[section.key];
    const rowToRemove = currentRows[index];

    try {
      switch (section.key) {
        case 'variables':
          await deleteVariable((rowToRemove as FlowVariable).varName!);
          break;
        case 'stages':
          await deleteStage((rowToRemove as FlowStage).stageCode!);
          break;
        case 'roles':
          await deleteRole((rowToRemove as FlowRole).roleCode!);
          break;
        case 'organizes':
          await deleteOrganize((rowToRemove as FlowOrganize).roleCode!);
          break;
      }
      message.success('删除成功');
      invalidateFlowContextSnapshot(moduleId);
      const nextRows = currentRows.filter((_, rowIndex) => rowIndex !== index);
      publishContextRows(section.key, nextRows);
      setRefreshKeys((prev) => ({ ...prev, [section.key]: prev[section.key] + 1 }));
    } catch (error) {
      message.error('删除失败');
    }
  };

  const submitEditor = async () => {
    if (!editor || !canEdit || !moduleId) {
      return;
    }
    const visibleFields = getVisibleFields(editor.section, editor.draft);
    const error = validateDraft(editor.draft, visibleFields);
    if (error) {
      setEditor({ ...editor, error });
      return;
    }
    const nextRow = normalizeDraft(editor.draft, editor.section.fields);

    try {
      if (typeof editor.index === 'number') {
        switch (editor.section.key) {
          case 'variables':
            await updateVariable(nextRow as FlowVariable);
            break;
          case 'stages':
            await updateStage(nextRow as FlowStage);
            break;
          case 'roles':
            await updateRole(nextRow as FlowRole);
            break;
          case 'organizes':
            await updateOrganize(nextRow as FlowOrganize);
            break;
        }
        message.success('更新成功');
      } else {
        switch (editor.section.key) {
          case 'variables':
            await createVariable(nextRow as FlowVariable);
            break;
          case 'stages':
            await createStage(nextRow as FlowStage);
            break;
          case 'roles':
            await createRole(nextRow as FlowRole);
            break;
          case 'organizes':
            await createOrganize(nextRow as FlowOrganize);
            break;
        }
        message.success('新增成功');
      }
      invalidateFlowContextSnapshot(moduleId);
      setEditor(null);
      setRefreshKeys((prev) => ({ ...prev, [editor.section.key]: prev[editor.section.key] + 1 }));
    } catch (error) {
      message.error(typeof editor.index === 'number' ? '更新失败' : '新增失败');
    }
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
            <div
              className="flow-context__section-header"
              onClick={() => toggleSection(section.key)}
            >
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
                  disabled={loadingMap[section.key]}
                  onClick={(event) => {
                    event.stopPropagation();
                    setRefreshKeys((prev) => ({ ...prev, [section.key]: prev[section.key] + 1 }));
                  }}
                >
                  {loadingMap[section.key] ? (
                    <Loader2 size={13} className="animate-spin" />
                  ) : (
                    <RefreshCw size={13} />
                  )}
                </button>
              </div>
            </div>
            {expanded ? (
              <div className="flow-context__table-wrap">
                <Table<FlowContextRow>
                  className="flow-context__table"
                  rowKey={(row) => getCellText(row[section.rowKey]) || `${section.key}-${rows.indexOf(row)}`}
                  columns={buildTableColumns(section, rows, canEdit, startEdit, removeRow)}
                  dataSource={rows}
                  pagination={false}
                  locale={{
                    emptyText: (
                      <div className="flow-context__empty">
                        <Inbox size={34} />
                        <span>暂无数据</span>
                      </div>
                    )
                  }}
                  size="small"
                />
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
              {getVisibleFields(editor.section, editor.draft).map((field) => {
                const value = editor.draft[field.key];
                const stringValue =
                  typeof value === 'string' || typeof value === 'number' ? String(value) : '';
                return (
                  <label key={field.key} className="flow-context-modal__field">
                    <span>
                      {field.label}
                      {field.required ? (
                        <span className="flow-context-modal__field-required">*</span>
                      ) : null}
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
                        {field.required ? (
                          <option value="">{buildRequiredEmptyLabel(field.label)}</option>
                        ) : null}
                        {(field.options ?? []).map((option) => (
                          <option key={option.value} value={option.value}>
                            {option.label}
                          </option>
                        ))}
                      </select>
                    ) : field.source === 'api' ? (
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
                        {apiOptions.map((option) => (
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
