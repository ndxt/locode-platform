#!/usr/bin/env node
import {
  collectWorkflowFlowSaveIssues,
  normalizeWorkflowFlowIntent,
  WORKFLOW_FLOW_NODE_IDENTITIES,
} from './workflow-flow-intent.mjs';
import { collectFlowTopologyIssues } from './workflow-topology.mjs';
import { inspectWorkflowLayout } from './workflow-layout.mjs';
import fs from 'node:fs';
import path from 'node:path';

const root = process.argv[2];
const errors = [];
const warnings = [];
const existing = process.argv.includes('--existing');
const LOCODE_ID_PATTERN = /^[A-Za-z0-9_-]+$/;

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
  refreshTabs: { required: [], subChains: [] },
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

const WORKFLOW_NODE_DEFINITIONS = WORKFLOW_FLOW_NODE_IDENTITIES;

const WORKFLOW_NODE_TYPES = new Set(Object.keys(WORKFLOW_NODE_DEFINITIONS));

function walkJsonFiles(dir) {
  if (!fs.existsSync(dir)) return [];
  // 支持单文件入参（R7）：传入 .json 文件路径时直接校验该文件
  if (fs.statSync(dir).isFile()) return dir.endsWith('.json') ? [dir] : [];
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

function validateGatewayFileId(filePath, actionPath, value) {
  if (typeof value !== 'string' || !value.trim()) {
    errors.push(`${filePath}: ${actionPath}.gatewayFileId must be a string`);
    return;
  }
  if (isDynamicRef(value)) return;
  if (!LOCODE_ID_PATTERN.test(value)) {
    errors.push(
      `${filePath}: ${actionPath}.gatewayFileId must be a stable backend id containing only letters, digits, underscores or hyphens`,
    );
  }
}

function validateLocodeId(filePath, label, value) {
  if (typeof value !== 'string' || !value.trim()) {
    errors.push(`${filePath}: ${label} must be a string`);
    return;
  }
  if (!LOCODE_ID_PATTERN.test(value)) {
    errors.push(
      `${filePath}: ${label} must be a stable backend id containing only letters, digits, underscores or hyphens`,
    );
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

    if (type === 'navigate' && isObject(action.to) && action.to.workspace !== undefined) {
      const w = action.to.workspace;
      if (
        !isObject(w) ||
        Object.keys(w).some(
          (key) => !['target', 'reuse', 'key', 'title', 'refresh'].includes(key),
        ) ||
        (w.target !== undefined && !['current', 'tab'].includes(w.target)) ||
        (w.reuse !== undefined && !['match', 'never'].includes(w.reuse)) ||
        (w.key !== undefined && (typeof w.key !== 'string' || !w.key.trim())) ||
        (w.title !== undefined && typeof w.title !== 'string') ||
        (w.refresh !== undefined && typeof w.refresh !== 'boolean') ||
        action.back
      ) {
        errors.push(`${filePath}: ${currentPath}.to.workspace is invalid`);
      }
    }
    if (type === 'refreshTabs' && action.target !== undefined) {
      const target = action.target;
      const expression =
        (typeof target === 'string' && /^\s*\{\{[\s\S]*\}\}\s*$/.test(target)) ||
        (isObject(target) && (target.type === 'JSExpression' || target.__type === 'JSExpression'));
      if (
        !expression &&
        target !== 'opener' &&
        !(
          isObject(target) &&
          Object.keys(target).length === 1 &&
          ['key', 'pageId'].some((key) => typeof target[key] === 'string' && target[key].trim())
        )
      )
        errors.push(`${filePath}: ${currentPath}.target must be opener, {key}, or {pageId}`);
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
    errors.push(
      `${filePath}: ${nodePath}.properties.roleCode is required when roleType is ${roleType}`,
    );
  }
}

function validateDeadlineProperties(filePath, nodePath, properties) {
  if (properties.limitType !== 'N' && isBlank(properties.timeLimit)) {
    errors.push(
      `${filePath}: ${nodePath}.properties.timeLimit is required when limitType is not N`,
    );
  }
  if (properties.inheritType === '2' && isBlank(properties.inheritNodeCode)) {
    errors.push(
      `${filePath}: ${nodePath}.properties.inheritNodeCode is required when inheritType is 2`,
    );
  }
  if (!properties.expireOpt || properties.expireOpt === 'O') return;
  if (isBlank(properties.warningParam)) {
    errors.push(
      `${filePath}: ${nodePath}.properties.warningParam is required when expireOpt is not O`,
    );
  }
  if (properties.expireOpt === 'A' && isBlank(properties.expireCallApi)) {
    errors.push(
      `${filePath}: ${nodePath}.properties.expireCallApi is required when expireOpt is A`,
    );
  }
}

/** 解析 commonly 节点 optParam JSON 字符串里的 approve 键；无/坏 JSON 返回 null */
function parseApproveRule(properties) {
  const raw = properties.optParam;
  if (typeof raw !== 'string' || !raw.trim().startsWith('{')) return null;
  try {
    const parsed = JSON.parse(raw);
    if (!isObject(parsed) || !isObject(parsed.approve)) return null;
    return parsed.approve;
  } catch {
    return null;
  }
}

const APPROVE_MODES = new Set(['S', 'O', 'W', 'L', 'F']);
const APPROVE_REJECTS = new Set(['end', 'toStart', 'toPrev', 'route']);

/**
 * optParam.approve 校验（与后端发布校验 PageBindingSupport.validateApproveFormat 同规则）：
 * mode 枚举、W/L/F 必带 param、W 参数形态（十进制数值：正整数票数或 0-1 比率，
 * 与后端 Number 解析口径一致，放行 "1.0"/".5"/"2"）、reject 枚举、
 * maxChainLength/urge.dailyLimit 正整数。
 */
function validateApproveRule(filePath, nodePath, properties) {
  const approve = parseApproveRule(properties);
  if (approve === null) return;

  const mode = approve.mode;
  if (!APPROVE_MODES.has(mode)) {
    errors.push(
      `${filePath}: ${nodePath}.properties.optParam.approve.mode "${mode}" is not one of S/O/W/L/F`,
    );
    return;
  }
  if ((mode === 'W' || mode === 'L' || mode === 'F') && isBlank(approve.param)) {
    errors.push(
      `${filePath}: ${nodePath}.properties.optParam.approve.param is required for mode ${mode}`,
    );
  }
  if (mode === 'W' && !isBlank(approve.param)) {
    // 十进制数值口径（与后端 validateApproveFormat 对齐）：Number 可解析且 >0，
    // <1 为比率；≥1 必须为整数票数
    const param = String(approve.param).trim();
    const numeric = Number(param);
    if (!Number.isFinite(numeric) || numeric <= 0 || (numeric >= 1 && !Number.isInteger(numeric))) {
      errors.push(
        `${filePath}: ${nodePath}.properties.optParam.approve.param "${param}" must be a positive vote count or a 0-1 ratio`,
      );
    }
  }
  if (approve.reject !== undefined && !APPROVE_REJECTS.has(approve.reject)) {
    errors.push(
      `${filePath}: ${nodePath}.properties.optParam.approve.reject "${approve.reject}" is not one of end/toStart/toPrev/route`,
    );
  }
  if (
    approve.maxChainLength !== undefined &&
    !(Number.isInteger(approve.maxChainLength) && approve.maxChainLength > 0)
  ) {
    errors.push(
      `${filePath}: ${nodePath}.properties.optParam.approve.maxChainLength must be a positive integer`,
    );
  }
  if (approve.urge !== undefined && approve.urge !== null && !isObject(approve.urge)) {
    errors.push(`${filePath}: ${nodePath}.properties.optParam.approve.urge must be an object`);
  }
  if (
    isObject(approve.urge) &&
    approve.urge.dailyLimit !== undefined &&
    !(Number.isInteger(approve.urge.dailyLimit) && approve.urge.dailyLimit > 0)
  ) {
    errors.push(
      `${filePath}: ${nodePath}.properties.optParam.approve.urge.dailyLimit must be a positive integer`,
    );
  }
}

/**
 * 带 approve 规则的 C 节点拓扑检查（出口 + L3 结构）：
 * 出口——至少一条出线；单条出线后端单线直取无需条件；多条出线时每条 transCondition
 * 必须非空（后端运行期条件选线要求）；reject=route 时必须有通过条件之外的否决出线。
 * 结构——并行模式（S/O/W）的 C 必须被 instance(U) 包裹（入边起点为 multiInstType=U
 * 的 instance 节点）；串行模式（L/F）不得被包裹（串行模式不生成 G）。
 */
function validateApproveTopology(filePath, doc) {
  const approveNodes = new Map();
  doc.nodes.forEach((node) => {
    if (!isObject(node) || node.type !== 'commonly' || !isObject(node.properties)) return;
    const approve = parseApproveRule(node.properties);
    if (approve !== null)
      approveNodes.set(node.id, { approve, nodeCode: node.properties.nodeCode });
  });
  if (approveNodes.size === 0) return;

  const outgoing = new Map();
  const incoming = new Map();
  for (const nodeId of approveNodes.keys()) {
    outgoing.set(nodeId, []);
    incoming.set(nodeId, []);
  }
  doc.edges.forEach((edge) => {
    if (!isObject(edge) || typeof edge.startNodeId !== 'string') return;
    if (outgoing.has(edge.startNodeId)) outgoing.get(edge.startNodeId).push(edge);
    if (typeof edge.endNodeId === 'string' && incoming.has(edge.endNodeId)) {
      incoming.get(edge.endNodeId).push(edge);
    }
  });

  const routerNodeIds = new Set(
    doc.nodes
      .filter(
        (node) =>
          isObject(node) &&
          node.type === 'instance' &&
          isObject(node.properties) &&
          node.properties.multiInstType === 'U',
      )
      .map((node) => node.id),
  );

  for (const [nodeId, entry] of approveNodes) {
    const { approve, nodeCode } = entry;
    // E-4/E5：审批节点必须有环节代码（结论变量 _approveResult_<nodeCode> 依赖，与后端发布校验一致）
    if (isBlank(nodeCode)) {
      errors.push(
        `${filePath}: commonly node "${nodeId}" with optParam.approve must have a non-empty nodeCode (properties.nodeCode) — the conclusion variable _approveResult_<nodeCode> depends on it`,
      );
    }
    const directEdges = outgoing.get(nodeId) || [];
    const nextNode =
      directEdges.length === 1
        ? doc.nodes.find((node) => node.id === directEdges[0].endNodeId)
        : undefined;
    const edges =
      nextNode?.type === 'branch'
        ? doc.edges.filter((edge) => edge.startNodeId === nextNode.id)
        : directEdges;
    // 复审整改（E-4 配套）：出线条件引用 _approveResult_<X> 时 X 必须等于当前 nodeCode——
    // 改名漂移会导致条件静默失效且 PASS 落到 else 否决线；报错附建议修复文本
    if (!isBlank(nodeCode)) {
      const refPattern = /_approveResult_([A-Za-z0-9_]+)/g;
      for (const edge of edges) {
        const condition = String(edge.properties?.transCondition ?? '').trim();
        if (!condition) continue;
        for (const match of condition.matchAll(refPattern)) {
          if (match[1] !== nodeCode) {
            errors.push(
              `${filePath}: commonly node "${nodeId}" exit edge "${edge.id ?? ''}" references _approveResult_${match[1]} but the node code is "${nodeCode}" — change the condition to "_approveResult_${nodeCode} == 'agree'" (or revert the node code)`,
            );
            break; // 每条线只报一次
          }
        }
      }
    }
    if (edges.length === 0) {
      errors.push(
        `${filePath}: commonly node "${nodeId}" with optParam.approve must have at least one exit edge`,
      );
    }
    if (edges.length > 1) {
      edges.forEach((edge, index) => {
        if (isBlank(edge.properties?.transCondition)) {
          errors.push(
            `${filePath}: commonly node "${nodeId}" with optParam.approve has multiple exit edges; each one must have a non-empty transCondition (edge "${edge.id ?? index}")`,
          );
        }
      });
    }
    if (approve.reject === 'route') {
      const conditions = edges.map((edge) => String(edge.properties?.transCondition ?? '').trim());
      // 通过线两种写法都算（裸名兼容 / E-4 起 nodeCode 形式）
      const passConditionPattern = /^_approveResult(_[A-Za-z0-9_]+)?\s*==\s*'agree'$/;
      const hasRejectExit = conditions.some(
        (condition) => condition.length > 0 && !passConditionPattern.test(condition),
      );
      if (!hasRejectExit) {
        errors.push(
          `${filePath}: commonly node "${nodeId}" with approve.reject "route" must have a reject exit edge (transCondition "else" or a custom expression)`,
        );
      }
    }

    if (!APPROVE_MODES.has(approve.mode)) continue;
    const isParallel = approve.mode === 'S' || approve.mode === 'O' || approve.mode === 'W';
    const wrapped = (incoming.get(nodeId) || []).some((edge) =>
      routerNodeIds.has(edge.startNodeId),
    );
    if (isParallel && !wrapped) {
      errors.push(
        `${filePath}: commonly node "${nodeId}" with approve.mode ${approve.mode} must sit behind an instance node with multiInstType "U" (parallel approve requires per-person expansion)`,
      );
    }
    if (!isParallel && wrapped) {
      errors.push(
        `${filePath}: commonly node "${nodeId}" with approve.mode ${approve.mode} must not sit behind an instance node with multiInstType "U" (serial approve modes run as a single node)`,
      );
    }
  }
}

function validateWorkflowNodeProperties(filePath, nodePath, type, properties) {
  if (type === 'commonly') {
    if (isBlank(properties.optCode))
      errors.push(`${filePath}: ${nodePath}.properties.optCode is required`);
    if (isBlank(properties.optType))
      errors.push(`${filePath}: ${nodePath}.properties.optType is required`);
    validateRoleAssignment(filePath, nodePath, properties);
    validateDeadlineProperties(filePath, nodePath, properties);
    validateApproveRule(filePath, nodePath, properties);
  }

  if (type === 'auto') {
    if (isBlank(properties.optType))
      errors.push(`${filePath}: ${nodePath}.properties.optType is required`);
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
    if (isBlank(properties.subFlowCode))
      errors.push(`${filePath}: ${nodePath}.properties.subFlowCode is required`);
    if (!isBlank(properties.subFlowCode) && isBlank(properties.optParam)) {
      errors.push(
        `${filePath}: ${nodePath}.properties.optParam is required when subFlowCode is set`,
      );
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
    if (
      (properties.multiInstType === 'D' || properties.multiInstType === 'U') &&
      isBlank(properties.unitExp)
    ) {
      errors.push(
        `${filePath}: ${nodePath}.properties.unitExp is required for multiInstType ${properties.multiInstType}`,
      );
    }
    if (properties.multiInstType === 'U') validateRoleAssignment(filePath, nodePath, properties);
    if (properties.multiInstType === 'V' && isBlank(properties.optParam)) {
      errors.push(
        `${filePath}: ${nodePath}.properties.optParam is required when multiInstType is V`,
      );
    }
  }

  if (type === 'converge') {
    if (isBlank(properties.convergeType)) {
      errors.push(`${filePath}: ${nodePath}.properties.convergeType is required`);
    }
    if (
      properties.convergeType &&
      properties.convergeType !== 'A' &&
      isBlank(properties.convergeParam)
    ) {
      errors.push(
        `${filePath}: ${nodePath}.properties.convergeParam is required when convergeType is not A`,
      );
    }
  }
}

function validateFlowDocument(filePath, doc) {
  if (!isObject(doc)) {
    errors.push(`${filePath}: workflow-flow document must be an object`);
    return;
  }
  for (const issue of collectWorkflowFlowSaveIssues(doc))
    errors.push(filePath + ': ' + issue.code + ' ' + issue.pointer + ' ' + issue.message);
  doc = normalizeWorkflowFlowIntent(doc).document;
  validateLocodeId(filePath, 'workflow-flow.id', doc.id);
  if (doc.type !== 'workflow-flow')
    errors.push(`${filePath}: workflow-flow type must be "workflow-flow"`);
  if (typeof doc.name !== 'string' || !doc.name.trim())
    errors.push(`${filePath}: workflow-flow missing string name`);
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
      errors.push(
        `${filePath}: ${nodePath}.properties.nodeType must be "${definition.nodeType}" for ${node.type}`,
      );
    }
    if (definition.routerType && node.properties.routerType !== definition.routerType) {
      errors.push(
        `${filePath}: ${nodePath}.properties.routerType must be "${definition.routerType}" for ${node.type}`,
      );
    }
    validateWorkflowNodeProperties(filePath, nodePath, node.type, node.properties);
  });

  if (startCount !== 1)
    errors.push(`${filePath}: workflow-flow must include exactly one start node`);
  if (endCount < 1) errors.push(`${filePath}: workflow-flow must include at least one end node`);

  for (const issue of collectFlowTopologyIssues(doc))
    errors.push(`${filePath}: ${issue.code} ${issue.message}`);
  for (const issue of inspectWorkflowLayout(doc).issues) {
    const fatal =
      !existing &&
      [
        'FLOW_LAYOUT_NODE_OVERLAP',
        'FLOW_LAYOUT_EDGE_NODE_HIT',
        'FLOW_LAYOUT_UNROUTED_EDGE',
        'FLOW_LAYOUT_INVALID_ROUTE',
        'FLOW_LAYOUT_INVALID_ELEMENT_METADATA',
      ].includes(issue.code);
    (fatal ? errors : warnings).push(`${filePath}: ${issue.code} ${issue.message}`);
  }
  validateApproveTopology(filePath, doc);

  doc.edges.forEach((edge, index) => {
    const edgePath = `edges[${index}]`;
    if (!isObject(edge)) {
      errors.push(`${filePath}: ${edgePath} must be an object`);
      return;
    }
    if (typeof edge.id !== 'string' || !edge.id.trim())
      errors.push(`${filePath}: ${edgePath}.id must be a string`);
    if (typeof edge.startNodeId !== 'string' || !edge.startNodeId.trim()) {
      errors.push(`${filePath}: ${edgePath}.startNodeId must be a string`);
    } else if (!nodeIds.has(edge.startNodeId)) {
      errors.push(
        `${filePath}: ${edgePath}.startNodeId "${edge.startNodeId}" does not match any node`,
      );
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

  if (
    Array.isArray(doc.body) &&
    (typeof doc.name === 'string' || typeof doc.category === 'string')
  ) {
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
    for (const key of ['onLoad', 'onMount', 'onShow', 'onRefresh', 'onUnmount']) {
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

for (const warning of warnings) console.warn(`Warning: ${warning}`);
if (errors.length > 0) {
  console.error('Validation failed:');
  for (const error of errors) console.error(`- ${error}`);
  process.exit(1);
}

console.log('Validation: script passed');
