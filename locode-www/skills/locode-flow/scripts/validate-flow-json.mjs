#!/usr/bin/env node
import fs from 'node:fs';
import path from 'node:path';

const root = process.argv[2];
const errors = [];
const LOCODE_ID_PATTERN = /^[0-9a-f]{8}$/;

if (!root) {
  console.error('Usage: node validate-flow-json.mjs <output-root>');
  process.exit(1);
}

const rootPath = path.resolve(root);

const CONTRACTS = {
  setState: { required: ['key', 'value'], subChains: [] },
  callMethod: { required: ['name'], subChains: [] },
  callModuleMethod: { required: ['moduleNodeId', 'name'], subChains: [] },
  callProp: { required: ['name'], subChains: [] },
  fetch: { required: [], subChains: ['onSuccess', 'onError', 'onFinally'] },
  callGateway: { required: ['gatewayFileId'], subChains: ['onSuccess', 'onError', 'onFinally'] },
  navigate: { required: [], subChains: [] },
  setQuery: { required: ['query'], subChains: [] },
  openUrl: { required: ['url'], subChains: [] },
  message: { required: ['content'], subChains: [] },
  notification: { required: ['message'], subChains: [] },
  confirm: { required: ['title'], subChains: ['onOk', 'onCancel'] },
  modal: { required: ['id', 'open'], subChains: [] },
  drawer: { required: ['id', 'open'], subChains: [] },
  validate: { required: ['formRef'], subChains: ['onSuccess', 'onError'] },
  resetForm: { required: ['formRef'], subChains: [] },
  setFormField: { required: ['formRef', 'field', 'value'], subChains: [] },
  condition: { required: ['if'], subChains: ['then', 'else'] },
  loop: { required: ['data', 'body'], subChains: ['body'] },
  batch: { required: ['actions'], subChains: ['actions'] },
  debounce: { required: ['wait', 'body'], subChains: ['body'], wait: true },
  throttle: { required: ['wait', 'body'], subChains: ['body'], wait: true },
  delay: { required: ['wait'], subChains: [], wait: true },
  tryCatch: { required: ['body'], subChains: ['body', 'catch', 'finally'] },
  script: { required: ['code'], subChains: [] },
  copy: { required: ['text'], subChains: [] },
  download: { required: ['url'], subChains: [] },
  emit: { required: ['event'], subChains: [] },
};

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

function isDynamicRef(value) {
  return typeof value === 'string' && value.includes('{{');
}

function validateGatewayFileId(filePath, actionPath, value) {
  if (typeof value !== 'string' || !value.trim()) {
    errors.push(`${filePath}: ${actionPath}.gatewayFileId must be a string`);
    return;
  }
  if (isDynamicRef(value)) return;
  if (!LOCODE_ID_PATTERN.test(value)) {
    errors.push(`${filePath}: ${actionPath}.gatewayFileId must be an 8-character lowercase hex id`);
  }
}

function validateActionChain(filePath, chain, actionPath) {
  if (!Array.isArray(chain)) {
    errors.push(`${filePath}: ${actionPath} must be an ActionChain array`);
    return;
  }

  for (let index = 0; index < chain.length; index += 1) {
    const action = chain[index];
    const currentPath = `${actionPath}[${index}]`;
    if (!isObject(action)) {
      errors.push(`${filePath}: ${currentPath} must be an action object`);
      continue;
    }

    const type = action.type;
    if (typeof type !== 'string' || !type.trim()) {
      errors.push(`${filePath}: ${currentPath}.type must be a string`);
      continue;
    }

    const contract = CONTRACTS[type];
    if (!contract) {
      errors.push(`${filePath}: ${currentPath}.type "${type}" is not a known Locode Action node`);
      continue;
    }

    for (const field of contract.required) {
      if (!(field in action)) {
        errors.push(`${filePath}: ${currentPath}.${field} is required for ${type}`);
      }
    }

    if (contract.wait && typeof action.wait !== 'number') {
      errors.push(`${filePath}: ${currentPath}.wait must be a number`);
    }

    if (type === 'callGateway') validateGatewayFileId(filePath, currentPath, action.gatewayFileId);

    for (const subChainName of contract.subChains) {
      if (action[subChainName] === undefined) continue;
      validateActionChain(filePath, action[subChainName], `${currentPath}.${subChainName}`);
    }
  }
}

function collectFlowChains(doc) {
  const chains = [];
  if (Array.isArray(doc)) {
    chains.push({ path: '$', chain: doc });
    return chains;
  }

  if (!isObject(doc)) return chains;

  if (Array.isArray(doc.body) && (typeof doc.name === 'string' || typeof doc.category === 'string')) {
    chains.push({ path: 'body', chain: doc.body });
  }

  if (isObject(doc.methods)) {
    for (const [name, method] of Object.entries(doc.methods)) {
      if (isObject(method) && Array.isArray(method.body)) {
        chains.push({ path: `methods.${name}.body`, chain: method.body });
      }
    }
  }

  if (isObject(doc.lifecycle)) {
    for (const key of ['onLoad', 'onMount', 'onUnmount']) {
      if (doc.lifecycle[key] !== undefined) {
        chains.push({ path: `lifecycle.${key}`, chain: doc.lifecycle[key] });
      }
    }
  }

  if (Array.isArray(doc.watchers)) {
    doc.watchers.forEach((watcher, index) => {
      if (isObject(watcher) && watcher.handler !== undefined) {
        chains.push({ path: `watchers[${index}].handler`, chain: watcher.handler });
      }
    });
  }

  if (isObject(doc.dataSources)) {
    for (const [name, datasource] of Object.entries(doc.dataSources)) {
      if (!isObject(datasource)) continue;
      for (const key of ['onSuccess', 'onError', 'onFinally']) {
        if (datasource[key] !== undefined) {
          chains.push({ path: `dataSources.${name}.${key}`, chain: datasource[key] });
        }
      }
    }
  }

  return chains;
}

const files = walkJsonFiles(rootPath);
let flowCount = 0;

for (const file of files) {
  const doc = readJson(file);
  if (doc === null) continue;
  const chains = collectFlowChains(doc);
  flowCount += chains.length;
  for (const { path: chainPath, chain } of chains) {
    validateActionChain(file, chain, chainPath);
  }
}

if (flowCount === 0) errors.push(`${rootPath}: no Locode ActionChain flows found`);

if (errors.length > 0) {
  console.error('Validation failed:');
  for (const error of errors) console.error(`- ${error}`);
  process.exit(1);
}

console.log('Validation: script passed');
