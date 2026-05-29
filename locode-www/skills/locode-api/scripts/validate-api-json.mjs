#!/usr/bin/env node
import fs from 'node:fs';
import path from 'node:path';

const root = process.argv[2];
const errors = [];
const LOCODE_ID_PATTERN = /^[0-9a-f]{8}$/;
const NODE_ID_PATTERN = /^[A-Za-z_][A-Za-z0-9_]*$/;

if (!root) {
  console.error('Usage: node validate-api-json.mjs <output-root>');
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

function unwrapVariableReference(value) {
  if (isObject(value) && value.__type__ === 'variable' && typeof value.value === 'string') {
    return value.value.trim();
  }
  if (typeof value === 'string') {
    return value.trim();
  }
  return '';
}

function validateLocodeId(filePath, label, value) {
  if (typeof value !== 'string' || !value.trim()) {
    errors.push(`${filePath}: ${label} must be a string`);
    return;
  }
  if (!LOCODE_ID_PATTERN.test(value)) {
    errors.push(`${filePath}: ${label} must be an 8-character lowercase hex id`);
  }
}

function validateApi(filePath, doc) {
  if (!isObject(doc)) {
    errors.push(`${filePath}: api must be a JSON object`);
    return;
  }
  if (doc.type !== 'api-gateway') errors.push(`${filePath}: type must be "api-gateway"`);
  validateLocodeId(filePath, 'API id', doc.id);
  if (typeof doc.name !== 'string' || !doc.name.trim()) errors.push(`${filePath}: missing string name`);
  if (!Array.isArray(doc.nodes)) errors.push(`${filePath}: nodes must be an array`);
  if (!Array.isArray(doc.edges)) errors.push(`${filePath}: edges must be an array`);
  if (!Array.isArray(doc.nodes) || !Array.isArray(doc.edges)) return;

  const nodeIds = new Set();
  for (const node of doc.nodes) {
    if (!isObject(node) || typeof node.id !== 'string' || !node.id.trim()) {
      errors.push(`${filePath}: every node must include string id`);
      continue;
    }
    if (nodeIds.has(node.id)) errors.push(`${filePath}: duplicate node id ${node.id}`);
    if (!NODE_ID_PATTERN.test(node.id)) {
      errors.push(`${filePath}: node id ${node.id} must match [A-Za-z_][A-Za-z0-9_]* so backend variable references can resolve it`);
    }
    nodeIds.add(node.id);
    if (node.kind === 'script') {
      if (!isObject(node.config) || typeof node.config.variableName !== 'string' || typeof node.config.code !== 'string') {
        errors.push(`${filePath}: script node ${node.id} must include config.variableName and config.code`);
      }
    }
    if (node.kind === 'query' || node.kind === 'update') {
      if (!isObject(node.config) || typeof node.config.tableId !== 'string' || !node.config.tableId.trim()) {
        errors.push(`${filePath}: ${node.kind} node ${node.id} must include config.tableId`);
      }
    }
  }

  const startNode = doc.nodes.find(node => node.kind === 'start');
  const endNode = doc.nodes.find(node => node.kind === 'end');
  if (!startNode) errors.push(`${filePath}: missing start node`);
  if (!endNode) errors.push(`${filePath}: missing end node`);

  for (const node of doc.nodes) {
    if (node.kind !== 'end' || !isObject(node.config)) continue;
    const returnRef = unwrapVariableReference(node.config.returnData);
    if (returnRef && !NODE_ID_PATTERN.test(returnRef) && !returnRef.includes('.')) {
      errors.push(`${filePath}: end node ${node.id} returnData variable "${returnRef}" is not expression-safe; use an upstream node id like node_query`);
    }
    const dotIndex = returnRef.indexOf('.');
    if (dotIndex <= 0) continue;
    const referencedNodeId = returnRef.slice(0, dotIndex);
    if (nodeIds.has(referencedNodeId)) {
      errors.push(`${filePath}: end node ${node.id} returnData should use upstream node id "${referencedNodeId}", not "${returnRef}"`);
    }
  }

  if (startNode) {
    const method = startNode.config?.httpMethod;
    const routePath = startNode.config?.path;
    if (!['GET', 'POST', 'PUT', 'PATCH', 'DELETE'].includes(method)) {
      errors.push(`${filePath}: start.config.httpMethod must be GET, POST, PUT, PATCH, or DELETE`);
    }
    if (typeof routePath !== 'string' || !routePath.startsWith('/')) {
      errors.push(`${filePath}: start.config.path must start with /`);
    }
  }

  for (const edge of doc.edges) {
    if (!isObject(edge) || typeof edge.source !== 'string' || typeof edge.target !== 'string') {
      errors.push(`${filePath}: every edge must include source and target`);
      continue;
    }
    if (!nodeIds.has(edge.source)) errors.push(`${filePath}: edge ${edge.id ?? '<unknown>'} has missing source ${edge.source}`);
    if (!nodeIds.has(edge.target)) errors.push(`${filePath}: edge ${edge.id ?? '<unknown>'} has missing target ${edge.target}`);
  }

  const text = JSON.stringify(doc);
  const routePath = startNode?.config?.path ?? '';
  const roleText = `${doc.id} ${doc.name} ${routePath}`.toLowerCase();
  const isQuery = roleText.includes('query') || roleText.includes('list') || roleText.includes('查询') || roleText.includes('列表');
  const isSave = roleText.includes('save') || roleText.includes('保存');
  const isDelete = roleText.includes('delete') || roleText.includes('删除');
  const hasMetadataListQuery = doc.nodes.some(node => (
    node.kind === 'query'
    && node.config?.queryType === 'list'
    && node.config?.isReturnPageInfo !== false
  ));

  if (isQuery && !hasMetadataListQuery && (!text.includes('objList') || !text.includes('pageDesc'))) {
    errors.push(`${filePath}: query/list API should return objList and pageDesc`);
  }
  if ((isSave || isDelete) && startNode?.config?.httpMethod === 'GET') {
    errors.push(`${filePath}: save/delete API should not use GET`);
  }
}

const files = walkJsonFiles(rootPath);
let apiCount = 0;
const apiIds = new Map();

for (const file of files) {
  const doc = readJson(file);
  if (!doc) continue;
  const looksLikeApi = isObject(doc) && (doc.type === 'api-gateway' || file.endsWith('.api.json'));
  if (!looksLikeApi) continue;
  apiCount += 1;
  validateApi(file, doc);
  if (typeof doc.id === 'string' && doc.id.trim()) {
    const firstFile = apiIds.get(doc.id);
    if (firstFile) {
      errors.push(`${file}: duplicate API id "${doc.id}" already used by ${firstFile}`);
    } else {
      apiIds.set(doc.id, file);
    }
  }
}

if (apiCount === 0) errors.push(`${rootPath}: no api-gateway JSON files found`);

if (errors.length > 0) {
  console.error('Validation failed:');
  for (const error of errors) console.error(`- ${error}`);
  process.exit(1);
}

console.log('Validation: script passed');
