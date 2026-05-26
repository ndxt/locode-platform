#!/usr/bin/env node
import fs from 'node:fs';
import path from 'node:path';

const root = process.argv[2];
const errors = [];
const LOCODE_ID_PATTERN = /^[0-9a-f]{8}$/;

if (!root) {
  console.error('Usage: node validate-page-json.mjs <output-root>');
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
    errors.push(`${filePath}: ${label} must be an 8-character lowercase hex id`);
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

function findComponents(doc, component) {
  const nodes = [];
  visit(doc, (item) => {
    if (item.component === component) nodes.push(item);
  });
  return nodes;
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

function methodNames(doc) {
  return isObject(doc.methods) ? Object.keys(doc.methods) : [];
}

function hasMethod(doc, name) {
  return (
    isObject(doc.methods) && isObject(doc.methods[name]) && Array.isArray(doc.methods[name].body)
  );
}

function validatePage(filePath, doc) {
  if (!isObject(doc)) {
    errors.push(`${filePath}: page must be a JSON object`);
    return;
  }
  if (doc.type === 'api-gateway') return;
  validateLocodeId(filePath, 'page id', doc.id);
  if (typeof doc.name !== 'string' || !doc.name.trim())
    errors.push(`${filePath}: missing string name`);
  if (!('body' in doc)) errors.push(`${filePath}: missing body`);
  if (doc.dialogs !== undefined && !Array.isArray(doc.dialogs)) {
    errors.push(`${filePath}: dialogs must be an array when present`);
  }
  validateComponentIds(filePath, doc);
  validateTablePagination(filePath, doc);

  for (const name of methodNames(doc)) {
    if (!Array.isArray(doc.methods[name].body)) {
      errors.push(`${filePath}: methods.${name}.body must be an array`);
    }
  }

  for (const action of findActions(doc, 'callGateway')) {
    validateLocodeId(filePath, 'callGateway.gatewayFileId', action.gatewayFileId, {
      allowDynamic: true,
    });
  }

  for (const model of findComponents(doc, 'Model')) {
    if (!isObject(model.props)) {
      errors.push(`${filePath}: Model component must include props.fileId`);
    } else {
      validateLocodeId(filePath, 'Model.props.fileId', model.props.fileId, { allowDynamic: true });
    }
  }

  const roleText = `${path.basename(filePath)} ${doc.id ?? ''} ${doc.name ?? ''}`.toLowerCase();
  const isList = roleText.includes('list') || roleText.includes('列表');
  const isForm = roleText.includes('form') || roleText.includes('表单');
  const isDetail = roleText.includes('detail') || roleText.includes('详情');

  if (isList) {
    if (!hasMethod(doc, 'query')) errors.push(`${filePath}: list page should define methods.query`);
    if (!isObject(doc.state) || !('tableData' in doc.state)) {
      errors.push(`${filePath}: list page should define state.tableData`);
    }
    if (!Array.isArray(doc.dialogs) || doc.dialogs.length === 0) {
      errors.push(`${filePath}: list page should define dialogs for form/detail modules`);
    }
    if (findComponents(doc.dialogs ?? [], 'Model').length === 0) {
      errors.push(`${filePath}: list page dialogs should contain Model components`);
    }
  }

  if (isForm) {
    if (!hasMethod(doc, 'handleSubmit'))
      errors.push(`${filePath}: form page should define methods.handleSubmit`);
    const submitActions = hasMethod(doc, 'handleSubmit')
      ? findActions(doc.methods.handleSubmit, 'callGateway')
      : [];
    if (submitActions.length === 0) {
      errors.push(`${filePath}: form page handleSubmit should call a Gateway API`);
    }
  }

  if (isDetail) {
    if (!isObject(doc.params) || !('id' in doc.params)) {
      errors.push(`${filePath}: detail page should accept params.id`);
    }
    if (!hasMethod(doc, 'fetchDetail') && !hasMethod(doc, 'loadDetail')) {
      errors.push(`${filePath}: detail page should define fetchDetail or loadDetail`);
    }
  }
}

const files = walkJsonFiles(rootPath);
let pageCount = 0;
const pageIds = new Map();

for (const file of files) {
  const doc = readJson(file);
  if (!doc) continue;
  if (isObject(doc) && doc.type === 'api-gateway') continue;
  if (isObject(doc) && ('body' in doc || 'methods' in doc || 'dialogs' in doc)) {
    pageCount += 1;
    validatePage(file, doc);
    if (typeof doc.id === 'string' && doc.id.trim()) {
      const firstFile = pageIds.get(doc.id);
      if (firstFile) {
        errors.push(`${file}: duplicate page id "${doc.id}" already used by ${firstFile}`);
      } else {
        pageIds.set(doc.id, file);
      }
    }
  }
}

if (pageCount === 0) errors.push(`${rootPath}: no page JSON files found`);

if (errors.length > 0) {
  console.error('Validation failed:');
  for (const error of errors) console.error(`- ${error}`);
  process.exit(1);
}

console.log('Validation: script passed');
