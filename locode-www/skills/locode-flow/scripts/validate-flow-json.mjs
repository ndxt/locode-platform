#!/usr/bin/env node
import fs from 'node:fs';
import path from 'node:path';

const root = process.argv[2];
const errors = [];
const LOCODE_ID_PATTERN = /^(?:[0-9a-f]{12}|[0-9a-f]{8})$/;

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
  throw: { required: ['message'], subChains: [] },
  script: { required: ['code'], subChains: [] },
  copy: { required: ['text'], subChains: [] },
  download: { required: ['url'], subChains: [] },
  emit: { required: ['event'], subChains: [] },
};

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

const WORKFLOW_NODE_TYPES = new Set(Object.keys(WORKFLOW_NODE_DEFINITIONS));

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

function isBlank(value) {
  return typeof value !== 'string' || value.trim().length === 0;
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
    errors.push(`${filePath}: ${actionPath}.gatewayFileId must be a 12-character lowercase hex id; legacy 8-character lowercase hex ids are accepted`);
  }
}

function validateLocodeId(filePath, label, value) {
  if (typeof value !== 'string' || !value.trim()) {
    errors.push(`${filePath}: ${label} must be a string`);
    return;
  }
  if (!LOCODE_ID_PATTERN.test(value)) {
    errors.push(`${filePath}: ${label} must be a 12-character lowercase hex id; legacy 8-character lowercase hex ids are accepted`);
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

function looksLikeFlowDocument(filePath, doc) {
  return filePath.endsWith('.flow.json') || (isObject(doc) && doc.type === 'workflow-flow');
}

function validateRoleAssignment(filePath, nodePath, properties) {
  const roleType = typeof properties.roleType === 'string' ? properties.roleType.trim() : '';
  if (!roleType) {
    errors.push(`${filePath}: ${nodePath}.properties.roleType is required`);
    return;
  }
  if (roleType === 'NO') return;
  if (roleType === 'EN') {
    if (isBlank(properties.powerExp)) {
      errors.push(`${filePath}: ${nodePath}.properties.powerExp is required when roleType is EN`);
    }
    return;
  }
  if (isBlank(properties.roleCode)) {
    errors.push(`${filePath}: ${nodePath}.properties.roleCode is required when roleType is ${roleType}`);
  }
}

function validateDeadlineProperties(filePath, nodePath, properties) {
  if (properties.limitType !== 'N' && isBlank(properties.timeLimit)) {
    errors.push(`${filePath}: ${nodePath}.properties.timeLimit is required when limitType is not N`);
  }
  if (properties.inheritType === '2' && isBlank(properties.inheritNodeCode)) {
    errors.push(`${filePath}: ${nodePath}.properties.inheritNodeCode is required when inheritType is 2`);
  }
  if (!properties.expireOpt || properties.expireOpt === 'O') return;
  if (isBlank(properties.warningParam)) {
    errors.push(`${filePath}: ${nodePath}.properties.warningParam is required when expireOpt is not O`);
  }
  if (properties.expireOpt === 'A' && isBlank(properties.expireCallApi)) {
    errors.push(`${filePath}: ${nodePath}.properties.expireCallApi is required when expireOpt is A`);
  }
}

function validateWorkflowNodeProperties(filePath, nodePath, type, properties) {
  if (type === 'commonly') {
    if (isBlank(properties.optCode)) errors.push(`${filePath}: ${nodePath}.properties.optCode is required`);
    if (isBlank(properties.optType)) errors.push(`${filePath}: ${nodePath}.properties.optType is required`);
    validateRoleAssignment(filePath, nodePath, properties);
    validateDeadlineProperties(filePath, nodePath, properties);
  }

  if (type === 'auto') {
    if (isBlank(properties.optType)) errors.push(`${filePath}: ${nodePath}.properties.optType is required`);
    if (properties.optType === 'M' && isBlank(properties.messageCode)) {
      errors.push(`${filePath}: ${nodePath}.properties.messageCode is required when optType is M`);
    }
    if (properties.optType === 'C' && isBlank(properties.optCode)) {
      errors.push(`${filePath}: ${nodePath}.properties.optCode is required when optType is C`);
    }
    if (properties.optType === 'B' && isBlank(properties.optBean)) {
      errors.push(`${filePath}: ${nodePath}.properties.optBean is required when optType is B`);
    }
    if (properties.optType === 'S' && isBlank(properties.optParam)) {
      errors.push(`${filePath}: ${nodePath}.properties.optParam is required when optType is S`);
    }
    if (
      properties.optType !== 'N' &&
      properties.optType !== 'S' &&
      (properties.optType !== 'C' || !isBlank(properties.optCode)) &&
      isBlank(properties.optParam)
    ) {
      errors.push(`${filePath}: ${nodePath}.properties.optParam is required for selected optType`);
    }
  }

  if (type === 'child') {
    if (isBlank(properties.subFlowCode)) errors.push(`${filePath}: ${nodePath}.properties.subFlowCode is required`);
    if (!isBlank(properties.subFlowCode) && isBlank(properties.optParam)) {
      errors.push(`${filePath}: ${nodePath}.properties.optParam is required when subFlowCode is set`);
    }
    validateDeadlineProperties(filePath, nodePath, properties);
  }

  if (type === 'synchro') {
    if (isBlank(properties.optType)) {
      errors.push(`${filePath}: ${nodePath}.properties.optType is required`);
    }
    if (properties.optType === 'T' && isBlank(properties.syncTimeDesc)) {
      errors.push(`${filePath}: ${nodePath}.properties.syncTimeDesc is required when optType is T`);
    }
    if (properties.optType === 'M' && isBlank(properties.messageCode)) {
      errors.push(`${filePath}: ${nodePath}.properties.messageCode is required when optType is M`);
    }
    if (isBlank(properties.optParam)) {
      errors.push(`${filePath}: ${nodePath}.properties.optParam is required for synchro nodes`);
    }
  }

  if (type === 'instance') {
    if (isBlank(properties.multiInstType)) {
      errors.push(`${filePath}: ${nodePath}.properties.multiInstType is required`);
      return;
    }
    if ((properties.multiInstType === 'D' || properties.multiInstType === 'U') && isBlank(properties.unitExp)) {
      errors.push(`${filePath}: ${nodePath}.properties.unitExp is required for multiInstType ${properties.multiInstType}`);
    }
    if (properties.multiInstType === 'U') validateRoleAssignment(filePath, nodePath, properties);
    if (properties.multiInstType === 'V' && isBlank(properties.optParam)) {
      errors.push(`${filePath}: ${nodePath}.properties.optParam is required when multiInstType is V`);
    }
  }

  if (type === 'converge') {
    if (isBlank(properties.convergeType)) {
      errors.push(`${filePath}: ${nodePath}.properties.convergeType is required`);
    }
    if (properties.convergeType && properties.convergeType !== 'A' && isBlank(properties.convergeParam)) {
      errors.push(`${filePath}: ${nodePath}.properties.convergeParam is required when convergeType is not A`);
    }
  }
}

function validateFlowDocument(filePath, doc) {
  if (!isObject(doc)) {
    errors.push(`${filePath}: workflow-flow document must be an object`);
    return;
  }
  validateLocodeId(filePath, 'workflow-flow.id', doc.id);
  if (doc.type !== 'workflow-flow') errors.push(`${filePath}: workflow-flow type must be "workflow-flow"`);
  if (typeof doc.name !== 'string' || !doc.name.trim()) errors.push(`${filePath}: workflow-flow missing string name`);
  if (!isObject(doc.attrs)) errors.push(`${filePath}: workflow-flow attrs must be an object`);
  if (!Array.isArray(doc.nodes)) errors.push(`${filePath}: workflow-flow nodes must be an array`);
  if (!Array.isArray(doc.edges)) errors.push(`${filePath}: workflow-flow edges must be an array`);
  if (!Array.isArray(doc.nodes) || !Array.isArray(doc.edges)) return;

  const nodeIds = new Set();
  let startCount = 0;
  let endCount = 0;

  doc.nodes.forEach((node, index) => {
    const nodePath = `nodes[${index}]`;
    if (!isObject(node)) {
      errors.push(`${filePath}: ${nodePath} must be an object`);
      return;
    }
    if (typeof node.id !== 'string' || !node.id.trim()) {
      errors.push(`${filePath}: ${nodePath}.id must be a string`);
    } else if (nodeIds.has(node.id)) {
      errors.push(`${filePath}: duplicate workflow node id "${node.id}"`);
    } else {
      nodeIds.add(node.id);
    }
    if (!WORKFLOW_NODE_TYPES.has(node.type)) {
      errors.push(`${filePath}: ${nodePath}.type "${node.type}" is not a known workflow node`);
      return;
    }
    if (node.type === 'start') startCount += 1;
    if (node.type === 'end') endCount += 1;
    if (typeof node.x !== 'number' || typeof node.y !== 'number') {
      errors.push(`${filePath}: ${nodePath}.x and ${nodePath}.y must be numbers`);
    }
    if (!isObject(node.properties)) {
      errors.push(`${filePath}: ${nodePath}.properties must be an object`);
      return;
    }

    const definition = WORKFLOW_NODE_DEFINITIONS[node.type];
    if (node.properties.nodeType !== definition.nodeType) {
      errors.push(`${filePath}: ${nodePath}.properties.nodeType must be "${definition.nodeType}" for ${node.type}`);
    }
    if (definition.routerType && node.properties.routerType !== definition.routerType) {
      errors.push(`${filePath}: ${nodePath}.properties.routerType must be "${definition.routerType}" for ${node.type}`);
    }
    validateWorkflowNodeProperties(filePath, nodePath, node.type, node.properties);
  });

  if (startCount !== 1) errors.push(`${filePath}: workflow-flow must include exactly one start node`);
  if (endCount < 1) errors.push(`${filePath}: workflow-flow must include at least one end node`);

  doc.edges.forEach((edge, index) => {
    const edgePath = `edges[${index}]`;
    if (!isObject(edge)) {
      errors.push(`${filePath}: ${edgePath} must be an object`);
      return;
    }
    if (typeof edge.id !== 'string' || !edge.id.trim()) errors.push(`${filePath}: ${edgePath}.id must be a string`);
    if (typeof edge.startNodeId !== 'string' || !edge.startNodeId.trim()) {
      errors.push(`${filePath}: ${edgePath}.startNodeId must be a string`);
    } else if (!nodeIds.has(edge.startNodeId)) {
      errors.push(`${filePath}: ${edgePath}.startNodeId "${edge.startNodeId}" does not match any node`);
    }
    if (typeof edge.endNodeId !== 'string' || !edge.endNodeId.trim()) {
      errors.push(`${filePath}: ${edgePath}.endNodeId must be a string`);
    } else if (!nodeIds.has(edge.endNodeId)) {
      errors.push(`${filePath}: ${edgePath}.endNodeId "${edge.endNodeId}" does not match any node`);
    }
  });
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
let workflowDocumentCount = 0;

for (const file of files) {
  const doc = readJson(file);
  if (doc === null) continue;
  if (looksLikeFlowDocument(file, doc)) {
    workflowDocumentCount += 1;
    validateFlowDocument(file, doc);
    continue;
  }
  const chains = collectFlowChains(doc);
  flowCount += chains.length;
  for (const { path: chainPath, chain } of chains) {
    validateActionChain(file, chain, chainPath);
  }
}

if (flowCount === 0 && workflowDocumentCount === 0) {
  errors.push(`${rootPath}: no Locode ActionChain flows or workflow-flow documents found`);
}

if (errors.length > 0) {
  console.error('Validation failed:');
  for (const error of errors) console.error(`- ${error}`);
  process.exit(1);
}

console.log('Validation: script passed');
