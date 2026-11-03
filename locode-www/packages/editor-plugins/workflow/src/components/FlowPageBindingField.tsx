import { useCurrentLocale } from '@shenbi/i18n';
import { workflowText } from '../i18n';
import React from 'react';
import { App, AutoComplete, Button, Checkbox, Input, Modal, Select, Space } from 'antd';
import { FilePlus2, Plus, Trash2 } from 'lucide-react';
import { getPluginStorageAccess, type PluginContext } from '@shenbi/editor-plugin-api';
import { Field, SelectField } from './FlowFields';
import {
  FlowBusinessField,
  FlowBusinessOptionsContext,
  queryBusinessOptions,
} from './FlowBusinessField';
import { ApproveRuleField } from './ApproveRuleField';
import { parseApproveRuleValue, serializeApproveRuleValue } from '../approve-rule-value';
import { createTaskPageTemplate } from '../flow-task-page-template';

/** 参数映射来源（方案 §3.1；var 流程变量留待 Phase 3，不提供配置项） */
type ParamSource = 'const' | 'task' | 'flow';

/** 页面绑定参数映射行 */
interface PageBindingParamRow {
  name: string;
  from: ParamSource;
  expr: string;
}

/** 结构化页面绑定（optParam 的规范格式，见 document/workflow/workflow-engine-form-enhance.md §3.1） */
interface PageBindingValue {
  viewPageId: string;
  mode: 'form' | 'view';
  params: PageBindingParamRow[];
  /** 审批规则（A3-2：approve 键与页面绑定同居 optParam，序列化时原样写回） */
  approve?: Record<string, unknown> | undefined;
}

/** from=task 可引用的任务上下文字段（标准保留名） */
const TASK_CONTEXT_OPTIONS = [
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

/** optParam 旧格式（k=v&k=v2）解析为参数行 */
function parseLegacyParams(raw: string): PageBindingParamRow[] {
  return raw
    .split('&')
    .map((pair) => {
      const eq = pair.indexOf('=');
      if (eq <= 0 || eq >= pair.length - 1) {
        return null;
      }
      return {
        name: pair.slice(0, eq).trim(),
        from: 'const' as ParamSource,
        value: pair.slice(eq + 1).trim(),
      };
    })
    .filter((row): row is { name: string; from: ParamSource; value: string } => Boolean(row?.name))
    .map(({ name, from, value }) => ({ name, from, expr: value }));
}

function normalizeSource(value: unknown): ParamSource {
  return value === 'task' || value === 'flow' ? value : 'const';
}

/** 解析 optParam 为结构化绑定；非 JSON 的旧格式进入 legacy 兼容模式 */
function parseBinding(optParam: unknown): { binding?: PageBindingValue; legacy?: string } {
  const raw = typeof optParam === 'string' ? optParam.trim() : '';
  if (!raw) {
    return { binding: { viewPageId: '', mode: 'form', params: [] } };
  }
  if (raw.startsWith('{')) {
    try {
      const parsed = JSON.parse(raw) as Record<string, unknown>;
      const mode = parsed.mode === 'view' ? 'view' : 'form';
      const viewPageId = typeof parsed.viewPageId === 'string' ? parsed.viewPageId : '';
      const params = Array.isArray(parsed.params)
        ? parsed.params
            .map((item) => {
              const row = (item ?? {}) as Record<string, unknown>;
              const name = typeof row.name === 'string' ? row.name.trim() : '';
              const expr = typeof row.expr === 'string' ? row.expr : '';
              return name ? { name, from: normalizeSource(row.from), expr } : null;
            })
            .filter((row): row is PageBindingParamRow => Boolean(row))
        : [];
      // A3-2：approve 键透传（审批规则与页面绑定同居，不在此解析结构）
      const approve =
        parsed.approve && typeof parsed.approve === 'object' && !Array.isArray(parsed.approve)
          ? (parsed.approve as Record<string, unknown>)
          : undefined;
      return { binding: { viewPageId, mode, params, approve } };
    } catch {
      // 非法 JSON 落入 legacy
    }
  }
  return { legacy: raw };
}

/** 结构化绑定序列化为 optParam（全空且无审批规则时返回空字符串） */
function serializeBinding(binding: PageBindingValue): string {
  const meaningfulParams = binding.params.filter((row) => row.name.trim() && row.expr.trim());
  if (
    !binding.viewPageId &&
    binding.mode === 'form' &&
    meaningfulParams.length === 0 &&
    !binding.approve
  ) {
    return '';
  }
  const result: Record<string, unknown> = { mode: binding.mode };
  if (binding.viewPageId) {
    result.viewPageId = binding.viewPageId;
  }
  if (meaningfulParams.length > 0) {
    result.params = meaningfulParams.map((row) => ({
      name: row.name.trim(),
      from: row.from,
      expr: row.expr.trim(),
    }));
  }
  if (binding.approve) {
    result.approve = binding.approve;
  }
  return JSON.stringify(result);
}

/** 读取目标页 paramsSchema 的参数名列表（读不到时返回 undefined，编辑器自由输入兜底） */
async function fetchPageParamNames(
  pluginContext: PluginContext | undefined,
  pageId: string,
): Promise<string[] | undefined> {
  const ctx = pluginContext;
  if (!ctx || !pageId || pageId === 'NO') {
    return undefined;
  }
  const filesystem = getPluginStorageAccess(ctx).filesystem;
  if (!filesystem) {
    return undefined;
  }
  try {
    const content = await filesystem.readFile(pageId);
    const schema =
      typeof content === 'object' && content !== null ? (content as Record<string, unknown>) : null;
    const paramsSchema = schema?.paramsSchema;
    if (paramsSchema && typeof paramsSchema === 'object' && !Array.isArray(paramsSchema)) {
      const names = Object.keys(paramsSchema as Record<string, unknown>).filter(
        (key) => key.trim() !== '',
      );
      return names.length > 0 ? names : undefined;
    }
    return undefined;
  } catch {
    return undefined;
  }
}

/**
 * 业务交互节点（C）的页面绑定结构化编辑器（P2-2）：
 * 参数映射表按来源（常量/任务上下文/流程实例字段）配置，参数名下拉来自目标页
 * paramsSchema（经 filesystem.readFile 读取完整 PageSchema 顶层 paramsSchema；
 * 读不到时降级为自由输入）。附"生成办理页"脚手架（P2-4）：按模板创建
 * 表单+回显+提交动作链骨架的页面并回填 optCode。
 */
export function FlowPageBindingField({
  value,
  optCode,
  disabled,
  onChange,
  onOptCodeChange,
}: {
  value: unknown;
  optCode?: string | undefined;
  disabled?: boolean | undefined;
  onChange: (value: string) => void;
  onOptCodeChange?: (pageId: string) => void;
}) {
  const locale = useCurrentLocale();
  const contextValue = React.useContext(FlowBusinessOptionsContext);
  const pluginContext = contextValue?.pluginContext;
  const { message } = App.useApp();
  const { binding, legacy } = parseBinding(value);
  const [legacyDraft, setLegacyDraft] = React.useState(legacy ?? '');
  const [pageParamNames, setPageParamNames] = React.useState<string[] | undefined>(undefined);
  const [creating, setCreating] = React.useState(false);
  const [createDialogOpen, setCreateDialogOpen] = React.useState(false);
  const [taskPageName, setTaskPageName] = React.useState('');
  const [submitGatewayId, setSubmitGatewayId] = React.useState('');
  const [withFlowView, setWithFlowView] = React.useState(true);

  React.useEffect(() => {
    let cancelled = false;
    setPageParamNames(undefined);
    void fetchPageParamNames(pluginContext, optCode ?? '').then((names) => {
      if (!cancelled) {
        setPageParamNames(names);
      }
    });
    return () => {
      cancelled = true;
    };
  }, [optCode, pluginContext]);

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
      const apiOptions = queryBusinessOptions(pluginContext, 'api', undefined, undefined);
      if (!apiOptions.some((option) => option.value === submitGatewayId)) {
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
      if (fileId) onOptCodeChange?.(fileId);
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

  if (legacy !== undefined) {
    // 兼容模式：旧格式原文可编辑，或一键转为结构化
    return (
      <div style={{ display: 'grid', gap: 4 }}>
        <Field
          label={workflowText(
            'flowPageBindingField.FlowPageBindingField.label.operationParametersLegacyFormat',
          )}
          value={legacyDraft}
          disabled={disabled}
          textarea
          onChange={(next) => {
            setLegacyDraft(next);
            onChange(next);
          }}
        />
        <Button
          size="small"
          disabled={disabled || !legacyDraft.includes('=')}
          onClick={() => {
            const rows = parseLegacyParams(legacyDraft);
            const converted: PageBindingValue = { viewPageId: '', mode: 'form', params: rows };
            onChange(serializeBinding(converted));
          }}
        >
          {workflowText('flowPageBindingField.FlowPageBindingField.convertToPageBindingFormat')}
        </Button>
      </div>
    );
  }

  const current = binding!;
  const update = (patch: Partial<PageBindingValue>) => {
    onChange(serializeBinding({ ...current, ...patch }));
  };
  const updateRow = (index: number, patch: Partial<PageBindingParamRow>) => {
    const params = current.params.map((row, i) =>
      i === index
        ? {
            ...row,
            ...patch,
            // 切换来源时清掉不匹配的 expr，避免残留误导
            ...(patch.from && patch.from !== row.from ? { expr: '' } : {}),
          }
        : row,
    );
    update({ params });
  };

  const nameOptions = (pageParamNames ?? []).map((name) => ({ value: name }));

  return (
    <div style={{ display: 'grid', gap: 8 }}>
      <div className="flow-config__field" data-field="approve-rule">
        <span className="flow-config__field-label">
          {workflowText('flowPageBindingField.FlowPageBindingField.approvalRule')}
        </span>
        <ApproveRuleField
          value={current.approve}
          disabled={disabled}
          onChange={(approve) =>
            update({ approve: approve ? serializeApproveRuleValue(approve) : undefined })
          }
        />
      </div>
      <div className="flow-config__field" data-field="mode">
        <span className="flow-config__field-label">
          {workflowText('flowPageBindingField.FlowPageBindingField.openMode')}
        </span>
        <Select
          size="small"
          style={{ width: '100%' }}
          disabled={Boolean(disabled)}
          dropdownMatchSelectWidth={false}
          value={current.mode}
          options={[
            {
              value: 'form',
              get label() {
                return workflowText(
                  'flowPageBindingField.FlowPageBindingField.options.label.formProcessTaskCanSubmit',
                );
              },
            },
            {
              value: 'view',
              get label() {
                return workflowText(
                  'flowPageBindingField.FlowPageBindingField.options.label.viewReadOnly',
                );
              },
            },
          ]}
          onChange={(mode) => update({ mode: mode as PageBindingValue['mode'] })}
        />
      </div>
      <FlowBusinessField
        label={workflowText(
          'flowPageBindingField.FlowPageBindingField.label.viewPagePassedToTheTaskListFor',
        )}
        source="page"
        value={current.viewPageId}
        disabled={disabled}
        onChange={(viewPageId) => update({ viewPageId })}
      />
      <div className="flow-config__field" data-field="page-params" style={{ overflow: 'hidden' }}>
        <span className="flow-config__field-label">
          {workflowText('flowPageBindingField.FlowPageBindingField.pageParameterMapping')}
          {pageParamNames
            ? workflowText('flowPageBindingField.declaredPageParams', {
                count: pageParamNames.length,
              })
            : workflowText(
                'flowPageBindingField.FlowPageBindingField.theTargetPageHasNoDeclaredParametersEnter',
              )}
        </span>
        {current.params.length === 0 ? (
          <div style={{ color: 'var(--flow-field-hint, #98a2b3)', fontSize: 12 }}>
            {workflowText(
              'flowPageBindingField.FlowPageBindingField.automaticallyIncludeTaskContextOnNavigationNodeinstidFlowinstid',
            )}
          </div>
        ) : null}
        {current.params.map((row, index) => {
          const declaredNames = pageParamNames ?? [];
          const unknownName = Boolean(pageParamNames) && !declaredNames.includes(row.name.trim());
          return (
            <div key={index} style={{ marginBottom: 4 }}>
              <Space.Compact style={{ width: '100%', display: 'flex' }}>
                <AutoComplete
                  size="small"
                  style={{ flex: '0 0 32%' }}
                  placeholder={workflowText(
                    'flowPageBindingField.FlowPageBindingField.placeholder.parameterName',
                  )}
                  disabled={Boolean(disabled)}
                  dropdownMatchSelectWidth={false}
                  value={row.name}
                  options={nameOptions}
                  filterOption={(input, option) =>
                    String(option?.value ?? '')
                      .toLowerCase()
                      .includes(input.toLowerCase())
                  }
                  onChange={(name) => updateRow(index, { name: String(name) })}
                />
                <Select
                  size="small"
                  style={{ flex: '0 0 22%' }}
                  disabled={Boolean(disabled)}
                  dropdownMatchSelectWidth={false}
                  value={row.from}
                  options={PARAM_SOURCE_OPTIONS}
                  onChange={(from) => updateRow(index, { from: from as ParamSource })}
                />
                {row.from === 'const' ? (
                  <Input
                    size="small"
                    style={{ flex: 1 }}
                    placeholder={workflowText(
                      'flowPageBindingField.FlowPageBindingField.placeholder.constantValue',
                    )}
                    disabled={Boolean(disabled)}
                    value={row.expr}
                    onChange={(e) => updateRow(index, { expr: e.target.value })}
                  />
                ) : (
                  <Select
                    size="small"
                    style={{ flex: 1 }}
                    placeholder={
                      row.from === 'task'
                        ? workflowText(
                            'flowPageBindingField.FlowPageBindingField.placeholder.selectATaskField',
                          )
                        : workflowText(
                            'flowPageBindingField.FlowPageBindingField.placeholder.selectAWorkflowField',
                          )
                    }
                    disabled={Boolean(disabled)}
                    dropdownMatchSelectWidth={false}
                    value={row.expr || undefined}
                    options={row.from === 'task' ? TASK_CONTEXT_OPTIONS : FLOW_FIELD_OPTIONS}
                    allowClear
                    onChange={(expr) => updateRow(index, { expr: expr ?? '' })}
                  />
                )}
                <Button
                  size="small"
                  icon={<Trash2 size={12} />}
                  disabled={Boolean(disabled)}
                  onClick={() => update({ params: current.params.filter((_, i) => i !== index) })}
                />
              </Space.Compact>
              {unknownName && row.name.trim() ? (
                <div style={{ color: '#d46b08', fontSize: 12 }}>
                  {workflowText('pageBinding.unknownParameter', { name: row.name.trim() })}
                </div>
              ) : null}
            </div>
          );
        })}
        <Button
          size="small"
          type="dashed"
          icon={<Plus size={12} />}
          disabled={Boolean(disabled)}
          onClick={() =>
            update({ params: [...current.params, { name: '', from: 'const', expr: '' }] })
          }
        >
          {workflowText('flowPageBindingField.FlowPageBindingField.addParameter')}
        </Button>
      </div>
      <Button
        size="small"
        icon={<FilePlus2 size={12} />}
        loading={creating}
        disabled={Boolean(disabled)}
        onClick={() => void openCreateTaskPage()}
      >
        {workflowText('flowPageBindingField.FlowPageBindingField.generateWorkflowTaskPageScaffold')}
      </Button>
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
          {binding?.approve ? <div>{workflowText('taskPageTemplate.returnHint')}</div> : null}
        </Space>
      </Modal>
    </div>
  );
}
