#!/usr/bin/env node
import fs from 'node:fs';
import path from 'node:path';

const root = process.argv[2];
const errors = [];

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
  visit(doc, item => {
    if (item.type === type) actions.push(item);
  });
  return actions;
}

function findModels(doc) {
  const models = [];
  visit(doc, item => {
    if (item.component === 'Model') models.push(item);
  });
  return models;
}

function validateApi(filePath, doc) {
  if (doc.type !== 'api-gateway') errors.push(`${filePath}: API type must be "api-gateway"`);
  if (typeof doc.id !== 'string' || !doc.id.trim()) errors.push(`${filePath}: API missing string id`);
  if (typeof doc.name !== 'string' || !doc.name.trim()) errors.push(`${filePath}: API missing string name`);
  if (!Array.isArray(doc.nodes)) errors.push(`${filePath}: API nodes must be an array`);
  if (!Array.isArray(doc.edges)) errors.push(`${filePath}: API edges must be an array`);
  if (!Array.isArray(doc.nodes) || !Array.isArray(doc.edges)) return;

  const nodeIds = new Set(doc.nodes.map(node => node?.id).filter(Boolean));
  const startNode = doc.nodes.find(node => node.kind === 'start');
  const endNode = doc.nodes.find(node => node.kind === 'end');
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
    if (!nodeIds.has(edge.source)) errors.push(`${filePath}: edge ${edge.id ?? '<unknown>'} has missing source ${edge.source}`);
    if (!nodeIds.has(edge.target)) errors.push(`${filePath}: edge ${edge.id ?? '<unknown>'} has missing target ${edge.target}`);
  }
}

function validatePage(filePath, doc) {
  if (typeof doc.id !== 'string' || !doc.id.trim()) errors.push(`${filePath}: page missing string id`);
  if (typeof doc.name !== 'string' || !doc.name.trim()) errors.push(`${filePath}: page missing string name`);
  if (!('body' in doc)) errors.push(`${filePath}: page missing body`);
  if (doc.dialogs !== undefined && !Array.isArray(doc.dialogs)) errors.push(`${filePath}: dialogs must be an array`);
  for (const action of findActions(doc, 'callGateway')) {
    if (typeof action.gatewayFileId !== 'string' || !action.gatewayFileId.trim()) {
      errors.push(`${filePath}: callGateway action must include string gatewayFileId`);
    }
  }
  for (const model of findModels(doc)) {
    if (!isObject(model.props) || typeof model.props.fileId !== 'string' || !model.props.fileId.trim()) {
      errors.push(`${filePath}: Model component must include props.fileId`);
    }
  }
}

const files = walkJsonFiles(rootPath);
const pages = [];
const apis = [];

for (const file of files) {
  const doc = readJson(file);
  if (!doc || !isObject(doc)) {
    if (doc !== null) errors.push(`${file}: JSON document must be an object`);
    continue;
  }
  if (doc.type === 'api-gateway' || file.endsWith('.api.json')) {
    apis.push({ file, doc });
  } else if ('body' in doc || 'methods' in doc || 'dialogs' in doc) {
    pages.push({ file, doc });
  }
}

for (const api of apis) validateApi(api.file, api.doc);
for (const page of pages) validatePage(page.file, page.doc);

if (pages.length === 0) errors.push(`${rootPath}: no page JSON files found`);
if (apis.length === 0) errors.push(`${rootPath}: no api-gateway JSON files found`);

const apiIds = new Set(apis.map(api => api.doc.id).filter(Boolean));
const pageIds = new Set(pages.map(page => page.doc.id).filter(Boolean));

for (const page of pages) {
  for (const action of findActions(page.doc, 'callGateway')) {
    const ref = action.gatewayFileId;
    if (typeof ref === 'string' && !ref.includes('{{') && !apiIds.has(ref)) {
      errors.push(`${page.file}: callGateway.gatewayFileId "${ref}" does not match any API id`);
    }
  }
  for (const model of findModels(page.doc)) {
    const ref = model.props?.fileId;
    if (typeof ref === 'string' && !ref.includes('{{') && !pageIds.has(ref)) {
      errors.push(`${page.file}: Model.props.fileId "${ref}" does not match any page id`);
    }
  }
}

if (errors.length > 0) {
  console.error('Validation failed:');
  for (const error of errors) console.error(`- ${error}`);
  process.exit(1);
}

console.log('Validation: script passed');
