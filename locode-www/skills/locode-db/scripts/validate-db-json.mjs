#!/usr/bin/env node
import fs from 'node:fs';
import path from 'node:path';

const root = process.argv[2];
const errors = [];
const LOCODE_ID_PATTERN = /^(?:[0-9a-f]{12}|[0-9a-f]{8})$/;
const DATABASE_TYPES = new Set(['generic', 'mysql', 'oracle', 'postgresql', 'sqlserver']);
const RELATION_TYPES = new Set(['1:1', '1:N', 'N:1', 'N:N']);
const SYNC_STATES = new Set(['added', 'modified', 'deleted', 'synced']);

if (!root) {
  console.error('Usage: node validate-db-json.mjs <output-root>');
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

function isNumber(value) {
  return typeof value === 'number' && Number.isFinite(value);
}

function validateId(filePath, label, value) {
  if (typeof value !== 'string' || !value.trim()) {
    errors.push(`${filePath}: ${label} must be a string`);
    return false;
  }
  if (!LOCODE_ID_PATTERN.test(value)) {
    errors.push(`${filePath}: ${label} must be a 12-character lowercase hex id; legacy 8-character lowercase hex ids are accepted`);
    return false;
  }
  return true;
}

function validateGeneratedOrExistingId(filePath, label, value, options = {}) {
  if (typeof value !== 'string' || !value.trim()) {
    errors.push(`${filePath}: ${label} must be a string`);
    return;
  }
  if (options.allowExistingRuntimeId) {
    return;
  }
  validateId(filePath, label, value);
}

function looksLikeDbDocument(filePath, doc) {
  if (!isObject(doc)) return false;
  if (filePath.endsWith('.db.json')) return true;
  return Array.isArray(doc.nodes)
    && doc.nodes.some(node => isObject(node) && node.type === 'table' && isObject(node.data));
}

function isLocodeResourceDocument(doc) {
  return isObject(doc?.locodeResource)
    && typeof doc.locodeResource.serviceId === 'string'
    && doc.locodeResource.serviceId.trim().length > 0;
}

function validateColumn(filePath, tableId, column) {
  if (!isObject(column)) {
    errors.push(`${filePath}: table ${tableId} column must be an object`);
    return false;
  }
  if (typeof column.name !== 'string' || !column.name.trim()) {
    errors.push(`${filePath}: table ${tableId} column missing string name`);
  }
  if (typeof column.type !== 'string' || !column.type.trim()) {
    errors.push(`${filePath}: table ${tableId} column ${column.name ?? '<unknown>'} missing string type`);
  }
  for (const key of ['isPrimaryKey', 'isForeignKey', 'notNull', 'autoIncrement']) {
    if (column[key] !== undefined && typeof column[key] !== 'boolean') {
      errors.push(`${filePath}: table ${tableId} column ${column.name ?? '<unknown>'}.${key} must be boolean`);
    }
  }
  if (column.syncState !== undefined && !SYNC_STATES.has(column.syncState)) {
    errors.push(`${filePath}: table ${tableId} column ${column.name ?? '<unknown>'}.syncState is invalid`);
  }
  return column.isPrimaryKey === true;
}

function validateDb(filePath, doc) {
  const allowExistingRuntimeId = isLocodeResourceDocument(doc);
  validateGeneratedOrExistingId(filePath, 'DB document id', doc.id, { allowExistingRuntimeId });
  if (typeof doc.name !== 'string' || !doc.name.trim()) errors.push(`${filePath}: DB document missing string name`);
  if (doc.databaseType !== undefined && !DATABASE_TYPES.has(doc.databaseType)) {
    errors.push(`${filePath}: databaseType must be one of ${[...DATABASE_TYPES].join(', ')}`);
  }
  if (!Array.isArray(doc.nodes)) errors.push(`${filePath}: nodes must be an array`);
  if (!Array.isArray(doc.edges)) errors.push(`${filePath}: edges must be an array`);
  if (!Array.isArray(doc.groups)) errors.push(`${filePath}: groups must be an array`);
  if (!Array.isArray(doc.nodes) || !Array.isArray(doc.edges)) return;

  const nodeIds = new Set();
  const groupIds = new Set(Array.isArray(doc.groups) ? doc.groups.map(group => group?.id).filter(Boolean) : []);

  if (doc.groups !== undefined && Array.isArray(doc.groups)) {
    for (const group of doc.groups) {
      if (!isObject(group)) {
        errors.push(`${filePath}: group must be an object`);
        continue;
      }
      if (typeof group.id !== 'string' || !group.id.trim()) errors.push(`${filePath}: group missing string id`);
      if (typeof group.name !== 'string' || !group.name.trim()) errors.push(`${filePath}: group ${group.id ?? '<unknown>'} missing string name`);
      if (!isNumber(group.order)) errors.push(`${filePath}: group ${group.id ?? '<unknown>'}.order must be a number`);
    }
  }

  for (const node of doc.nodes) {
    if (!isObject(node)) {
      errors.push(`${filePath}: table node must be an object`);
      continue;
    }
    if (typeof node.id !== 'string' || !node.id.trim()) {
      errors.push(`${filePath}: table node missing string id`);
      continue;
    }
    if (!allowExistingRuntimeId && !LOCODE_ID_PATTERN.test(node.id)) {
      errors.push(`${filePath}: table node id "${node.id}" must be a 12-character lowercase hex id; legacy 8-character lowercase hex ids are accepted`);
    }
    if (nodeIds.has(node.id)) errors.push(`${filePath}: duplicate table node id "${node.id}"`);
    nodeIds.add(node.id);
    if (node.type !== 'table') errors.push(`${filePath}: node ${node.id} type must be "table"`);
    if (!isObject(node.position) || !isNumber(node.position.x) || !isNumber(node.position.y)) {
      errors.push(`${filePath}: node ${node.id}.position must include numeric x and y`);
    }
    if (!isObject(node.data)) {
      errors.push(`${filePath}: node ${node.id} missing data object`);
      continue;
    }
    if (typeof node.data.tableName !== 'string' || !node.data.tableName.trim()) {
      errors.push(`${filePath}: node ${node.id} missing data.tableName`);
    }
    if (node.data.groupId !== undefined && !groupIds.has(node.data.groupId)) {
      errors.push(`${filePath}: node ${node.id} groupId "${node.data.groupId}" does not match any group`);
    }
    if (node.data.syncState !== undefined && !SYNC_STATES.has(node.data.syncState)) {
      errors.push(`${filePath}: node ${node.id} data.syncState is invalid`);
    }
    if (!Array.isArray(node.data.columns) || node.data.columns.length === 0) {
      errors.push(`${filePath}: node ${node.id} data.columns must be a non-empty array`);
      continue;
    }
    const primaryKeyCount = node.data.columns.filter(column => validateColumn(filePath, node.id, column)).length;
    if (primaryKeyCount === 0) {
      errors.push(`${filePath}: node ${node.id} should declare at least one primary key column`);
    }
    for (const column of node.data.columns) {
      if (isObject(column) && column.isPrimaryKey === true && column.notNull !== true) {
        errors.push(`${filePath}: node ${node.id} primary key ${column.name ?? '<unknown>'} must set notNull: true`);
      }
    }
  }

  for (const edge of doc.edges) {
    if (!isObject(edge)) {
      errors.push(`${filePath}: edge must be an object`);
      continue;
    }
    if (typeof edge.id !== 'string' || !edge.id.trim()) errors.push(`${filePath}: edge missing string id`);
    if (edge.type !== undefined && edge.type !== 'relation') errors.push(`${filePath}: edge ${edge.id ?? '<unknown>'} type must be "relation"`);
    if (!nodeIds.has(edge.source)) errors.push(`${filePath}: edge ${edge.id ?? '<unknown>'} has missing source ${edge.source}`);
    if (!nodeIds.has(edge.target)) errors.push(`${filePath}: edge ${edge.id ?? '<unknown>'} has missing target ${edge.target}`);
    if (edge.data?.relationType !== undefined && !RELATION_TYPES.has(edge.data.relationType)) {
      errors.push(`${filePath}: edge ${edge.id ?? '<unknown>'} relationType is invalid`);
    }
  }
}

const files = walkJsonFiles(rootPath);
let dbCount = 0;
const documentIds = new Map();

for (const file of files) {
  const doc = readJson(file);
  if (!doc) continue;
  if (!looksLikeDbDocument(file, doc)) continue;
  dbCount += 1;
  validateDb(file, doc);
  if (typeof doc.id === 'string' && doc.id.trim()) {
    const firstFile = documentIds.get(doc.id);
    if (firstFile) {
      errors.push(`${file}: duplicate DB document id "${doc.id}" already used by ${firstFile}`);
    } else {
      documentIds.set(doc.id, file);
    }
  }
}

if (dbCount === 0) errors.push(`${rootPath}: no DB metadata JSON files found`);

if (errors.length > 0) {
  console.error('Validation failed:');
  for (const error of errors) console.error(`- ${error}`);
  process.exit(1);
}

console.log('Validation: script passed');
