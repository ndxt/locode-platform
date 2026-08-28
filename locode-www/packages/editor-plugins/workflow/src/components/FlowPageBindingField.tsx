import React from 'react';
import { App, AutoComplete, Button, Input, Select, Space } from 'antd';
import { FilePlus2, Plus, Trash2 } from 'lucide-react';
import { getPluginStorageAccess, type PluginContext } from '@shenbi/editor-plugin-api';
import { Field, SelectField } from './FlowFields';
import { FlowBusinessField, FlowBusinessOptionsContext } from './FlowBusinessField';
import { ApproveRuleField } from './ApproveRuleField';
import { serializeApproveRuleValue } from '../approve-rule-value';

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
  { value: 'nodeInstId', label: 'nodeInstId（节点实例）' },
  { value: 'flowInstId', label: 'flowInstId（流程实例）' },
  { value: 'userCode', label: 'userCode（办理人）' },
  { value: 'grantor', label: 'grantor（代办委托人）' },
];

/** from=flow 可引用的流程实例字段 */
const FLOW_FIELD_OPTIONS = [
  { value: 'flowOptId', label: 'flowOptId（业务主键）' },
  { value: 'flowOptName', label: 'flowOptName（业务名称）' },
  { value: 'flowOptTag', label: 'flowOptTag（业务标签）' },
  { value: 'flowCode', label: 'flowCode（流程代码）' },
  { value: 'instState', label: 'instState（实例状态）' },
  { value: 'unitCode', label: 'unitCode（所属机构）' },
];

const PARAM_SOURCE_OPTIONS = [
  { value: 'const', label: '常量' },
  { value: 'task', label: '任务上下文' },
  { value: 'flow', label: '流程实例字段' },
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
  const contextValue = React.useContext(FlowBusinessOptionsContext);
  const pluginContext = contextValue?.pluginContext;
  const { message, modal } = App.useApp();
  const { binding, legacy } = parseBinding(value);
  const [legacyDraft, setLegacyDraft] = React.useState(legacy ?? '');
  const [pageParamNames, setPageParamNames] = React.useState<string[] | undefined>(undefined);
  const [creating, setCreating] = React.useState(false);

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

  /** P2-4：按"工作流办理页"模板创建页面并回填 optCode */
  const handleCreateTaskPage = React.useCallback(() => {
    const ctx = pluginContext;
    if (!ctx) {
      message.warning('插件上下文不可用，无法创建页面');
      return;
    }
    modal.confirm({
      title: '生成工作流办理页',
      content:
        '将创建一个包含 任务上下文参数 / 表单 / 校验提交动作链骨架 的页面，' +
        '并把该页面填入本节点的业务操作。提交动作的 gateway API 需要在生成后补选。',
      okText: '创建',
      cancelText: '取消',
      onOk: async () => {
        setCreating(true);
        try {
          const storage = getPluginStorageAccess(ctx);
          if (!storage.filesystem) {
            message.error('文件系统不可用，无法创建页面');
            return;
          }
          const fileId = await storage.filesystem.createFile(
            '工作流办理页',
            'page',
            createTaskPageTemplate(),
          );
          if (fileId && onOptCodeChange) {
            onOptCodeChange(fileId);
          }
          message.success('办理页已生成，请在页面编辑器中完善表单与提交 API');
        } catch (error) {
          message.error(error instanceof Error ? error.message : '页面创建失败');
        } finally {
          setCreating(false);
        }
      },
    });
  }, [message, modal, onOptCodeChange, pluginContext]);

  if (legacy !== undefined) {
    // 兼容模式：旧格式原文可编辑，或一键转为结构化
    return (
      <div style={{ display: 'grid', gap: 4 }}>
        <Field
          label="操作参数（旧格式）"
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
          转换为页面绑定格式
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
      <div className="flow-field" data-field="approve-rule">
        <span className="flow-field-label">审批规则</span>
        <ApproveRuleField
          value={current.approve}
          disabled={disabled}
          onChange={(approve) =>
            update({ approve: approve ? serializeApproveRuleValue(approve) : undefined })
          }
        />
      </div>
      <div className="flow-field" data-field="mode">
        <span className="flow-field-label">打开方式</span>
        <Select
          size="small"
          style={{ width: '100%' }}
          disabled={Boolean(disabled)}
          value={current.mode}
          options={[
            { value: 'form', label: 'form（办理，可提交）' },
            { value: 'view', label: 'view（查看，只读）' },
          ]}
          onChange={(mode) => update({ mode: mode as PageBindingValue['mode'] })}
        />
      </div>
      <FlowBusinessField
        label="查看页（已办/只读时打开，可选）"
        source="page"
        value={current.viewPageId}
        disabled={disabled}
        onChange={(viewPageId) => update({ viewPageId })}
      />
      <div className="flow-field" data-field="page-params">
        <span className="flow-field-label">
          页面参数映射
          {pageParamNames
            ? `（目标页声明了 ${pageParamNames.length} 个参数）`
            : '（目标页未声明参数，可自由输入）'}
        </span>
        {current.params.length === 0 ? (
          <div style={{ color: 'var(--flow-field-hint, #98a2b3)', fontSize: 12 }}>
            跳转时自动附带任务上下文（nodeInstId/flowInstId/userCode）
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
                  placeholder="参数名"
                  disabled={Boolean(disabled)}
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
                  value={row.from}
                  options={PARAM_SOURCE_OPTIONS}
                  onChange={(from) => updateRow(index, { from: from as ParamSource })}
                />
                {row.from === 'const' ? (
                  <Input
                    size="small"
                    style={{ flex: 1 }}
                    placeholder="常量值"
                    disabled={Boolean(disabled)}
                    value={row.expr}
                    onChange={(e) => updateRow(index, { expr: e.target.value })}
                  />
                ) : (
                  <Select
                    size="small"
                    style={{ flex: 1 }}
                    placeholder={row.from === 'task' ? '选择任务字段' : '选择流程字段'}
                    disabled={Boolean(disabled)}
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
                  参数「{row.name.trim()}」未在目标页 params 中声明，请确认页面已配置该入参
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
          添加参数
        </Button>
      </div>
      <Button
        size="small"
        icon={<FilePlus2 size={12} />}
        loading={creating}
        disabled={Boolean(disabled)}
        onClick={handleCreateTaskPage}
      >
        生成工作流办理页（脚手架）
      </Button>
    </div>
  );
}

/**
 * "工作流办理页"模板（P2-4）：任务上下文参数（nodeInstId/flowInstId/userCode）+
 * 表单骨架 + 提交方法（validate → callGateway(需补选 API) → 成功提示返回）。
 * 由桥接器跳转打开时 URL query 自动成为 params.*。
 */
function createTaskPageTemplate(): Record<string, unknown> {
  const paramDefs = ['nodeInstId', 'flowInstId', 'userCode'];
  return {
    name: '工作流办理页',
    params: Object.fromEntries(paramDefs.map((name) => [name, ''])),
    paramsSchema: Object.fromEntries(paramDefs.map((name) => [name, { type: 'string' }])),
    methods: {
      submitTask: {
        params: [],
        body: [
          { type: 'validate', formRef: 'task-form' },
          {
            type: 'callGateway',
            method: 'POST',
            gatewayFileId: '',
            params: {},
            data: {
              nodeInstId: '{{ params.nodeInstId }}',
              userCode: '{{ params.userCode }}',
              form: '{{ values }}',
            },
            onSuccess: [
              { type: 'message', level: 'success', text: '提交成功' },
              { type: 'navigate', to: 'back' },
            ],
            onError: [{ type: 'message', level: 'error', text: '提交失败，请重试' }],
          },
        ],
      },
    },
    body: [
      {
        id: 'root-container',
        component: 'Container',
        props: { style: { minHeight: '100%', padding: 16 } },
        children: [
          {
            id: 'task-form',
            component: 'Form',
            props: { labelCol: { span: 4 }, wrapperCol: { span: 16 } },
            children: [
              {
                id: 'form-item-remark',
                component: 'Form.Item',
                props: { label: '审批意见', name: 'remark' },
                children: [{ id: 'input-remark', component: 'Input.TextArea', props: { rows: 3 } }],
              },
              {
                id: 'form-item-result',
                component: 'Form.Item',
                props: {
                  label: '办理结果',
                  name: 'result',
                  rules: [{ required: true, message: '请选择办理结果' }],
                },
                children: [
                  {
                    id: 'select-result',
                    component: 'Select',
                    props: {
                      options: [
                        { value: 'agree', label: '同意' },
                        { value: 'reject', label: '不同意' },
                      ],
                    },
                  },
                ],
              },
            ],
          },
          {
            id: 'submit-button',
            component: 'Button',
            props: { type: 'primary', children: '提交流程' },
            events: {
              onClick: [{ type: 'callMethod', name: 'submitTask', params: {} }],
            },
          },
        ],
      },
    ],
  };
}
