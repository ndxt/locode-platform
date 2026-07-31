#!/usr/bin/env node
import fs from 'node:fs';
import path from 'node:path';

const root = process.argv[2];
const errors = [];
const LOCODE_ID_PATTERN = /^(?:[0-9a-f]{12}|[0-9a-f]{8})$/;
const STATUSES = new Set(['enabled', 'hidden']);
const OPEN_MODES = new Set(['internal', 'new-tab']);

if (!root) {
  console.error('Usage: node validate-menu-json.mjs <output-root>');
  process.exit(1);
}

const rootPath = path.resolve(root);

function walkJsonFiles(dir) {
  if (!fs.existsSync(dir)) return [];
  const entries = fs.readdirSync(dir, { withFileTypes: true });
  const files = [];
  for (const entry of entries) {
    if (entry.name.startsWith('.') || ['node_modules', 'dist', 'build', 'coverage'].includes(entry.name)) {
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

function validateId(filePath, label, value) {
  if (typeof value !== 'string' || !value.trim()) {
    errors.push(`${filePath}: ${label} must be a string`);
    return;
  }
  if (!LOCODE_ID_PATTERN.test(value)) {
    errors.push(`${filePath}: ${label} must be a 12-character lowercase hex id; legacy 8-character lowercase hex ids are accepted`);
  }
}

function looksLikeMenuDocument(filePath, doc) {
  if (filePath.endsWith('.menu.json')) return true;
  return isObject(doc) && (doc.type === 'permission-menu' || Array.isArray(doc.menus));
}

function flattenMenus(items) {
  return items.flatMap(item => [item, ...(Array.isArray(item?.children) ? flattenMenus(item.children) : [])]);
}

function validateMenuItem(filePath, item, parentId, ids) {
  if (!isObject(item)) {
    errors.push(`${filePath}: menu item must be an object`);
    return;
  }
  const id = item.id;
  if (typeof id !== 'string' || !id.trim()) {
    errors.push(`${filePath}: menu item missing string id`);
  } else if (ids.has(id)) {
    errors.push(`${filePath}: duplicate menu item id "${id}"`);
  } else {
    ids.add(id);
  }
  if (item.parentId !== parentId) {
    errors.push(`${filePath}: menu ${id ?? '<unknown>'} parentId must be ${parentId === null ? 'null' : `"${parentId}"`}`);
  }
  if (typeof item.name !== 'string' || !item.name.trim()) errors.push(`${filePath}: menu ${id ?? '<unknown>'} missing string name`);
  if (typeof item.order !== 'number' || !Number.isFinite(item.order)) errors.push(`${filePath}: menu ${id ?? '<unknown>'}.order must be a number`);
  if (!STATUSES.has(item.status)) errors.push(`${filePath}: menu ${id ?? '<unknown>'}.status is invalid`);
  if (typeof item.route !== 'string' || !item.route.startsWith('/')) errors.push(`${filePath}: menu ${id ?? '<unknown>'}.route must start with /`);
  if (typeof item.component !== 'string') errors.push(`${filePath}: menu ${id ?? '<unknown>'}.component must be a string`);
  if (typeof item.permission !== 'string') errors.push(`${filePath}: menu ${id ?? '<unknown>'}.permission must be a string`);
  if (typeof item.icon !== 'string') errors.push(`${filePath}: menu ${id ?? '<unknown>'}.icon must be a string`);
  for (const key of ['visible', 'cache', 'external']) {
    if (typeof item[key] !== 'boolean') errors.push(`${filePath}: menu ${id ?? '<unknown>'}.${key} must be boolean`);
  }
  if (typeof item.externalUrl !== 'string') errors.push(`${filePath}: menu ${id ?? '<unknown>'}.externalUrl must be a string`);
  if (!OPEN_MODES.has(item.openMode)) errors.push(`${filePath}: menu ${id ?? '<unknown>'}.openMode is invalid`);
  if (typeof item.remark !== 'string') errors.push(`${filePath}: menu ${id ?? '<unknown>'}.remark must be a string`);
  if (item.status === 'enabled' && item.visible !== true) errors.push(`${filePath}: menu ${id ?? '<unknown>'} enabled status must use visible: true`);
  if (item.status === 'hidden' && item.visible !== false) errors.push(`${filePath}: menu ${id ?? '<unknown>'} hidden status must use visible: false`);
  const hasChildren = Array.isArray(item.children) && item.children.length > 0;
  if (!hasChildren && item.external !== true && item.visible === true && typeof item.component === 'string' && !item.component.trim()) {
    errors.push(`${filePath}: visible internal leaf menu ${id ?? '<unknown>'} must reference a component/page file`);
  }
  if (item.external === true && typeof item.externalUrl === 'string' && !item.externalUrl.trim()) {
    errors.push(`${filePath}: external menu ${id ?? '<unknown>'} must include externalUrl`);
  }
  if (item.children !== undefined && !Array.isArray(item.children)) {
    errors.push(`${filePath}: menu ${id ?? '<unknown>'}.children must be an array when present`);
  }
  if (Array.isArray(item.children)) {
    for (const child of item.children) validateMenuItem(filePath, child, id, ids);
  }
}

function validateMenuDocument(filePath, doc) {
  if (!isObject(doc)) {
    errors.push(`${filePath}: menu document must be an object`);
    return;
  }
  validateId(filePath, 'menu document id', doc.id);
  if (typeof doc.name !== 'string' || !doc.name.trim()) errors.push(`${filePath}: menu document missing string name`);
  if (doc.type !== 'permission-menu') errors.push(`${filePath}: menu document type must be "permission-menu"`);
  if (!Array.isArray(doc.menus) || doc.menus.length === 0) {
    errors.push(`${filePath}: menus must be a non-empty array`);
    return;
  }

  const ids = new Set();
  for (const item of doc.menus) validateMenuItem(filePath, item, null, ids);

  const flatMenus = flattenMenus(doc.menus);
  const knownIds = new Set(flatMenus.map(item => item.id).filter(Boolean));
  for (const item of flatMenus) {
    if (item.parentId !== null && !knownIds.has(item.parentId)) {
      errors.push(`${filePath}: menu ${item.id ?? '<unknown>'} parentId "${item.parentId}" does not match any menu id`);
    }
  }

  if (doc.menuRoleGrants !== undefined) {
    if (!Array.isArray(doc.menuRoleGrants)) {
      errors.push(`${filePath}: menuRoleGrants must be an array when present`);
    } else {
      for (const grant of doc.menuRoleGrants) {
        if (!isObject(grant)) {
          errors.push(`${filePath}: menuRoleGrant must be an object`);
          continue;
        }
        if (!knownIds.has(grant.menuId)) {
          errors.push(`${filePath}: menuRoleGrant.menuId "${grant.menuId}" does not match any menu id`);
        }
        if (!Array.isArray(grant.roleIds) || !grant.roleIds.every(roleId => typeof roleId === 'string' && roleId.trim())) {
          errors.push(`${filePath}: menuRoleGrant for ${grant.menuId ?? '<unknown>'} must include roleIds string array`);
        }
      }
    }
  }
}

const files = walkJsonFiles(rootPath);
let menuCount = 0;
const documentIds = new Map();

for (const file of files) {
  const doc = readJson(file);
  if (!doc) continue;
  if (!looksLikeMenuDocument(file, doc)) continue;
  menuCount += 1;
  validateMenuDocument(file, doc);
  if (typeof doc.id === 'string' && doc.id.trim()) {
    const firstFile = documentIds.get(doc.id);
    if (firstFile) {
      errors.push(`${file}: duplicate menu document id "${doc.id}" already used by ${firstFile}`);
    } else {
      documentIds.set(doc.id, file);
    }
  }
}

if (menuCount === 0) errors.push(`${rootPath}: no menu JSON files found`);

if (errors.length > 0) {
  console.error('Validation failed:');
  for (const error of errors) console.error(`- ${error}`);
  process.exit(1);
}

console.log('Validation: script passed');
