#!/usr/bin/env node
import fs from 'node:fs';
import path from 'node:path';

const root = process.argv[2];
const errors = [];
const LOCODE_ID_PATTERN = /^(?:[0-9a-f]{12}|[0-9a-f]{8})$/;
const PC_ONLY_COMPONENTS = new Set([
  'Table',
  'Descriptions',
  'Descriptions.Item',
  'Drawer',
  'Popconfirm',
  'Pagination',
  'Layout',
  'Layout.Header',
  'Layout.Content',
  'Layout.Footer',
  'Layout.Sider',
  'Row',
  'Col',
  'Typography',
  'Typography.Text',
  'Typography.Title',
  'Typography.Paragraph',
]);
const FORM_VALUE_CONTROL_COMPONENTS = new Set([
  'Input',
  'TextArea',
  'Picker',
  'CascadePicker',
  'DatePicker',
  'PickerView',
  'Cascader',
  'CascaderView',
  'CheckList',
  'Checkbox',
  'Checkbox.Group',
  'Radio',
  'Radio.Group',
  'Rate',
  'SearchBar',
  'Selector',
  'Slider',
  'Stepper',
  'Switch',
  'ImageUploader',
  'NumberKeyboard',
  'PasscodeInput',
  'TreeSelect',
  'VirtualInput',
]);
const FUNCTION_PROP_COMPONENTS = new Map([
  ['PullToRefresh', new Set(['onRefresh'])],
  ['InfiniteScroll', new Set(['loadMore'])],
]);
const RECORD_CONTAINER_COMPONENTS = new Set(['Card', 'List.Item']);
const MULTI_ARG_ACTION_EVENT_COMPONENTS = new Set([
  'ActionSheet',
  'Dialog',
  'Modal',
  'SwipeAction',
]);
const MOBILE_VISIBLE_OVERLAY_COMPONENTS = new Set(['ActionSheet', 'Dialog', 'Modal', 'Popup']);
const SEARCH_FILTER_COMPONENTS = new Set([
  'SearchBar',
  'Selector',
  'Picker',
  'CascadePicker',
  'Cascader',
  'DatePicker',
  'CalendarPicker',
  'Radio.Group',
  'Checkbox.Group',
]);
const COMMAND_COLLECTOR_COMPONENTS = new Set(['Popover', 'ActionSheet']);
const LONG_FORM_FIELD_THRESHOLD = 4;
const CRUD_NAVIGATION_METHOD_PATTERN =
  /(?:detail|view|form|edit|create|add|open|navigate|详情|查看|表单|编辑|新增|打开)/i;
const MUTATION_BACK_METHOD_PATTERN =
  /(?:submit|save|delete|remove|toggle|enable|disable|create|update|保存|提交|删除|移除|启用|禁用|新增|更新|修改)/i;
const VALID_ACTION_TYPES = new Set([
  'setState',
  'callMethod',
  'callModuleMethod',
  'fetch',
  'navigate',
  'message',
  'notification',
  'confirm',
  'modal',
  'drawer',
  'validate',
  'resetForm',
  'condition',
  'loop',
  'script',
  'copy',
  'debounce',
  'throttle',
  'batch',
  'emit',
  'callProp',
  'setQuery',
  'download',
  'callGateway',
  'delay',
  'tryCatch',
  'throw',
  'setFormField',
  'openUrl',
]);

if (!root) {
  console.error('Usage: node validate-mobile-json.mjs <output-root>');
  process.exit(1);
}

const rootPath = path.resolve(root);

function isObject(value) {
  return value && typeof value === 'object' && !Array.isArray(value);
}

function walkJsonFiles(targetPath) {
  if (!fs.existsSync(targetPath)) return [];
  const stat = fs.statSync(targetPath);
  if (stat.isFile()) return targetPath.endsWith('.json') ? [targetPath] : [];
  if (!stat.isDirectory()) return [];
  const files = [];
  for (const entry of fs.readdirSync(targetPath, { withFileTypes: true })) {
    if (
      entry.name.startsWith('.') ||
      ['node_modules', 'dist', 'build', 'coverage'].includes(entry.name)
    )
      continue;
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

function visit(value, callback) {
  if (Array.isArray(value)) {
    value.forEach((item) => visit(item, callback));
    return;
  }
  if (!isObject(value)) return;
  callback(value);
  for (const child of Object.values(value)) visit(child, callback);
}

function visitWithPath(value, callback, currentPath = '') {
  if (Array.isArray(value)) {
    value.forEach((item, index) =>
      visitWithPath(item, callback, componentPath(currentPath, `[${index}]`)),
    );
    return;
  }
  if (!isObject(value)) return;
  callback(value, currentPath);
  for (const [key, child] of Object.entries(value))
    visitWithPath(child, callback, componentPath(currentPath, key));
}

function childrenOf(node) {
  const children = node?.children;
  if (Array.isArray(children)) return children;
  if (isObject(children)) return [children];
  return [];
}

function hasDescendant(value, predicate) {
  let found = false;
  visit(value, (item) => {
    if (!found && predicate(item)) found = true;
  });
  return found;
}

function countDescendants(value, predicate) {
  let count = 0;
  visit(value, (item) => {
    if (predicate(item)) count += 1;
  });
  return count;
}

function findDescendant(value, predicate) {
  let found;
  visit(value, (item) => {
    if (!found && predicate(item)) found = item;
  });
  return found;
}

function componentPath(parentPath, key) {
  if (!parentPath) return key;
  if (/^\[\d+\]$/.test(key)) return `${parentPath}${key}`;
  return `${parentPath}.${key}`;
}

function styleOf(node) {
  return {
    ...(isObject(node?.style) ? node.style : {}),
    ...(isObject(node?.props?.style) ? node.props.style : {}),
  };
}

function bodyRoots(doc) {
  if (Array.isArray(doc.body)) return doc.body.filter(isObject);
  if (isObject(doc.body)) return [doc.body];
  return [];
}

function normalizedCssValue(value) {
  if (typeof value === 'number') return String(value);
  if (typeof value !== 'string') return '';
  return value.trim().toLowerCase();
}

function isFlexColumn(style) {
  return (
    normalizedCssValue(style.display) === 'flex' &&
    normalizedCssValue(style.flexDirection) === 'column'
  );
}

function hasViewportHeight(style) {
  const values = [style.height, style.minHeight, style.maxHeight].map(normalizedCssValue);
  return values.some((value) => /\b(100)?(?:dvh|vh|svh|lvh)\b/.test(value));
}

function hasHiddenOverflow(style) {
  return ['hidden', 'clip'].includes(normalizedCssValue(style.overflow));
}

function hasScrollableOverflow(style) {
  return ['auto', 'scroll'].some(
    (value) =>
      normalizedCssValue(style.overflow) === value || normalizedCssValue(style.overflowY) === value,
  );
}

function hasZeroMinHeight(style) {
  return normalizedCssValue(style.minHeight) === '0';
}

function hasFlexGrow(style) {
  const flex = normalizedCssValue(style.flex);
  if (flex.startsWith('1')) return true;
  return Number(style.flexGrow) > 0;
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
      } else if (usedIds.has(value.id)) {
        errors.push(
          `${filePath}: duplicate component id "${value.id}" at ${currentPath}, first used at ${usedIds.get(value.id)}`,
        );
      } else {
        usedIds.set(value.id, currentPath || '<root>');
      }
    }
    for (const [key, child] of Object.entries(value))
      walkComponent(child, componentPath(currentPath, key));
  }
  walkComponent(doc, '');
}

function validateNoPcOnlyComponents(filePath, doc) {
  visit(doc, (item) => {
    if (
      typeof item.component === 'string' &&
      (PC_ONLY_COMPONENTS.has(item.component) || item.component.startsWith('Typography.'))
    ) {
      errors.push(
        `${filePath}: mobile page must not use PC-only component ${item.component}; use List.Item text props, Ellipsis, plain scalar children, or Tag/Badge instead`,
      );
    }
  });
}

function validateNoActionChainsInProps(filePath, doc) {
  visit(doc, (item) => {
    if (!isObject(item.props)) return;
    const functionProps = FUNCTION_PROP_COMPONENTS.get(item.component);
    for (const [key, value] of Object.entries(item.props)) {
      if (/^on[A-Z]/.test(key) && Array.isArray(value)) {
        if (functionProps?.has(key)) {
          errors.push(
            `${filePath}: ${item.component}.props.${key} is a function prop; bind it to a Promise-safe page method expression instead of an ActionChain array`,
          );
          continue;
        }
        errors.push(
          `${filePath}: ${item.component ?? '<node>'}.props.${key} contains an ActionChain; put it under events.${key}`,
        );
      }
    }
  });
}

function isExpressionString(value) {
  return typeof value === 'string' && /^\s*\{\{[\s\S]*\}\}\s*$/.test(value);
}

function expressionBody(value) {
  if (!isExpressionString(value)) return '';
  return value
    .trim()
    .replace(/^\{\{\s*/, '')
    .replace(/\s*\}\}$/, '');
}

function hasSchemaObjectKeys(expression) {
  return /(?:^|[\s{,;([])['"]?(?:component|props|events|children)['"]?\s*:/m.test(expression);
}

function looksLikeComponentTreeExpression(value) {
  const body = expressionBody(value);
  if (!body) return false;
  if (!hasSchemaObjectKeys(body)) return false;
  return (
    /\.map\s*\(/.test(body) ||
    /return\s*\{/.test(body) ||
    /\[\s*\{/.test(body) ||
    /^\s*\{/.test(body)
  );
}

function containsEventReference(value) {
  const body = expressionBody(value);
  if (!body) return false;
  return /(^|[^\w$])event(?![\w$])/.test(body);
}

function containsEventActionReference(value) {
  if (isExpressionString(value)) {
    return /(^|[^\w$])event\s*\.\s*action\b/.test(expressionBody(value));
  }
  if (Array.isArray(value)) return value.some(containsEventActionReference);
  if (!isObject(value)) return false;
  return Object.values(value).some(containsEventActionReference);
}

function isAlwaysVisible(value) {
  if (value === true) return true;
  if (!isExpressionString(value)) return false;
  return expressionBody(value).trim() === 'true';
}

function validateNoDynamicComponentTreesInChildren(filePath, doc) {
  visitWithPath(doc, (item, currentPath) => {
    if (typeof item.component !== 'string') return;
    if (!looksLikeComponentTreeExpression(item.children)) return;
    errors.push(
      `${filePath}: ${currentPath || '<root>'}.children returns component objects from an expression; use a literal SchemaNode child with node.loop for repeated records instead of children map/render expressions`,
    );
  });
}

function looksLikeFunctionExpression(value) {
  const body = expressionBody(value).trim();
  return /=>/.test(body) || /^function\b/.test(body);
}

function validatePickerChildren(filePath, doc) {
  visitWithPath(doc, (item, currentPath) => {
    if (item.component !== 'Picker') return;
    if (item.children === undefined || item.children === null) return;
    if (looksLikeFunctionExpression(item.children)) return;
    errors.push(
      `${filePath}: ${currentPath || item.id || 'Picker'}.children is not a render function; Ant Design Mobile Picker.children is callable, so do not put scalar display text there. Use Selector/Radio.Group for small enum fields, or omit children and control Picker.visible from state.`,
    );
  });
}

function validateNoEventInRenderExpressions(filePath, doc) {
  function checkValue(value, label) {
    if (isExpressionString(value)) {
      if (containsEventReference(value)) {
        errors.push(
          `${filePath}: ${label} reads event in a render-time expression; event is only available inside events.* ActionChains`,
        );
      }
      return;
    }
    if (Array.isArray(value)) {
      value.forEach((item, index) => checkValue(item, `${label}[${index}]`));
      return;
    }
    if (!isObject(value)) return;
    for (const [key, child] of Object.entries(value)) {
      if (key === 'events') continue;
      checkValue(child, `${label}.${key}`);
    }
  }

  visitWithPath(doc, (item, currentPath) => {
    if (typeof item.component !== 'string') return;
    const label = currentPath || item.id || item.component;
    checkValue(item.props, `${label}.props`);
    checkValue(item.style, `${label}.style`);
    checkValue(item.className, `${label}.className`);
    checkValue(item.if, `${label}.if`);
    checkValue(item.show, `${label}.show`);
    if (isExpressionString(item.children)) checkValue(item.children, `${label}.children`);
    if (isObject(item.loop)) {
      checkValue(item.loop.data, `${label}.loop.data`);
      checkValue(item.loop.key, `${label}.loop.key`);
    }
  });
}

function validateMultiArgumentActionEvents(filePath, doc) {
  visitWithPath(doc, (item, currentPath) => {
    if (!MULTI_ARG_ACTION_EVENT_COMPONENTS.has(item.component)) return;
    if (!Array.isArray(item.events?.onAction)) return;
    if (!containsEventActionReference(item.events.onAction)) return;
    errors.push(
      `${filePath}: ${currentPath || item.id || item.component}.events.onAction uses event.action; ${item.component}.onAction has multiple runtime arguments, so use event[0] and event[0].key`,
    );
  });
}

function validateMobileOverlayDialogs(filePath, doc) {
  if (!Array.isArray(doc.dialogs)) return;
  doc.dialogs.forEach((dialog, index) => {
    if (!isObject(dialog) || !MOBILE_VISIBLE_OVERLAY_COMPONENTS.has(dialog.component)) return;
    if (isAlwaysVisible(dialog.props?.visible)) return;
    errors.push(
      `${filePath}: dialogs[${index}] ${dialog.component} ${dialog.id ?? '<unknown>'} must not rely on visible false/state binding inside top-level dialogs; put mobile overlays in body with state-bound visible, or set props.visible true while mounted and control mounting with modal actions`,
    );
  });
}

function validateFunctionPropWiring(filePath, doc) {
  visit(doc, (item) => {
    const functionProps = FUNCTION_PROP_COMPONENTS.get(item.component);
    if (!functionProps) return;

    for (const propName of functionProps) {
      if (isObject(item.events) && Object.prototype.hasOwnProperty.call(item.events, propName)) {
        errors.push(
          `${filePath}: ${item.component}.events.${propName} is not supported; use props.${propName} with a page method expression`,
        );
      }

      const value = item.props?.[propName];
      if (!isExpressionString(value)) {
        errors.push(
          `${filePath}: ${item.component}.props.${propName} must be a method expression such as "{{ ${propName === 'loadMore' ? 'loadMore' : 'handleRefresh'} }}"`,
        );
      }
    }
  });
}

function hasFormItemName(item) {
  const name = item?.props?.name;
  if (typeof name === 'string') return name.trim().length > 0;
  if (Array.isArray(name)) return name.length > 0;
  return name !== undefined && name !== null;
}

function validateMobileFormItemNames(filePath, doc) {
  visit(doc, (item) => {
    if (item.component !== 'Form.Item') return;
    if (hasFormItemName(item)) return;
    if (
      !hasDescendant(childrenOf(item), (child) =>
        FORM_VALUE_CONTROL_COMPONENTS.has(child.component),
      )
    )
      return;
    errors.push(
      `${filePath}: Form.Item ${item.id ?? '<unknown>'} wraps a mobile value control but is missing props.name`,
    );
  });
}

function directComponentChildren(node) {
  return childrenOf(node).filter((child) => isObject(child) && typeof child.component === 'string');
}

function isFormValueControl(node) {
  return isObject(node) && FORM_VALUE_CONTROL_COMPONENTS.has(node.component);
}

function validateMobileFormItemDirectControls(filePath, doc) {
  visit(doc, (item) => {
    if (item.component !== 'Form.Item') return;
    if (item.props?.noStyle === true) return;
    if (looksLikeFunctionExpression(item.children)) return;
    if (
      !hasDescendant(childrenOf(item), (child) =>
        FORM_VALUE_CONTROL_COMPONENTS.has(child.component),
      )
    )
      return;

    const directChildren = directComponentChildren(item);
    const directValueControls = directChildren.filter(isFormValueControl);
    if (directChildren.length === 1 && directValueControls.length === 1) return;

    const directShape =
      directChildren
        .map((child) => child.component)
        .filter(Boolean)
        .join(', ') || '<none>';
    errors.push(
      `${filePath}: Form.Item ${item.id ?? '<unknown>'} wraps mobile value controls but its direct children are [${directShape}]. A named Form.Item must have exactly one direct value-control child such as Input, Radio.Group, Selector, or DatePicker; do not wrap the control in Container/Card/Space/List.Item or place multiple controls under one Form.Item`,
    );
  });
}

function isFormValueItem(item) {
  return (
    item.component === 'Form.Item' &&
    hasDescendant(childrenOf(item), (child) => FORM_VALUE_CONTROL_COMPONENTS.has(child.component))
  );
}

function validateLongFormSubmitPlacement(filePath, doc) {
  visit(doc, (item) => {
    if (item.component !== 'Form') return;
    const fieldCount = countDescendants(childrenOf(item), isFormValueItem);
    if (fieldCount < LONG_FORM_FIELD_THRESHOLD) return;
    const hasNaturalFlowSubmit = hasDescendant(
      childrenOf(item),
      (child) => child.component === 'Button',
    );
    if (!hasNaturalFlowSubmit) return;
    errors.push(
      `${filePath}: long mobile Form ${item.id ?? '<unknown>'} places a Button in natural form content; move submit to a fixed bottom action bar with SafeArea(bottom) or a deliberate NavBar.right action`,
    );
  });
}

function actionChainHasValidate(actions, doc, visitedMethods = new Set()) {
  let found = false;
  walkActions(actions, (action) => {
    if (found) return;
    if (action.type === 'validate') {
      found = true;
      return;
    }
    if (action.type !== 'callMethod' || typeof action.name !== 'string') return;
    if (visitedMethods.has(action.name)) return;
    visitedMethods.add(action.name);
    if (actionChainHasValidate(doc.methods?.[action.name]?.body, doc, visitedMethods)) {
      found = true;
    }
  });
  return found;
}

function visitComponentTreeWithAncestors(value, callback, ancestors = [], currentPath = '') {
  if (Array.isArray(value)) {
    value.forEach((item, index) =>
      visitComponentTreeWithAncestors(
        item,
        callback,
        ancestors,
        componentPath(currentPath, `[${index}]`),
      ),
    );
    return;
  }
  if (!isObject(value)) return;
  const nextAncestors = typeof value.component === 'string' ? [...ancestors, value] : ancestors;
  callback(value, ancestors, currentPath);
  for (const [key, child] of Object.entries(value)) {
    visitComponentTreeWithAncestors(
      child,
      callback,
      nextAncestors,
      componentPath(currentPath, key),
    );
  }
}

function validateExternalSubmitButtons(filePath, doc) {
  visitComponentTreeWithAncestors(doc.body, (item, ancestors, currentPath) => {
    if (item.component !== 'Button') return;
    if (item.props?.htmlType !== 'submit') return;
    if (ancestors.some((ancestor) => ancestor.component === 'Form')) return;
    if (actionChainHasValidate(item.events?.onClick, doc)) return;
    errors.push(
      `${filePath}: ${currentPath || item.id || 'Button'} is a submit Button outside Form but does not run validate(formRef) from events.onClick; htmlType="submit" alone cannot submit an external fixed action bar`,
    );
  });
}

function textOf(value) {
  if (value === undefined || value === null) return '';
  if (typeof value === 'string') return value;
  if (typeof value === 'number' || typeof value === 'boolean') return String(value);
  if (Array.isArray(value)) return value.map(textOf).join(' ');
  if (!isObject(value)) return '';
  return Object.values(value).map(textOf).join(' ');
}

function looksLikeFilterPopup(item) {
  const text = textOf({
    id: item.id,
    className: item.className,
    title: item.props?.title,
    visible: item.props?.visible,
    children: item.children,
  });
  return /(?:filter|search|query|筛选|搜索|查询)/i.test(text);
}

function validatePopupCrudContent(filePath, doc) {
  visitWithPath(doc, (item, currentPath) => {
    if (item.component !== 'Popup') return;
    if (looksLikeFilterPopup(item)) return;

    const formFieldCount = countDescendants(childrenOf(item), isFormValueItem);
    if (formFieldCount >= 3) {
      errors.push(
        `${filePath}: ${currentPath || item.id || 'Popup'} contains a ${formFieldCount}-field Form; default mobile create/edit flows must navigate to a route form page, not use a list-local Popup`,
      );
    }

    const detailRowCount = countDescendants(
      childrenOf(item),
      (child) => child.component === 'List.Item' || child.component === 'Card',
    );
    if (detailRowCount >= 5) {
      errors.push(
        `${filePath}: ${currentPath || item.id || 'Popup'} contains long detail content; use a route detail page for long/shareable/actionable details and reserve Popup for short contextual snippets`,
      );
    }
  });
}

function validateRecordActionDensity(filePath, doc) {
  visit(doc, (item) => {
    if (!RECORD_CONTAINER_COMPONENTS.has(item.component)) return;
    if (hasDescendant(childrenOf(item), (child) => child.component === 'Form')) return;
    const actionCount = countDescendants(childrenOf(item), (child) => child.component === 'Button');
    if (actionCount < 3) return;
    errors.push(
      `${filePath}: ${item.component} ${item.id ?? '<unknown>'} renders ${actionCount} persistent Buttons; use one visible primary action plus SwipeAction or ActionSheet for secondary/destructive record actions`,
    );
  });
}

function hasStateKey(doc, key) {
  return isObject(doc.state) && Object.prototype.hasOwnProperty.call(doc.state, key);
}

function actionChainsText(doc) {
  return actionSourceChains(doc)
    .map(({ label, actions }) => `${label}\n${actionText(actions)}`)
    .join('\n');
}

function pageBehaviorText(doc) {
  return `${textOf({ name: doc.name, state: doc.state })}\n${textOf(doc.body)}\n${actionChainsText(doc)}`;
}

function hasBatchListIntent(doc) {
  if (!hasMobileListScroller(doc)) return false;
  const text = pageBehaviorText(doc);
  const batchHint =
    /(?:selectionMode|selectedKeys|selectedCount|allVisibleSelected|selectAllVisible|\bbatch\b|\bbulk\b|批量|多选|全选)/i.test(
      text,
    );
  const operationHint =
    /(?:delete|remove|enable|disable|archive|restore|export|删除|移除|启用|禁用|归档|恢复|导出)/i.test(
      text,
    );
  return batchHint && operationHint;
}

function hasSelectedCountDisplay(doc) {
  const text = textOf(doc.body);
  return (
    /已选[\s\S]{0,120}(?:selectedKeys|selectedCount|\.length)/.test(text) ||
    /(?:selectedKeys|selectedCount)[\s\S]{0,120}(?:length|项|条)/.test(text)
  );
}

function hasVisibleSelectAllModel(doc) {
  const text = pageBehaviorText(doc);
  return (
    hasStateKey(doc, 'allVisibleSelected') ||
    /(?:allVisibleSelected|selectAllVisible|toggleSelectAllVisible|全选)/.test(text)
  );
}

function hasBottomSafeArea(doc) {
  return Boolean(
    findDescendant(
      doc.body,
      (item) => item.component === 'SafeArea' && item.props?.position === 'bottom',
    ),
  );
}

function validateBatchSelectionMode(filePath, doc) {
  if (!hasBatchListIntent(doc)) return;

  if (!hasStateKey(doc, 'selectionMode')) {
    errors.push(
      `${filePath}: mobile list with batch operations must define state.selectionMode so browsing and multi-select modes are explicit`,
    );
  }
  if (!hasStateKey(doc, 'selectedKeys')) {
    errors.push(
      `${filePath}: mobile list with batch operations must define state.selectedKeys for selected record primary keys`,
    );
  }
  if (!hasVisibleSelectAllModel(doc)) {
    errors.push(
      `${filePath}: mobile list with batch operations must model current-window select-all with allVisibleSelected or toggleSelectAllVisible; do not imply backend-wide selection by default`,
    );
  }
  if (!hasSelectedCountDisplay(doc)) {
    errors.push(
      `${filePath}: mobile list with batch operations must show a selected count such as 已选 {{ state.selectedKeys.length }} 项 in the selection header`,
    );
  }
  if (!hasBottomSafeArea(doc)) {
    errors.push(
      `${filePath}: mobile list with batch operations should use a fixed bottom action bar with SafeArea(position="bottom") for reachable batch commands`,
    );
  }
}

function actionChainHasType(actions, type) {
  let found = false;
  walkActions(actions, (action) => {
    if (!found && action.type === type) found = true;
  });
  return found;
}

function directActionsHaveRouteNavigate(actions) {
  return (
    Array.isArray(actions) && actions.some((action) => action?.type === 'navigate' && !action.back)
  );
}

function validateSelectionModeRecordBehavior(filePath, doc) {
  if (!hasStateKey(doc, 'selectionMode') && !hasStateKey(doc, 'selectedKeys')) return;
  if (!hasMobileListScroller(doc)) return;

  let loopedRecordCount = 0;
  let loopedRecordWithCheckbox = 0;
  visitWithPath(doc.body, (item) => {
    if (!isObject(item.loop)) return;
    const hasRecordShape =
      item.component === 'SwipeAction' ||
      item.component === 'List.Item' ||
      hasDescendant(childrenOf(item), isListItem);
    if (!hasRecordShape) return;
    loopedRecordCount += 1;
    if (hasDescendant(item, (child) => child.component === 'Checkbox')) {
      loopedRecordWithCheckbox += 1;
    }
  });

  if (loopedRecordCount > 0 && loopedRecordWithCheckbox === 0) {
    errors.push(
      `${filePath}: selection-mode mobile list rows must expose an independent Checkbox, normally in List.Item.props.prefix`,
    );
  }

  visitWithPath(doc.body, (item, currentPath) => {
    if (item.component !== 'List.Item') return;
    if (!directActionsHaveRouteNavigate(item.events?.onClick)) return;
    errors.push(
      `${filePath}: ${currentPath || item.id || 'List.Item'} has direct row navigate while selection mode exists; route through handleRecordClick so selection mode toggles selectedKeys instead of opening detail`,
    );
  });

  const text = actionChainsText(doc);
  if (!/selectedKeys/.test(text)) {
    errors.push(
      `${filePath}: selection-mode mobile list must include row/all selection actions that update state.selectedKeys`,
    );
  }
}

function countComponents(value, predicate) {
  let count = 0;
  visit(value, (item) => {
    if (typeof item.component === 'string' && predicate(item)) count += 1;
  });
  return count;
}

function validateTopCommandDensity(filePath, doc) {
  if (!hasMobileListScroller(doc)) return;
  visitWithPath(doc.body, (item, currentPath) => {
    if (item.component !== 'NavBar') return;
    const right = item.props?.right;
    const commandCount = countComponents(
      right,
      (node) => node.component === 'Button' || node.component === 'List.Item',
    );
    const hasCollector = hasDescendant(right, (node) =>
      COMMAND_COLLECTOR_COMPONENTS.has(node.component),
    );
    if (commandCount <= 2 || hasCollector) return;
    errors.push(
      `${filePath}: ${currentPath || item.id || 'NavBar'}.props.right exposes ${commandCount} top-level commands; keep at most two visible commands and collect secondary commands in Popover or ActionSheet`,
    );
  });
}

function hasOverlayAncestor(ancestors) {
  return ancestors.some((ancestor) =>
    ['Popup', 'Dropdown', 'Dropdown.Item', 'Popover', 'ActionSheet', 'Modal', 'Dialog'].includes(
      ancestor.component,
    ),
  );
}

function hasScrollAncestor(ancestors) {
  return ancestors.some((ancestor) =>
    ['PullToRefresh', 'InfiniteScroll', 'List', 'List.Item'].includes(ancestor.component),
  );
}

function validateExpandedHeaderSearchControls(filePath, doc) {
  if (!hasMobileListScroller(doc)) return;
  const controls = [];
  visitComponentTreeWithAncestors(doc.body, (item, ancestors, currentPath) => {
    if (!SEARCH_FILTER_COMPONENTS.has(item.component)) return;
    if (hasOverlayAncestor(ancestors) || hasScrollAncestor(ancestors)) return;
    controls.push({ item, currentPath });
  });
  if (controls.length <= 2) return;
  if (hasStateKey(doc, 'searchMode')) return;
  errors.push(
    `${filePath}: mobile list header exposes ${controls.length} persistent search/filter controls; keep browsing mode compact and move search history/advanced filters into search mode, Popup, Dropdown, or Popover`,
  );
}

function validateBatchDestructiveConfirmation(filePath, doc) {
  if (!hasBatchListIntent(doc)) return;
  const hasDialog = Boolean(findDescendant(doc.body, (item) => item.component === 'Dialog'));
  for (const { label, actions } of actionSourceChains(doc)) {
    const text = actionText(actions);
    const touchesSelection = /(?:selectedKeys|selectedCount|批量|\bbatch\b|\bbulk\b)/i.test(text);
    const destructive =
      /(?:delete|remove|disable|enable|删除|移除|禁用|启用)/i.test(text) &&
      /(?:callGateway|fetch|gatewayFileId)/i.test(text);
    if (!touchesSelection || !destructive) continue;
    if (actionChainHasType(actions, 'confirm') || hasDialog) continue;
    errors.push(
      `${filePath}: ${label} performs a batch destructive mutation without confirm/Dialog; batch delete/enable/disable must require explicit confirmation`,
    );
  }
}

function hasMobileListScroller(doc) {
  return Boolean(
    findDescendant(
      doc.body,
      (item) => item.component === 'PullToRefresh' || item.component === 'InfiniteScroll',
    ),
  );
}

function hasLoopedListItem(node) {
  return node.component === 'List.Item' || hasDescendant(childrenOf(node), isListItem);
}

function isListItem(node) {
  return node.component === 'List.Item';
}

function isCardOnlyRepeatedRow(node) {
  const hasCard = node.component === 'Card' || hasDescendant(childrenOf(node), isCard);
  return hasCard && !hasLoopedListItem(node);
}

function isCard(node) {
  return node.component === 'Card';
}

function validateListFirstRecordStructure(filePath, doc) {
  if (!hasMobileListScroller(doc)) return;

  const repeatedRows = [];
  visitWithPath(doc.body, (item, currentPath) => {
    if (!isObject(item.loop)) return;
    const hasRecordShape =
      item.component === 'SwipeAction' ||
      item.component === 'List.Item' ||
      item.component === 'Card' ||
      hasDescendant(childrenOf(item), (child) =>
        ['List.Item', 'Card', 'SwipeAction'].includes(child.component),
      );
    if (hasRecordShape) repeatedRows.push({ item, currentPath });
  });

  if (repeatedRows.length === 0) return;

  const hasList = Boolean(findDescendant(doc.body, (item) => item.component === 'List'));
  const hasListItem = Boolean(findDescendant(doc.body, isListItem));
  const hasLoopedItem = repeatedRows.some(({ item }) => hasLoopedListItem(item));
  if (!hasList || !hasListItem || !hasLoopedItem) {
    errors.push(
      `${filePath}: mobile management list records should use List with looped List.Item rows; use List.mode="card" for card-like grouping instead of standalone Card rows`,
    );
  }

  const cardOnlyRow = repeatedRows.find(({ item }) => isCardOnlyRepeatedRow(item));
  if (cardOnlyRow) {
    errors.push(
      `${filePath}: ${cardOnlyRow.currentPath || cardOnlyRow.item.id || cardOnlyRow.item.component} renders a repeated Card-only row; default mobile list rows must be List.Item, with standalone Card reserved for explicit rich summary exceptions`,
    );
  }
}

function validateSwipeActionListItemStructure(filePath, doc) {
  if (!hasMobileListScroller(doc)) return;

  visitWithPath(doc.body, (item, currentPath) => {
    if (item.component !== 'SwipeAction') return;
    const isRepeatedRecord = isObject(item.loop);
    const hasActions =
      item.props?.leftActions !== undefined || item.props?.rightActions !== undefined;
    if (!isRepeatedRecord && !hasActions) return;
    if (hasLoopedListItem(item)) return;
    errors.push(
      `${filePath}: ${currentPath || item.id || 'SwipeAction'} should wrap List.Item for mobile list row actions; do not generate default SwipeAction -> Card/Container rows`,
    );
  });
}

function validateStyleObjects(filePath, doc) {
  visit(doc, (item) => {
    for (const [key, value] of Object.entries(item)) {
      if (
        key === 'style' &&
        typeof value === 'string' &&
        value.trim().startsWith('{') &&
        value.trim().endsWith('}')
      ) {
        errors.push(
          `${filePath}: style values must be JSON objects or expressions, not stringified object literals`,
        );
      }
    }
  });
}

function validateMobileListViewportShell(filePath, doc) {
  const hasNavBar = Boolean(findDescendant(doc.body, (item) => item.component === 'NavBar'));
  const hasListScroller = Boolean(
    findDescendant(
      doc.body,
      (item) => item.component === 'PullToRefresh' || item.component === 'InfiniteScroll',
    ),
  );
  if (!hasNavBar || !hasListScroller) return;

  const shell = bodyRoots(doc).find(
    (node) =>
      findDescendant(node, (item) => item.component === 'NavBar') &&
      findDescendant(
        node,
        (item) => item.component === 'PullToRefresh' || item.component === 'InfiniteScroll',
      ),
  );

  if (!shell) {
    errors.push(
      `${filePath}: mobile list NavBar and list scroller must share one full-height root shell so only the record area scrolls`,
    );
    return;
  }

  const shellStyle = styleOf(shell);
  if (
    !isFlexColumn(shellStyle) ||
    !hasViewportHeight(shellStyle) ||
    !hasHiddenOverflow(shellStyle)
  ) {
    errors.push(
      `${filePath}: mobile list root ${shell.id ?? shell.component} must be a viewport-height flex column with overflow hidden; use height/minHeight 100dvh or 100vh, not height 100% alone`,
    );
  }

  const scrollZones = [];
  visitWithPath(shell, (item, currentPath) => {
    const scrollStyle = styleOf(item);
    if (
      !hasFlexGrow(scrollStyle) ||
      !hasZeroMinHeight(scrollStyle) ||
      !hasScrollableOverflow(scrollStyle)
    )
      return;
    if (
      !findDescendant(
        item,
        (child) => child.component === 'PullToRefresh' || child.component === 'InfiniteScroll',
      )
    )
      return;
    scrollZones.push({ item, currentPath });
  });

  if (scrollZones.length === 0) {
    errors.push(
      `${filePath}: mobile list must have exactly one scrollable record zone with flex grow, minHeight 0, and overflow auto/scroll; the browser page must not be the list scroller`,
    );
  }
  if (scrollZones.length > 1) {
    errors.push(
      `${filePath}: mobile list must have exactly one scrollable record zone; found ${scrollZones.length}, keep NavBar/search/SafeArea fixed and let only the record area scroll`,
    );
  }

  for (const { item, currentPath } of scrollZones) {
    if (findDescendant(item, (child) => child.component === 'NavBar')) {
      errors.push(
        `${filePath}: ${currentPath || item.id || item.component} must not contain NavBar; keep the title/header outside the scrolling list region`,
      );
    }
    if (findDescendant(item, (child) => child.component === 'SearchBar')) {
      errors.push(
        `${filePath}: ${currentPath || item.id || item.component} must not contain SearchBar; keep search/filter entry outside the scrolling list region`,
      );
    }
  }
}

function methodNamesFromExpression(value) {
  if (!isExpressionString(value)) return [];
  const body = expressionBody(value).trim();
  const directReference = body.match(/^([A-Za-z_$][\w$]*)$/);
  if (directReference) return [directReference[1]];
  const directCall = body.match(/^([A-Za-z_$][\w$]*)\s*\(/);
  return directCall ? [directCall[1]] : [];
}

function actionText(value) {
  if (value === undefined || value === null) return '';
  if (typeof value === 'string') return value;
  if (typeof value === 'number' || typeof value === 'boolean') return String(value);
  if (Array.isArray(value)) return value.map(actionText).join('\n');
  if (!isObject(value)) return '';
  return Object.values(value).map(actionText).join('\n');
}

function walkActions(actions, callback, currentPath = '') {
  if (!Array.isArray(actions)) return;
  actions.forEach((action, index) => {
    if (!isObject(action)) return;
    const actionPath = componentPath(currentPath, `[${index}]`);
    callback(action, actionPath);
    for (const key of [
      'then',
      'else',
      'onSuccess',
      'onError',
      'onFinally',
      'onOk',
      'onCancel',
      'body',
      'catch',
      'finally',
      'actions',
    ]) {
      if (Array.isArray(action[key]))
        walkActions(action[key], callback, componentPath(actionPath, key));
    }
    if (isObject(action.events)) {
      for (const [eventName, eventActions] of Object.entries(action.events)) {
        if (Array.isArray(eventActions))
          walkActions(eventActions, callback, componentPath(actionPath, `events.${eventName}`));
      }
    }
  });
}

function actionSourceChains(doc) {
  const sources = [];
  if (isObject(doc.methods)) {
    for (const [methodName, method] of Object.entries(doc.methods)) {
      if (Array.isArray(method?.body))
        sources.push({ label: `methods.${methodName}.body`, actions: method.body });
    }
  }
  if (isObject(doc.lifecycle)) {
    for (const [name, actions] of Object.entries(doc.lifecycle)) {
      if (Array.isArray(actions)) sources.push({ label: `lifecycle.${name}`, actions });
    }
  }
  if (Array.isArray(doc.watchers)) {
    doc.watchers.forEach((watcher, index) => {
      if (Array.isArray(watcher?.handler))
        sources.push({ label: `watchers[${index}].handler`, actions: watcher.handler });
    });
  }
  visitWithPath(doc, (item, currentPath) => {
    if (typeof item.component !== 'string') return;
    if (!isObject(item.events)) return;
    for (const [eventName, actions] of Object.entries(item.events)) {
      if (Array.isArray(actions)) {
        sources.push({
          label: `${currentPath || item.id || item.component || '<node>'}.events.${eventName}`,
          actions,
        });
      }
    }
  });
  return sources;
}

function unsupportedActionSuggestion(type) {
  if (type === 'toast') return 'use the supported message action for short feedback';
  if (type === 'dialog')
    return 'use the supported confirm action or a state-controlled Dialog component';
  if (type === 'setFieldsValue')
    return 'use Form.props.initialValues for batch hydration or setFormField for a single field';
  return 'use a supported shared action contract';
}

function validateKnownActionTypes(filePath, doc) {
  for (const { label, actions } of actionSourceChains(doc)) {
    walkActions(actions, (action, actionPath) => {
      if (typeof action.type !== 'string') {
        errors.push(`${filePath}: ${label}${actionPath} action must include string type`);
        return;
      }
      if (VALID_ACTION_TYPES.has(action.type)) return;
      errors.push(
        `${filePath}: ${label}${actionPath} uses unsupported action type "${action.type}"; ${unsupportedActionSuggestion(action.type)}`,
      );
    });
  }
}

function hasInfiniteScroll(doc) {
  return Boolean(findDescendant(doc.body, (item) => item.component === 'InfiniteScroll'));
}

function getInfiniteScrollLoadMoreMethods(doc) {
  const methodNames = new Set();
  visit(doc.body, (item) => {
    if (item.component !== 'InfiniteScroll') return;
    methodNamesFromExpression(item.props?.loadMore).forEach((name) => methodNames.add(name));
  });
  return [...methodNames]
    .map((name) => ({ name, method: doc.methods?.[name] }))
    .filter(({ method }) => isObject(method) && Array.isArray(method.body));
}

function hasInitialListGate(method) {
  const text = actionText(method.body);
  return (
    /state\.(?:initialLoaded|listLoaded|firstPageLoaded|queryReady|listReady|dataReady)\b/.test(
      text,
    ) ||
    /(?:state\.listData|\(state\.listData\s*\|\|\s*\[\]\))[\s\S]{0,80}\.length\s*>\s*0/.test(text)
  );
}

function methodOrCalledMethodsWriteGuard(method, doc, guardPattern, visitedMethods = new Set()) {
  let hasGuardStateWrite = false;
  walkActions(method?.body, (action) => {
    if (hasGuardStateWrite) return;
    if (action.type === 'setState') {
      if (typeof action.key === 'string' && guardPattern.test(action.key)) {
        hasGuardStateWrite = true;
      }
      return;
    }
    if (action.type !== 'callMethod' || typeof action.name !== 'string') return;
    if (visitedMethods.has(action.name)) return;
    visitedMethods.add(action.name);
    const calledMethod = doc.methods?.[action.name];
    if (methodOrCalledMethodsWriteGuard(calledMethod, doc, guardPattern, visitedMethods)) {
      hasGuardStateWrite = true;
    }
  });
  return hasGuardStateWrite;
}

function hasLoadMoreSpecificGuard(method, doc) {
  const guardPattern =
    /(?:loadingMore|loadMoreLoading|pageLoading|loadingPage|requestingMore|loadingPageNo|requestedPageNo)/;
  let hasGuardStateRead = guardPattern.test(actionText(method.body));
  let hasGuardStateWrite = methodOrCalledMethodsWriteGuard(method, doc, guardPattern);
  return hasGuardStateRead && hasGuardStateWrite;
}

function isTrueAppend(value) {
  if (value === true) return true;
  if (value === 'true') return true;
  return isExpressionString(value) && expressionBody(value).trim() === 'true';
}

function hasRouteTarget(to) {
  if (!isObject(to)) return false;
  return Boolean(to.pageId || to.fileId);
}

function queryKeysOf(to) {
  const query = isObject(to?.query) ? to.query : undefined;
  const params = isObject(to?.params) ? to.params : undefined;
  return {
    queryKeys: query ? Object.keys(query).filter((key) => query[key] !== undefined) : [],
    paramsKeys: params ? Object.keys(params).filter((key) => params[key] !== undefined) : [],
  };
}

function hasSharedBusinessKey(to) {
  const { queryKeys, paramsKeys } = queryKeysOf(to);
  return queryKeys.some((key) => paramsKeys.includes(key));
}

function hasIdAliasForDifferentPrimaryKey(to) {
  const query = isObject(to?.query) ? to.query : undefined;
  const params = isObject(to?.params) ? to.params : undefined;
  const values = [query?.id, params?.id].filter(Boolean).map(textOf).join(' ');
  return /\brecord\s*\.\s*(?!id\b)[A-Za-z_$][\w$]*/.test(values);
}

function stateDetailOnlyPrimaryKeyUsages(text, primaryKeys) {
  const usages = [];
  for (const key of primaryKeys) {
    const escapedKey = key.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const statePattern = new RegExp(`\\bstate\\s*\\.\\s*detail\\s*\\.\\s*${escapedKey}\\b`);
    const paramsPattern = new RegExp(`\\bparams\\s*\\.\\s*${escapedKey}\\b`);
    if (statePattern.test(text) && !paramsPattern.test(text)) usages.push(key);
  }
  return usages;
}

function validateNavigateActionTarget(filePath, label, action) {
  if (action.type !== 'navigate' || action.back) return;
  const to = action.to;
  if (!hasRouteTarget(to)) return;

  const text = `${label} ${textOf(action)}`;
  const looksCrud = CRUD_NAVIGATION_METHOD_PATTERN.test(text);
  const requiresPrimaryKey = /(?:detail|view|edit|详情|查看|编辑)/i.test(text);
  const { queryKeys, paramsKeys } = queryKeysOf(to);
  const hasAnyBusinessParams = queryKeys.length > 0 || paramsKeys.length > 0;
  if (!looksCrud && !hasAnyBusinessParams) return;

  if (requiresPrimaryKey && !hasAnyBusinessParams) {
    errors.push(
      `${filePath}: ${label} navigates to a detail/edit route page but does not pass the business primary key in to.query and to.params`,
    );
  }

  if (hasAnyBusinessParams && !hasSharedBusinessKey(to)) {
    errors.push(
      `${filePath}: ${label} navigates to a route page but does not pass the same business primary key in both to.query and to.params`,
    );
  }

  if (hasIdAliasForDifferentPrimaryKey(to)) {
    errors.push(
      `${filePath}: ${label} maps a non-id record primary key into id; use the real business primary key name in navigate.to.query and navigate.to.params`,
    );
  }
}

function validateDetailPrimaryKeyFallbacks(filePath, doc) {
  const primaryKeys = Object.keys(isObject(doc.params) ? doc.params : {}).filter((key) => key);
  if (primaryKeys.length === 0) return;
  const pageText = textOf({ name: doc.name, id: doc.id });
  const looksDetailPage =
    /(?:detail|view|详情|查看)/i.test(pageText) || isObject(doc.state?.detail);
  if (!looksDetailPage) return;

  for (const { label, actions } of actionSourceChains(doc)) {
    walkActions(actions, (action, actionPath) => {
      const text = actionText(action);
      const usages = stateDetailOnlyPrimaryKeyUsages(text, primaryKeys);
      if (usages.length === 0) return;
      errors.push(
        `${filePath}: ${label}${actionPath} reads state.detail.${usages[0]} without params.${usages[0]} fallback; use state.detail.${usages[0]} || params.${usages[0]} for detail edit/mutation actions`,
      );
    });
  }
}

function hasChangedReturnResult(action) {
  if (!Object.prototype.hasOwnProperty.call(action, 'result')) return false;
  const result = action.result;
  if (isExpressionString(result)) return true;
  if (!isObject(result)) return false;
  const changed = result.changed;
  return changed === true || changed === 'true' || isExpressionString(changed);
}

function validateMutationBackResults(filePath, doc) {
  for (const { label, actions } of actionSourceChains(doc)) {
    walkActions(actions, (action, actionPath) => {
      if (action.type !== 'navigate' || action.back !== true) return;
      const contextText = `${label}${actionPath} ${actionText(action)}`;
      if (!MUTATION_BACK_METHOD_PATTERN.test(contextText)) return;
      if (hasChangedReturnResult(action)) return;
      errors.push(
        `${filePath}: ${label}${actionPath} mutates data and navigates back without result.changed; mutation success should use navigate back with result { changed: true, entity, operation, primaryKey, patch } so cached parent pages can refresh onShow`,
      );
    });
  }
}

function validateRouteCrudNavigation(filePath, doc) {
  if (isObject(doc.methods)) {
    for (const [methodName, method] of Object.entries(doc.methods)) {
      walkActions(method?.body, (action, actionPath) => {
        validateNavigateActionTarget(filePath, `methods.${methodName}.body${actionPath}`, action);
      });
    }
  }

  visitWithPath(doc, (item, currentPath) => {
    if (typeof item.component !== 'string' || !isObject(item.events)) return;
    for (const [eventName, actions] of Object.entries(item.events)) {
      walkActions(actions, (action, actionPath) => {
        validateNavigateActionTarget(
          filePath,
          `${currentPath || item.id || item.component}.events.${eventName}${actionPath}`,
          action,
        );
      });
    }
  });
}

function nodeHasRouteNavigation(node, doc) {
  let found = false;
  visit(node, (item) => {
    if (found || !isObject(item.events)) return;
    const onClick = item.events.onClick;
    walkActions(onClick, (action) => {
      if (found) return;
      if (action.type === 'navigate' && hasRouteTarget(action.to)) {
        found = true;
        return;
      }
      if (action.type === 'callMethod' && typeof action.name === 'string') {
        const method = doc.methods?.[action.name];
        if (method && actionText(method.body).includes('navigate')) found = true;
      }
    });
  });
  return found;
}

function validateListRecordRouteNavigation(filePath, doc) {
  if (!hasMobileListScroller(doc)) return;

  const repeatedRecords = [];
  visitWithPath(doc.body, (item, currentPath) => {
    if (!isObject(item.loop)) return;
    if (
      item.component !== 'SwipeAction' &&
      item.component !== 'Card' &&
      item.component !== 'List.Item' &&
      !hasDescendant(childrenOf(item), (child) => RECORD_CONTAINER_COMPONENTS.has(child.component))
    )
      return;
    repeatedRecords.push({ item, currentPath });
  });

  if (repeatedRecords.length === 0) return;
  if (repeatedRecords.some(({ item }) => nodeHasRouteNavigation(item, doc))) return;

  errors.push(
    `${filePath}: mobile management list records should expose route detail navigation from the primary record tap target; bind List.Item or its unavoidable wrapper onClick to navigate with the real primary key, or avoid the management-list pattern`,
  );
}

function callsAppendQuery(method) {
  let found = false;
  walkActions(method.body, (action) => {
    if (found || action.type !== 'callMethod') return;
    if (!isObject(action.params) || !isTrueAppend(action.params.append)) return;
    found = true;
  });
  return found;
}

function isRawListAppendExpression(value) {
  const body = expressionBody(value);
  if (!body) return false;
  if (!/\.concat\s*\([\s\S]*(?:response\s*\.\s*)?objList\b/.test(body)) return false;
  return !/(?:findIndex|new\s+(?:Map|Set)|\.reduce\s*\(|uniqueBy|dedupe)/.test(body);
}

function validateInfiniteScrollAppendSafety(filePath, doc) {
  if (!hasInfiniteScroll(doc)) return;

  for (const { name, method } of getInfiniteScrollLoadMoreMethods(doc)) {
    if (doc.state?.hasMore?.default === true && !hasInitialListGate(method)) {
      errors.push(
        `${filePath}: InfiniteScroll loadMore method "${name}" uses state.hasMore default true without an initial list-ready gate; start hasMore as false or guard loadMore with initialLoaded/listData.length so page 1 is not appended during first render`,
      );
    }

    if (callsAppendQuery(method) && !hasLoadMoreSpecificGuard(method, doc)) {
      errors.push(
        `${filePath}: InfiniteScroll loadMore method "${name}" appends data without a load-more-specific guard; use loadingMore/loadingPage state to prevent duplicate page requests and repeated listData appends`,
      );
    }
  }

  if (!isObject(doc.methods)) return;
  for (const [methodName, method] of Object.entries(doc.methods)) {
    walkActions(method?.body, (action, actionPath) => {
      if (action.type !== 'setState' || action.key !== 'listData') return;
      if (!isRawListAppendExpression(action.value)) return;
      errors.push(
        `${filePath}: methods.${methodName}.body${actionPath} appends response.objList to listData with raw concat; de-duplicate appended rows by a stable business key before rendering, otherwise overlapping pages produce duplicate React keys`,
      );
    });
  }
}

function validateMobilePage(filePath, doc) {
  if (!isObject(doc)) {
    errors.push(`${filePath}: mobile page must be a JSON object`);
    return;
  }
  if (doc.type === 'api-gateway') return;
  if (!filePath.endsWith('.mobile.json')) {
    errors.push(`${filePath}: mobile page file should use .mobile.json suffix`);
  }
  if (typeof doc.id !== 'string' || !LOCODE_ID_PATTERN.test(doc.id)) {
    errors.push(`${filePath}: page id must be a 12-character lowercase hex id; legacy 8-character lowercase hex ids are accepted`);
  }
  if (typeof doc.name !== 'string' || !doc.name.trim())
    errors.push(`${filePath}: missing string name`);
  if (doc.surface !== 'mobile') errors.push(`${filePath}: surface must be "mobile"`);
  if (!('body' in doc)) errors.push(`${filePath}: missing body`);
  if (doc.dialogs !== undefined && !Array.isArray(doc.dialogs))
    errors.push(`${filePath}: dialogs must be an array when present`);
  if (doc.watchers !== undefined && !Array.isArray(doc.watchers))
    errors.push(`${filePath}: watchers must be an array when present`);
  if (isObject(doc.viewport)) {
    const width = Number(doc.viewport.width);
    if (Number.isFinite(width) && width > 430)
      errors.push(`${filePath}: mobile viewport width should stay phone-sized, got ${width}`);
  }
  if (isObject(doc.methods)) {
    for (const [name, method] of Object.entries(doc.methods)) {
      if (!Array.isArray(method?.body))
        errors.push(`${filePath}: methods.${name}.body must be an array`);
    }
  }
  validateComponentIds(filePath, doc);
  validateNoPcOnlyComponents(filePath, doc);
  validateKnownActionTypes(filePath, doc);
  validateNoActionChainsInProps(filePath, doc);
  validateFunctionPropWiring(filePath, doc);
  validateNoDynamicComponentTreesInChildren(filePath, doc);
  validatePickerChildren(filePath, doc);
  validateNoEventInRenderExpressions(filePath, doc);
  validateMultiArgumentActionEvents(filePath, doc);
  validateMobileOverlayDialogs(filePath, doc);
  validateMobileFormItemNames(filePath, doc);
  validateMobileFormItemDirectControls(filePath, doc);
  validateLongFormSubmitPlacement(filePath, doc);
  validateExternalSubmitButtons(filePath, doc);
  validatePopupCrudContent(filePath, doc);
  validateRecordActionDensity(filePath, doc);
  validateBatchSelectionMode(filePath, doc);
  validateSelectionModeRecordBehavior(filePath, doc);
  validateTopCommandDensity(filePath, doc);
  validateExpandedHeaderSearchControls(filePath, doc);
  validateBatchDestructiveConfirmation(filePath, doc);
  validateMobileListViewportShell(filePath, doc);
  validateListFirstRecordStructure(filePath, doc);
  validateSwipeActionListItemStructure(filePath, doc);
  validateInfiniteScrollAppendSafety(filePath, doc);
  validateRouteCrudNavigation(filePath, doc);
  validateDetailPrimaryKeyFallbacks(filePath, doc);
  validateMutationBackResults(filePath, doc);
  validateListRecordRouteNavigation(filePath, doc);
  validateStyleObjects(filePath, doc);
}

const files = walkJsonFiles(rootPath);
let mobileCount = 0;
for (const file of files) {
  const doc = readJson(file);
  if (!doc) continue;
  if (!file.endsWith('.mobile.json') && doc.surface !== 'mobile') continue;
  mobileCount += 1;
  validateMobilePage(file, doc);
}

if (mobileCount === 0) errors.push(`${rootPath}: no mobile page JSON files found`);

if (errors.length > 0) {
  console.error('Validation failed:');
  for (const error of errors) console.error(`- ${error}`);
  process.exit(1);
}

console.log('Validation: script passed');
