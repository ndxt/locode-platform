import { useCurrentLocale } from '@shenbi/i18n';
import { workflowText } from '../i18n';
import React from 'react';
import { App, AutoComplete, Button, Checkbox, Input, Modal, Select, Space, Tooltip } from 'antd';
import { CodeXml, FilePlus2, Plus, Trash2 } from 'lucide-react';
import { getPluginStorageAccess, type PluginContext } from '@shenbi/editor-plugin-api';
import { SelectField } from './FlowFields';
import { pageParameterFields } from '@shenbi/schema';
import { FlowBusinessField, queryBusinessOptions } from './FlowBusinessField';
import { FlowBusinessOptionsContext } from './flow-business-options-context';
import { ApproveRuleField } from './ApproveRuleField';
import { parseApproveRuleValue } from '../approve-rule-value';
import { createTaskPageTemplate } from '../flow-task-page-template';

/** from=task 可引用的任务上下文字段（标准保留名） */
const TASK_CONTEXT_OPTIONS = [
  {
    value: 'taskId',
    get label() {
      return workflowText('pageBinding.taskId');
    },
  },
  {
    value: 'nodeInstId',
    get label() {
      return workflowText('flowPageBindingField.TASK_CONTEXT_OPTIONS.label.nodeinstidNodeInstance');
    },
  },
  {
    value: 'flowInstId',
    get label() {
      return workflowText(
        'flowPageBindingField.TASK_CONTEXT_OPTIONS.label.flowinstidWorkflowInstance',
      );
    },
  },
  {
    value: 'userCode',
    get label() {
      return workflowText('flowPageBindingField.TASK_CONTEXT_OPTIONS.label.usercodeOperator');
    },
  },
  {
    value: 'grantor',
    get label() {
      return workflowText(
        'flowPageBindingField.TASK_CONTEXT_OPTIONS.label.grantorDelegatingOperator',
      );
    },
  },
];

/** from=flow 可引用的流程实例字段 */
const FLOW_FIELD_OPTIONS = [
  {
    value: 'flowOptId',
    get label() {
      return workflowText(
        'flowPageBindingField.FLOW_FIELD_OPTIONS.label.flowoptidBusinessPrimaryKey',
      );
    },
  },
  {
    value: 'flowOptName',
    get label() {
      return workflowText('flowPageBindingField.FLOW_FIELD_OPTIONS.label.flowoptnameBusinessName');
    },
  },
  {
    value: 'flowOptTag',
    get label() {
      return workflowText('flowPageBindingField.FLOW_FIELD_OPTIONS.label.flowopttagBusinessTag');
    },
  },
  {
    value: 'flowCode',
    get label() {
      return workflowText('flowPageBindingField.FLOW_FIELD_OPTIONS.label.flowcodeWorkflowCode');
    },
  },
  {
    value: 'instState',
    get label() {
      return workflowText('flowPageBindingField.FLOW_FIELD_OPTIONS.label.inststateInstanceState');
    },
  },
  {
    value: 'unitCode',
    get label() {
      return workflowText('flowPageBindingField.FLOW_FIELD_OPTIONS.label.unitcodeOrganization');
    },
  },
];

const PARAM_SOURCE_OPTIONS = [
  {
    value: 'const',
    get label() {
      return workflowText('flowPageBindingField.PARAM_SOURCE_OPTIONS.label.constant');
    },
  },
  {
    value: 'task',
    get label() {
      return workflowText('flowPageBindingField.PARAM_SOURCE_OPTIONS.label.taskContext');
    },
  },
  {
    value: 'flow',
    get label() {
      return workflowText('flowPageBindingField.PARAM_SOURCE_OPTIONS.label.workflowInstanceField');
    },
  },
];

const isRecord = (value: unknown): value is Record<string, unknown> =>
  value !== null && typeof value === 'object' && !Array.isArray(value);

/** Project only understood fields; authored values remain the source for every patch. */
function readBinding(value: unknown): Record<string, unknown> | undefined {
  if (value == null || value === '') return {};
  if (isRecord(value)) return value;
  if (typeof value === 'string') {
    try {
      const parsed: unknown = JSON.parse(value);
      if (isRecord(parsed)) return parsed;
    } catch {
      // Raw input is retained for the advanced editor, without automatic conversion.
    }
  }
  return undefined;
}

function bindingText(value: unknown): string {
  return typeof value === 'string' && value ? value : JSON.stringify(value ?? {}, null, 2);
}

type PageDeclaration = {
  role: 'business' | 'view';
  state: 'ready' | 'error';
  fields: Record<string, unknown>;
  error?: string;
};

const AUTOMATIC_PARAMS = new Set([
  'nodeInstId',
  'flowInstId',
  'flowOptId',
  'userCode',
  'grantor',
  'taskId',
  'mode',
]);

async function readPageDeclaration(
  context: PluginContext | undefined,
  pageId: string,
  role: PageDeclaration['role'],
): Promise<PageDeclaration> {
  try {
    const filesystem = context ? getPluginStorageAccess(context).filesystem : undefined;
    if (!filesystem) throw new Error(workflowText('pageBinding.filesystemUnavailable'));
    const content = await filesystem.readFile(pageId);
    const page: unknown = typeof content === 'string' ? JSON.parse(content) : content;
    if (!isRecord(page)) throw new Error(workflowText('pageBinding.pageNotObject'));
    return { role, state: 'ready', fields: pageParameterFields(page.paramsSchema) };
  } catch (error) {
    return { role, state: 'error', fields: {}, error: error instanceof Error ? error.message : '' };
  }
}

/** The page binding form patches optParam without normalizing unrelated authored fields. */
export function FlowPageBindingField({
  value,
  optCode,
  businessError,
  disabled,
  onChange,
  onOptCodeChange,
}: {
  value: unknown;
  optCode?: string | undefined;
  businessError?: string | undefined;
  disabled?: boolean | undefined;
  onChange: (value: unknown) => void;
  onOptCodeChange?: (pageId: string) => void;
}) {
  useCurrentLocale();
  const { pluginContext } = React.useContext(FlowBusinessOptionsContext);
  const { message } = App.useApp();
  const binding = readBinding(value);
  const viewPageId = typeof binding?.viewPageId === 'string' ? binding.viewPageId : '';
  const [declarations, setDeclarations] = React.useState<PageDeclaration[]>([]);
  const [loadingDeclarations, setLoadingDeclarations] = React.useState(false);
  const [declarationRevision, refreshDeclarations] = React.useReducer(
    (revision) => revision + 1,
    0,
  );
  const [creating, setCreating] = React.useState(false);
  const [createDialogOpen, setCreateDialogOpen] = React.useState(false);
  const [taskPageName, setTaskPageName] = React.useState('');
  const [submitGatewayId, setSubmitGatewayId] = React.useState('');
  const [withFlowView, setWithFlowView] = React.useState(true);
  const [advancedOpen, setAdvancedOpen] = React.useState(false);
  const [advancedDraft, setAdvancedDraft] = React.useState('');
  const [advancedError, setAdvancedError] = React.useState('');
  const advancedBase = React.useRef<string | undefined>(undefined);
  const fingerprint = JSON.stringify(value);

  React.useEffect(() => {
    let cancelled = false;
    const selected = [
      { pageId: optCode, role: 'business' as const },
      { pageId: viewPageId, role: 'view' as const },
    ].filter((item): item is { pageId: string; role: PageDeclaration['role'] } =>
      Boolean(item.pageId && item.pageId !== 'NO'),
    );
    setDeclarations([]);
    setLoadingDeclarations(selected.length > 0);
    void Promise.all(
      selected.map(({ pageId, role }) => readPageDeclaration(pluginContext, pageId, role)),
    ).then((result) => {
      if (!cancelled) {
        setDeclarations(result);
        setLoadingDeclarations(false);
      }
    });
    return () => {
      cancelled = true;
    };
  }, [optCode, viewPageId, pluginContext, declarationRevision]);

  const update = (patch: Record<string, unknown>) => {
    if (!binding) return;
    const next = { ...binding, ...patch };
    for (const key of Object.keys(patch)) {
      if (patch[key] === undefined) delete next[key];
    }
    onChange(typeof value === 'string' || value == null ? JSON.stringify(next) : next);
  };
  const params = Array.isArray(binding?.params) ? binding.params : [];
  const editableParams =
    binding !== undefined && (binding.params === undefined || Array.isArray(binding.params));
  const updateRow = (index: number, patch: Record<string, unknown>) => {
    update({
      params: params.map((row, i) => (i === index && isRecord(row) ? { ...row, ...patch } : row)),
    });
  };
  const addParameter = (name = '') =>
    update({ params: [...params, { name, from: 'const', expr: '' }] });
  const declaredNames = [
    ...new Set(declarations.flatMap((declaration) => Object.keys(declaration.fields))),
  ];
  const configurableNames = declaredNames.filter((name) => !AUTOMATIC_PARAMS.has(name));
  const renderDeclaration = (name: string) =>
    declarations
      .filter((declaration) => Object.hasOwn(declaration.fields, name))
      .map((declaration) => {
        const field = declaration.fields[name];
        const schema = isRecord(field) ? field : {};
        return (
          <div
            key={declaration.role}
            style={{ fontSize: 12, color: 'var(--flow-field-hint, #667085)' }}
          >
            {workflowText(
              declaration.role === 'business'
                ? 'pageBinding.businessDeclaration'
                : 'pageBinding.viewDeclaration',
            )}
            {' · '}
            {typeof schema.kind === 'string'
              ? schema.kind
              : workflowText('pageBinding.unknownType')}
            {schema.required === true ? ` · ${workflowText('pageBinding.required')}` : ''}
            {typeof schema.description === 'string' ? ` · ${schema.description}` : ''}
            {Array.isArray(schema.enum) ? ` · ${JSON.stringify(schema.enum)}` : ''}
          </div>
        );
      });

  const openCreateTaskPage = async () => {
    const filesystem = pluginContext ? getPluginStorageAccess(pluginContext).filesystem : undefined;
    if (!filesystem) {
      message.error(
        workflowText(
          'flowPageBindingField.handleCreateTaskPage.onOk.filesystemIsUnavailableCannotCreateThePage',
        ),
      );
      return;
    }
    try {
      const roots = (await filesystem.listTree?.()) ?? [];
      const names = new Set(roots.map((node) => node.name.toLocaleLowerCase()));
      const baseName = workflowText('taskPageTemplate.name');
      let name = baseName;
      for (let suffix = 2; names.has(name.toLocaleLowerCase()); suffix += 1)
        name = `${baseName} ${suffix}`;
      setTaskPageName(name);
      setSubmitGatewayId('');
      setWithFlowView(true);
      setCreateDialogOpen(true);
    } catch (error) {
      message.error(
        error instanceof Error
          ? error.message
          : workflowText('flowPageBindingField.handleCreateTaskPage.onOk.pageCreationFailed'),
      );
    }
  };

  const handleCreateTaskPage = async () => {
    const filesystem = pluginContext ? getPluginStorageAccess(pluginContext).filesystem : undefined;
    const name = taskPageName.trim();
    if (!filesystem || !name || !submitGatewayId || creating) return;
    setCreating(true);
    try {
      const roots = (await filesystem.listTree?.()) ?? [];
      if (roots.some((node) => node.name.toLocaleLowerCase() === name.toLocaleLowerCase())) {
        message.error(workflowText('taskPageTemplate.nameExists'));
        return;
      }
      if (
        !queryBusinessOptions(pluginContext, 'api', undefined, undefined).some(
          (option) => option.value === submitGatewayId,
        )
      ) {
        message.error(workflowText('taskPageTemplate.submitApiRequired'));
        return;
      }
      const approvalMode = parseApproveRuleValue(binding?.approve)?.mode;
      const fileId = await filesystem.createFile(name, 'page', {
        ...createTaskPageTemplate({
          submitGatewayId,
          withFlowView,
          ...(approvalMode ? { approvalMode } : {}),
        }),
        name,
      });
      if (!fileId)
        throw new Error(
          workflowText('flowPageBindingField.handleCreateTaskPage.onOk.pageCreationFailed'),
        );
      onOptCodeChange?.(fileId);
      refreshDeclarations();
      setCreateDialogOpen(false);
      message.success(
        workflowText(
          'flowPageBindingField.handleCreateTaskPage.onOk.taskPageGeneratedCompleteTheFormAndSubmission',
        ),
      );
    } catch (error) {
      message.error(
        error instanceof Error
          ? error.message
          : workflowText('flowPageBindingField.handleCreateTaskPage.onOk.pageCreationFailed'),
      );
    } finally {
      setCreating(false);
    }
  };

  const openAdvanced = () => {
    setAdvancedDraft(bindingText(value));
    setAdvancedError('');
    advancedBase.current = fingerprint;
    setAdvancedOpen(true);
  };
  const applyAdvanced = () => {
    try {
      const parsed: unknown = JSON.parse(advancedDraft);
      if (!isRecord(parsed)) {
        setAdvancedError(workflowText('pageBinding.jsonObjectRequired'));
        return;
      }
      if (fingerprint !== advancedBase.current) {
        setAdvancedError(workflowText('pageBinding.changedDuringJsonEdit'));
        return;
      }
      onChange(typeof value === 'string' || value == null ? advancedDraft : parsed);
      setAdvancedOpen(false);
    } catch {
      setAdvancedError(workflowText('pageBinding.invalidJson'));
    }
  };

  return (
    <div style={{ display: 'grid', gap: 8 }}>
      <div className="flow-config__field" data-field="approve-rule">
        <ApproveRuleField
          value={binding?.approve}
          disabled={disabled || !binding}
          onChange={(approve) => update({ approve: approve === null ? undefined : approve })}
        />
      </div>
      <FlowBusinessField
        source="page"
        value={optCode}
        error={businessError}
        disabled={Boolean(disabled)}
        onChange={(pageId) => onOptCodeChange?.(pageId)}
        labelAction={
          <Tooltip
            title={workflowText(
              'flowPageBindingField.FlowPageBindingField.generateWorkflowTaskPageScaffold',
            )}
          >
            <Button
              type="text"
              size="small"
              aria-label={workflowText(
                'flowPageBindingField.FlowPageBindingField.generateWorkflowTaskPageScaffold',
              )}
              icon={<FilePlus2 size={14} />}
              loading={creating}
              disabled={Boolean(disabled)}
              onClick={() => void openCreateTaskPage()}
            />
          </Tooltip>
        }
      />
      {binding ? (
        <>
          <div data-field="mode">
            <SelectField
              label={workflowText('flowPageBindingField.FlowPageBindingField.openMode')}
              value={binding.mode ?? 'form'}
              disabled={Boolean(disabled)}
              options={[
                {
                  value: 'form',
                  label: workflowText(
                    'flowPageBindingField.FlowPageBindingField.options.label.formProcessTaskCanSubmit',
                  ),
                },
                {
                  value: 'view',
                  label: workflowText(
                    'flowPageBindingField.FlowPageBindingField.options.label.viewReadOnly',
                  ),
                },
                ...(typeof binding.mode === 'string' &&
                binding.mode !== 'form' &&
                binding.mode !== 'view'
                  ? [{ value: binding.mode, label: binding.mode }]
                  : []),
              ]}
              onChange={(mode) => update({ mode })}
            />
          </div>
          <FlowBusinessField
            label={workflowText(
              'flowPageBindingField.FlowPageBindingField.label.viewPagePassedToTheTaskListFor',
            )}
            source="page"
            value={viewPageId}
            disabled={Boolean(disabled)}
            onChange={(viewPageId) => update({ viewPageId })}
          />
        </>
      ) : null}
      <div className="flow-config__field" data-field="page-params">
        <div className="flow-config__field-header">
          <span className="flow-config__field-label">
            {workflowText('flowPageBindingField.FlowPageBindingField.pageParameterMapping')}
          </span>
          <Space size={0}>
            <Tooltip title={workflowText('flowPageBindingField.FlowPageBindingField.addParameter')}>
              <Button
                type="text"
                size="small"
                aria-label={workflowText('flowPageBindingField.FlowPageBindingField.addParameter')}
                icon={<Plus size={14} />}
                disabled={Boolean(disabled || !editableParams)}
                onClick={() => addParameter()}
              />
            </Tooltip>
            <Tooltip title={workflowText('pageBinding.advancedJson')}>
              <Button
                type="text"
                size="small"
                aria-label={workflowText('pageBinding.advancedJson')}
                icon={<CodeXml size={14} />}
                onClick={openAdvanced}
              />
            </Tooltip>
          </Space>
        </div>
        {binding ? (
          <>
            <div style={{ fontSize: 12, color: 'var(--flow-field-hint, #667085)' }}>
              {workflowText('pageBinding.automaticContext')}
            </div>
            {loadingDeclarations ? (
              <div>{workflowText('pageBinding.loadingDeclarations')}</div>
            ) : null}
            {declarations.some((declaration) => declaration.state === 'error') ? (
              <div role="status">
                {workflowText('pageBinding.declarationLoadFailed')}
                {declarations
                  .filter((declaration) => declaration.state === 'error' && declaration.error)
                  .map((declaration) => (
                    <div key={declaration.role}>
                      {workflowText(
                        declaration.role === 'business'
                          ? 'pageBinding.businessDeclaration'
                          : 'pageBinding.viewDeclaration',
                      )}
                      : {declaration.error}
                    </div>
                  ))}
              </div>
            ) : null}
            {!loadingDeclarations &&
            configurableNames.length === 0 &&
            !declarations.some((declaration) => declaration.state === 'error') ? (
              <div>{workflowText('pageBinding.noDeclarations')}</div>
            ) : null}
            {configurableNames
              .filter((name) => !params.some((row) => isRecord(row) && row.name === name))
              .map((name) => (
                <div key={name} data-declared-parameter={name} style={{ marginTop: 8 }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', gap: 4 }}>
                    <span>{name}</span>
                    <Button
                      size="small"
                      disabled={disabled || !editableParams}
                      onClick={() => addParameter(name)}
                    >
                      {workflowText('pageBinding.configureParameter', { name })}
                    </Button>
                  </div>
                  {renderDeclaration(name)}
                </div>
              ))}
            {!editableParams ? <div>{workflowText('pageBinding.advancedValue')}</div> : null}
            {params.map((row, index) => {
              const rowObject = isRecord(row) ? row : undefined;
              const name = typeof rowObject?.name === 'string' ? rowObject.name : '';
              const from =
                typeof rowObject?.from === 'string'
                  ? rowObject.from
                  : rowObject?.from === undefined
                    ? 'const'
                    : '';
              const sourceKnown = from === 'const' || from === 'task' || from === 'flow';
              const editableName =
                rowObject && (rowObject.name === undefined || typeof rowObject.name === 'string');
              const editableExpression =
                sourceKnown &&
                (rowObject?.expr === undefined || typeof rowObject.expr === 'string');
              const expr = typeof rowObject?.expr === 'string' ? rowObject.expr : '';
              return (
                <div key={index} data-parameter-row={index} style={{ marginTop: 8 }}>
                  {rowObject ? (
                    <Space.Compact style={{ width: '100%', display: 'flex' }}>
                      <AutoComplete
                        size="small"
                        style={{ flex: '0 0 32%' }}
                        aria-label={workflowText('pageBinding.parameterName', { index: index + 1 })}
                        placeholder={workflowText(
                          'flowPageBindingField.FlowPageBindingField.placeholder.parameterName',
                        )}
                        disabled={Boolean(disabled || !editableName)}
                        value={name}
                        options={configurableNames.map((value) => ({ value }))}
                        filterOption={(input, option) =>
                          String(option?.value ?? '')
                            .toLowerCase()
                            .includes(input.toLowerCase())
                        }
                        onChange={(name) => updateRow(index, { name })}
                      />
                      <Select
                        size="small"
                        style={{ flex: '0 0 24%' }}
                        aria-label={workflowText('pageBinding.parameterSource', {
                          index: index + 1,
                        })}
                        disabled={Boolean(
                          disabled ||
                          (rowObject.from !== undefined && typeof rowObject.from !== 'string'),
                        )}
                        value={from}
                        options={[
                          ...PARAM_SOURCE_OPTIONS,
                          ...(!sourceKnown
                            ? [
                                {
                                  value: from,
                                  label: from || workflowText('pageBinding.unknownSource'),
                                },
                              ]
                            : []),
                        ]}
                        onChange={(from) => updateRow(index, { from })}
                      />
                      {editableExpression ? (
                        from === 'const' ? (
                          <Input
                            size="small"
                            style={{ flex: 1, minWidth: 0 }}
                            aria-label={workflowText('pageBinding.parameterValue', {
                              index: index + 1,
                            })}
                            disabled={Boolean(disabled)}
                            value={expr}
                            placeholder={workflowText(
                              'flowPageBindingField.FlowPageBindingField.placeholder.constantValue',
                            )}
                            onChange={(event) => updateRow(index, { expr: event.target.value })}
                          />
                        ) : (
                          <Select
                            size="small"
                            style={{ flex: 1, minWidth: 0 }}
                            aria-label={workflowText('pageBinding.parameterValue', {
                              index: index + 1,
                            })}
                            disabled={Boolean(disabled)}
                            value={expr || undefined}
                            options={[
                              ...(from === 'task' ? TASK_CONTEXT_OPTIONS : FLOW_FIELD_OPTIONS),
                              ...(expr &&
                              !(from === 'task' ? TASK_CONTEXT_OPTIONS : FLOW_FIELD_OPTIONS).some(
                                (option) => option.value === expr,
                              )
                                ? [{ value: expr, label: expr }]
                                : []),
                            ]}
                            allowClear
                            onChange={(expr) => updateRow(index, { expr: expr ?? '' })}
                          />
                        )
                      ) : (
                        <Input
                          size="small"
                          style={{ flex: 1, minWidth: 0 }}
                          aria-label={workflowText('pageBinding.parameterValue', {
                            index: index + 1,
                          })}
                          readOnly
                          value={JSON.stringify(rowObject.expr) ?? ''}
                        />
                      )}
                      <Button
                        size="small"
                        aria-label={workflowText('pageBinding.removeParameter', {
                          index: index + 1,
                        })}
                        icon={<Trash2 size={12} />}
                        disabled={Boolean(disabled)}
                        onClick={() => update({ params: params.filter((_, i) => i !== index) })}
                      />
                    </Space.Compact>
                  ) : (
                    <div>
                      {JSON.stringify(row)}{' '}
                      <Button
                        size="small"
                        disabled={Boolean(disabled)}
                        onClick={() => update({ params: params.filter((_, i) => i !== index) })}
                      >
                        {workflowText('pageBinding.removeParameter', { index: index + 1 })}
                      </Button>
                    </div>
                  )}
                  {renderDeclaration(name)}
                  {AUTOMATIC_PARAMS.has(name) ? (
                    <div>{workflowText('pageBinding.reservedParameter')}</div>
                  ) : null}
                  {!rowObject || !editableName || !editableExpression ? (
                    <div>{workflowText('pageBinding.advancedValue')}</div>
                  ) : null}
                  {name &&
                  declarations.some((declaration) => declaration.state === 'ready') &&
                  !loadingDeclarations &&
                  !declaredNames.includes(name) ? (
                    <div style={{ fontSize: 12, color: 'var(--flow-field-hint, #667085)' }}>
                      {workflowText('pageBinding.customParameter')}
                    </div>
                  ) : null}
                </div>
              );
            })}
          </>
        ) : (
          <div>{workflowText('pageBinding.advancedValue')}</div>
        )}
      </div>
      <Modal
        title={workflowText('pageBinding.advancedJson')}
        open={advancedOpen}
        onCancel={() => setAdvancedOpen(false)}
        onOk={applyAdvanced}
        okText={workflowText('pageBinding.applyJson')}
        cancelText={workflowText('cancel')}
        okButtonProps={{ disabled: Boolean(disabled) }}
        mask={{ closable: false }}
      >
        <Input.TextArea
          aria-label={workflowText('pageBinding.advancedJson')}
          rows={16}
          value={advancedDraft}
          readOnly={Boolean(disabled)}
          onChange={(event) => {
            setAdvancedDraft(event.target.value);
            setAdvancedError('');
          }}
        />
        {advancedError ? <div role="alert">{advancedError}</div> : null}
      </Modal>
      <Modal
        title={workflowText(
          'flowPageBindingField.handleCreateTaskPage.title.generateWorkflowTaskPage',
        )}
        open={createDialogOpen}
        onCancel={() => setCreateDialogOpen(false)}
        onOk={() => void handleCreateTaskPage()}
        confirmLoading={creating}
        okButtonProps={{ disabled: !taskPageName.trim() || !submitGatewayId }}
        okText={workflowText('flowPageBindingField.handleCreateTaskPage.okText.create')}
        cancelText={workflowText('cancel')}
        mask={{ closable: false }}
      >
        <Space orientation="vertical" style={{ width: '100%' }}>
          <label className="flow-config__field">
            <span className="flow-config__field-label">
              {workflowText('taskPageTemplate.pageName')}
            </span>
            <Input
              value={taskPageName}
              onChange={(event) => setTaskPageName(event.target.value)}
              disabled={creating}
            />
          </label>
          <FlowBusinessField
            label={workflowText('taskPageTemplate.submitApi')}
            source="api"
            value={submitGatewayId}
            onChange={setSubmitGatewayId}
            required
            disabled={creating}
          />
          <div>{workflowText('taskPageTemplate.apiHint')}</div>
          <Checkbox
            checked={withFlowView}
            onChange={(event) => setWithFlowView(event.target.checked)}
            disabled={creating}
          >
            {workflowText('taskPageTemplate.includeFlowView')}
          </Checkbox>
          {parseApproveRuleValue(binding?.approve) ? (
            <div>{workflowText('taskPageTemplate.returnHint')}</div>
          ) : null}
        </Space>
      </Modal>
    </div>
  );
}
