import { useRefreshWorkflowFormErrors } from '../form-locale';
import { useCurrentLocale } from '@shenbi/i18n';
import { workflowText } from '../i18n';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { SidebarTabRenderContext } from '@shenbi/editor-plugin-api';
import { App, Form, Input, InputNumber, Modal, Popconfirm, Select, Table } from 'antd';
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
} from 'lucide-react';
import { useFlowInspectorState, usePublishedFlowDocument } from '../flow-store';
import { useFlowHostAdapter } from '../hooks/useFlowHostAdapter';
import type { FlowOrganize, FlowRole, FlowStage, FlowVariable } from '../types';
import { buildBusinessOptions, queryBusinessOptions } from '../components/FlowBusinessField';
import { loadFlowContextSnapshot, setFlowContextSnapshot } from './flow-context-data';
import type {
  EditorState,
  FieldConfig,
  FlowContextKey,
  FlowContextRow,
  FlowContextSnapshot,
  SectionConfig,
} from '../types';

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

function buildContextSnapshotFromRows(
  rows: Record<FlowContextKey, FlowContextRow[]>,
): FlowContextSnapshot {
  return {
    variables: rows.variables.map((item) => ({ ...item })) as FlowVariable[],
    stages: rows.stages.map((item) => ({ ...item })) as FlowStage[],
    roles: rows.roles.map((item) => ({ ...item })) as FlowRole[],
    organizes: rows.organizes.map((item) => ({ ...item })) as FlowOrganize[],
  };
}

const VAR_TYPE_OPTIONS = [
  {
    value: 'S',
    get label() {
      return workflowText('flowContextPanel.VAR_TYPE_OPTIONS.label.singleValue');
    },
  },
  {
    value: 'E',
    get label() {
      return workflowText('flowContextPanel.VAR_TYPE_OPTIONS.label.collection');
    },
  },
];

const EXPIRE_OPTIONS = [
  {
    value: 'O',
    get label() {
      return workflowText('flowContextPanel.EXPIRE_OPTIONS.label.noAction');
    },
  },
  {
    value: 'N',
    get label() {
      return workflowText('flowContextPanel.EXPIRE_OPTIONS.label.notifyOnly');
    },
  },
  {
    value: 'C',
    get label() {
      return workflowText('flowContextPanel.EXPIRE_OPTIONS.label.forceSubmission');
    },
  },
  {
    value: 'E',
    get label() {
      return workflowText('flowContextPanel.EXPIRE_OPTIONS.label.terminateWorkflow');
    },
  },
  {
    value: 'A',
    get label() {
      return workflowText('flowContextPanel.EXPIRE_OPTIONS.label.callApi');
    },
  },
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
    key: 'roles',
    get title() {
      return workflowText('flowContextPanel.CONTEXT_SECTIONS.title.workTeamRole');
    },
    rowKey: 'roleCode',
    columns: [
      {
        key: 'roleName',
        get title() {
          return workflowText('flowContextPanel.CONTEXT_SECTIONS.columns.title.name');
        },
      },
      {
        key: 'roleCode',
        get title() {
          return workflowText('flowContextPanel.CONTEXT_SECTIONS.columns.title.code');
        },
      },
      {
        key: 'formulaCode',
        get title() {
          return workflowText('flowContextPanel.CONTEXT_SECTIONS.columns.title.expression');
        },
      },
      {
        key: 'roleOrder',
        get title() {
          return workflowText('flowContextPanel.CONTEXT_SECTIONS.columns.title.order');
        },
        className: 'flow-context__cell--number',
      },
    ],
    fields: [
      {
        key: 'roleCode',
        get label() {
          return workflowText('flowContextPanel.CONTEXT_SECTIONS.fields.label.code');
        },
        required: true,
        get placeholder() {
          return workflowText('flowContextPanel.CONTEXT_SECTIONS.fields.placeholder.roleCode');
        },
      },
      {
        key: 'roleName',
        get label() {
          return workflowText('flowContextPanel.CONTEXT_SECTIONS.fields.label.name');
        },
        required: true,
        get placeholder() {
          return workflowText('flowContextPanel.CONTEXT_SECTIONS.fields.placeholder.roleName');
        },
      },
      {
        key: 'formulaCode',
        get label() {
          return workflowText('flowContextPanel.CONTEXT_SECTIONS.fields.label.scope');
        },
        get placeholder() {
          return workflowText('flowContextPanel.CONTEXT_SECTIONS.fields.placeholder.expression');
        },
      },
      {
        key: 'roleOrder',
        get label() {
          return workflowText('flowContextPanel.CONTEXT_SECTIONS.fields.label.order');
        },
        type: 'number',
      },
    ],
    createDefault: (nextIndex) => ({
      roleCode: '',
      roleName: '',
      formulaCode: '',
      roleOrder: nextIndex,
    }),
  },
  {
    key: 'stages',
    get title() {
      return workflowText('flowContextPanel.CONTEXT_SECTIONS.title.workflowStages');
    },
    rowKey: 'stageCode',
    columns: [
      {
        key: 'stageName',
        get title() {
          return workflowText('flowContextPanel.CONTEXT_SECTIONS.columns.title.name');
        },
      },
      {
        key: 'timeLimit',
        get title() {
          return workflowText('flowContextPanel.CONTEXT_SECTIONS.columns.title.timeLimit');
        },
      },
      {
        key: 'expireOpt',
        get title() {
          return workflowText('flowContextPanel.CONTEXT_SECTIONS.columns.title.overdueAction');
        },
        render: (value) => {
          const map: Record<string, string> = {
            get O() {
              return workflowText('flowContextPanel.map.O.noAction');
            },
            get N() {
              return workflowText('flowContextPanel.map.N.notifyOnly');
            },
            get C() {
              return workflowText('flowContextPanel.map.C.forceSubmission');
            },
            get E() {
              return workflowText('flowContextPanel.map.E.terminateWorkflow');
            },
            get A() {
              return workflowText('flowContextPanel.map.A.callApi');
            },
          };
          return map[String(value ?? '')] ?? '';
        },
      },
    ],
    fields: [
      {
        key: 'stageCode',
        get label() {
          return workflowText('flowContextPanel.CONTEXT_SECTIONS.fields.label.code');
        },
        required: true,
        get placeholder() {
          return workflowText('flowContextPanel.CONTEXT_SECTIONS.fields.placeholder.stageCode');
        },
      },
      {
        key: 'stageName',
        get label() {
          return workflowText('flowContextPanel.CONTEXT_SECTIONS.fields.label.name');
        },
        required: true,
        get placeholder() {
          return workflowText('flowContextPanel.CONTEXT_SECTIONS.fields.placeholder.stageName');
        },
      },
      {
        key: 'stageOrder',
        get label() {
          return workflowText('flowContextPanel.CONTEXT_SECTIONS.fields.label.order2');
        },
        type: 'number',
      },
      {
        key: 'timeLimit',
        get label() {
          return workflowText('flowContextPanel.CONTEXT_SECTIONS.fields.label.timeLimit');
        },
        get placeholder() {
          return workflowText('flowContextPanel.CONTEXT_SECTIONS.fields.placeholder.eG3d4h30m');
        },
      },
      {
        key: 'expireOpt',
        get label() {
          return workflowText('flowContextPanel.CONTEXT_SECTIONS.fields.label.overdueAction');
        },
        type: 'select',
        options: EXPIRE_OPTIONS,
      },
      {
        key: 'warningParam',
        get label() {
          return workflowText('flowContextPanel.CONTEXT_SECTIONS.fields.label.advanceWarningTime');
        },
        get placeholder() {
          return workflowText('flowContextPanel.CONTEXT_SECTIONS.fields.placeholder.eG3d4h30m');
        },
        required: true,
      },
      {
        key: 'expireCallApi',
        get label() {
          return workflowText('flowContextPanel.CONTEXT_SECTIONS.fields.label.api');
        },
        source: 'api',
        required: true,
      },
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
    key: 'variables',
    get title() {
      return workflowText('flowContextPanel.CONTEXT_SECTIONS.title.workflowVariables');
    },
    rowKey: 'varName',
    columns: [
      {
        key: 'varName',
        get title() {
          return workflowText('flowContextPanel.CONTEXT_SECTIONS.columns.title.name');
        },
      },
      {
        key: 'varType',
        get title() {
          return workflowText('flowContextPanel.CONTEXT_SECTIONS.columns.title.type');
        },
        render: (value) => OPTION_LABELS[String(value ?? '')] ?? '',
      },
      {
        key: 'varDesc',
        get title() {
          return workflowText('flowContextPanel.CONTEXT_SECTIONS.columns.title.description');
        },
      },
    ],
    fields: [
      {
        key: 'varName',
        get label() {
          return workflowText('flowContextPanel.CONTEXT_SECTIONS.fields.label.name');
        },
        required: true,
        get placeholder() {
          return workflowText('flowContextPanel.CONTEXT_SECTIONS.fields.placeholder.variableCode');
        },
      },
      {
        key: 'varType',
        get label() {
          return workflowText('flowContextPanel.CONTEXT_SECTIONS.fields.label.type');
        },
        type: 'select',
        required: true,
        options: VAR_TYPE_OPTIONS,
      },
      {
        key: 'varDesc',
        get label() {
          return workflowText('flowContextPanel.CONTEXT_SECTIONS.fields.label.description');
        },
        required: true,
        get placeholder() {
          return workflowText(
            'flowContextPanel.CONTEXT_SECTIONS.fields.placeholder.variableDescription',
          );
        },
      },
      {
        key: 'defaultValue',
        get label() {
          return workflowText('flowContextPanel.CONTEXT_SECTIONS.fields.label.defaultValue');
        },
        get placeholder() {
          return workflowText('flowContextPanel.CONTEXT_SECTIONS.fields.placeholder.defaultValue');
        },
      },
    ],
    createDefault: () => ({
      varName: '',
      varType: 'S',
      varDesc: '',
      defaultValue: '',
    }),
  },
  {
    key: 'organizes',
    get title() {
      return workflowText('flowContextPanel.CONTEXT_SECTIONS.title.organizationRoles');
    },
    rowKey: 'roleCode',
    columns: [
      {
        key: 'roleName',
        get title() {
          return workflowText('flowContextPanel.CONTEXT_SECTIONS.columns.title.name');
        },
      },
      {
        key: 'roleCode',
        get title() {
          return workflowText('flowContextPanel.CONTEXT_SECTIONS.columns.title.code');
        },
      },
      {
        key: 'roleOrder',
        get title() {
          return workflowText('flowContextPanel.CONTEXT_SECTIONS.columns.title.order');
        },
        className: 'flow-context__cell--number',
      },
    ],
    fields: [
      {
        key: 'roleCode',
        get label() {
          return workflowText('flowContextPanel.CONTEXT_SECTIONS.fields.label.code');
        },
        required: true,
        get placeholder() {
          return workflowText(
            'flowContextPanel.CONTEXT_SECTIONS.fields.placeholder.organizationRoleCode',
          );
        },
      },
      {
        key: 'roleName',
        get label() {
          return workflowText('flowContextPanel.CONTEXT_SECTIONS.fields.label.name');
        },
        required: true,
        get placeholder() {
          return workflowText(
            'flowContextPanel.CONTEXT_SECTIONS.fields.placeholder.organizationRoleName',
          );
        },
      },
      {
        key: 'roleOrder',
        get label() {
          return workflowText('flowContextPanel.CONTEXT_SECTIONS.fields.label.order');
        },
        type: 'number',
      },
    ],
    createDefault: (nextIndex) => ({
      roleCode: '',
      roleName: '',
      roleOrder: nextIndex,
    }),
  },
];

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

function buildFormValues(row: FlowContextRow): Record<string, string | number | undefined> {
  return Object.entries(row).reduce<Record<string, string | number | undefined>>(
    (record, [key, value]) => {
      if (typeof value === 'string' || typeof value === 'number') {
        record[key] = value;
      }
      return record;
    },
    {},
  );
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
    get title() {
      return workflowText('flowContextPanel.operationColumn.title.actions');
    },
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
              title={workflowText('flowContextPanel.operationColumn.render.title.edit')}
              disabled={!canEdit}
              onClick={() => startEdit(section, row, rowIndex)}
            >
              <Edit3 size={13} />
            </button>
            <Popconfirm
              title={workflowText('flowContextPanel.confirmDeleteContext', {
                section: section.title,
                name:
                  getCellText(row[section.rowKey]) ||
                  getCellText(row[section.columns[0]?.key ?? '']) ||
                  section.title,
              })}
              okText={workflowText('delete')}
              cancelText={workflowText('cancel')}
              okButtonProps={{ danger: true, size: 'small' }}
              cancelButtonProps={{ size: 'small' }}
              placement="left"
              disabled={!canEdit}
              onConfirm={() => removeRow(section, rowIndex)}
            >
              <button
                type="button"
                className="flow-context__icon-button flow-context__icon-button--danger"
                title={workflowText('delete')}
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
  const locale = useCurrentLocale();
  const { message } = App.useApp();
  const [form] = Form.useForm<Record<string, string | number | undefined>>();
  useRefreshWorkflowFormErrors(form);
  const fileId = context.file?.id;
  const document = usePublishedFlowDocument(fileId);
  const inspectorState = useFlowInspectorState();
  const pluginContext = context.environment.pluginContext;
  const {
    moduleId,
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
  const localDataRef = useRef(localData);
  const loadedRef = useRef(false);
  const lastRefreshKeysRef = useRef(refreshKeys);

  const canEditDocument = Boolean(document) && inspectorState.fileId === fileId;

  const canEdit = Boolean(moduleId) && canEditDocument;

  useEffect(() => {
    localDataRef.current = localData;
  }, [localData]);

  useEffect(() => {
    if (editor) {
      form.setFieldsValue(buildFormValues(editor.draft));
    }
  }, [editor, form]);

  const commitContextRows = useCallback(
    (key: FlowContextKey, rows: FlowContextRow[]) => {
      const nextData = { ...localDataRef.current, [key]: rows };
      localDataRef.current = nextData;
      setLocalData(nextData);
      setFlowContextSnapshot(moduleId, buildContextSnapshotFromRows(nextData));
    },
    [moduleId],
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
        commitContextRows(key, rows);
      } catch (error) {
        message.error(
          workflowText('flowContextPanel.loadContextFailed', {
            section: CONTEXT_SECTIONS.find((s) => s.key === key)?.title,
          }),
        );
      }
    },
    [moduleId, listVariables, listStages, listRoles, listOrganizes, commitContextRows],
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
        localDataRef.current = nextData;
        setLocalData(nextData);
      } catch (error) {
        message.error(
          workflowText('flowContextPanel.loadAllContextData.failedToLoadWorkflowContext'),
        );
      }
    },
    [moduleId, pluginContext],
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
  }, [pluginContext, locale]);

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
      message.success(workflowText('flowContextPanel.removeRow.deletedSuccessfully'));
      const nextRows = currentRows.filter((_, rowIndex) => rowIndex !== index);
      commitContextRows(section.key, nextRows);
    } catch (error) {
      message.error(workflowText('flowContextPanel.removeRow.deletionFailed'));
    }
  };

  const submitEditor = async () => {
    if (!editor || !canEdit || !moduleId) {
      return;
    }
    let values: Record<string, string | number | undefined>;
    try {
      values = await form.validateFields();
    } catch (error) {
      return;
    }
    const nextRow = normalizeDraft(
      { ...editor.draft, ...values } as FlowContextRow,
      editor.section.fields,
    );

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
        message.success(workflowText('flowContextPanel.submitEditor.updatedSuccessfully'));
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
        message.success(workflowText('flowContextPanel.submitEditor.createdSuccessfully'));
      }
      const currentRows = localDataRef.current[editor.section.key];
      const nextRows =
        typeof editor.index === 'number'
          ? currentRows.map((row, rowIndex) => (rowIndex === editor.index ? nextRow : row))
          : [...currentRows, nextRow];
      commitContextRows(editor.section.key, nextRows);
      setEditor(null);
    } catch (error) {
      message.error(
        typeof editor.index === 'number'
          ? workflowText('flowContextPanel.submitEditor.updateFailed')
          : workflowText('flowContextPanel.submitEditor.creationFailed'),
      );
    }
  };

  if (!document) {
    return (
      <div className="flow-context">
        <div className="flow-outline__empty">
          {workflowText('flowContextPanel.FlowContextPanel.openAWorkflowFileToViewItsContext')}
        </div>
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
                  title={workflowText('flowContextPanel.FlowContextPanel.title.new')}
                  aria-label={workflowText('flowContextPanel.addContext', {
                    section: section.title,
                  })}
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
                  title={workflowText('refresh')}
                  aria-label={workflowText('flowContextPanel.refreshContext', {
                    section: section.title,
                  })}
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
                  rowKey={(row) =>
                    getCellText(row[section.rowKey]) || `${section.key}-${rows.indexOf(row)}`
                  }
                  columns={buildTableColumns(section, rows, canEdit, startEdit, removeRow)}
                  dataSource={rows}
                  pagination={false}
                  locale={{
                    emptyText: (
                      <div className="flow-context__empty">
                        <Inbox size={34} />
                        <span>
                          {workflowText(
                            'flowContextPanel.FlowContextPanel.locale.emptyText.noData',
                          )}
                        </span>
                      </div>
                    ),
                  }}
                  size="small"
                />
              </div>
            ) : null}
          </section>
        );
      })}
      {editor ? (
        <Modal
          mask={{ blur: true, closable: false }}
          title={workflowText('flowContextPanel.editContextTitle', {
            action: workflowText(
              typeof editor.index === 'number' ? 'context.editAction' : 'context.newAction',
            ),
            section: editor.section.title,
          })}
          open
          centered
          onOk={() => void submitEditor()}
          onCancel={() => setEditor(null)}
          okButtonProps={{ disabled: !canEdit }}
          destroyOnHidden
          forceRender
        >
          <Form
            form={form}
            labelCol={{ span: 4 }}
            onValuesChange={(_, values: Record<string, string | number | undefined>) => {
              if (!editor) return;
              setEditor({ ...editor, draft: { ...editor.draft, ...values } });
            }}
          >
            {getVisibleFields(editor.section, editor.draft).map((field) => (
              <Form.Item
                key={field.key}
                name={field.key}
                label={field.label}
                rules={
                  field.required
                    ? [
                        {
                          required: true,
                          message:
                            field.type === 'select' || field.source === 'api'
                              ? workflowText('flowContextPanel.selectContextField', {
                                  label: field.label,
                                })
                              : workflowText('flowContextPanel.enterContextField', {
                                  label: field.label,
                                }),
                        },
                      ]
                    : []
                }
              >
                {field.type === 'select' ? (
                  <Select
                    allowClear={!field.required}
                    disabled={!canEdit}
                    options={field.options ?? []}
                    placeholder={workflowText('flowContextPanel.selectContextField', {
                      label: field.label,
                    })}
                  />
                ) : field.source === 'api' ? (
                  <Select
                    allowClear={!field.required}
                    disabled={!canEdit}
                    options={apiOptions}
                    placeholder={workflowText('flowContextPanel.selectContextField', {
                      label: field.label,
                    })}
                    showSearch
                    optionFilterProp="label"
                    popupMatchSelectWidth={false}
                  />
                ) : field.type === 'number' ? (
                  <InputNumber
                    disabled={!canEdit}
                    placeholder={field.placeholder}
                    style={{ width: '100%' }}
                  />
                ) : (
                  <Input disabled={!canEdit} placeholder={field.placeholder} />
                )}
              </Form.Item>
            ))}
          </Form>
        </Modal>
      ) : null}
    </div>
  );
}
