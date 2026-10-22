#!/usr/bin/env node
import fs from 'node:fs';
import path from 'node:path';

const root = process.argv[2];
const errors = [];
const LOCODE_ID_PATTERN = /^[A-Za-z0-9_-]+$/;
const HTTP_METHODS = new Set(['GET', 'POST', 'PUT', 'DELETE', 'PATCH']);
const HTTP_BODY_METHODS = new Set(['POST', 'PUT']);
const TASK_TYPE_TO_HTTP_METHOD = {
  G: 'GET',
  P: 'POST',
  U: 'PUT',
  D: 'DELETE',
};
const FORM_VALUE_CONTROL_COMPONENTS = new Set([
  'Input',
  'Input.Password',
  'Input.Search',
  'Input.TextArea',
  'InputNumber',
  'Select',
  'DatePicker',
  'DatePicker.RangePicker',
  'TimePicker',
  'TimePicker.RangePicker',
  'Checkbox',
  'Checkbox.Group',
  'Radio',
  'Radio.Group',
  'Switch',
  'FileUpload',
  'Upload',
  'Upload.Dragger',
  'Cascader',
  'TreeSelect',
  'AutoComplete',
  'Mentions',
  'Rate',
  'Slider',
  'ColorPicker',
  'Transfer',
  'DictionaryPicker',
  'UserPicker',
  'UnitPicker',
  'UnitUserPicker',
]);

const SYSTEM_PICKER_COMPONENTS = new Set([
  'DictionaryPicker',
  'UserPicker',
  'UnitPicker',
  'UnitUserPicker',
]);

if (!root) {
  console.error('Usage: node validate-page-json.mjs <output-root>');
  process.exit(1);
}

const rootPath = path.resolve(root);

function walkJsonFiles(targetPath) {
  if (!fs.existsSync(targetPath)) return [];
  const stat = fs.statSync(targetPath);
  if (stat.isFile()) {
    return targetPath.endsWith('.json') ? [targetPath] : [];
  }
  if (!stat.isDirectory()) return [];

  const entries = fs.readdirSync(targetPath, { withFileTypes: true });
  const files = [];
  for (const entry of entries) {
    if (
      entry.name.startsWith('.') ||
      ['node_modules', 'dist', 'build', 'coverage'].includes(entry.name)
    ) {
      continue;
    }
    const fullPath = path.join(targetPath, entry.name);
    if (entry.isDirectory()) files.push(...walkJsonFiles(fullPath));
    if (entry.isFile() && entry.name.endsWith('.json')) files.push(fullPath);
  }
  return files;
}

function readJson(filePath) {
  try {
    return JSON.parse(fs.readFileSync(filePath, 'utf8'));
  } catch (error) {
    errors.push(`${filePath}: JSON parse failed: ${error.message}`);
    return null;
  }
}

function isObject(value) {
  return value && typeof value === 'object' && !Array.isArray(value);
}

function isDynamicRef(value) {
  return typeof value === 'string' && value.includes('{{');
}

function isSchemaNode(value) {
  return isObject(value) && typeof value.component === 'string' && value.component.trim();
}

function normalizeHttpMethod(value) {
  if (typeof value !== 'string' || !value.trim()) return undefined;
  const method = value.trim().toUpperCase();
  return HTTP_METHODS.has(method) ? method : undefined;
}

function validateLocodeId(filePath, label, value, { allowDynamic = false } = {}) {
  if (typeof value !== 'string' || !value.trim()) {
    errors.push(`${filePath}: ${label} must be a string`);
    return;
  }
  if (allowDynamic && isDynamicRef(value)) return;
  if (!LOCODE_ID_PATTERN.test(value)) {
    errors.push(
      `${filePath}: ${label} must be a stable backend id containing only letters, digits, underscores or hyphens`,
    );
  }
}

function visit(value, callback) {
  if (Array.isArray(value)) {
    for (const item of value) visit(item, callback);
    return;
  }
  if (!isObject(value)) return;
  callback(value);
  for (const child of Object.values(value)) visit(child, callback);
}

function findActions(doc, type) {
  const actions = [];
  visit(doc, (item) => {
    if (item.type === type) actions.push(item);
  });
  return actions;
}

function findCallMethodActions(doc, name) {
  return findActions(doc, 'callMethod').filter((action) => action.name === name);
}

function escapeRegExp(value) {
  return String(value).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function pageParamKeys(doc) {
  if (!isObject(doc?.params)) return [];
  return Object.keys(doc.params).filter((key) => typeof key === 'string' && key.trim());
}

function hasRouteNavigation(doc) {
  return findActions(doc, 'navigate').some((action) => {
    if (action.back === true) return false;
    const target = action.to;
    return (
      isObject(target) && (typeof target.pageId === 'string' || typeof target.fileId === 'string')
    );
  });
}

function validateMethodUsesPageParam(filePath, doc, methodName, reason) {
  if (!hasMethod(doc, methodName)) return;
  const keys = pageParamKeys(doc);
  if (keys.length === 0) {
    errors.push(
      `${filePath}: ${reason} page should define params with the real metadata primary key`,
    );
    return;
  }
  const methodText = getText(doc.methods[methodName]);
  if (!keys.some((key) => new RegExp(`params\\.${escapeRegExp(key)}\\b`).test(methodText))) {
    errors.push(
      `${filePath}: methods.${methodName} must pass the page primary key param (${keys.join(' or ')}) to the detail Gateway call`,
    );
  }
}

function navigateTargetId(action) {
  if (!isObject(action?.to)) return '';
  return typeof action.to.pageId === 'string'
    ? action.to.pageId
    : typeof action.to.fileId === 'string'
      ? action.to.fileId
      : '';
}

function navigateQueryPayload(action) {
  if (!isObject(action?.to) || !isObject(action.to.query)) return undefined;
  return action.to.query;
}

function navigateParamsPayload(action) {
  if (!isObject(action?.to) || !isObject(action.to.params)) return undefined;
  return action.to.params;
}

function getApiHttpMethod(doc) {
  if (!isObject(doc) || doc.type !== 'api-gateway') return undefined;

  const taskType = typeof doc.meta?.taskType === 'string' ? doc.meta.taskType.trim() : '';
  if (TASK_TYPE_TO_HTTP_METHOD[taskType]) return TASK_TYPE_TO_HTTP_METHOD[taskType];

  const startNode = Array.isArray(doc.nodes)
    ? doc.nodes.find((node) => node?.type === 'start' || node?.kind === 'start')
    : undefined;
  return normalizeHttpMethod(startNode?.config?.httpMethod ?? startNode?.config?.method);
}

function findComponents(doc, component) {
  const nodes = [];
  visit(doc, (item) => {
    if (item.component === component) nodes.push(item);
  });
  return nodes;
}

function expectedModelEventName(eventName) {
  if (typeof eventName !== 'string' || eventName.length === 0) return 'onXxx';
  return `on${eventName.charAt(0).toUpperCase()}${eventName.slice(1)}`;
}

function isValidModelEventName(eventName) {
  return typeof eventName === 'string' && /^on[A-Z]/.test(eventName);
}

function validateModelEventNames(filePath, model) {
  if (!isObject(model?.events)) return;
  for (const eventName of Object.keys(model.events)) {
    if (isValidModelEventName(eventName)) continue;
    errors.push(
      `${filePath}: Model ${model.id ?? '<unknown>'} event "${eventName}" must use "${expectedModelEventName(eventName)}" to receive child emit("${eventName}")`,
    );
  }
}

function validateCallModuleMethodTargets(filePath, doc) {
  const modelIds = new Set(
    findComponents(doc, 'Model')
      .map((model) => (typeof model.id === 'string' ? model.id.trim() : ''))
      .filter(Boolean),
  );

  for (const action of findActions(doc, 'callModuleMethod')) {
    const moduleNodeId = typeof action.moduleNodeId === 'string' ? action.moduleNodeId.trim() : '';
    if (!moduleNodeId) {
      errors.push(
        `${filePath}: callModuleMethod.moduleNodeId must be a non-empty string matching a same-page mounted Model.id`,
      );
      continue;
    }
    if (isDynamicRef(moduleNodeId)) continue;
    if (!modelIds.has(moduleNodeId)) {
      errors.push(
        `${filePath}: callModuleMethod.moduleNodeId "${moduleNodeId}" does not match any Model.id in the same page; target Model must already be mounted before callModuleMethod runs`,
      );
    }
  }
}

function hasFormItemName(item) {
  const name = item?.props?.name;
  if (typeof name === 'string') return name.trim().length > 0;
  if (Array.isArray(name)) return name.length > 0;
  return name !== undefined && name !== null;
}

function formItemValueControls(item) {
  const controls = [];

  function walk(value) {
    if (Array.isArray(value)) {
      value.forEach(walk);
      return;
    }
    if (!isObject(value)) return;
    if (FORM_VALUE_CONTROL_COMPONENTS.has(value.component)) controls.push(value.component);
    for (const child of childrenOf(value)) walk(child);
  }

  for (const child of childrenOf(item)) walk(child);
  return controls;
}

function hasNestedNamedFormItem(item) {
  return childrenOf(item).some((child) =>
    hasDescendant(
      child,
      (descendant) => descendant.component === 'Form.Item' && hasFormItemName(descendant),
    ),
  );
}

function validateFormItemCollectionNames(filePath, doc) {
  for (const item of findComponents(doc, 'Form.Item')) {
    if (hasFormItemName(item) || hasNestedNamedFormItem(item)) continue;
    const controls = [...new Set(formItemValueControls(item))];
    if (controls.length === 0) continue;
    errors.push(
      `${filePath}: Form.Item ${item.id ?? '<unknown>'} wraps ${controls.join(', ')} but is missing props.name; AntD Form will not collect, validate, reset, or submit this value`,
    );
  }
}

function findComponentsWithAncestors(doc, component) {
  const nodes = [];

  function walk(value, ancestors) {
    if (Array.isArray(value)) {
      value.forEach((item) => walk(item, ancestors));
      return;
    }
    if (!isObject(value)) return;
    const nextAncestors = typeof value.component === 'string' ? [...ancestors, value] : ancestors;
    if (value.component === component) {
      nodes.push({ node: value, ancestors });
    }
    for (const child of Object.values(value)) walk(child, nextAncestors);
  }

  walk(doc, []);
  return nodes;
}

function getText(value) {
  if (typeof value === 'string') return value;
  if (typeof value === 'number' || typeof value === 'boolean') return String(value);
  if (Array.isArray(value)) return value.map(getText).join(' ');
  if (isObject(value)) return Object.values(value).map(getText).join(' ');
  return '';
}

function hasTimelineIntent(doc) {
  const text = getText(doc);
  return /最新动态|动态|操作日志|日志|更新记录|进展记录|历史记录|审批意见|进展/.test(text);
}

function isOperationColumn(column) {
  return typeof column?.title === 'string' && column.title.includes('操作');
}

function buttonLooksLikeFormAction(button) {
  const label = getText(button.children).trim();
  const htmlType = isObject(button.props) ? button.props.htmlType : undefined;
  return /保存|取消|提交|确定/.test(label) || htmlType === 'submit';
}

function componentPath(parentPath, key) {
  if (!parentPath) return key;
  if (/^\[\d+\]$/.test(key)) return `${parentPath}${key}`;
  return `${parentPath}.${key}`;
}

function validateComponentIds(filePath, doc) {
  const usedIds = new Map();

  function walkComponent(value, currentPath) {
    if (Array.isArray(value)) {
      value.forEach((item, index) => walkComponent(item, componentPath(currentPath, `[${index}]`)));
      return;
    }
    if (!isObject(value)) return;

    if (typeof value.component === 'string') {
      if (typeof value.id !== 'string' || !value.id.trim()) {
        errors.push(
          `${filePath}: component at ${currentPath || '<root>'} (${value.component}) must include id`,
        );
      } else {
        const firstPath = usedIds.get(value.id);
        if (firstPath) {
          errors.push(
            `${filePath}: duplicate component id "${value.id}" at ${currentPath}, first used at ${firstPath}`,
          );
        } else {
          usedIds.set(value.id, currentPath || '<root>');
        }
      }
    }

    for (const [key, child] of Object.entries(value)) {
      walkComponent(child, componentPath(currentPath, key));
    }
  }

  walkComponent(doc, '');
}

function validateStyleObjects(filePath, doc) {
  visit(doc, (item) => {
    for (const [key, value] of Object.entries(item)) {
      if (key !== 'style') continue;
      if (typeof value === 'string' && value.trim().startsWith('{') && value.trim().endsWith('}')) {
        errors.push(
          `${filePath}: style values must be JSON objects or expressions, not stringified object literals`,
        );
      }
    }
  });
}

function validateTablePagination(filePath, doc) {
  for (const table of findComponents(doc, 'Table')) {
    const pagination = table.props?.pagination;
    if (!isObject(pagination)) continue;
    if (typeof pagination.showTotal === 'boolean') {
      errors.push(
        `${filePath}: Table.props.pagination.showTotal must be omitted or a JSFunction object, not boolean`,
      );
    }
  }
}

function validateListPaginationState(filePath, doc) {
  const paginationState = doc.state?.pagination;
  if (!paginationState) return;

  const paginationDefault = paginationState.default;
  if (isObject(paginationDefault)) {
    if ('current' in paginationDefault || 'total' in paginationDefault) {
      errors.push(
        `${filePath}: state.pagination.default must use pageNo/pageSize/totalRows, not current/total`,
      );
    }
    if (!('pageNo' in paginationDefault) || !('pageSize' in paginationDefault)) {
      errors.push(`${filePath}: state.pagination.default must include pageNo and pageSize`);
    }
    if (!('totalRows' in paginationDefault)) {
      errors.push(`${filePath}: state.pagination.default must include totalRows`);
    }
  }

  const text = getText(doc);
  if (/state\.pagination\.current\b/.test(text) || /state\.pagination\.total\b/.test(text)) {
    errors.push(
      `${filePath}: list page pagination state must use state.pagination.pageNo and state.pagination.totalRows; do not read state.pagination.current or state.pagination.total`,
    );
  }

  for (const table of findComponents(doc, 'Table')) {
    const pagination = table.props?.pagination;
    if (
      typeof pagination === 'string' &&
      /^\s*\{\{\s*state\.pagination\s*\}\}\s*$/.test(pagination)
    ) {
      errors.push(
        `${filePath}: Table.props.pagination must map backend-shaped state.pagination into AntD current/pageSize/total; do not bind "{{ state.pagination }}" directly`,
      );
    }
  }
}

function tableHasSortableColumns(table) {
  const columns = table.props?.columns;
  if (!Array.isArray(columns)) return false;
  return columns.some(
    (column) =>
      isObject(column) &&
      !isOperationColumn(column) &&
      ((column.sorter !== undefined && column.sorter !== false) ||
        column.defaultSortOrder !== undefined),
  );
}

function columnFieldName(column) {
  if (typeof column.dataIndex === 'string') return column.dataIndex;
  if (Array.isArray(column.dataIndex)) return column.dataIndex.join('.');
  if (typeof column.key === 'string') return column.key;
  if (typeof column.field === 'string') return column.field;
  return '';
}

function normalizeBackendSortOrder(value) {
  const text = String(value ?? '')
    .trim()
    .toLowerCase();
  if (text === 'asc' || text === 'ascend' || text === 'ascending') return 'asc';
  if (text === 'desc' || text === 'descend' || text === 'descending') return 'desc';
  return '';
}

function normalizeAntdSortOrder(value) {
  const backendOrder = normalizeBackendSortOrder(value);
  if (backendOrder === 'asc') return 'ascend';
  if (backendOrder === 'desc') return 'descend';
  return '';
}

function validateDefaultSorterFlow(filePath, doc, sortableTables) {
  const defaultSorter = doc.state?.sorter?.default;
  const defaultSort = isObject(defaultSorter) ? defaultSorter.sort : undefined;
  const defaultOrder = isObject(defaultSorter) ? defaultSorter.order : undefined;
  const columnsWithDefaultSort = [];

  for (const table of sortableTables) {
    const columns = table.props?.columns;
    if (!Array.isArray(columns)) continue;
    for (const column of columns) {
      if (!isObject(column) || isOperationColumn(column) || column.defaultSortOrder === undefined) {
        continue;
      }
      if (column.sorter === undefined || column.sorter === false) {
        errors.push(
          `${filePath}: Table column ${columnFieldName(column) || '<unknown>'} has defaultSortOrder but is missing sorter: true`,
        );
      }
      if (!normalizeAntdSortOrder(column.defaultSortOrder)) {
        errors.push(
          `${filePath}: Table column ${columnFieldName(column) || '<unknown>'} defaultSortOrder must be "ascend" or "descend"`,
        );
      }
      columnsWithDefaultSort.push(column);
    }
  }

  if (defaultSort || defaultOrder) {
    const expectedOrder = normalizeAntdSortOrder(defaultOrder);
    if (!defaultSort || !expectedOrder) {
      errors.push(
        `${filePath}: state.sorter.default must use { sort: "<field>", order: "asc|desc" } when a default sort is present`,
      );
      return;
    }
    const matchingColumns = columnsWithDefaultSort.filter(
      (column) => columnFieldName(column) === defaultSort,
    );
    if (matchingColumns.length === 0) {
      errors.push(
        `${filePath}: state.sorter.default.sort "${defaultSort}" must match a Table column with defaultSortOrder`,
      );
      return;
    }
    if (!matchingColumns.some((column) => column.defaultSortOrder === expectedOrder)) {
      errors.push(
        `${filePath}: state.sorter.default.order "${defaultOrder}" must match the column defaultSortOrder "${expectedOrder}"`,
      );
    }
  } else if (columnsWithDefaultSort.length > 0) {
    errors.push(
      `${filePath}: Table column defaultSortOrder requires matching state.sorter.default sort/order`,
    );
  }
}

function validateListSorterFlow(filePath, doc) {
  const sortableTables = findComponents(doc, 'Table').filter(tableHasSortableColumns);
  const handleTableChangeText = getText(doc.methods?.handleTableChange);
  const queryText = getText(doc.methods?.query);
  const receivesSorter =
    /\bsorter\b/.test(getText(doc.methods?.handleTableChange?.params)) ||
    /params\.sorter\b/.test(handleTableChangeText) ||
    /event\[2\]/.test(getText(doc));

  if (/params\.sorter\.field\b/.test(queryText) || /\{\s*field\s*:/.test(queryText)) {
    errors.push(`${filePath}: list page sorting query params must use sort/order, not field/order`);
  }

  if (sortableTables.length === 0) {
    if (receivesSorter && !/(params|state)\.sorter/.test(queryText)) {
      errors.push(
        `${filePath}: methods.handleTableChange receives sorter but methods.query does not send state.sorter or params.sorter`,
      );
    }
    return;
  }

  const sorterState = doc.state?.sorter;
  if (!isObject(sorterState)) {
    errors.push(`${filePath}: sortable list page must define state.sorter`);
  } else if (isObject(sorterState.default)) {
    if (!('sort' in sorterState.default) || !('order' in sorterState.default)) {
      errors.push(`${filePath}: state.sorter.default must include sort and order fields`);
    }
    if ('field' in sorterState.default) {
      errors.push(`${filePath}: state.sorter.default must use sort/order, not field/order`);
    }
  }
  validateDefaultSorterFlow(filePath, doc, sortableTables);

  for (const table of sortableTables) {
    const eventText = getText(table.events?.onChange);
    if (!/event\[2\]/.test(eventText)) {
      errors.push(
        `${filePath}: sortable Table ${table.id ?? '<unknown>'} must pass event[2] as sorter in events.onChange`,
      );
    }
    const columns = Array.isArray(table.props?.columns) ? table.props.columns : [];
    for (const column of columns) {
      if (
        isObject(column) &&
        typeof column.dataIndex === 'string' &&
        column.dataIndex.endsWith('Desc') &&
        (typeof column.key !== 'string' || !column.key || column.key === column.dataIndex)
      ) {
        errors.push(
          `${filePath}: reference column ${column.dataIndex} must keep its code property in column.key so backend sorting does not submit the derived Desc field`,
        );
      }
    }
  }

  if (!hasMethod(doc, 'handleTableChange')) {
    errors.push(`${filePath}: sortable list page must define methods.handleTableChange`);
  } else {
    if (!/\bsorter\b/.test(getText(doc.methods.handleTableChange.params))) {
      errors.push(`${filePath}: methods.handleTableChange params must include sorter`);
    }
    if (
      !/params\.sorter\b/.test(handleTableChangeText) ||
      !/\bsort\s*:/.test(handleTableChangeText)
    ) {
      errors.push(
        `${filePath}: methods.handleTableChange must write (params.sorter.columnKey || params.sorter.field)/order into state.sorter.sort/order`,
      );
    }
    if (/order\s*:\s*params\.sorter\.order\b(?!\s*===)/.test(handleTableChangeText)) {
      errors.push(
        `${filePath}: methods.handleTableChange must convert AntD sorter.order ascend/descend into backend asc/desc`,
      );
    }
  }

  if (
    !/(params|state)\.sorter/.test(queryText) ||
    !/\bsort\s*:/.test(queryText) ||
    !/\border\s*:/.test(queryText)
  ) {
    errors.push(
      `${filePath}: sortable list page methods.query must send sorter params as sort/order`,
    );
  }
}

function validateAntdCompatibility(filePath, doc) {
  for (const card of findComponents(doc, 'Card')) {
    if (card.props?.bordered !== undefined) {
      errors.push(
        `${filePath}: Card.props.bordered is deprecated in Ant Design; use props.variant ("outlined" or "borderless") instead`,
      );
    }
  }
  for (const space of [...findComponents(doc, 'Space'), ...findComponents(doc, 'Space.Compact')]) {
    if (space.props?.direction !== undefined) {
      errors.push(
        `${filePath}: ${space.component}.props.direction is deprecated in Ant Design; use props.orientation instead`,
      );
    }
  }
  for (const skeleton of [
    ...findComponents(doc, 'Skeleton.Button'),
    ...findComponents(doc, 'Skeleton.Input'),
  ]) {
    if (skeleton.props?.size === 'default') {
      errors.push(
        `${filePath}: ${skeleton.component}.props.size="default" is deprecated in Ant Design 6; use props.size="medium" instead`,
      );
    }
  }
  for (const spin of findComponents(doc, 'Spin')) {
    if (spin.props?.tip !== undefined) {
      errors.push(
        `${filePath}: Spin.props.tip is deprecated in Ant Design 6; use props.description instead`,
      );
    }
  }
  for (const modal of findComponents(doc, 'Modal')) {
    if (modal.props?.destroyOnClose !== undefined) {
      errors.push(
        `${filePath}: Modal.props.destroyOnClose is deprecated in Ant Design 6; use props.destroyOnHidden instead`,
      );
    }
  }
  for (const drawer of findComponents(doc, 'Drawer')) {
    if (drawer.props?.destroyOnClose !== undefined) {
      errors.push(
        `${filePath}: Drawer.props.destroyOnClose is deprecated in Ant Design 6; use props.destroyOnHidden instead`,
      );
    }
    if (drawer.props?.width !== undefined) {
      errors.push(
        `${filePath}: Drawer.props.width is deprecated in Ant Design 6; use props.size instead`,
      );
    }
    if (drawer.props?.height !== undefined) {
      errors.push(
        `${filePath}: Drawer.props.height is deprecated in Ant Design 6; use props.size instead`,
      );
    }
  }
  for (const pageEmbed of findComponents(doc, 'PageEmbed')) {
    errors.push(
      `${filePath}: PageEmbed component ${pageEmbed.id ?? '<unknown>'} is not a valid page module embed component; use Model with props.fileId and props.params instead`,
    );
  }
  for (const chart of findComponents(doc, 'Chart')) {
    errors.push(
      `${filePath}: Chart component ${chart.id ?? '<unknown>'} is not registered; use Chart.Line, Chart.Column, Chart.Bar, Chart.Area, Chart.Pie, or Chart.Gauge instead`,
    );
  }
  for (const tabs of findComponents(doc, 'Tabs')) {
    if (tabs.props?.tabPosition !== undefined) {
      errors.push(
        `${filePath}: Tabs.props.tabPosition is deprecated in Ant Design 6; use props.tabPlacement instead`,
      );
    }
    if (tabs.props?.destroyInactiveTabPane !== undefined) {
      errors.push(
        `${filePath}: Tabs.props.destroyInactiveTabPane is deprecated; use props.destroyOnHidden instead`,
      );
    }
    if (Array.isArray(tabs.props?.items)) {
      tabs.props.items.forEach((item, index) => {
        if (!isObject(item)) return;
        if (containsSchemaNode(item.children)) {
          errors.push(
            `${filePath}: Tabs.props.items[${index}].children contains PageSchema nodes; use Tabs.TabPane children so nested Model components are compiled correctly`,
          );
        }
      });
    }
  }
  for (const tabPane of findComponents(doc, 'Tabs.TabPane')) {
    if (tabPane.props?.tab !== undefined) {
      errors.push(
        `${filePath}: Tabs.TabPane ${tabPane.id ?? '<unknown>'} uses deprecated props.tab; use props.label instead`,
      );
    }
    if (tabPane.props?.destroyInactiveTabPane !== undefined) {
      errors.push(
        `${filePath}: Tabs.TabPane ${tabPane.id ?? '<unknown>'} uses deprecated props.destroyInactiveTabPane; use props.destroyOnHidden instead`,
      );
    }
  }
}

function containsSchemaNode(value) {
  let found = false;
  visit(value, (item) => {
    if (typeof item.component === 'string') found = true;
  });
  return found;
}

function isActionChain(value) {
  return (
    Array.isArray(value) &&
    value.length > 0 &&
    value.every((item) => isObject(item) && typeof item.type === 'string' && item.type.trim())
  );
}

function eventPathFromPropPath(parts) {
  return parts.filter((part) => !/^\[\d+\]$/.test(part)).join('.');
}

function validatePropsDoNotContainActionChains(filePath, doc) {
  const eventKeyPattern = /^on[A-Z]/;
  const skipKeys = new Set(['events', 'methods', 'lifecycle', 'watchers']);

  function walkProps(value, component, parts) {
    if (Array.isArray(value)) {
      value.forEach((item, index) => walkProps(item, component, [...parts, `[${index}]`]));
      return;
    }
    if (!isObject(value)) return;

    for (const [key, child] of Object.entries(value)) {
      if (skipKeys.has(key)) continue;
      const nextParts = [...parts, key];
      if (eventKeyPattern.test(key) && isActionChain(child)) {
        const propPath = nextParts.join('.');
        const eventPath = eventPathFromPropPath(nextParts);
        errors.push(
          `${filePath}: ${component.component} ${component.id ?? '<unknown>'} puts an ActionChain in props.${propPath}; move it to events["${eventPath}"]`,
        );
        continue;
      }
      walkProps(child, component, nextParts);
    }
  }

  visit(doc, (item) => {
    if (typeof item.component !== 'string' || !isObject(item.props)) return;
    walkProps(item.props, item, []);
  });
}

function validateWatchers(filePath, doc) {
  if (doc.watchers === undefined) return;
  if (!Array.isArray(doc.watchers)) {
    errors.push(`${filePath}: watchers must be an array when present`);
    return;
  }

  doc.watchers.forEach((watcher, index) => {
    const label = `watchers[${index}]`;
    if (!isObject(watcher)) {
      errors.push(`${filePath}: ${label} must be an object`);
      return;
    }

    const watch = watcher.watch;
    const hasValidWatch =
      (typeof watch === 'string' && watch.trim().length > 0) ||
      (Array.isArray(watch) &&
        watch.length > 0 &&
        watch.every((item) => typeof item === 'string' && item.trim().length > 0));
    const hasValidSourcePath =
      typeof watcher.sourcePath === 'string' && watcher.sourcePath.trim().length > 0;
    if (!hasValidWatch && !hasValidSourcePath) {
      errors.push(
        `${filePath}: ${label} must include watch as a non-empty string/string[] or sourcePath`,
      );
    }

    const hasMethodName =
      typeof watcher.methodName === 'string' && watcher.methodName.trim().length > 0;
    const hasHandler = Array.isArray(watcher.handler) && watcher.handler.length > 0;
    if (watcher.handler !== undefined && !Array.isArray(watcher.handler)) {
      errors.push(`${filePath}: ${label}.handler must be an action array when present`);
    }
    if (watcher.enabled !== false && !hasMethodName && !hasHandler) {
      errors.push(`${filePath}: ${label} must include methodName or a non-empty handler array`);
    }
  });
}

function validateOperationColumns(filePath, doc) {
  for (const table of findComponents(doc, 'Table')) {
    const columns = table.props?.columns;
    if (!Array.isArray(columns)) continue;
    for (const column of columns) {
      if (!isOperationColumn(column)) continue;
      if (!isObject(column.render)) {
        errors.push(
          `${filePath}: Table column titled "操作" must include a SchemaNode render with row action buttons`,
        );
      }
      if (column.fixed !== 'right') {
        errors.push(`${filePath}: Table column titled "操作" must set fixed: "right"`);
      }
      const width = column.width;
      if (
        !(
          (typeof width === 'number' && width >= 96) ||
          (typeof width === 'string' && width.trim().length > 0)
        )
      ) {
        errors.push(`${filePath}: Table column titled "操作" must include a stable width`);
      }
    }
  }
}

function tableColumnLabel(column, index) {
  const title = typeof column?.title === 'string' ? column.title.trim() : '';
  const field = columnFieldName(column);
  return title || field || `#${index}`;
}

function validateTableCellRenderValueControls(filePath, table, column, render, columnIndex) {
  function walk(value, ancestors) {
    if (Array.isArray(value)) {
      value.forEach((item) => walk(item, ancestors));
      return;
    }
    if (!isObject(value)) return;

    if (FORM_VALUE_CONTROL_COMPONENTS.has(value.component)) {
      const hasNamedAncestor = ancestors.some(
        (ancestor) => ancestor.component === 'Form.Item' && hasFormItemName(ancestor),
      );
      if (!hasNamedAncestor) {
        errors.push(
          `${filePath}: Table ${table.id ?? '<unknown>'} column ${tableColumnLabel(column, columnIndex)} renders ${value.component} without a named Form.Item ancestor; editable table cells must use Form.Item.props.name so submit validation receives the value`,
        );
      }
    }

    const nextAncestors = typeof value.component === 'string' ? [...ancestors, value] : ancestors;
    for (const child of childrenOf(value)) walk(child, nextAncestors);
  }

  walk(render, []);
}

function validateTableColumnRenders(filePath, doc) {
  for (const table of findComponents(doc, 'Table')) {
    const columns = table.props?.columns;
    if (!Array.isArray(columns)) continue;
    columns.forEach((column, index) => {
      if (!isObject(column) || !Object.prototype.hasOwnProperty.call(column, 'render')) return;
      const { render } = column;
      if (!isSchemaNode(render)) {
        const detail =
          typeof render === 'string'
            ? 'a string/function expression'
            : `${Array.isArray(render) ? 'an array' : typeof render}`;
        errors.push(
          `${filePath}: Table ${table.id ?? '<unknown>'} column ${tableColumnLabel(column, index)} render must be a SchemaNode object, not ${detail}; stringified render functions are ignored by the engine`,
        );
        return;
      }
      validateTableCellRenderValueControls(filePath, table, column, render, index);
    });
  }
}

function validateSelectUsage(filePath, doc) {
  for (const select of findComponents(doc, 'Select')) {
    const onChangeText = getText(select.events?.onChange);
    if (/\bevent\s*\.\s*value\b/.test(onChangeText)) {
      errors.push(
        `${filePath}: Select ${select.id ?? '<unknown>'} events.onChange reads event.value; Select exposes multi-argument events as event[0] (value) and event[1] (option)`,
      );
    }

    if (select.props?.labelInValue === true) continue;
    const options = select.props?.options;
    if (!Array.isArray(options)) continue;

    function validateOptions(items) {
      items.forEach((option, index) => {
        if (!isObject(option)) return;
        if (Object.prototype.hasOwnProperty.call(option, 'value')) {
          const value = option.value;
          if (isObject(value) || Array.isArray(value)) {
            errors.push(
              `${filePath}: Select ${select.id ?? '<unknown>'} static options[${index}].value must be a primitive value; object values can render as React children and crash table/detail cells`,
            );
          }
        }
        if (Array.isArray(option.options)) validateOptions(option.options);
      });
    }

    validateOptions(options);
  }
}

function validateSystemPickerUsage(filePath, doc) {
  visit(doc, (value) => {
    if (!isObject(value) || !SYSTEM_PICKER_COMPONENTS.has(value.component)) return;
    const props = isObject(value.props) ? value.props : {};
    if (
      value.component === 'DictionaryPicker' &&
      (typeof props.catalogCode !== 'string' || !props.catalogCode.trim())
    ) {
      errors.push(
        `${filePath}: DictionaryPicker ${value.id ?? '<unknown>'} requires props.catalogCode`,
      );
    }
    if (value.component === 'DictionaryPicker') {
      for (const unsupported of [
        'unitCode',
        'includeSubUnits',
        'formula',
        'formulaCode',
        'calcParams',
      ]) {
        if (Object.prototype.hasOwnProperty.call(props, unsupported)) {
          errors.push(
            `${filePath}: DictionaryPicker ${value.id ?? '<unknown>'} does not support props.${unsupported}; system-directory filters belong to UserPicker, UnitPicker, and UnitUserPicker`,
          );
        }
      }
    }
    if (Object.prototype.hasOwnProperty.call(props, 'permissionExpression')) {
      errors.push(
        `${filePath}: ${value.component} ${value.id ?? '<unknown>'} must use props.formula for the server permission expression; permissionExpression is not a picker contract prop`,
      );
    }
    if (props.pageSize !== undefined && !isDynamicRef(props.pageSize)) {
      if (typeof props.pageSize !== 'number' || props.pageSize < 1) {
        errors.push(
          `${filePath}: ${value.component} ${value.id ?? '<unknown>'} props.pageSize must be a positive number`,
        );
      }
    }
  });
}

function isMobilePageDoc(doc) {
  return doc?.surface === 'mobile' || doc?.type === 'mobile';
}

function validateTextAreaUsage(filePath, doc) {
  if (isMobilePageDoc(doc)) return;
  for (const textArea of findComponents(doc, 'TextArea')) {
    errors.push(
      `${filePath}: TextArea component ${textArea.id ?? '<unknown>'} is not registered in desktop page runtime; use component "Input.TextArea"`,
    );
  }
}

function validateButtonIconUsage(filePath, doc) {
  for (const button of findComponents(doc, 'Button')) {
    if (!isObject(button.props) || !Object.prototype.hasOwnProperty.call(button.props, 'icon')) {
      continue;
    }

    const icon = button.props.icon;
    if (icon == null) continue;

    if (typeof icon === 'string') {
      errors.push(
        `${filePath}: Button ${button.id ?? '<unknown>'} props.icon must be an Icon SchemaNode, not string "${icon}"; string icon names render as button text`,
      );
      continue;
    }

    if (!isObject(icon) || !isSchemaNode(icon)) {
      errors.push(
        `${filePath}: Button ${button.id ?? '<unknown>'} props.icon must be a SchemaNode object such as { "component": "Icon", "props": { "name": "PlusOutlined" } }`,
      );
      continue;
    }

    if (icon.component !== 'Icon') {
      errors.push(
        `${filePath}: Button ${button.id ?? '<unknown>'} props.icon uses component "${icon.component}"; use component "Icon" with props.name for Ant Design icons`,
      );
    }
    if (typeof icon.id !== 'string' || !icon.id.trim()) {
      errors.push(
        `${filePath}: Button ${button.id ?? '<unknown>'} props.icon SchemaNode must include its own id`,
      );
    }
  }
}

function validateFormItemRuleDuplicates(filePath, doc) {
  for (const formItem of findComponents(doc, 'Form.Item')) {
    const props = formItem.props;
    if (!isObject(props) || !Array.isArray(props.rules) || props.validateFirst === true) continue;

    const requiredRules = props.rules.filter((rule) => isObject(rule) && rule.required === true);
    if (requiredRules.length === 0) continue;
    const validatorRules = props.rules.filter(
      (rule) => isObject(rule) && rule.validator !== undefined,
    );
    if (validatorRules.length === 0) continue;

    for (const requiredRule of requiredRules) {
      if (typeof requiredRule.message !== 'string' || !requiredRule.message.trim()) continue;
      const requiredMessage = requiredRule.message.trim();
      const duplicatesRequiredMessage = validatorRules.some((rule) =>
        getText(rule.validator ?? rule).includes(requiredMessage),
      );
      if (!duplicatesRequiredMessage) continue;
      errors.push(
        `${filePath}: Form.Item ${formItem.id ?? '<unknown>'} has a required rule and a custom validator that can reject with the same "${requiredMessage}" message; let required handle empty values or set validateFirst: true`,
      );
      break;
    }
  }
}

function validateUnsupportedActionTypes(filePath, doc) {
  const returnActions = findActions(doc, 'return');
  for (let index = 0; index < returnActions.length; index += 1) {
    errors.push(
      `${filePath}: unsupported ActionChain type "return" is ignored by the runtime; use condition branches or throw to stop failure paths`,
    );
  }
}

function childrenOf(node) {
  return Array.isArray(node?.children) ? node.children.filter(isObject) : [];
}

function nodeIdText(node) {
  return `${node?.id ?? ''} ${node?.name ?? ''} ${node?.props?.title ?? ''}`.toLowerCase();
}

function hasDescendant(node, predicate) {
  if (!isObject(node)) return false;
  if (predicate(node)) return true;
  return childrenOf(node).some((child) => hasDescendant(child, predicate));
}

function isTableNode(node) {
  return node?.component === 'Table' || /(^|-)table($|-)|表格|列表/.test(nodeIdText(node));
}

function hasTable(node) {
  return hasDescendant(node, (item) => item.component === 'Table');
}

function isSearchSection(node) {
  return (
    /search|filter|query|搜索|筛选|查询/.test(nodeIdText(node)) ||
    hasDescendant(
      node,
      (item) => item.component === 'Form' && /search|filter|query/.test(nodeIdText(item)),
    )
  );
}

function isToolbarSection(node) {
  return /toolbar|list-actions|table-actions|工具栏|操作区/.test(nodeIdText(node));
}

function isTableSection(node) {
  return isTableNode(node) || hasTable(node);
}

function isHorizontalContainer(node) {
  if (node?.component === 'Flex') return node.props?.vertical !== true;
  if (node?.component === 'Container') {
    return node.props?.direction === 'row' || node.props?.direction === 'row-reverse';
  }
  return false;
}

function hasFullWidthOrFlex(node) {
  const style = node?.props?.style;
  if (!isObject(style)) return false;
  return (
    style.width === '100%' ||
    style.flex !== undefined ||
    style.flexGrow !== undefined ||
    style.alignSelf === 'stretch'
  );
}

function styleOf(node) {
  return isObject(node?.props?.style) ? node.props.style : {};
}

function hasFullPageHeight(node) {
  const style = styleOf(node);
  return style.height === '100%' || style.height === '100vh';
}

function hasOverflowHidden(node) {
  const style = styleOf(node);
  return style.overflow === 'hidden' || style.overflowY === 'hidden';
}

function hasColumnFlexShell(node) {
  const style = styleOf(node);
  return style.display === 'flex' && style.flexDirection === 'column';
}

function semanticBodyStyleOf(node) {
  return isObject(node?.props?.styles?.body) ? node.props.styles.body : {};
}

function hasCardBodyFlexShell(node) {
  const style = semanticBodyStyleOf(node);
  return (
    style.display === 'flex' &&
    style.flexDirection === 'column' &&
    (style.height === '100%' || style.flex !== undefined || style.flexGrow !== undefined) &&
    (style.minHeight === 0 || style.minHeight === '0') &&
    (style.overflow === 'hidden' || style.overflowY === 'hidden')
  );
}

function hasFlexFillStyle(node) {
  const style = styleOf(node);
  return style.flex !== undefined || style.flexGrow !== undefined || style.height === '100%';
}

function hasStableRemainingFlex(node) {
  const style = styleOf(node);
  if (style.flex === '1 1 0%' || style.flex === '1 1 0') return true;
  const flexGrowOk = style.flexGrow === 1 || style.flexGrow === '1';
  const flexBasisOk = style.flexBasis === 0 || style.flexBasis === '0' || style.flexBasis === '0%';
  return flexGrowOk && flexBasisOk;
}

function hasExplicitFullHeight(node) {
  return styleOf(node).height === '100%';
}

function hasMinHeightZero(node) {
  const style = styleOf(node);
  return style.minHeight === 0 || style.minHeight === '0';
}

function findTableRegions(node) {
  const regions = [];
  visit(node, (item) => {
    if (item === node || item.component === 'Table' || item.component === 'Card') return;
    if (hasTable(item)) regions.push(item);
  });
  return regions;
}

function validateListLayout(filePath, doc) {
  const root = doc.body;
  if (!isObject(root)) return;
  const topChildren = childrenOf(root);
  const topSearch = topChildren.filter(isSearchSection);
  const topToolbar = topChildren.filter((node) => isToolbarSection(node) && !hasTable(node));
  const topTable = topChildren.filter(isTableSection);
  const hasListSections = topSearch.length + topToolbar.length + topTable.length >= 2;

  if (isHorizontalContainer(root) && hasListSections) {
    errors.push(
      `${filePath}: list page root layout must be vertical; search, toolbar, and table sections must not be horizontal siblings`,
    );
  }
  if (findComponents(doc.body, 'Table').length > 0) {
    if (!hasFullPageHeight(root)) {
      errors.push(
        `${filePath}: list page root must set style.height to "100%" or "100vh" so the table can fill the page`,
      );
    }
    if (!hasOverflowHidden(root)) {
      errors.push(
        `${filePath}: list page root must hide outer overflow; the table panel should own scrolling`,
      );
    }
  }

  for (const child of topChildren) {
    const nested = childrenOf(child);
    const hasHorizontalListSections =
      isHorizontalContainer(child) &&
      nested.filter(
        (node) => isSearchSection(node) || isToolbarSection(node) || isTableSection(node),
      ).length >= 2;
    if (hasHorizontalListSections) {
      errors.push(
        `${filePath}: list page must not place search, toolbar, and table sections in a horizontal sub-layout`,
      );
    }
  }

  if (topToolbar.length > 0 && topTable.length > 0) {
    errors.push(
      `${filePath}: list page toolbar must be inside the table card/panel, not a standalone top-level section`,
    );
  }

  const tableCards = findComponents(doc.body, 'Card').filter((node) => hasTable(node));
  if (findComponents(doc.body, 'Table').length > 0 && tableCards.length === 0) {
    errors.push(`${filePath}: list page Table must be wrapped by a full-width table Card/panel`);
  }
  for (const tableCard of tableCards) {
    if (!hasFullWidthOrFlex(tableCard)) {
      errors.push(
        `${filePath}: list page table Card/panel must be full-width or flex to fill the main area`,
      );
    }
    if (!hasDescendant(tableCard, isToolbarSection)) {
      errors.push(
        `${filePath}: list page table Card/panel must contain the table toolbar above the Table`,
      );
    }
    if (!hasColumnFlexShell(tableCard)) {
      errors.push(
        `${filePath}: list page table Card/panel must use style.display: "flex" and flexDirection: "column" so the table region can fill remaining height`,
      );
    }
    if (!hasStableRemainingFlex(tableCard)) {
      errors.push(
        `${filePath}: list page table Card/panel must use flex: "1 1 0%" so table content fills remaining height from a zero basis`,
      );
    }
    if (!hasOverflowHidden(tableCard)) {
      errors.push(`${filePath}: list page table Card/panel must set overflow: "hidden"`);
    }
    if (tableCard.component === 'Card' && !hasCardBodyFlexShell(tableCard)) {
      errors.push(
        `${filePath}: list page table Card must set props.styles.body as a full-height flex column; AntD Card wraps children in ant-card-body`,
      );
    }
    const tableRegions = findTableRegions(tableCard);
    if (tableRegions.length === 0) {
      errors.push(`${filePath}: list page table Card/panel must contain a table region wrapper`);
    }
    for (const tableRegion of tableRegions) {
      if (!hasStableRemainingFlex(tableRegion)) {
        errors.push(`${filePath}: list page table region must use flex: "1 1 0%"`);
      }
      if (!hasMinHeightZero(tableRegion)) {
        errors.push(`${filePath}: list page table region must set minHeight: 0`);
      }
      if (!hasOverflowHidden(tableRegion)) {
        errors.push(`${filePath}: list page table region must set overflow: "hidden"`);
      }
    }
  }

  for (const searchCard of findComponents(doc.body, 'Card').filter(isSearchSection)) {
    if (!hasFullWidthOrFlex(searchCard)) {
      errors.push(`${filePath}: list page search Card must be full-width`);
    }
    const flex = styleOf(searchCard).flex;
    if (flex !== '0 0 auto') {
      errors.push(
        `${filePath}: list page search Card must not consume table height; use flex: "0 0 auto"`,
      );
    }
  }

  for (const table of findComponents(doc.body, 'Table')) {
    if (table.props?.scroll?.y === undefined) {
      errors.push(
        `${filePath}: list page Table must set props.scroll.y so the table body fills and scrolls within the remaining height`,
      );
    }
    if (!hasFlexFillStyle(table)) {
      errors.push(`${filePath}: list page Table must flex or set height to fill its table region`);
    }
    if (!hasStableRemainingFlex(table)) {
      errors.push(`${filePath}: list page Table must set props.style.flex to "1 1 0%"`);
    }
    if (!hasExplicitFullHeight(table)) {
      errors.push(
        `${filePath}: list page Table must set props.style.height to "100%"; AntD Table keeps natural content height without it`,
      );
    }
    if (!hasMinHeightZero(table)) {
      errors.push(`${filePath}: list page Table must set props.style.minHeight to 0`);
    }
    if (!hasOverflowHidden(table)) {
      errors.push(`${filePath}: list page Table must set props.style.overflow to "hidden"`);
    }
  }
}

function validateTimelineUsage(filePath, doc, { isTimelineSensitive = false } = {}) {
  if (!isTimelineSensitive || !hasTimelineIntent(doc)) return;
  if (findComponents(doc, 'Timeline').length === 0) {
    errors.push(
      `${filePath}: pages with latest activity, logs, update records, progress, or approval opinions should use Timeline`,
    );
  }
}

function validateEmbeddedFormActions(filePath, doc, { isEmbeddedForm = false } = {}) {
  if (!isEmbeddedForm) return;
  for (const button of findComponents(doc.body ?? [], 'Button')) {
    if (buttonLooksLikeFormAction(button)) {
      errors.push(
        `${filePath}: form pages embedded in Modal/Drawer through Model should not include visible save/cancel/submit buttons in the form body; use parent Modal footer + callModuleMethod instead`,
      );
    }
  }
}

function hasNamedFormItems(form) {
  return hasDescendant(form, (item) => {
    if (item.component !== 'Form.Item' || !isObject(item.props)) return false;
    return typeof item.props.name === 'string' && item.props.name.trim().length > 0;
  });
}

function callMethodParams(action) {
  return isObject(action?.params) ? action.params : undefined;
}

function isEmptyObjectParam(value) {
  if (isObject(value) && Object.keys(value).length === 0) return true;
  if (typeof value !== 'string') return false;
  return /^\s*(\{\{\s*)?\{\s*\}(\s*\}\})?\s*$/.test(value);
}

function getTextWithObjectKeys(value) {
  if (isObject(value)) return `${JSON.stringify(value)} ${getText(value)}`;
  return getText(value);
}

function queryCallPassesSubmittedSearchValues(action) {
  const params = callMethodParams(action);
  if (!params || !Object.prototype.hasOwnProperty.call(params, 'filters')) return false;
  if (!Object.prototype.hasOwnProperty.call(params, 'pagination')) return false;
  const filtersText = getTextWithObjectKeys(params.filters);
  const paginationText = getTextWithObjectKeys(params.pagination);
  return /params\.values\b/.test(filtersText) && /"?pageNo"?\s*:\s*1\b/.test(paginationText);
}

function queryCallPassesResetValues(action) {
  const params = callMethodParams(action);
  if (!params || !Object.prototype.hasOwnProperty.call(params, 'filters')) return false;
  if (!Object.prototype.hasOwnProperty.call(params, 'pagination')) return false;
  const paginationText = getTextWithObjectKeys(params.pagination);
  return isEmptyObjectParam(params.filters) && /"?pageNo"?\s*:\s*1\b/.test(paginationText);
}

function validateListSearchFlow(filePath, doc) {
  const searchForms = findComponents(doc.body, 'Form').filter(
    (form) => isSearchSection(form) && hasNamedFormItems(form),
  );
  if (searchForms.length === 0) return;

  for (const form of searchForms) {
    const hasSubmitSearchButton = hasDescendant(
      form,
      (item) =>
        item.component === 'Button' &&
        /查询|搜索|Search/i.test(getText(item.children)) &&
        item.props?.htmlType === 'submit',
    );
    if (!hasSubmitSearchButton) {
      errors.push(
        `${filePath}: list search Form ${form.id ?? '<unknown>'} must use a search Button with htmlType: "submit" so AntD Form submits named values`,
      );
    }

    visit(form, (item) => {
      if (!FORM_VALUE_CONTROL_COMPONENTS.has(item.component)) return;
      if (isObject(item.props) && Object.prototype.hasOwnProperty.call(item.props, 'value')) {
        errors.push(
          `${filePath}: list search control ${item.id ?? '<unknown>'} should not bind props.value; let Form.Item.props.name collect the value`,
        );
      }
      if (/setState/.test(getText(item.events?.onChange))) {
        errors.push(
          `${filePath}: list search control ${item.id ?? '<unknown>'} should not update filter state from events.onChange; pass Form.events.onFinish event values into handleSearch`,
        );
      }
    });
  }

  const searchEventText = searchForms.map((form) => getText(form.events?.onFinish)).join(' ');
  if (!/handleSearch/.test(searchEventText) || !/event/.test(searchEventText)) {
    errors.push(
      `${filePath}: list search Form with named fields must call handleSearch from events.onFinish and pass AntD Form values from event`,
    );
  }

  const handleSearchText = getText(doc.methods?.handleSearch);
  if (!/filterValues/.test(handleSearchText) || !/query/.test(handleSearchText)) {
    errors.push(
      `${filePath}: methods.handleSearch must store search values in state.filterValues and call query`,
    );
  }
  const handleSearchQueryCalls = findCallMethodActions(doc.methods?.handleSearch, 'query');
  if (
    handleSearchQueryCalls.length > 0 &&
    !handleSearchQueryCalls.some(queryCallPassesSubmittedSearchValues)
  ) {
    errors.push(
      `${filePath}: methods.handleSearch must call query with explicit params.filters from params.values and pagination.pageNo = 1; do not call query with no params after setState because state updates are async and the first click will use stale filters`,
    );
  }

  const queryText = getText(doc.methods?.query);
  if (!/params\.filters/.test(queryText) || !/state\.filterValues/.test(queryText)) {
    errors.push(
      `${filePath}: methods.query must merge params.filters with state.filterValues before callGateway`,
    );
  }

  const resetText = `${getText(doc.methods?.handleReset)} ${getText(doc.body)}`;
  if (!/resetForm/.test(resetText) || !/filterValues/.test(getText(doc.methods?.handleReset))) {
    errors.push(
      `${filePath}: list reset action must reset the search Form and clear state.filterValues before querying`,
    );
  }
  const handleResetQueryCalls = findCallMethodActions(doc.methods?.handleReset, 'query');
  if (handleResetQueryCalls.length > 0 && !handleResetQueryCalls.some(queryCallPassesResetValues)) {
    errors.push(
      `${filePath}: methods.handleReset must call query with explicit params.filters = {} and pagination.pageNo = 1; do not call query with no params after clearing state because the first reset will use stale filters`,
    );
  }
}

function validateDeleteConfirmations(filePath, doc) {
  for (const { node: button, ancestors } of findComponentsWithAncestors(doc.body, 'Button')) {
    const label = getText(button.children).trim();
    if (!/删除/.test(label)) continue;
    const eventText = getText(button.events);
    if (!/handleDelete|delete|删除|callGateway/.test(eventText)) continue;
    const wrappedByPopconfirm = ancestors.some((ancestor) => ancestor.component === 'Popconfirm');
    const hasConfirmAction = findActions(button.events, 'confirm').length > 0;
    if (!wrappedByPopconfirm && !hasConfirmAction) {
      errors.push(
        `${filePath}: visible delete buttons must use Popconfirm (preferred) or a confirm action before executing deletion`,
      );
    }
  }

  for (const popconfirm of findComponents(doc.body, 'Popconfirm')) {
    const text = getText(popconfirm);
    if (!/删除/.test(text)) continue;
    if (!Array.isArray(popconfirm.events?.onConfirm) || popconfirm.events.onConfirm.length === 0) {
      errors.push(`${filePath}: delete Popconfirm must execute deletion from events.onConfirm`);
    }
  }
}

function validateFormActionRefs(filePath, doc) {
  const formIds = new Set(
    findComponents(doc, 'Form')
      .map((form) => (typeof form.id === 'string' ? form.id.trim() : ''))
      .filter(Boolean),
  );

  for (const actionType of ['validate', 'resetForm', 'setFormField']) {
    for (const action of findActions(doc, actionType)) {
      const formRef = typeof action.formRef === 'string' ? action.formRef.trim() : '';
      if (!formRef) {
        errors.push(`${filePath}: ${actionType}.formRef must target a same-page Form.id`);
        continue;
      }
      if (isDynamicRef(formRef)) continue;
      if (!formIds.has(formRef)) {
        errors.push(
          `${filePath}: ${actionType}.formRef "${formRef}" does not match any same-page Form.id; form actions cannot update or reset the form`,
        );
      }
    }
  }
}

function validateBatchDeleteWiring(filePath, doc) {
  if (!hasMethod(doc, 'handleBatchDelete')) return;
  const methodText = getText(doc.methods.handleBatchDelete);
  const sendsGenericIds = /\{\s*ids\s*:/.test(methodText);
  const sendsKeysWithoutRows =
    /selectedRowKeys/.test(methodText) && !/selectedRows/.test(methodText);
  if (sendsGenericIds || sendsKeysWithoutRows) {
    errors.push(
      `${filePath}: batch delete should not send generic { ids } / selectedRowKeys by default; ordinary CRUD should omit batch delete, and explicit metadata batch delete should send primary-key object rows such as [{ userCode }]`,
    );
  }
}

function methodNames(doc) {
  return isObject(doc.methods) ? Object.keys(doc.methods) : [];
}

function hasMethod(doc, name) {
  return (
    isObject(doc.methods) && isObject(doc.methods[name]) && Array.isArray(doc.methods[name].body)
  );
}

function validateGatewayActionMethod(filePath, action, apiMethodsById, actionType) {
  const actionMethod = normalizeHttpMethod(action.method);
  if (action.method !== undefined && !actionMethod) {
    errors.push(`${filePath}: ${actionType}.method must be one of ${[...HTTP_METHODS].join(', ')}`);
  }

  if (action.data !== undefined && !actionMethod) {
    errors.push(
      `${filePath}: ${actionType} with data must set method explicitly to POST or PUT; otherwise the request body is not sent`,
    );
  } else if (action.data !== undefined && !HTTP_BODY_METHODS.has(actionMethod)) {
    errors.push(
      `${filePath}: ${actionType}.data is only sent for POST/PUT; use params for GET/DELETE or change method to POST/PUT`,
    );
  }

  const gatewayFileId = typeof action.gatewayFileId === 'string' ? action.gatewayFileId : '';
  const apiMethod = !isDynamicRef(gatewayFileId) ? apiMethodsById.get(gatewayFileId) : undefined;

  if (apiMethod) {
    if (!actionMethod && apiMethod.method !== 'GET') {
      errors.push(
        `${filePath}: ${actionType}.gatewayFileId "${gatewayFileId}" targets a ${apiMethod.method} API; set method: "${apiMethod.method}" because ${actionType} defaults to GET`,
      );
    } else if (actionMethod && actionMethod !== apiMethod.method) {
      errors.push(
        `${filePath}: ${actionType}.gatewayFileId "${gatewayFileId}" uses method "${actionMethod}" but target API is "${apiMethod.method}"`,
      );
    }
    return;
  }
}

function validateBrowserOnlyExcelDownloads(filePath, doc) {
  const text = getText(doc);
  if (
    /data:application\/vnd\.ms-excel/i.test(text) ||
    /data:application\/vnd\.openxmlformats-officedocument\.spreadsheetml\.sheet/i.test(text)
  ) {
    errors.push(
      `${filePath}: Excel export must use a Gateway file API through downloadGateway; do not generate browser-only data-uri Excel downloads`,
    );
  }
}

function validateDateExpressionUsage(filePath, doc) {
  const bareDayjsPattern = /(^|[^.$\w])dayjs\s*\(/;

  visit(doc, (item) => {
    for (const [key, value] of Object.entries(item)) {
      if (typeof value !== 'string') continue;
      if (!bareDayjsPattern.test(value)) continue;
      errors.push(
        `${filePath}: expression field "${key}" uses bare dayjs(); use utils.dayjs(...) in page JSON expressions`,
      );
    }
  });
}

function validatePage(filePath, doc, { apiMethodsById = new Map() } = {}) {
  if (!isObject(doc)) {
    errors.push(`${filePath}: page must be a JSON object`);
    return;
  }
  if (doc.type === 'api-gateway') return;
  if (doc.workspace !== undefined) {
    const value = doc.workspace;
    if (!isObject(value)) errors.push(`${filePath}: workspace must be an object`);
    else if (
      value.dirty !== undefined &&
      typeof value.dirty !== 'boolean' &&
      !(typeof value.dirty === 'string' && /^\s*\{\{[\s\S]*\}\}\s*$/.test(value.dirty)) &&
      !(
        isObject(value.dirty) &&
        (value.dirty.type === 'JSExpression' || value.dirty.__type === 'JSExpression')
      )
    ) {
      errors.push(`${filePath}: workspace.dirty must be a boolean or a full expression`);
    }
  }

  validateLocodeId(filePath, 'page id', doc.id);
  if (typeof doc.name !== 'string' || !doc.name.trim())
    errors.push(`${filePath}: missing string name`);
  if (!('body' in doc)) errors.push(`${filePath}: missing body`);
  if (doc.dialogs !== undefined && !Array.isArray(doc.dialogs)) {
    errors.push(`${filePath}: dialogs must be an array when present`);
  }
  validateComponentIds(filePath, doc);
  validateStyleObjects(filePath, doc);
  validateTablePagination(filePath, doc);
  validateListPaginationState(filePath, doc);
  validateAntdCompatibility(filePath, doc);
  validateCallModuleMethodTargets(filePath, doc);
  validateFormItemCollectionNames(filePath, doc);
  validateTableColumnRenders(filePath, doc);
  validateSelectUsage(filePath, doc);
  validateSystemPickerUsage(filePath, doc);
  validateTextAreaUsage(filePath, doc);
  validateButtonIconUsage(filePath, doc);
  validateDateExpressionUsage(filePath, doc);
  validateFormItemRuleDuplicates(filePath, doc);
  validateUnsupportedActionTypes(filePath, doc);
  validateBrowserOnlyExcelDownloads(filePath, doc);
  validateFormActionRefs(filePath, doc);
  validatePropsDoNotContainActionChains(filePath, doc);
  validateWatchers(filePath, doc);
  validateOperationColumns(filePath, doc);

  for (const name of methodNames(doc)) {
    if (!Array.isArray(doc.methods[name].body)) {
      errors.push(`${filePath}: methods.${name}.body must be an array`);
    }
  }

  for (const action of findActions(doc, 'callGateway')) {
    validateLocodeId(filePath, 'callGateway.gatewayFileId', action.gatewayFileId, {
      allowDynamic: true,
    });
    validateGatewayActionMethod(filePath, action, apiMethodsById, 'callGateway');
  }

  for (const action of findActions(doc, 'downloadGateway')) {
    validateLocodeId(filePath, 'downloadGateway.gatewayFileId', action.gatewayFileId, {
      allowDynamic: true,
    });
    validateGatewayActionMethod(filePath, action, apiMethodsById, 'downloadGateway');
  }

  for (const model of findComponents(doc, 'Model')) {
    if (!isObject(model.props)) {
      errors.push(`${filePath}: Model component must include props.fileId`);
    } else {
      validateLocodeId(filePath, 'Model.props.fileId', model.props.fileId, { allowDynamic: true });
    }
    validateModelEventNames(filePath, model);
  }

  const roleText = `${path.basename(filePath)} ${doc.id ?? ''} ${doc.name ?? ''}`.toLowerCase();
  const isList = roleText.includes('list') || roleText.includes('列表');
  const isForm = roleText.includes('form') || roleText.includes('表单');
  const isDetail = roleText.includes('detail') || roleText.includes('详情');
  const isDashboard =
    roleText.includes('dashboard') || roleText.includes('看板') || roleText.includes('工作台');
  validateTimelineUsage(filePath, doc, { isTimelineSensitive: isDetail || isDashboard });

  if (isList) {
    validateListLayout(filePath, doc);
    validateListSearchFlow(filePath, doc);
    validateListSorterFlow(filePath, doc);
    validateDeleteConfirmations(filePath, doc);
    validateBatchDeleteWiring(filePath, doc);
    const routeNavigation = hasRouteNavigation(doc);
    if (!hasMethod(doc, 'query')) errors.push(`${filePath}: list page should define methods.query`);
    if (!isObject(doc.state) || !('tableData' in doc.state)) {
      errors.push(`${filePath}: list page should define state.tableData`);
    }
    if (!routeNavigation) {
      if (!Array.isArray(doc.dialogs) || doc.dialogs.length === 0) {
        errors.push(
          `${filePath}: list page should define dialogs for embedded form/detail modules, unless it uses navigate for route-jump pages`,
        );
      }
      if (findComponents(doc.dialogs ?? [], 'Model').length === 0) {
        errors.push(`${filePath}: list page dialogs should contain Model components`);
      }
    }
  }

  if (isForm) {
    if (!hasMethod(doc, 'handleSubmit'))
      errors.push(`${filePath}: form page should define methods.handleSubmit`);
    validateMethodUsesPageParam(filePath, doc, 'loadDetail', 'form edit');
    const submitActions = hasMethod(doc, 'handleSubmit')
      ? findActions(doc.methods.handleSubmit, 'callGateway')
      : [];
    if (submitActions.length === 0) {
      errors.push(`${filePath}: form page handleSubmit should call a Gateway API`);
    }
  }

  if (isDetail) {
    const keys = pageParamKeys(doc);
    if (keys.length === 0) {
      errors.push(`${filePath}: detail page should accept a primary key param such as userCode`);
    }
    if (!hasMethod(doc, 'fetchDetail') && !hasMethod(doc, 'loadDetail')) {
      errors.push(`${filePath}: detail page should define fetchDetail or loadDetail`);
    }
    validateMethodUsesPageParam(filePath, doc, 'fetchDetail', 'detail');
    validateMethodUsesPageParam(filePath, doc, 'loadDetail', 'detail');
  }
}

function validateRouteNavigationParams(filePath, doc, pagesById) {
  const routeMethods = [
    ['handleEditRow', 'edit'],
    ['handleViewDetail', 'detail'],
  ];

  for (const [methodName, label] of routeMethods) {
    if (!hasMethod(doc, methodName)) continue;
    for (const action of findActions(doc.methods[methodName], 'navigate')) {
      const targetId = navigateTargetId(action);
      if (!targetId || isDynamicRef(targetId)) continue;
      const target = pagesById.get(targetId);
      if (!target) continue;
      const targetKeys = pageParamKeys(target.doc);
      if (targetKeys.length !== 1) continue;

      const key = targetKeys[0];
      const queryPayload = navigateQueryPayload(action);
      const paramsPayload = navigateParamsPayload(action);
      if (!isObject(queryPayload) || !(key in queryPayload)) {
        errors.push(
          `${filePath}: methods.${methodName} route ${label} jump to ${targetId} must pass primary key query "${key}" for the URL`,
        );
      }
      if (!isObject(paramsPayload) || !(key in paramsPayload)) {
        errors.push(
          `${filePath}: methods.${methodName} route ${label} jump to ${targetId} must also pass primary key params "${key}" so the target page can read params.${key}`,
        );
      }

      const payloads = [queryPayload, paramsPayload].filter(isObject);
      for (const payload of payloads) {
        if (!(key in payload)) continue;
        const valueText = getText(payload[key]);
        if (new RegExp(`params\\.record\\.${escapeRegExp(key)}\\b`).test(valueText)) continue;
        errors.push(
          `${filePath}: methods.${methodName} must pass "${key}" from params.record.${key}, not a different key or empty value`,
        );
      }
    }
  }
}

const files = walkJsonFiles(rootPath);
let pageCount = 0;
const pageIds = new Map();
const pages = [];
const apiMethodsById = new Map();

for (const file of files) {
  const doc = readJson(file);
  if (!doc) continue;
  if (isObject(doc) && doc.type === 'api-gateway') {
    const method = getApiHttpMethod(doc);
    if (method && typeof doc.id === 'string' && doc.id.trim()) {
      apiMethodsById.set(doc.id, { file, method });
    }
    continue;
  }
  if (isObject(doc) && ('body' in doc || 'methods' in doc || 'dialogs' in doc)) {
    pages.push({ file, doc });
  }
}

for (const { file, doc } of pages) {
  pageCount += 1;
  validatePage(file, doc, { apiMethodsById });
  if (typeof doc.id === 'string' && doc.id.trim()) {
    const firstFile = pageIds.get(doc.id);
    if (firstFile) {
      errors.push(`${file}: duplicate page id "${doc.id}" already used by ${firstFile}`);
    } else {
      pageIds.set(doc.id, file);
    }
  }
}

const pagesById = new Map(
  pages
    .filter(({ doc }) => typeof doc.id === 'string' && doc.id.trim())
    .map(({ file, doc }) => [doc.id, { file, doc }]),
);
const embeddedPageIds = new Set();
for (const { doc } of pages) {
  for (const dialog of doc.dialogs ?? []) {
    if (!isObject(dialog) || !['Modal', 'Drawer'].includes(dialog.component)) continue;
    for (const model of findComponents(dialog, 'Model')) {
      const fileId = model.props?.fileId;
      if (typeof fileId === 'string' && !isDynamicRef(fileId)) embeddedPageIds.add(fileId);
    }
  }
}

for (const [pageId, { file, doc }] of pagesById.entries()) {
  const roleText = `${path.basename(file)} ${doc.id ?? ''} ${doc.name ?? ''}`.toLowerCase();
  const isForm = roleText.includes('form') || roleText.includes('表单');
  validateEmbeddedFormActions(file, doc, { isEmbeddedForm: embeddedPageIds.has(pageId) && isForm });
  validateRouteNavigationParams(file, doc, pagesById);
}

if (pageCount === 0) errors.push(`${rootPath}: no page JSON files found`);

if (errors.length > 0) {
  console.error('Validation failed:');
  for (const error of errors) console.error(`- ${error}`);
  process.exit(1);
}

console.log('Validation: script passed');
