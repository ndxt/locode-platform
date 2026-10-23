import { getBuiltinContractForSurface } from '../index';
import { getActionContract } from '../action-contracts';
import { getContractPropEntries, type ContractProp } from '../../types/contract';
import type { ActionChain } from '../../types/action';
import type { SchemaNode } from '../../types/node';
import { isExpressionString } from '../../types/expression';
import { isWorkspaceNavigation, isWorkspaceRefreshTarget } from '../../types/workspace';

export type PageStaticCheckCategory =
  | 'schema'
  | 'components'
  | 'events'
  | 'forms'
  | 'tables'
  | 'dialogs'
  | 'gateway'
  | 'antd';

export type PageStaticIssueSeverity = 'error' | 'warning';

export interface PageStaticIssue {
  ruleId: string;
  category: PageStaticCheckCategory;
  severity: PageStaticIssueSeverity;
  message: string;
  target?: string | undefined;
  nodeId?: string | undefined;
  expected?: unknown | undefined;
  actual?: unknown | undefined;
}

export interface PageStaticValidationResult {
  ok: boolean;
  checkedCategories: PageStaticCheckCategory[];
  issues: PageStaticIssue[];
}

export interface PageStaticValidationOptions {
  checks?: PageStaticCheckCategory[] | undefined;
}

export interface PageStaticNodeRef {
  node: SchemaNode;
  path: string;
}

export const pageStaticCheckCategories: PageStaticCheckCategory[] = [
  'schema',
  'components',
  'events',
  'forms',
  'tables',
  'dialogs',
  'gateway',
  'antd',
];

const VALUE_COMPONENTS = new Set([
  'Input',
  'Input.TextArea',
  'InputNumber',
  'Select',
  'AutoComplete',
  'Cascader',
  'Checkbox',
  'Checkbox.Group',
  'ColorPicker',
  'DatePicker',
  'DatePicker.RangePicker',
  'TimePicker',
  'Radio',
  'Radio.Group',
  'Switch',
  'Slider',
  'TreeSelect',
  'FileUpload',
  'DictionaryPicker',
  'UserPicker',
  'UnitPicker',
  'UnitUserPicker',
  'Upload',
  'Upload.Dragger',
]);

const GATEWAY_WRITE_METHODS = new Set(['POST', 'PUT', 'PATCH']);
const SYSTEM_FILTER_PICKERS = new Set(['UserPicker', 'UnitPicker', 'UnitUserPicker']);

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

function asNodeArray(value: unknown): SchemaNode[] {
  if (Array.isArray(value)) {
    return value.filter(isSchemaNode);
  }
  return isSchemaNode(value) ? [value] : [];
}

function isSchemaNode(value: unknown): value is SchemaNode {
  return isRecord(value) && typeof value.component === 'string' && value.component.length > 0;
}

function addIssue(
  issues: PageStaticIssue[],
  issue: Omit<PageStaticIssue, 'severity'> & { severity?: PageStaticIssueSeverity | undefined },
): void {
  const { severity, ...rest } = issue;
  issues.push({ ...rest, severity: severity ?? 'error' });
}

function selectedChecks(checks?: PageStaticCheckCategory[]): Set<PageStaticCheckCategory> {
  return new Set(
    (checks?.length ? checks : pageStaticCheckCategories).filter((item) =>
      pageStaticCheckCategories.includes(item),
    ),
  );
}

function hasCheck(selected: Set<PageStaticCheckCategory>, check: PageStaticCheckCategory): boolean {
  return selected.has(check);
}

export function collectPageStaticNodes(document: unknown): PageStaticNodeRef[] {
  const nodes: PageStaticNodeRef[] = [];
  const walk = (value: unknown, path: string) => {
    if (Array.isArray(value)) {
      value.forEach((item, index) => walk(item, `${path}[${index}]`));
      return;
    }
    if (!isSchemaNode(value)) return;
    const node = value;
    nodes.push({ node, path });
    walk(node.children, `${path}.children`);
    if (isRecord(node.slots)) {
      for (const [slotName, slotValue] of Object.entries(node.slots)) {
        walk(slotValue, `${path}.slots.${slotName}`);
      }
    }
    const columns = node.columns?.length ? node.columns : node.props?.columns;
    const columnsPath = node.columns?.length ? `${path}.columns` : `${path}.props.columns`;
    if (Array.isArray(columns)) {
      columns.forEach((column, index) => {
        if (!isRecord(column)) return;
        walk(column.render, `${columnsPath}[${index}].render`);
        walk(column.editRender, `${columnsPath}[${index}].editRender`);
      });
    }
    if (isRecord(node.errorBoundary)) {
      walk(node.errorBoundary.fallback, `${path}.errorBoundary.fallback`);
    }
  };
  if (isRecord(document)) {
    walk(document.body, 'body');
    walk(document.dialogs, 'dialogs');
    if (isRecord(document.templates)) {
      for (const [name, template] of Object.entries(document.templates)) {
        walk(template, `templates.${name}`);
      }
    }
  }
  return nodes;
}

function validateSchema(
  issues: PageStaticIssue[],
  document: Record<string, unknown>,
  nodes: PageStaticNodeRef[],
): void {
  if (typeof document.id !== 'string' || !document.id.trim()) {
    addIssue(issues, {
      ruleId: 'page-id-missing',
      category: 'schema',
      message: '页面缺少 id',
      target: 'id',
    });
  }
  if (typeof document.name !== 'string' || !document.name.trim()) {
    addIssue(issues, {
      ruleId: 'page-name-missing',
      category: 'schema',
      message: '页面缺少 name',
      target: 'name',
    });
  }
  if (asNodeArray(document.body).length === 0) {
    addIssue(issues, {
      ruleId: 'page-body-empty',
      category: 'schema',
      message: '页面 body 不能为空',
      target: 'body',
    });
  }

  if (document.methods !== undefined) {
    if (!isRecord(document.methods)) {
      addIssue(issues, {
        ruleId: 'page-methods-invalid',
        category: 'schema',
        target: 'methods',
        message: '页面 methods 必须是按方法名组织的对象',
      });
    } else {
      for (const [name, method] of Object.entries(document.methods)) {
        if (!isRecord(method) || !Array.isArray(method.body)) {
          addIssue(issues, {
            ruleId: 'page-method-body-invalid',
            category: 'schema',
            target: `methods.${name}.body`,
            message: `方法 ${name} 必须使用 { params?, body: ActionChain }，其中 body 为动作数组，不能直接把方法定义为数组`,
          });
        }
      }
    }
  }

  const idToPath = new Map<string, string>();
  for (const { node, path } of nodes) {
    const textValues = [
      ['children', node.children],
      ...Object.entries(node.props ?? {}).map(([key, value]) => [`props.${key}`, value]),
    ];
    for (const [key, value] of textValues) {
      if (
        typeof value === 'string' &&
        /\{\{[\s\S]*?\}\}/.test(value) &&
        !isExpressionString(value)
      ) {
        addIssue(issues, {
          ruleId: 'inline-expression-not-evaluated',
          category: 'schema',
          severity: 'warning',
          message:
            '文本中嵌入的 {{ ... }} 不会求值；动态文本须整体写为表达式，例如 {{ "编号：" + params.recordId }}。若要展示表达式源码可保留原文。',
          target: `${path}.${key}`,
          nodeId: node.id,
          actual: value,
        });
      }
    }
    if (Object.prototype.hasOwnProperty.call(node, 'text')) {
      addIssue(issues, {
        ruleId: 'node-text-unsupported',
        category: 'schema',
        message: '节点顶层 text 不会渲染；按钮等文本内容使用 children，组件属性放入 props',
        target: `${path}.text`,
        nodeId: node.id,
        actual: node.text,
      });
    }
    if (Object.prototype.hasOwnProperty.call(node, 'visible')) {
      addIssue(issues, {
        ruleId: 'node-visible-unsupported',
        category: 'schema',
        message: '节点 visible 不控制显示；条件渲染使用 if，保留挂载的显隐使用 show',
        target: `${path}.visible`,
        nodeId: node.id,
        actual: node.visible,
      });
    }
    if (!node.id) continue;
    const previous = idToPath.get(node.id);
    if (previous) {
      addIssue(issues, {
        ruleId: 'node-id-duplicate',
        category: 'schema',
        message: `页面节点 id 重复：${node.id}`,
        target: path,
        nodeId: node.id,
        expected: previous,
        actual: path,
      });
    } else {
      idToPath.set(node.id, path);
    }
  }
}

function validateComponents(issues: PageStaticIssue[], nodes: PageStaticNodeRef[]): void {
  for (const { node, path } of nodes) {
    if (node.component === 'TextArea') {
      addIssue(issues, {
        ruleId: 'component-textarea-standalone',
        category: 'components',
        message: '桌面页面应使用 Input.TextArea，不使用 standalone TextArea',
        target: `${path}.component`,
        nodeId: node.id,
        expected: 'Input.TextArea',
        actual: node.component,
      });
    }
    if (node.component === 'PageEmbed') {
      addIssue(issues, {
        ruleId: 'component-page-embed-unsupported',
        category: 'components',
        message: '页面嵌入应使用 Model，不使用 PageEmbed',
        target: `${path}.component`,
        nodeId: node.id,
        expected: 'Model',
        actual: node.component,
      });
    }
    const contract = getBuiltinContractForSurface('page', node.component);
    if (!contract) continue;
    const props = node.props ?? {};
    if (
      node.component === 'DictionaryPicker' &&
      typeof props.catalogCode === 'string' &&
      !props.catalogCode.trim()
    ) {
      addIssue(issues, {
        ruleId: 'dictionary-picker-catalog-code-empty',
        category: 'components',
        message: 'DictionaryPicker.props.catalogCode 不能为空',
        target: `${path}.props.catalogCode`,
        nodeId: node.id,
      });
    }
    if (
      SYSTEM_FILTER_PICKERS.has(node.component) &&
      props.formula !== undefined &&
      props.formula !== '' &&
      props.formulaCode !== undefined &&
      props.formulaCode !== ''
    ) {
      addIssue(issues, {
        ruleId: 'system-picker-formula-conflict',
        category: 'components',
        message: `${node.component}.props.formula 与 formulaCode 只能配置一个`,
        target: `${path}.props`,
        nodeId: node.id,
      });
    }
    for (const entry of getContractPropEntries(contract)) {
      if (
        entry.prop.required &&
        (props[entry.key] === undefined || props[entry.key] === null || props[entry.key] === '')
      ) {
        addIssue(issues, {
          ruleId: 'component-required-prop-missing',
          category: 'components',
          message: `${node.component} 缺少必填属性 ${entry.key}`,
          target: `${path}.props.${entry.key}`,
          nodeId: node.id,
        });
      }
      if (entry.prop.deprecated && Object.hasOwn(props, entry.key)) {
        addIssue(issues, {
          ruleId: 'component-deprecated-prop',
          category: 'components',
          severity: 'warning',
          message: `${node.component}.${entry.key} 已废弃${entry.prop.deprecatedMessage ? `：${entry.prop.deprecatedMessage}` : ''}`,
          target: `${path}.props.${entry.key}`,
          nodeId: node.id,
        });
      }
      validateContractEnum(
        issues,
        entry.prop,
        props[entry.key],
        `${path}.props.${entry.key}`,
        node,
      );
    }
  }
}

function validateContractEnum(
  issues: PageStaticIssue[],
  prop: ContractProp,
  value: unknown,
  target: string,
  node: SchemaNode,
): void {
  if (
    !prop.enum ||
    (typeof value !== 'string' && typeof value !== 'number' && typeof value !== 'boolean')
  )
    return;
  if (typeof value === 'string' && (value.includes('{{') || value.startsWith('='))) return;
  const allowed = prop.enum.map((item) => (typeof item === 'object' ? item.value : item));
  if (!allowed.includes(value as never)) {
    addIssue(issues, {
      ruleId: 'component-prop-enum-invalid',
      category: 'components',
      message: `${node.component} 属性值不在契约枚举中`,
      target,
      nodeId: node.id,
      expected: allowed,
      actual: value,
    });
  }
}

function validateEvents(issues: PageStaticIssue[], nodes: PageStaticNodeRef[]): void {
  for (const { node, path } of nodes) {
    if ('actionChain' in node) {
      addIssue(issues, {
        ruleId: 'event-action-chain-misplaced',
        category: 'events',
        message: '节点动作必须放在 events 的具体事件中，节点 actionChain 不会执行',
        target: `${path}.actionChain`,
        nodeId: node.id,
      });
    }
    for (const key of Object.keys(node.props ?? {})) {
      if (/^on[A-Z]/.test(key)) {
        addIssue(issues, {
          ruleId: 'event-in-props',
          category: 'events',
          message: `事件 ${key} 应写在 events 中，不能写在 props 中`,
          target: `${path}.props.${key}`,
          nodeId: node.id,
        });
      }
    }
  }
}

function hasValueChild(node: SchemaNode): boolean {
  return asNodeArray(node.children).some((child) => VALUE_COMPONENTS.has(child.component));
}

function validateForms(issues: PageStaticIssue[], nodes: PageStaticNodeRef[]): void {
  for (const { node, path } of nodes) {
    if (node.component === 'Button' && node.props?.htmlType === 'submit') {
      const form = nodes
        .filter((ref) => ref.node.component === 'Form' && path.startsWith(`${ref.path}.`))
        .sort((a, b) => b.path.length - a.path.length)[0]?.node;
      const finishMethods = new Set(
        (form?.events?.onFinish ?? [])
          .filter((action) => action.type === 'callMethod')
          .map((action) => action.name),
      );
      if (
        node.events?.onClick?.some(
          (action) => action.type === 'callMethod' && finishMethods.has(action.name),
        )
      ) {
        addIssue(issues, {
          ruleId: 'form-submit-method-duplicated',
          category: 'forms',
          message: '提交按钮与 Form.onFinish 重复调用同一方法；只由 onFinish 传入校验后的表单值',
          target: `${path}.events.onClick`,
          nodeId: node.id,
        });
      }
    }
    if (node.component === 'Form.Item' && hasValueChild(node) && !node.props?.name) {
      addIssue(issues, {
        ruleId: 'form-item-name-missing',
        category: 'forms',
        message: '包含输入控件的 Form.Item 必须配置 props.name',
        target: `${path}.props.name`,
        nodeId: node.id,
        expected: '字段名',
        actual: node.props?.name,
      });
    }
  }
}

function validateTables(issues: PageStaticIssue[], nodes: PageStaticNodeRef[]): void {
  for (const { node, path } of nodes) {
    if (node.component !== 'Table') continue;
    if (
      typeof node.props?.pagination === 'string' &&
      node.props.pagination.includes('state.pagination')
    ) {
      const pagination = node.props.pagination;
      if (!pagination.includes('current') || !pagination.includes('pageSize')) {
        addIssue(issues, {
          ruleId: 'table-pagination-state-direct',
          category: 'tables',
          message:
            'Table.pagination 不能直接绑定 state.pagination，应显式映射 current/pageSize/total',
          target: `${path}.props.pagination`,
          nodeId: node.id,
          expected: 'current/pageSize/total 显式映射',
          actual: pagination,
        });
      }
    }
    (node.columns ?? []).forEach((column, index) => {
      if (typeof column.render === 'string' || typeof column.editRender === 'string') {
        addIssue(issues, {
          ruleId: 'table-column-render-string',
          category: 'tables',
          message: 'Table 列 render/editRender 必须是 SchemaNode，不能是字符串表达式',
          target: `${path}.columns[${index}]`,
          nodeId: node.id,
          expected: 'SchemaNode',
          actual: typeof column.render === 'string' ? column.render : column.editRender,
        });
      }
      const title = String(column.title ?? column.key ?? column.dataIndex ?? '');
      if (title.includes('操作') && !column.render) {
        addIssue(issues, {
          ruleId: 'table-action-column-render-missing',
          category: 'tables',
          message: '操作列必须配置 render 节点',
          target: `${path}.columns[${index}].render`,
          nodeId: node.id,
        });
      }
    });
  }
}

function validateDialogs(issues: PageStaticIssue[], nodes: PageStaticNodeRef[]): void {
  for (const { node, path } of nodes) {
    if (node.component === 'Drawer' && Object.hasOwn(node.props ?? {}, 'width')) {
      addIssue(issues, {
        ruleId: 'drawer-width-deprecated',
        category: 'dialogs',
        severity: 'warning',
        message: 'Drawer 建议使用 size 响应式宽度，不再直接使用 width',
        target: `${path}.props.width`,
        nodeId: node.id,
        actual: node.props?.width,
      });
    }
    if (
      (node.component === 'Drawer' || node.component === 'Modal') &&
      Object.hasOwn(node.props ?? {}, 'destroyOnClose')
    ) {
      addIssue(issues, {
        ruleId: 'destroy-on-close-deprecated',
        category: 'dialogs',
        severity: 'warning',
        message: 'AntD 新版本应使用 destroyOnHidden 替代 destroyOnClose',
        target: `${path}.props.destroyOnClose`,
        nodeId: node.id,
        expected: 'destroyOnHidden',
        actual: node.props?.destroyOnClose,
      });
    }
  }
}

function collectActionChains(document: Record<string, unknown>): Array<{
  path: string;
  actions: ActionChain;
}> {
  const chains: Array<{ path: string; actions: ActionChain }> = [];
  const add = (path: string, value: unknown) => {
    if (Array.isArray(value)) chains.push({ path, actions: value as ActionChain });
  };
  if (isRecord(document.methods)) {
    for (const [name, method] of Object.entries(document.methods)) {
      if (isRecord(method)) {
        add(`methods.${name}.body`, method.body);
        add(`methods.${name}.actions`, method.actions);
      }
    }
  }
  if (isRecord(document.lifecycle)) {
    for (const [name, actions] of Object.entries(document.lifecycle)) {
      add(`lifecycle.${name}`, actions);
    }
  }
  if (Array.isArray(document.watchers)) {
    document.watchers.forEach((watcher, index) => {
      if (isRecord(watcher)) add(`watchers[${index}].handler`, watcher.handler);
    });
  }
  for (const { node, path } of collectPageStaticNodes(document)) {
    if (!isRecord(node.events)) continue;
    for (const [eventName, actions] of Object.entries(node.events)) {
      const eventValue: unknown = actions;
      if (Array.isArray(eventValue)) add(`${path}.events.${eventName}`, eventValue);
      else if (isRecord(eventValue)) {
        add(`${path}.events.${eventName}.actions`, eventValue.actions);
        add(`${path}.events.${eventName}.body`, eventValue.body);
      }
    }
  }
  return chains;
}

function walkActions(
  actions: ActionChain,
  path: string,
  visit: (action: Record<string, unknown>, path: string) => void,
): void {
  actions.forEach((action, index) => {
    if (!isRecord(action)) return;
    const actionPath = `${path}[${index}]`;
    visit(action, actionPath);
    for (const childKey of [
      'then',
      'else',
      'body',
      'actions',
      'onSuccess',
      'onError',
      'onFinally',
      'finally',
      'catch',
      'onOk',
      'onCancel',
    ]) {
      if (Array.isArray(action[childKey])) {
        walkActions(action[childKey] as ActionChain, `${actionPath}.${childKey}`, visit);
      }
    }
  });
}

function validateActionParameters(
  issues: PageStaticIssue[],
  document: Record<string, unknown>,
): void {
  if (document.workspace !== undefined) {
    if (!isRecord(document.workspace)) {
      addIssue(issues, {
        ruleId: 'workspace-page-invalid',
        category: 'schema',
        message: '页面 workspace 必须是包含可选 title/dirty 的对象',
        target: 'workspace',
      });
    } else {
      const dirty = document.workspace.dirty;
      if (
        dirty !== undefined &&
        typeof dirty !== 'boolean' &&
        !isExpressionString(dirty) &&
        !(isRecord(dirty) && (dirty.type === 'JSExpression' || dirty.__type === 'JSExpression'))
      ) {
        addIssue(issues, {
          ruleId: 'workspace-dirty-invalid',
          category: 'schema',
          message: 'workspace.dirty 使用布尔值或完整表达式',
          target: 'workspace.dirty',
        });
      }
    }
  }
  for (const { path, actions } of collectActionChains(document)) {
    walkActions(actions, path, (action, actionPath) => {
      const target = action.type === 'navigate' && isRecord(action.to) ? action.to : undefined;
      if (target?.workspace !== undefined && !isWorkspaceNavigation(target.workspace)) {
        addIssue(issues, {
          ruleId: 'workspace-navigation-invalid',
          category: 'schema',
          message:
            'navigate.to.workspace 使用 target current/tab、reuse match/never、key/title 字符串和 refresh 布尔值',
          target: `${actionPath}.to.workspace`,
        });
      }
      if (action.type === 'navigate' && action.back && target?.workspace !== undefined) {
        addIssue(issues, {
          ruleId: 'workspace-back-invalid',
          category: 'schema',
          message: 'back 不能同时指定工作区打开选项',
          target: actionPath,
        });
      }
      if (
        action.type === 'refreshTabs' &&
        action.target !== undefined &&
        !isWorkspaceRefreshTarget(action.target) &&
        !isExpressionString(action.target) &&
        !(
          isRecord(action.target) &&
          (action.target.type === 'JSExpression' || action.target.__type === 'JSExpression')
        )
      ) {
        addIssue(issues, {
          ruleId: 'workspace-refresh-target-invalid',
          category: 'schema',
          message: 'refreshTabs.target 使用 opener、{key} 或 {pageId}',
          target: `${actionPath}.target`,
        });
      }
      const contract = typeof action.type === 'string' ? getActionContract(action.type) : undefined;
      if (!contract) {
        if (
          typeof action.type === 'string' &&
          (/^message\.(success|info|warning|error|loading)$/.test(action.type) ||
            action.type === 'form.resetFields')
        ) {
          addIssue(issues, {
            ruleId: 'action-alias-unsupported',
            category: 'schema',
            message: `页面动作 ${action.type} 不可执行；提示用 message + level，重置表单用 resetForm + formRef`,
            target: `${actionPath}.type`,
            actual: action.type,
          });
        }
        return;
      }
      if (action.type === 'callMethod' && Object.prototype.hasOwnProperty.call(action, 'args')) {
        addIssue(issues, {
          ruleId: 'method-args-unsupported',
          category: 'schema',
          message: 'callMethod 使用 params 对象传递具名参数，args 数组不会传入方法',
          target: `${actionPath}.args`,
        });
      }
      for (const param of Object.values(contract.params)) {
        if (!param.required || Object.prototype.hasOwnProperty.call(action, param.name)) continue;
        addIssue(issues, {
          ruleId: 'action-parameter-missing',
          category: 'schema',
          message: `动作 ${contract.type} 缺少参数 ${param.name}，参数须直接写在动作对象中`,
          target: `${actionPath}.${param.name}`,
        });
      }
    });
  }
}

function validateGateway(issues: PageStaticIssue[], document: Record<string, unknown>): void {
  for (const { path, actions } of collectActionChains(document)) {
    walkActions(actions, path, (action, actionPath) => {
      if (action.type !== 'callGateway') return;
      const gatewayFileId = action.gatewayFileId;
      if (typeof gatewayFileId !== 'string' || !gatewayFileId.trim()) {
        addIssue(issues, {
          ruleId: 'gateway-file-id-missing',
          category: 'gateway',
          message: 'callGateway 必须配置 gatewayFileId',
          target: `${actionPath}.gatewayFileId`,
          actual: gatewayFileId,
        });
      }
      const hasData = action.data !== undefined;
      const method = typeof action.method === 'string' ? action.method.toUpperCase() : undefined;
      if (hasData && !method) {
        addIssue(issues, {
          ruleId: 'gateway-data-method-missing',
          category: 'gateway',
          message: '带 data 的 callGateway 必须显式配置 POST/PUT/PATCH method',
          target: `${actionPath}.method`,
          expected: Array.from(GATEWAY_WRITE_METHODS),
          actual: action.method,
        });
      } else if (hasData && method && !GATEWAY_WRITE_METHODS.has(method)) {
        addIssue(issues, {
          ruleId: 'gateway-data-method-invalid',
          category: 'gateway',
          message: '带 data 的 callGateway 不应使用 GET/DELETE',
          target: `${actionPath}.method`,
          expected: Array.from(GATEWAY_WRITE_METHODS),
          actual: action.method,
        });
      }
    });
  }
}

function validateAntd(issues: PageStaticIssue[], nodes: PageStaticNodeRef[]): void {
  for (const { node, path } of nodes) {
    if (node.component === 'Button' && typeof node.props?.icon === 'string') {
      addIssue(issues, {
        ruleId: 'button-icon-string',
        category: 'antd',
        message: 'Button.props.icon 应为 Icon SchemaNode，不能写字符串',
        target: `${path}.props.icon`,
        nodeId: node.id,
        expected: 'Icon SchemaNode',
        actual: node.props.icon,
      });
    }
    if (node.component === 'Select' && Array.isArray(node.props?.options)) {
      node.props.options.forEach((option, index) => {
        if (!isRecord(option)) return;
        if (isRecord(option.value) && node.props?.labelInValue !== true) {
          addIssue(issues, {
            ruleId: 'select-option-value-object',
            category: 'antd',
            message: 'Select option value 默认应为原始类型，除非启用 labelInValue',
            target: `${path}.props.options[${index}].value`,
            nodeId: node.id,
          });
        }
      });
    }
    if (
      node.component === 'Descriptions.Item' &&
      typeof node.children === 'string' &&
      node.children.includes('{{')
    ) {
      addIssue(issues, {
        ruleId: 'descriptions-item-expression-children',
        category: 'antd',
        message:
          'Descriptions.Item 应通过 props.name + Descriptions.dataSource 绑定，不要在 children 中裸写表达式',
        target: `${path}.children`,
        nodeId: node.id,
        expected: 'props.name',
        actual: node.children,
      });
    }
  }
}

export function validatePageStaticDocument(
  document: unknown,
  options: PageStaticValidationOptions = {},
): PageStaticValidationResult {
  const selected = selectedChecks(options.checks);
  const checkedCategories = Array.from(selected);
  const issues: PageStaticIssue[] = [];

  if (!isRecord(document)) {
    addIssue(issues, {
      ruleId: 'document-invalid',
      category: 'schema',
      message: 'PageSchema 必须是对象',
      target: 'document',
      actual: document,
    });
    return { ok: false, checkedCategories, issues };
  }

  const nodes = collectPageStaticNodes(document);
  if (hasCheck(selected, 'schema')) {
    validateSchema(issues, document, nodes);
    validateActionParameters(issues, document);
  }
  if (hasCheck(selected, 'components')) validateComponents(issues, nodes);
  if (hasCheck(selected, 'events')) validateEvents(issues, nodes);
  if (hasCheck(selected, 'forms')) validateForms(issues, nodes);
  if (hasCheck(selected, 'tables')) validateTables(issues, nodes);
  if (hasCheck(selected, 'dialogs')) validateDialogs(issues, nodes);
  if (hasCheck(selected, 'gateway')) validateGateway(issues, document);
  if (hasCheck(selected, 'antd')) validateAntd(issues, nodes);

  return {
    ok: !issues.some((issue) => issue.severity === 'error'),
    checkedCategories,
    issues,
  };
}
