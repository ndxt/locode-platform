#!/usr/bin/env node
import fs from 'node:fs';
import path from 'node:path';

const root = process.argv[2];
const errors = [];
const LOCODE_ID_PATTERN = /^(?:[0-9a-f]{12}|[0-9a-f]{8})$/;
const FORM_VALUE_CONTROL_COMPONENTS = new Set([
  'Input',
  'Input.Password',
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
]);
const RELATION_TYPES = new Set(['1:1', '1:N', 'N:1', 'N:N']);
const MENU_STATUSES = new Set(['enabled', 'hidden']);
const MENU_OPEN_MODES = new Set(['internal', 'new-tab']);
const WORKFLOW_NODE_DEFINITIONS = {
  start: { nodeType: 'A' },
  commonly: { nodeType: 'C' },
  auto: { nodeType: 'D' },
  child: { nodeType: 'S' },
  synchro: { nodeType: 'E' },
  end: { nodeType: 'F' },
  branch: { nodeType: 'R', routerType: 'D' },
  parallel: { nodeType: 'R', routerType: 'H' },
  instance: { nodeType: 'R', routerType: 'G' },
  converge: { nodeType: 'R', routerType: 'E' },
  youli: { nodeType: 'R', routerType: 'R' },
};

if (!root) {
  console.error('Usage: node validate-locode-json.mjs <output-root>');
  process.exit(1);
}

const rootPath = path.resolve(root);

function walkJsonFiles(dir) {
  if (!fs.existsSync(dir)) return [];
  const entries = fs.readdirSync(dir, { withFileTypes: true });
  const files = [];
  for (const entry of entries) {
    if (
      entry.name.startsWith('.') ||
      ['node_modules', 'dist', 'build', 'coverage'].includes(entry.name)
    ) {
      continue;
    }
    const fullPath = path.join(dir, entry.name);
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

function isBlank(value) {
  return typeof value !== 'string' || value.trim().length === 0;
}

function isDynamicRef(value) {
  return typeof value === 'string' && value.includes('{{');
}

function validateLocodeId(filePath, label, value, { allowDynamic = false } = {}) {
  if (typeof value !== 'string' || !value.trim()) {
    errors.push(`${filePath}: ${label} must be a string`);
    return;
  }
  if (allowDynamic && isDynamicRef(value)) return;
  if (!LOCODE_ID_PATTERN.test(value)) {
    errors.push(`${filePath}: ${label} must be a 12-character lowercase hex id; legacy 8-character lowercase hex ids are accepted`);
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

function findModels(doc) {
  const models = [];
  visit(doc, (item) => {
    if (item.component === 'Model') models.push(item);
  });
  return models;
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
    findModels(doc)
      .map((model) => (typeof model.id === 'string' ? model.id.trim() : ''))
      .filter(Boolean),
  );

  for (const action of findActions(doc, 'callModuleMethod')) {
    const moduleNodeId =
      typeof action.moduleNodeId === 'string' ? action.moduleNodeId.trim() : '';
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

function findComponents(doc, component) {
  const nodes = [];
  visit(doc, (item) => {
    if (item.component === component) nodes.push(item);
  });
  return nodes;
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

function hasMethod(doc, name) {
  return (
    isObject(doc.methods) && isObject(doc.methods[name]) && Array.isArray(doc.methods[name].body)
  );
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
        `${filePath}: methods.handleTableChange must write params.sorter.field/order into state.sorter.sort/order`,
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
      if (!hasFlexFillStyle(tableRegion)) {
        errors.push(`${filePath}: list page table region must flex to fill remaining height`);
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
    if (styleOf(searchCard).flex !== '0 0 auto') {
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
    if (!hasExplicitFullHeight(table)) {
      errors.push(
        `${filePath}: list page Table must set props.style.height to "100%"; AntD Table keeps natural content height without it`,
      );
    }
    if (!hasMinHeightZero(table)) {
      errors.push(`${filePath}: list page Table must set props.style.minHeight to 0`);
    }
  }
}

function validateTimelineUsage(filePath, doc) {
  const roleText = `${path.basename(filePath)} ${doc.id ?? ''} ${doc.name ?? ''}`.toLowerCase();
  const isTimelineSensitive =
    roleText.includes('detail') ||
    roleText.includes('详情') ||
    roleText.includes('dashboard') ||
    roleText.includes('看板') ||
    roleText.includes('工作台');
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

function validateApi(filePath, doc) {
  if (doc.type !== 'api-gateway') errors.push(`${filePath}: API type must be "api-gateway"`);
  validateLocodeId(filePath, 'API id', doc.id);
  if (typeof doc.name !== 'string' || !doc.name.trim())
    errors.push(`${filePath}: API missing string name`);
  if (!Array.isArray(doc.nodes)) errors.push(`${filePath}: API nodes must be an array`);
  if (!Array.isArray(doc.edges)) errors.push(`${filePath}: API edges must be an array`);
  if (!Array.isArray(doc.nodes) || !Array.isArray(doc.edges)) return;

  const nodeIds = new Set(doc.nodes.map((node) => node?.id).filter(Boolean));
  const startNode = doc.nodes.find((node) => node.kind === 'start');
  const endNode = doc.nodes.find((node) => node.kind === 'end');
  if (!startNode) errors.push(`${filePath}: API missing start node`);
  if (!endNode) errors.push(`${filePath}: API missing end node`);
  if (startNode) {
    const method = startNode.config?.httpMethod;
    const routePath = startNode.config?.path;
    if (!['GET', 'POST', 'PUT', 'PATCH', 'DELETE'].includes(method)) {
      errors.push(`${filePath}: start.config.httpMethod is invalid`);
    }
    if (typeof routePath !== 'string' || !routePath.startsWith('/')) {
      errors.push(`${filePath}: start.config.path must start with /`);
    }
  }
  for (const edge of doc.edges) {
    if (!nodeIds.has(edge.source))
      errors.push(`${filePath}: edge ${edge.id ?? '<unknown>'} has missing source ${edge.source}`);
    if (!nodeIds.has(edge.target))
      errors.push(`${filePath}: edge ${edge.id ?? '<unknown>'} has missing target ${edge.target}`);
  }
  for (const node of doc.nodes) {
    if (node?.kind !== 'query' && node?.kind !== 'update') continue;
    const tableId = node.config?.tableId;
    if (typeof tableId !== 'string' || !tableId.trim()) {
      errors.push(
        `${filePath}: ${node.kind} node ${node.id ?? '<unknown>'} must include config.tableId`,
      );
    } else if (!LOCODE_ID_PATTERN.test(tableId)) {
      errors.push(
        `${filePath}: ${node.kind} node ${node.id ?? '<unknown>'} config.tableId must be a 12-character lowercase hex metadata table id; legacy 8-character lowercase hex ids are accepted`,
      );
    }
  }
}

function validatePage(filePath, doc) {
  validateLocodeId(filePath, 'page id', doc.id);
  if (typeof doc.name !== 'string' || !doc.name.trim())
    errors.push(`${filePath}: page missing string name`);
  if (!('body' in doc)) errors.push(`${filePath}: page missing body`);
  if (doc.dialogs !== undefined && !Array.isArray(doc.dialogs))
    errors.push(`${filePath}: dialogs must be an array`);
  validateStyleObjects(filePath, doc);
  validateAntdCompatibility(filePath, doc);
  validateCallModuleMethodTargets(filePath, doc);
  validateFormItemCollectionNames(filePath, doc);
  validatePropsDoNotContainActionChains(filePath, doc);
  validateWatchers(filePath, doc);
  validateOperationColumns(filePath, doc);
  validateTimelineUsage(filePath, doc);
  const roleText = `${path.basename(filePath)} ${doc.id ?? ''} ${doc.name ?? ''}`.toLowerCase();
  if (roleText.includes('list') || roleText.includes('列表')) {
    validateListLayout(filePath, doc);
    validateListSearchFlow(filePath, doc);
    validateListSorterFlow(filePath, doc);
    validateDeleteConfirmations(filePath, doc);
  }
  for (const action of findActions(doc, 'callGateway')) {
    validateLocodeId(filePath, 'callGateway.gatewayFileId', action.gatewayFileId, {
      allowDynamic: true,
    });
  }
  for (const model of findModels(doc)) {
    if (!isObject(model.props)) {
      errors.push(`${filePath}: Model component must include props.fileId`);
    } else {
      validateLocodeId(filePath, 'Model.props.fileId', model.props.fileId, { allowDynamic: true });
    }
    validateModelEventNames(filePath, model);
  }
}

function looksLikeFlowDocument(filePath, doc) {
  if (!isObject(doc)) return false;
  return filePath.endsWith('.flow.json') || doc.type === 'workflow-flow';
}

function validateFlow(filePath, doc) {
  validateLocodeId(filePath, 'flow document id', doc.id);
  if (typeof doc.name !== 'string' || !doc.name.trim())
    errors.push(`${filePath}: flow document missing string name`);
  if (doc.type !== 'workflow-flow')
    errors.push(`${filePath}: flow document type must be "workflow-flow"`);
  if (!isObject(doc.attrs)) errors.push(`${filePath}: flow attrs must be an object`);
  if (!Array.isArray(doc.nodes)) errors.push(`${filePath}: flow nodes must be an array`);
  if (!Array.isArray(doc.edges)) errors.push(`${filePath}: flow edges must be an array`);
  if (!Array.isArray(doc.nodes) || !Array.isArray(doc.edges)) return;

  const nodeIds = new Set();
  let startCount = 0;
  let endCount = 0;
  for (const [index, node] of doc.nodes.entries()) {
    const nodeLabel = `flow nodes[${index}]`;
    if (!isObject(node)) {
      errors.push(`${filePath}: ${nodeLabel} must be an object`);
      continue;
    }
    if (typeof node.id !== 'string' || !node.id.trim()) {
      errors.push(`${filePath}: ${nodeLabel}.id must be a string`);
    } else if (nodeIds.has(node.id)) {
      errors.push(`${filePath}: duplicate flow node id "${node.id}"`);
    } else {
      nodeIds.add(node.id);
    }
    const definition = WORKFLOW_NODE_DEFINITIONS[node.type];
    if (!definition) {
      errors.push(`${filePath}: ${nodeLabel}.type "${node.type}" is not a known workflow node`);
      continue;
    }
    if (node.type === 'start') startCount += 1;
    if (node.type === 'end') endCount += 1;
    if (typeof node.x !== 'number' || typeof node.y !== 'number') {
      errors.push(`${filePath}: ${nodeLabel}.x and ${nodeLabel}.y must be numbers`);
    }
    if (!isObject(node.properties)) {
      errors.push(`${filePath}: ${nodeLabel}.properties must be an object`);
      continue;
    }
    if (node.properties.nodeType !== definition.nodeType) {
      errors.push(`${filePath}: ${nodeLabel}.properties.nodeType must be "${definition.nodeType}"`);
    }
    if (definition.routerType && node.properties.routerType !== definition.routerType) {
      errors.push(
        `${filePath}: ${nodeLabel}.properties.routerType must be "${definition.routerType}"`,
      );
    }
    if (node.type === 'commonly') {
      if (isBlank(node.properties.optCode))
        errors.push(`${filePath}: ${nodeLabel}.properties.optCode is required`);
      if (isBlank(node.properties.optType))
        errors.push(`${filePath}: ${nodeLabel}.properties.optType is required`);
      const roleType =
        typeof node.properties.roleType === 'string' ? node.properties.roleType.trim() : '';
      if (!roleType) {
        errors.push(`${filePath}: ${nodeLabel}.properties.roleType is required`);
      } else if (roleType === 'EN' && isBlank(node.properties.powerExp)) {
        errors.push(
          `${filePath}: ${nodeLabel}.properties.powerExp is required when roleType is EN`,
        );
      } else if (roleType !== 'NO' && roleType !== 'EN' && isBlank(node.properties.roleCode)) {
        errors.push(
          `${filePath}: ${nodeLabel}.properties.roleCode is required when roleType is ${roleType}`,
        );
      }
    }
  }
  if (startCount !== 1)
    errors.push(`${filePath}: flow document must include exactly one start node`);
  if (endCount < 1) errors.push(`${filePath}: flow document must include at least one end node`);
  for (const [index, edge] of doc.edges.entries()) {
    const edgeLabel = `flow edges[${index}]`;
    if (!isObject(edge)) {
      errors.push(`${filePath}: ${edgeLabel} must be an object`);
      continue;
    }
    if (!nodeIds.has(edge.startNodeId)) {
      errors.push(
        `${filePath}: ${edgeLabel}.startNodeId "${edge.startNodeId}" does not match any flow node`,
      );
    }
    if (!nodeIds.has(edge.endNodeId)) {
      errors.push(
        `${filePath}: ${edgeLabel}.endNodeId "${edge.endNodeId}" does not match any flow node`,
      );
    }
  }
}

function looksLikeDbDocument(filePath, doc) {
  if (!isObject(doc)) return false;
  if (filePath.endsWith('.db.json')) return true;
  return (
    Array.isArray(doc.nodes) &&
    doc.nodes.some((node) => isObject(node) && node.type === 'table' && isObject(node.data))
  );
}

function validateDb(filePath, doc) {
  validateLocodeId(filePath, 'DB document id', doc.id);
  if (typeof doc.name !== 'string' || !doc.name.trim())
    errors.push(`${filePath}: DB document missing string name`);
  if (!Array.isArray(doc.nodes)) errors.push(`${filePath}: DB nodes must be an array`);
  if (!Array.isArray(doc.edges)) errors.push(`${filePath}: DB edges must be an array`);
  if (!Array.isArray(doc.groups)) errors.push(`${filePath}: DB groups must be an array`);
  if (!Array.isArray(doc.nodes) || !Array.isArray(doc.edges)) return;

  const nodeIds = new Set();
  const groupIds = new Set(
    Array.isArray(doc.groups) ? doc.groups.map((group) => group?.id).filter(Boolean) : [],
  );
  for (const node of doc.nodes) {
    if (!isObject(node)) {
      errors.push(`${filePath}: DB node must be an object`);
      continue;
    }
    if (typeof node.id !== 'string' || !node.id.trim()) {
      errors.push(`${filePath}: DB table node missing string id`);
      continue;
    }
    if (!LOCODE_ID_PATTERN.test(node.id)) {
      errors.push(
        `${filePath}: DB table node id "${node.id}" must be a 12-character lowercase hex id; legacy 8-character lowercase hex ids are accepted`,
      );
    }
    if (nodeIds.has(node.id)) errors.push(`${filePath}: duplicate DB table node id "${node.id}"`);
    nodeIds.add(node.id);
    if (node.type !== 'table') errors.push(`${filePath}: DB node ${node.id} type must be "table"`);
    if (
      !isObject(node.position) ||
      typeof node.position.x !== 'number' ||
      typeof node.position.y !== 'number'
    ) {
      errors.push(`${filePath}: DB node ${node.id}.position must include numeric x and y`);
    }
    if (!isObject(node.data)) {
      errors.push(`${filePath}: DB node ${node.id} missing data object`);
      continue;
    }
    if (typeof node.data.tableName !== 'string' || !node.data.tableName.trim()) {
      errors.push(`${filePath}: DB node ${node.id} missing data.tableName`);
    }
    if (node.data.groupId !== undefined && !groupIds.has(node.data.groupId)) {
      errors.push(
        `${filePath}: DB node ${node.id} groupId "${node.data.groupId}" does not match any group`,
      );
    }
    if (!Array.isArray(node.data.columns) || node.data.columns.length === 0) {
      errors.push(`${filePath}: DB node ${node.id} data.columns must be a non-empty array`);
      continue;
    }
    const primaryKeys = node.data.columns.filter(
      (column) => isObject(column) && column.isPrimaryKey === true,
    );
    if (primaryKeys.length === 0)
      errors.push(`${filePath}: DB node ${node.id} should declare a primary key column`);
    for (const column of node.data.columns) {
      if (!isObject(column)) {
        errors.push(`${filePath}: DB node ${node.id} column must be an object`);
        continue;
      }
      if (typeof column.name !== 'string' || !column.name.trim()) {
        errors.push(`${filePath}: DB node ${node.id} column missing string name`);
      }
      if (typeof column.type !== 'string' || !column.type.trim()) {
        errors.push(
          `${filePath}: DB node ${node.id} column ${column.name ?? '<unknown>'} missing string type`,
        );
      }
      if (column.isPrimaryKey === true && column.notNull !== true) {
        errors.push(
          `${filePath}: DB node ${node.id} primary key ${column.name ?? '<unknown>'} must set notNull: true`,
        );
      }
    }
  }
  for (const edge of doc.edges) {
    if (!isObject(edge)) {
      errors.push(`${filePath}: DB edge must be an object`);
      continue;
    }
    if (!nodeIds.has(edge.source))
      errors.push(
        `${filePath}: DB edge ${edge.id ?? '<unknown>'} has missing source ${edge.source}`,
      );
    if (!nodeIds.has(edge.target))
      errors.push(
        `${filePath}: DB edge ${edge.id ?? '<unknown>'} has missing target ${edge.target}`,
      );
    if (edge.data?.relationType !== undefined && !RELATION_TYPES.has(edge.data.relationType)) {
      errors.push(`${filePath}: DB edge ${edge.id ?? '<unknown>'} relationType is invalid`);
    }
  }
}

function looksLikeMenuDocument(filePath, doc) {
  if (!isObject(doc)) return false;
  return (
    filePath.endsWith('.menu.json') || doc.type === 'permission-menu' || Array.isArray(doc.menus)
  );
}

function flattenMenus(items) {
  return items.flatMap((item) => [
    item,
    ...(Array.isArray(item?.children) ? flattenMenus(item.children) : []),
  ]);
}

function validateMenuItem(filePath, item, parentId, ids) {
  if (!isObject(item)) {
    errors.push(`${filePath}: menu item must be an object`);
    return;
  }
  if (typeof item.id !== 'string' || !item.id.trim()) {
    errors.push(`${filePath}: menu item missing string id`);
  } else if (ids.has(item.id)) {
    errors.push(`${filePath}: duplicate menu item id "${item.id}"`);
  } else {
    ids.add(item.id);
  }
  if (item.parentId !== parentId) {
    errors.push(
      `${filePath}: menu ${item.id ?? '<unknown>'} parentId must be ${parentId === null ? 'null' : `"${parentId}"`}`,
    );
  }
  if (typeof item.name !== 'string' || !item.name.trim())
    errors.push(`${filePath}: menu ${item.id ?? '<unknown>'} missing string name`);
  if (typeof item.order !== 'number')
    errors.push(`${filePath}: menu ${item.id ?? '<unknown>'}.order must be a number`);
  if (!MENU_STATUSES.has(item.status))
    errors.push(`${filePath}: menu ${item.id ?? '<unknown>'}.status is invalid`);
  if (typeof item.route !== 'string' || !item.route.startsWith('/'))
    errors.push(`${filePath}: menu ${item.id ?? '<unknown>'}.route must start with /`);
  if (typeof item.component !== 'string')
    errors.push(`${filePath}: menu ${item.id ?? '<unknown>'}.component must be a string`);
  if (typeof item.permission !== 'string')
    errors.push(`${filePath}: menu ${item.id ?? '<unknown>'}.permission must be a string`);
  if (typeof item.visible !== 'boolean')
    errors.push(`${filePath}: menu ${item.id ?? '<unknown>'}.visible must be boolean`);
  if (typeof item.cache !== 'boolean')
    errors.push(`${filePath}: menu ${item.id ?? '<unknown>'}.cache must be boolean`);
  if (typeof item.external !== 'boolean')
    errors.push(`${filePath}: menu ${item.id ?? '<unknown>'}.external must be boolean`);
  if (!MENU_OPEN_MODES.has(item.openMode))
    errors.push(`${filePath}: menu ${item.id ?? '<unknown>'}.openMode is invalid`);
  if (item.status === 'enabled' && item.visible !== true)
    errors.push(
      `${filePath}: menu ${item.id ?? '<unknown>'} enabled status must use visible: true`,
    );
  if (item.status === 'hidden' && item.visible !== false)
    errors.push(
      `${filePath}: menu ${item.id ?? '<unknown>'} hidden status must use visible: false`,
    );
  const hasChildren = Array.isArray(item.children) && item.children.length > 0;
  if (
    !hasChildren &&
    item.external !== true &&
    item.visible === true &&
    typeof item.component === 'string' &&
    !item.component.trim()
  ) {
    errors.push(
      `${filePath}: visible internal leaf menu ${item.id ?? '<unknown>'} must reference a component/page file`,
    );
  }
  if (Array.isArray(item.children)) {
    for (const child of item.children) validateMenuItem(filePath, child, item.id, ids);
  }
}

function validateMenu(filePath, doc) {
  validateLocodeId(filePath, 'menu document id', doc.id);
  if (typeof doc.name !== 'string' || !doc.name.trim())
    errors.push(`${filePath}: menu document missing string name`);
  if (doc.type !== 'permission-menu')
    errors.push(`${filePath}: menu document type must be "permission-menu"`);
  if (!Array.isArray(doc.menus) || doc.menus.length === 0) {
    errors.push(`${filePath}: menus must be a non-empty array`);
    return;
  }
  const ids = new Set();
  for (const item of doc.menus) validateMenuItem(filePath, item, null, ids);
  const knownIds = new Set(
    flattenMenus(doc.menus)
      .map((item) => item.id)
      .filter(Boolean),
  );
  if (Array.isArray(doc.menuRoleGrants)) {
    for (const grant of doc.menuRoleGrants) {
      if (!knownIds.has(grant?.menuId)) {
        errors.push(
          `${filePath}: menuRoleGrant.menuId "${grant?.menuId}" does not match any menu id`,
        );
      }
    }
  }
}

const files = walkJsonFiles(rootPath);
const pages = [];
const apis = [];
const dbs = [];
const menus = [];
const flows = [];

for (const file of files) {
  const doc = readJson(file);
  if (!doc || !isObject(doc)) {
    if (doc !== null) errors.push(`${file}: JSON document must be an object`);
    continue;
  }
  if (looksLikeMenuDocument(file, doc)) {
    menus.push({ file, doc });
  } else if (looksLikeFlowDocument(file, doc)) {
    flows.push({ file, doc });
  } else if (looksLikeDbDocument(file, doc)) {
    dbs.push({ file, doc });
  } else if (doc.type === 'api-gateway' || file.endsWith('.api.json')) {
    apis.push({ file, doc });
  } else if ('body' in doc || 'methods' in doc || 'dialogs' in doc) {
    pages.push({ file, doc });
  }
}

for (const api of apis) validateApi(api.file, api.doc);
for (const page of pages) validatePage(page.file, page.doc);
for (const db of dbs) validateDb(db.file, db.doc);
for (const menu of menus) validateMenu(menu.file, menu.doc);
for (const flow of flows) validateFlow(flow.file, flow.doc);

if (pages.length === 0) errors.push(`${rootPath}: no page JSON files found`);

const apiIds = new Set(apis.map((api) => api.doc.id).filter(Boolean));
const pageIds = new Set(pages.map((page) => page.doc.id).filter(Boolean));
const pagesById = new Map(
  pages
    .filter(({ doc }) => typeof doc.id === 'string' && doc.id.trim())
    .map(({ file, doc }) => [doc.id, { file, doc }]),
);
const tableIds = new Set(
  dbs.flatMap((db) =>
    (Array.isArray(db.doc.nodes) ? db.doc.nodes : [])
      .filter((node) => isObject(node) && node.type === 'table' && typeof node.id === 'string')
      .map((node) => node.id),
  ),
);
const documentIds = new Map();

for (const { file, doc } of [...pages, ...apis, ...dbs, ...menus, ...flows]) {
  if (typeof doc.id !== 'string' || !doc.id.trim()) continue;
  const firstFile = documentIds.get(doc.id);
  if (firstFile) {
    errors.push(`${file}: duplicate document id "${doc.id}" already used by ${firstFile}`);
  } else {
    documentIds.set(doc.id, file);
  }
}

const embeddedPageIds = new Set();
for (const { doc } of pages) {
  for (const dialog of doc.dialogs ?? []) {
    if (!isObject(dialog) || !['Modal', 'Drawer'].includes(dialog.component)) continue;
    for (const model of findModels(dialog)) {
      const fileId = model.props?.fileId;
      if (typeof fileId === 'string' && !isDynamicRef(fileId)) embeddedPageIds.add(fileId);
    }
  }
}

for (const [pageId, { file, doc }] of pagesById.entries()) {
  const roleText = `${path.basename(file)} ${doc.id ?? ''} ${doc.name ?? ''}`.toLowerCase();
  const isForm = roleText.includes('form') || roleText.includes('表单');
  validateEmbeddedFormActions(file, doc, { isEmbeddedForm: embeddedPageIds.has(pageId) && isForm });
}

const flowApprovalPageRefs = new Set();
for (const flow of flows) {
  for (const node of flow.doc.nodes ?? []) {
    if (node?.type !== 'commonly') continue;
    const optCode = node.properties?.optCode;
    if (typeof optCode === 'string' && LOCODE_ID_PATTERN.test(optCode)) {
      flowApprovalPageRefs.add(optCode);
      if (!pageIds.has(optCode)) {
        errors.push(
          `${flow.file}: commonly.properties.optCode "${optCode}" does not match any page id`,
        );
      }
    }
  }
}

for (const page of pages) {
  for (const action of findActions(page.doc, 'callGateway')) {
    const ref = action.gatewayFileId;
    if (typeof ref === 'string' && !isDynamicRef(ref) && !apiIds.has(ref)) {
      errors.push(`${page.file}: callGateway.gatewayFileId "${ref}" does not match any API id`);
    }
  }
  for (const model of findModels(page.doc)) {
    const ref = model.props?.fileId;
    if (typeof ref === 'string' && !isDynamicRef(ref) && !pageIds.has(ref)) {
      errors.push(`${page.file}: Model.props.fileId "${ref}" does not match any page id`);
    }
  }
}

for (const api of apis) {
  for (const node of api.doc.nodes ?? []) {
    if (node?.kind !== 'query' && node?.kind !== 'update') continue;
    const tableId = node.config?.tableId;
    if (
      typeof tableId === 'string' &&
      LOCODE_ID_PATTERN.test(tableId) &&
      tableIds.size > 0 &&
      !tableIds.has(tableId)
    ) {
      errors.push(
        `${api.file}: ${node.kind} node ${node.id ?? '<unknown>'} config.tableId "${tableId}" does not match any DB table node id`,
      );
    }
  }
}

if (flows.length > 0) {
  const hasTodoPage = pages.some(
    ({ file, doc }) => /待办|todo/i.test(path.basename(file)) || /待办|todo/i.test(doc.name ?? ''),
  );
  const hasApprovalHandlingPage = pages.some(
    ({ file, doc }) =>
      /审批处理|approve|approval-handle|handling/i.test(path.basename(file)) ||
      /审批处理|审批办理|approve|approval/i.test(doc.name ?? '') ||
      flowApprovalPageRefs.has(doc.id),
  );
  if (!hasTodoPage) errors.push(`${rootPath}: approval workflow output must include a todo page`);
  if (!hasApprovalHandlingPage)
    errors.push(`${rootPath}: approval workflow output must include an approval handling page`);
}

for (const menu of menus) {
  for (const item of flattenMenus(menu.doc.menus ?? [])) {
    const hasChildren = Array.isArray(item.children) && item.children.length > 0;
    const component = item.component;
    if (
      !hasChildren &&
      item.visible === true &&
      item.external !== true &&
      typeof component === 'string' &&
      LOCODE_ID_PATTERN.test(component) &&
      !pageIds.has(component)
    ) {
      errors.push(
        `${menu.file}: menu ${item.id ?? '<unknown>'} component "${component}" does not match any page id`,
      );
    }
  }
}

if (errors.length > 0) {
  console.error('Validation failed:');
  for (const error of errors) console.error(`- ${error}`);
  process.exit(1);
}

console.log('Validation: script passed');
