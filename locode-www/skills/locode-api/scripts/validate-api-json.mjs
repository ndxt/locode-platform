#!/usr/bin/env node
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = process.argv[2];
const errors = [];
const LOCODE_ID_PATTERN = /^(?:[0-9a-f]{12}|[0-9a-f]{8})$/;
const NODE_ID_PATTERN = /^[A-Za-z_][A-Za-z0-9_]*$/;
const TASK_TYPES = new Set(['G', 'P', 'U', 'D', 'T', 'M', 'S']);
const HTTP_METHOD_TO_TASK_TYPE = {
  GET: 'G',
  POST: 'P',
  PUT: 'U',
  DELETE: 'D',
};
const TASK_TYPE_TO_HTTP_METHOD = {
  G: 'GET',
  P: 'POST',
  U: 'PUT',
  D: 'DELETE',
};
const RESERVED_CONTEXT_ROOTS = [
  '__request_body',
  '__request_file',
  '__request_params',
  '__request_url_params',
  '__request_cookies',
  '__request_headers',
  '__session_user',
  '__session_login',
  '__last_return',
  '__last_error',
  '__queue_message',
  '__module_params',
];
const RESERVED_CONTEXT_PATTERN = new RegExp(
  `\\b(${RESERVED_CONTEXT_ROOTS.join('|')})(?:\\.[A-Za-z_][A-Za-z0-9_]*)*`,
  'g',
);
const LEGACY_CONTEXT_PATTERN = /\brequest\.(query|body)\b/;
const INVALID_SESSION_CONTEXT_PATTERN = /\b__session(?:\.[A-Za-z_][A-Za-z0-9_]*)+\b/g;
const METADATA_FILTER_SUFFIX_PATTERN = /_(gt|ge|lt|le|ne|nv|nn|in|ni|lk|nk|ft|eq)$/;
const REQUEST_PARAM_REFERENCE_PATTERN = /__request_params\.([A-Za-z_][A-Za-z0-9_]*)/g;
const SQL_QUERY_CONTEXT_PATTERN =
  /\b(__request_params|__request_body|__request_file|__request_url_params|__request_cookies|__request_headers|__session_user|__session_login|__module_params|__queue_message)\.[A-Za-z_][A-Za-z0-9_.]*/g;
const SQL_TEXT_CONTEXT_PATTERN =
  /\b(__request_params|__request_body|__request_file|__request_url_params|__request_cookies|__request_headers|__session_user|__session_login|__module_params|__queue_message)(?:\.[A-Za-z_][A-Za-z0-9_.]*)?/g;
const SQL_NAMED_PARAM_PATTERN = /(^|[^:]):([A-Za-z_][A-Za-z0-9_]*)/g;
const SQL_IN_NAMED_PARAM_PATTERN = /\bin\s*\(\s*:([A-Za-z_][A-Za-z0-9_]*)\s*\)/gi;
const SQL_PARAMETER_DRIVER_FRAGMENT_PATTERN = /\[[^\]]+\|[^\]]*\]/;
const SQL_CAMEL_RESULT_ALIAS_PATTERN = /\bas\s+([A-Za-z_][A-Za-z0-9]*[A-Z][A-Za-z0-9_]*)\b/g;
const DIRECT_CONTEXT_TEMPLATE_PATTERN =
  /^=\s*(__request_body|__request_params|__request_file|__request_url_params|__request_cookies|__request_headers|__session_user|__session_login|__module_params|__queue_message)\.[A-Za-z_][A-Za-z0-9_.[\]]*\s*$/;
const SCRIPT_RUNOPT_PATTERN = /\brunOpt\s*\(/;
const SCRIPT_SESSION_USER_PATTERN = /\b__session_user\b/;
const SCRIPT_DIRECT_SESSION_USER_NAME_PATTERN = /\b(?:sessionUser|currentUser|userSession|loginUser)\s*\.\s*userName\b/;
const SCRIPT_SESSION_USER_NAME_SAFE_PATTERN =
  /\bgetUserName\s*\(|\bgetBeanValue\s*\([^)]*['"]userName['"]/;

if (!root) {
  console.error('Usage: node validate-api-json.mjs <output-root>');
  process.exit(1);
}

const rootPath = path.resolve(root);
const scriptDir = path.dirname(fileURLToPath(import.meta.url));
const NODE_REFERENCE_ROOT = path.resolve(scriptDir, '..', 'references', 'nodes');
const NODE_PORT_REGISTRY = loadNodePortRegistry(NODE_REFERENCE_ROOT);

function walkJsonFiles(dir) {
  if (!fs.existsSync(dir)) return [];
  const stat = fs.statSync(dir);
  if (stat.isFile()) return dir.endsWith('.json') ? [dir] : [];
  if (!stat.isDirectory()) return [];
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

function walkMarkdownFiles(dir) {
  if (!fs.existsSync(dir)) return [];
  const stat = fs.statSync(dir);
  if (!stat.isDirectory()) return [];
  const entries = fs.readdirSync(dir, { withFileTypes: true });
  const files = [];
  for (const entry of entries) {
    const fullPath = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      files.push(...walkMarkdownFiles(fullPath));
    } else if (entry.isFile() && entry.name.endsWith('.md')) {
      files.push(fullPath);
    }
  }
  return files;
}

function parseNodePortReference(filePath) {
  const text = fs.readFileSync(filePath, 'utf8');
  const kind = text.match(/^- kind: `([^`]+)`/m)?.[1];
  if (!kind) return null;

  const ports = {
    inputs: new Set(),
    outputs: new Set(),
  };
  let section = '';
  for (const line of text.split(/\r?\n/)) {
    if (/^##\s+/.test(line) && !/^###\s+/.test(line)) section = '';
    if (/^### Inputs\b/.test(line)) {
      section = 'inputs';
      continue;
    }
    if (/^### Outputs\b/.test(line)) {
      section = 'outputs';
      continue;
    }
    if (!section) continue;
    const port = line.match(/^- `([^`]+)`:/)?.[1];
    if (port) ports[section].add(port);
  }
  return [kind, ports];
}

function loadNodePortRegistry(referenceRoot) {
  const registry = new Map();
  for (const filePath of walkMarkdownFiles(referenceRoot)) {
    const entry = parseNodePortReference(filePath);
    if (!entry) continue;
    registry.set(entry[0], entry[1]);
  }
  return registry;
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

function isTypedValue(value) {
  return isObject(value) && typeof value.__type__ === 'string';
}

function isDirectContextTemplate(value) {
  return (
    isObject(value) &&
    value.__type__ === 'template' &&
    typeof value.value === 'string' &&
    DIRECT_CONTEXT_TEMPLATE_PATTERN.test(value.value.trim())
  );
}

function getDirectContextTemplateExpression(value) {
  return isDirectContextTemplate(value) ? value.value.trim().slice(1).trim() : '';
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

function unwrapStringConfig(value) {
  if (typeof value === 'string') return value.trim();
  if (isObject(value) && typeof value.value === 'string') return value.value.trim();
  return '';
}

function hasNonEmptyConfigValue(value) {
  if (value === undefined || value === null) return false;
  if (typeof value === 'string') return value.trim().length > 0;
  if (Array.isArray(value)) return value.length > 0;
  if (isObject(value)) {
    if (typeof value.value === 'string') return value.value.trim().length > 0;
    return Object.keys(value).length > 0;
  }
  return true;
}

function hasNonEmptyMapConfig(value) {
  if (!isObject(value)) return false;
  if (value.__type__ === 'list-as-map') {
    return (
      Array.isArray(value.value) &&
      value.value.some(
        (item) =>
          isObject(item) &&
          typeof item.key === 'string' &&
          item.key.trim() &&
          hasNonEmptyConfigValue(
            Object.prototype.hasOwnProperty.call(item, 'value') ? item.value : item.template,
          ),
      )
    );
  }
  return Object.entries(value).some(
    ([key, nested]) =>
      key !== '__type__' &&
      key !== 'value' &&
      typeof key === 'string' &&
      key.trim() &&
      hasNonEmptyConfigValue(nested),
  );
}

function stringifyValue(value) {
  if (value === undefined) return '';
  try {
    return JSON.stringify(value) ?? '';
  } catch {
    return String(value);
  }
}

function hasMetadataFilterSuffix(key) {
  return METADATA_FILTER_SUFFIX_PATTERN.test(key);
}

function collectRequestParamReferences(value) {
  const refs = new Set();
  const text = stringifyValue(value);
  for (const match of text.matchAll(REQUEST_PARAM_REFERENCE_PATTERN)) {
    refs.add(match[1]);
  }
  return [...refs];
}

function collectSqlNamedParams(sql) {
  const params = new Set();
  for (const match of sql.matchAll(SQL_NAMED_PARAM_PATTERN)) {
    params.add(match[2]);
  }
  return [...params];
}

function escapeRegExp(value) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function unwrapFormulaExpression(value) {
  const expression = typeof value === 'string' ? value.trim() : '';
  const match = expression.match(/^\$\{([\s\S]*)\}$/);
  return match ? match[1].trim() : expression;
}

function countSqlStatements(sql) {
  let statementCount = 0;
  let hasContent = false;
  let quote = '';
  let lineComment = false;
  let blockComment = false;

  for (let index = 0; index < sql.length; index += 1) {
    const char = sql[index];
    const next = sql[index + 1];

    if (lineComment) {
      if (char === '\n' || char === '\r') lineComment = false;
      continue;
    }

    if (blockComment) {
      if (char === '*' && next === '/') {
        blockComment = false;
        index += 1;
      }
      continue;
    }

    if (quote) {
      if (quote === "'" && char === "'" && next === "'") {
        index += 1;
        continue;
      }
      if (char === '\\' && next) {
        index += 1;
        continue;
      }
      if (char === quote) quote = '';
      continue;
    }

    if (char === '-' && next === '-') {
      lineComment = true;
      index += 1;
      continue;
    }

    if (char === '/' && next === '*') {
      blockComment = true;
      index += 1;
      continue;
    }

    if (char === "'" || char === '"' || char === '`') {
      quote = char;
      hasContent = true;
      continue;
    }

    if (char === ';') {
      if (hasContent) {
        statementCount += 1;
        hasContent = false;
      }
      continue;
    }

    if (!/\s/.test(char)) {
      hasContent = true;
    }
  }

  if (hasContent) statementCount += 1;
  return statementCount;
}

function getTaskType(doc, startNode) {
  const metaTaskType = doc.meta?.taskType;
  if (TASK_TYPES.has(metaTaskType)) return metaTaskType;
  const method = startNode?.config?.httpMethod;
  if (typeof method === 'string') {
    return HTTP_METHOD_TO_TASK_TYPE[method.toUpperCase()] ?? 'G';
  }
  return 'G';
}

function getRequestBodyType(doc) {
  return doc.meta?.requestBodyType === 'file' ? 'file' : 'obj';
}

function getAvailableContextRoots(doc, startNode) {
  const taskType = getTaskType(doc, startNode);
  const roots = new Set(['__session_user', '__session_login', '__last_return', '__last_error']);
  const addHttpCommon = () => {
    roots.add('__request_url_params');
    roots.add('__request_cookies');
    roots.add('__request_headers');
  };

  if (taskType === 'G' || taskType === 'D') {
    roots.add('__request_params');
    addHttpCommon();
  } else if (taskType === 'P' || taskType === 'U') {
    roots.add(getRequestBodyType(doc) === 'file' ? '__request_file' : '__request_body');
    addHttpCommon();
  } else if (taskType === 'T') {
    roots.add('__request_params');
  } else if (taskType === 'M') {
    roots.add('__queue_message');
  } else if (taskType === 'S') {
    roots.add('__module_params');
    roots.add('__request_params');
    roots.add('__request_cookies');
    roots.add('__request_headers');
  }

  return roots;
}

function validateMetadataQueryConfig(filePath, node) {
  if (!isObject(node.config)) return;
  const config = node.config;
  const queryParams = config.queryParams;
  const queryParamKeys = isObject(queryParams) ? Object.keys(queryParams) : [];

  for (const key of queryParamKeys) {
    if (key.includes('_like')) {
      errors.push(
        `${filePath}: metadata query node ${node.id} uses "${key}"; use backend suffix "_lk", for example "(like)userName_lk"`,
      );
    }
  }

  if (config.queryType === 'get') {
    if (config.isAppendRequestParams !== true) {
      errors.push(
        `${filePath}: metadata detail query node ${node.id} should set isAppendRequestParams true so backend uses __request_params as the primary key map`,
      );
    }
    if (Object.hasOwn(config, 'queryParams')) {
      errors.push(
        `${filePath}: metadata detail query node ${node.id} should omit queryParams; pass the raw primary key request param directly and append request params`,
      );
    }
    for (const key of queryParamKeys) {
      if (hasMetadataFilterSuffix(key)) {
        errors.push(
          `${filePath}: metadata detail query node ${node.id} should use raw primary key propertyName "${key.replace(METADATA_FILTER_SUFFIX_PATTERN, '')}", not filter key "${key}"`,
        );
      }
    }
    return;
  }

  if (config.queryType !== 'list') return;
  if (config.isAppendRequestParams === true) {
    errors.push(
      `${filePath}: metadata list query node ${node.id} should keep isAppendRequestParams false and map filters explicitly in queryParams`,
    );
  }

  const pageNoText = stringifyValue(config.pageNo);
  const pageSizeText = stringifyValue(config.pageSize);

  if (isObject(queryParams) && Object.hasOwn(queryParams, 'pageNo')) {
    errors.push(
      `${filePath}: metadata list query node ${node.id} should bind pageNo in the node pageNo field, not queryParams.pageNo`,
    );
  }
  if (isObject(queryParams) && Object.hasOwn(queryParams, 'pageSize')) {
    errors.push(
      `${filePath}: metadata list query node ${node.id} should bind pageSize in the node pageSize field, not queryParams.pageSize`,
    );
  }
  if (isObject(queryParams) && Object.hasOwn(queryParams, 'sort')) {
    errors.push(
      `${filePath}: metadata list query node ${node.id} should bind sort in the node sort field, not queryParams.sort`,
    );
  }
  if (isObject(queryParams) && Object.hasOwn(queryParams, 'order')) {
    errors.push(
      `${filePath}: metadata list query node ${node.id} should bind order in the node order field, not queryParams.order`,
    );
  }

  if (!pageNoText.includes('__request_params.pageNo')) {
    errors.push(
      `${filePath}: metadata list query node ${node.id} pageNo should reference __request_params.pageNo in the independent pageNo field`,
    );
  }
  if (!pageSizeText.includes('__request_params.pageSize')) {
    errors.push(
      `${filePath}: metadata list query node ${node.id} pageSize should reference __request_params.pageSize in the independent pageSize field`,
    );
  }
}

function validateMetadataUpdateConfig(filePath, node) {
  if (!isObject(node.config)) return;
  const data = node.config.data;
  if (!isObject(data) || typeof data.__type__ === 'string') return;
  for (const key of Object.keys(data)) {
    if (!hasMetadataFilterSuffix(key)) continue;
    errors.push(
      `${filePath}: metadata update node ${node.id} data should use raw propertyName "${key.replace(METADATA_FILTER_SUFFIX_PATTERN, '')}", not filter key "${key}"`,
    );
  }
}

function validateSqlQueryParamValue(filePath, node, value, pathSegments) {
  const pathLabel = pathSegments.join('.');
  const typedKind = isObject(value) && typeof value.__type__ === 'string' ? value.__type__ : '';
  if (typedKind === 'variable') {
    errors.push(
      `${filePath}: sql-query node ${node.id} ${pathLabel} uses "__type__: variable"; SqlQuery queryParams editor contract supports constants and templates, so use a template such as "=node_body.applyId"`,
    );
  }

  const text =
    typeof value === 'string'
      ? value
      : isObject(value) && typeof value.value === 'string'
        ? value.value
        : '';
  if (text.includes('__request_body')) {
    errors.push(
      `${filePath}: sql-query node ${node.id} ${pathLabel} references __request_body directly; extract POST/PUT body fields in an upstream script node and bind queryParams with a template such as "=node_body.applyId"`,
    );
  }

  if (typedKind && typedKind !== 'list-as-map') return;

  if (Array.isArray(value)) {
    value.forEach((item, index) =>
      validateSqlQueryParamValue(filePath, node, item, [...pathSegments, String(index)]),
    );
    return;
  }
  if (!isObject(value)) return;
  for (const [key, nested] of Object.entries(value)) {
    if (key === '__type__') continue;
    validateSqlQueryParamValue(filePath, node, nested, [...pathSegments, key]);
  }
}

function validateSqlQueryConfig(filePath, node) {
  if (!isObject(node.config)) {
    errors.push(
      `${filePath}: sql-query node ${node.id} must include config.databaseId and config.querySql`,
    );
    return;
  }
  const config = node.config;
  const querySql = typeof config.querySql === 'string' ? config.querySql : '';
  const queryParams = isObject(config.queryParams) ? config.queryParams : {};

  if (config.sql !== undefined) {
    errors.push(
      `${filePath}: sql-query node ${node.id} uses unsupported config.sql; use config.querySql instead`,
    );
  }
  if (config.databaseCode !== undefined && config.databaseId === undefined) {
    errors.push(
      `${filePath}: sql-query node ${node.id} uses unsupported config.databaseCode; use config.databaseId instead`,
    );
  }
  if (typeof config.databaseId !== 'string' || !config.databaseId.trim()) {
    errors.push(`${filePath}: sql-query node ${node.id} must include non-empty config.databaseId`);
  }
  if (!querySql.trim()) {
    errors.push(`${filePath}: sql-query node ${node.id} must include non-empty config.querySql`);
  }

  for (const match of querySql.matchAll(SQL_QUERY_CONTEXT_PATTERN)) {
    errors.push(
      `${filePath}: sql-query node ${node.id} querySql must reference SQL parameter names only; map ${match[0]} through queryParams instead`,
    );
  }
  for (const match of querySql.matchAll(SQL_CAMEL_RESULT_ALIAS_PATTERN)) {
    errors.push(
      `${filePath}: sql-query node ${node.id} should not alias result columns to camelCase "${match[1]}"; SqlQuery converts snake_case result columns to camelCase automatically`,
    );
  }
  validateSqlQueryParamValue(filePath, node, queryParams, ['queryParams']);

  if (config.isPaging !== true) return;
  const hasPageNo = Object.hasOwn(queryParams, 'pageNo');
  const hasPageSize = Object.hasOwn(queryParams, 'pageSize');
  const appendsRequestParams = config.isAppendRequestParams === true;

  if (!hasPageNo && !appendsRequestParams) {
    errors.push(
      `${filePath}: paged sql-query node ${node.id} should bind pageNo in queryParams.pageNo because backend reads paging from the SQL parameter map`,
    );
  }
  if (!hasPageSize && !appendsRequestParams) {
    errors.push(
      `${filePath}: paged sql-query node ${node.id} should bind pageSize in queryParams.pageSize because backend reads paging from the SQL parameter map`,
    );
  }
}

function getSqlQueryResultShape(node) {
  if (!isObject(node?.config)) return 'array';
  if (node.config.offlineFile === true) return 'file';
  if (node.config.firstRowAsObject === true) return 'object';
  if (node.config.isPaging === true && node.config.isReturnPageInfo === true) return 'page';
  return 'array';
}

function isOfflineSqlFileNode(node) {
  return isObject(node) && node.kind === 'sql-query' && getSqlQueryResultShape(node) === 'file';
}

function isFileProducingNode(node) {
  return isObject(node) && (node.kind === 'excel-out' || node.kind === 'report' || isOfflineSqlFileNode(node));
}

function buildSqlQueryResultShapes(nodes) {
  const resultShapes = new Map();
  for (const node of nodes) {
    if (!isObject(node) || node.kind !== 'sql-query' || typeof node.id !== 'string') continue;
    resultShapes.set(node.id, getSqlQueryResultShape(node));
  }
  return resultShapes;
}

function validateExcelOutConfig(filePath, node) {
  if (!isObject(node.config)) {
    errors.push(`${filePath}: excel-out node ${node.id} must include config`);
    return;
  }
  const config = node.config;
  const optType = unwrapStringConfig(config.optType);
  const fileName = unwrapStringConfig(config.fileName);

  if (!hasNonEmptyConfigValue(config.data)) {
    errors.push(`${filePath}: excel-out node ${node.id} must bind config.data to an array dataset`);
  }
  if (!optType) {
    errors.push(`${filePath}: excel-out node ${node.id} must set config.optType, usually "blank"`);
  } else if (!['blank', 'append', 'template', 'jxls'].includes(optType)) {
    errors.push(
      `${filePath}: excel-out node ${node.id} config.optType "${optType}" is invalid; expected blank, append, template, or jxls`,
    );
  }
  if (optType !== 'append' && !hasNonEmptyConfigValue(config.fileName)) {
    errors.push(`${filePath}: excel-out node ${node.id} must set config.fileName`);
  }
  if (fileName.toLowerCase().includes('.xls') && !fileName.toLowerCase().includes('.xlsx')) {
    errors.push(
      `${filePath}: excel-out node ${node.id} config.fileName should not force .xls; backend writes .xlsx and appends the extension automatically`,
    );
  }
  if (optType === 'append' && !hasNonEmptyConfigValue(config.excelFile)) {
    errors.push(`${filePath}: excel-out node ${node.id} with optType=append must set config.excelFile`);
  }
  if ((optType === 'template' || optType === 'jxls') && !hasNonEmptyConfigValue(config.templateFile)) {
    errors.push(
      `${filePath}: excel-out node ${node.id} with optType=${optType} must set config.templateFile`,
    );
  }
  if (optType !== 'jxls' && !hasNonEmptyMapConfig(config.columnFieldMap)) {
    errors.push(
      `${filePath}: excel-out node ${node.id} should set config.columnFieldMap, mapping Excel headers to upstream dataset fields`,
    );
  }
  if (unwrapStringConfig(config.sheetName) === 'Sheet1"') {
    errors.push(`${filePath}: excel-out node ${node.id} sheetName default should be "Sheet1"`);
  }
}

function validateReportConfig(filePath, node) {
  if (!isObject(node.config)) {
    errors.push(`${filePath}: report node ${node.id} must include config`);
    return;
  }

  const config = node.config;
  const fileName = unwrapStringConfig(config.fileName);
  const templateFile = config.templateFile;

  if (!hasNonEmptyConfigValue(config.data)) {
    errors.push(`${filePath}: report node ${node.id} must bind config.data to a report data object`);
  }
  if (!hasNonEmptyConfigValue(config.templateFile)) {
    errors.push(`${filePath}: report node ${node.id} must set config.templateFile`);
  } else if (isObject(templateFile) && templateFile.__type__) {
    if (!['fileId', 'filePath', 'variable'].includes(templateFile.__type__)) {
      errors.push(
        `${filePath}: report node ${node.id} config.templateFile type "${templateFile.__type__}" is invalid; expected fileId, filePath, or variable`,
      );
    }
  } else if (
    isObject(templateFile) &&
    !hasNonEmptyConfigValue(templateFile.fileId) &&
    !hasNonEmptyConfigValue(templateFile.filePath)
  ) {
    errors.push(
      `${filePath}: report node ${node.id} config.templateFile object must use __type__ fileId/filePath/variable or include fileId/filePath`,
    );
  }
  if (!hasNonEmptyConfigValue(config.fileName)) {
    errors.push(`${filePath}: report node ${node.id} must set config.fileName`);
  }
  if (/\.(docx?|pdf)$/i.test(fileName)) {
    errors.push(
      `${filePath}: report node ${node.id} config.fileName should omit .doc/.docx/.pdf; backend appends the extension automatically`,
    );
  }
}

function validateFileReturnConfig(filePath, doc, nodesById) {
  for (const node of doc.nodes) {
    if (node.kind !== 'end' || !isObject(node.config)) continue;
    const resultType = unwrapStringConfig(node.config.resultType || node.config.resultOptions);
    const returnRef = unwrapVariableReference(node.config.returnData);
    const referencedNode = nodesById.get(returnRef);
    const returnsKnownFile = isFileProducingNode(referencedNode);

    if (returnsKnownFile && resultType !== 'file') {
      errors.push(
        `${filePath}: end node ${node.id} returns file-producing node ${returnRef}; set config.resultType to "file"`,
      );
    }

    if (resultType !== 'file') continue;
    if (!returnRef) {
      errors.push(`${filePath}: end node ${node.id} with resultType=file must set returnData`);
      continue;
    }
    if (!referencedNode && returnRef.includes('.')) {
      const referencedNodeId = returnRef.slice(0, returnRef.indexOf('.'));
      if (nodesById.has(referencedNodeId)) {
        errors.push(
          `${filePath}: end node ${node.id} file returnData should use upstream node id "${referencedNodeId}", not "${returnRef}"`,
        );
      }
      continue;
    }
    if (referencedNode?.kind === 'sql-query' && !isOfflineSqlFileNode(referencedNode)) {
      errors.push(
        `${filePath}: end node ${node.id} has resultType=file but sql-query node ${returnRef} is not offlineFile=true`,
      );
    }
  }

  for (const edge of doc.edges) {
    const sourceNode = nodesById.get(edge.source);
    const targetNode = nodesById.get(edge.target);
    if (!sourceNode || targetNode?.kind !== 'end') continue;
    if (!isFileProducingNode(sourceNode)) continue;
    const resultType = unwrapStringConfig(targetNode.config?.resultType || targetNode.config?.resultOptions);
    if (resultType !== 'file') {
      errors.push(
        `${filePath}: edge ${edge.id ?? '<unknown>'} connects ${sourceNode.kind} file output to end node ${targetNode.id}; set end.config.resultType to "file"`,
      );
    }
  }
}

function validateSqlRunConfig(filePath, node) {
  if (!isObject(node.config)) return;
  const config = node.config;
  const runSql = typeof config.runSql === 'string' ? config.runSql : '';
  const runParams = config.runParams;

  if (Array.isArray(config.runSql)) {
    errors.push(
      `${filePath}: sql-run node ${node.id} runSql must be one SQL string, not an array; split multiple SQL statements into separate sql-run nodes`,
    );
  } else if (typeof config.runSql !== 'string' || !config.runSql.trim()) {
    errors.push(`${filePath}: sql-run node ${node.id} must include non-empty string runSql`);
  } else if (countSqlStatements(config.runSql) > 1) {
    errors.push(
      `${filePath}: sql-run node ${node.id} runSql contains multiple SQL statements; create one sql-run node per statement and connect them with edges`,
    );
  }

  for (const match of runSql.matchAll(SQL_TEXT_CONTEXT_PATTERN)) {
    errors.push(
      `${filePath}: sql-run node ${node.id} runSql must reference SQL parameter names only; map ${match[0]} through runParams instead`,
    );
  }

  if (config.isAppendRequestParams === true) {
    errors.push(
      `${filePath}: generated sql-run node ${node.id} must keep isAppendRequestParams false and bind every SQL parameter explicitly in runParams`,
    );
  }

  if (config.isBatch === true) {
    const hasArraySource =
      Array.isArray(runParams) ||
      (isTypedValue(runParams) &&
        ['variable', 'template'].includes(runParams.__type__) &&
        typeof runParams.value === 'string' &&
        runParams.value.trim());
    if (!hasArraySource) {
      errors.push(
        `${filePath}: batch sql-run node ${node.id} must set runParams to an array literal or variable/template array source`,
      );
    }

    if (runSql.includes('(CREEPFORIN)') || SQL_PARAMETER_DRIVER_FRAGMENT_PATTERN.test(runSql)) {
      errors.push(
        `${filePath}: batch sql-run node ${node.id} should use plain named SQL only; parameter-driver fragments and (CREEPFORIN) are for non-batch translation`,
      );
    }

    if (isDirectContextTemplate(runParams)) {
      errors.push(
        `${filePath}: batch sql-run node ${node.id} runParams should map direct request/body arrays with {"__type__":"variable","value":"${getDirectContextTemplateExpression(runParams)}"}, not template "${runParams.value}"`,
      );
    }

    if (Array.isArray(runParams)) {
      const namedParams = collectSqlNamedParams(runSql);
      runParams.forEach((row, index) => {
        if (!isObject(row) || isTypedValue(row)) {
          errors.push(
            `${filePath}: batch sql-run node ${node.id} runParams[${index}] must be a row object containing SQL parameter keys`,
          );
          return;
        }
        for (const param of namedParams) {
          if (Object.hasOwn(row, param)) continue;
          errors.push(
            `${filePath}: batch sql-run node ${node.id} runParams[${index}] must bind runSql parameter :${param}`,
          );
        }
      });
    }
    return;
  }

  const namedParams = collectSqlNamedParams(runSql);
  if (namedParams.length === 0) return;

  if (!isObject(runParams) || isTypedValue(runParams)) {
    errors.push(
      `${filePath}: sql-run node ${node.id} must bind named SQL params as explicit runParams object keys; do not pass a whole object such as __request_body`,
    );
    return;
  }

  for (const param of namedParams) {
    if (Object.hasOwn(runParams, param)) continue;
    errors.push(
      `${filePath}: sql-run node ${node.id} runSql parameter :${param} must be bound by runParams.${param}`,
    );
  }

  for (const [param, value] of Object.entries(runParams)) {
    if (!isDirectContextTemplate(value)) continue;
    errors.push(
      `${filePath}: sql-run node ${node.id} runParams.${param} should map direct request/body fields with {"__type__":"variable","value":"${getDirectContextTemplateExpression(value)}"}, not template "${value.value}"`,
    );
  }

  for (const match of runSql.matchAll(SQL_IN_NAMED_PARAM_PATTERN)) {
    const param = match[1];
    const creepForInPattern = new RegExp(`\\(CREEPFORIN\\)${param}\\b`, 'i');
    if (creepForInPattern.test(runSql)) continue;
    errors.push(
      `${filePath}: sql-run node ${node.id} uses IN (:${param}); add the parameter-driver directive (CREEPFORIN)${param} so array values expand into SQL placeholders`,
    );
  }
}

function validateBranchExpressionReferences(filePath, conditionLabel, expression, sqlQueryShapes) {
  const unwrappedExpression = unwrapFormulaExpression(expression);
  for (const [nodeId, shape] of sqlQueryShapes.entries()) {
    if (shape !== 'array') continue;
    const directFieldPattern = new RegExp(
      `(^|[^A-Za-z0-9_\\]])${escapeRegExp(nodeId)}\\.([A-Za-z_][A-Za-z0-9_]*)\\b`,
      'g',
    );
    for (const match of unwrappedExpression.matchAll(directFieldPattern)) {
      const fieldName = match[2];
      if (fieldName === 'size') continue;
      errors.push(
        `${filePath}: ${conditionLabel} references sql-query array result "${nodeId}.${fieldName}"; use ${nodeId}.size for existence, ${nodeId}[0].${fieldName} for the first row, or set firstRowAsObject true for one-row queries`,
      );
    }
  }
}

function validateBranchConfig(filePath, node, sqlQueryShapes) {
  if (!isObject(node.config)) {
    errors.push(`${filePath}: branch node ${node.id} must include config.conditions`);
    return;
  }
  const conditions = Array.isArray(node.config.conditions) ? node.config.conditions : [];
  if (conditions.length === 0) {
    errors.push(`${filePath}: branch node ${node.id} must include non-empty config.conditions`);
    return;
  }

  const conditionIds = new Set();
  conditions.forEach((condition, index) => {
    const label = `branch node ${node.id} conditions[${index}]`;
    if (!isObject(condition)) {
      errors.push(`${filePath}: ${label} must be an object`);
      return;
    }
    const conditionId = typeof condition.id === 'string' ? condition.id.trim() : '';
    if (!conditionId) {
      errors.push(`${filePath}: ${label} must include stable non-empty id`);
    } else if (conditionIds.has(conditionId)) {
      errors.push(`${filePath}: ${label} duplicates condition id ${conditionId}`);
    } else {
      conditionIds.add(conditionId);
    }
    if (typeof condition.expression !== 'string' || !condition.expression.trim()) {
      errors.push(`${filePath}: ${label} must include non-empty expression`);
    } else {
      validateBranchExpressionReferences(filePath, label, condition.expression, sqlQueryShapes);
    }
    if (condition.stepOrder !== undefined) {
      errors.push(`${filePath}: ${label} uses deprecated stepOrder; use order instead`);
    }
    if (typeof condition.order !== 'number' || !Number.isFinite(condition.order)) {
      errors.push(`${filePath}: ${label}.order must be a finite number`);
    }
  });
}

function validateCheckConfig(filePath, node) {
  if (!isObject(node.config)) {
    errors.push(`${filePath}: check node ${node.id} must include config.targetData`);
    return;
  }
  const config = node.config;
  const targetData = config.targetData;
  const hasTargetData =
    (typeof targetData === 'string' && targetData.trim()) ||
    (isObject(targetData) && typeof targetData.value === 'string' && targetData.value.trim());
  if (!hasTargetData) {
    errors.push(
      `${filePath}: check node ${node.id} must include targetData as a leftValue reference to the data being checked`,
    );
  }

  const hasRuleRef =
    Array.isArray(config.ruleRefTableMate) &&
    config.ruleRefTableMate.some((item) => typeof item === 'string' && item.trim());
  const checkRules = Array.isArray(config.checkRules) ? config.checkRules : [];
  if (!hasRuleRef && checkRules.length === 0) {
    errors.push(`${filePath}: check node ${node.id} must include checkRules or ruleRefTableMate`);
  }

  checkRules.forEach((rule, index) => {
    const label = `check node ${node.id} checkRules[${index}]`;
    if (!isObject(rule)) {
      errors.push(`${filePath}: ${label} must be an object`);
      return;
    }
    if (rule.fieldName !== undefined) {
      errors.push(`${filePath}: ${label} uses unsupported fieldName; use checkField instead`);
    }
    if (rule.ruleParams !== undefined) {
      errors.push(`${filePath}: ${label} uses unsupported ruleParams; use params instead`);
    }
    if (typeof rule.checkField !== 'string' || !rule.checkField.trim()) {
      errors.push(`${filePath}: ${label} must include non-empty checkField`);
    }
    if (typeof rule.ruleId !== 'string' || !rule.ruleId.trim()) {
      errors.push(`${filePath}: ${label} must include non-empty ruleId`);
    }
    if (rule.params !== undefined && !isObject(rule.params)) {
      errors.push(`${filePath}: ${label}.params must be an object when present`);
    }
  });
}

function validateScriptConfig(filePath, node) {
  if (!isObject(node.config)) {
    errors.push(`${filePath}: script node ${node.id} must include config.scriptText`);
    return;
  }
  const config = node.config;

  if (Object.hasOwn(config, 'code')) {
    errors.push(
      `${filePath}: script node ${node.id} uses legacy config.code; backend reads config.scriptText`,
    );
  }
  if (Object.hasOwn(config, 'variableName')) {
    errors.push(
      `${filePath}: script node ${node.id} uses legacy config.variableName; backend stores script return data under the node id`,
    );
  }

  if (typeof config.scriptText !== 'string' || !config.scriptText.trim()) {
    errors.push(`${filePath}: script node ${node.id} must include non-empty config.scriptText`);
    return;
  }
  if (!SCRIPT_RUNOPT_PATTERN.test(config.scriptText)) {
    errors.push(
      `${filePath}: script node ${node.id} scriptText must define runOpt(bizModel); backend calls runOpt, not top-level return statements`,
    );
  }
  if (
    SCRIPT_SESSION_USER_PATTERN.test(config.scriptText) &&
    SCRIPT_DIRECT_SESSION_USER_NAME_PATTERN.test(config.scriptText) &&
    !SCRIPT_SESSION_USER_NAME_SAFE_PATTERN.test(config.scriptText)
  ) {
    errors.push(
      `${filePath}: script node ${node.id} reads __session_user with direct .userName; backend provides a Java UserInfo bean, so use getUserName() or getBeanValue(sessionUser, "userName")`,
    );
  }

  if (
    config.scriptType !== undefined &&
    config.scriptType !== 'js' &&
    config.scriptType !== 'python'
  ) {
    errors.push(`${filePath}: script node ${node.id} scriptType must be "js" or "python"`);
  }
}

function validatePublicParams(filePath, doc) {
  if (!isObject(doc.params)) return;
  for (const key of Object.keys(doc.params)) {
    if (!hasMetadataFilterSuffix(key)) continue;
    errors.push(
      `${filePath}: API params should be semantic raw fields such as "${key.replace(METADATA_FILTER_SUFFIX_PATTERN, '')}", not metadata filter key "${key}"`,
    );
  }
}

function validateSessionDataConfig(filePath, node) {
  if (node.kind !== 'session-data') return;
  if (!isObject(node.config)) {
    errors.push(
      `${filePath}: session-data node ${node.id} must include config.optType; it is not a current-session getter`,
    );
    return;
  }

  const optType = unwrapStringConfig(node.config.optType);
  if (!optType) {
    errors.push(
      `${filePath}: session-data node ${node.id} must include config.optType; use __session_user or __session_login to read the current login context instead of adding this node`,
    );
    return;
  }

  if (!['login', 'logout', 'kickOthers', 'sessionData'].includes(optType)) {
    errors.push(
      `${filePath}: session-data node ${node.id} config.optType "${optType}" is invalid; expected login, logout, kickOthers, or sessionData`,
    );
    return;
  }

  if (optType === 'sessionData' && !hasNonEmptyConfigValue(node.config.sessionData)) {
    errors.push(
      `${filePath}: session-data node ${node.id} with optType=sessionData must include non-empty config.sessionData; read current session fields from __session_user or __session_login instead`,
    );
  }
}

function validateEdgeGraphShape(filePath, edges, nodesById) {
  const outgoingBySource = new Map();
  const incomingByTargetHandle = new Map();

  for (const edge of edges) {
    if (!isObject(edge) || typeof edge.source !== 'string' || typeof edge.target !== 'string') {
      continue;
    }

    if (!outgoingBySource.has(edge.source)) outgoingBySource.set(edge.source, []);
    outgoingBySource.get(edge.source).push(edge);

    const targetHandle =
      typeof edge.targetHandle === 'string' && edge.targetHandle.trim()
        ? edge.targetHandle.trim()
        : '<default>';
    const targetKey = `${edge.target}:${targetHandle}`;
    if (!incomingByTargetHandle.has(targetKey)) incomingByTargetHandle.set(targetKey, []);
    incomingByTargetHandle.get(targetKey).push(edge);
  }

  for (const [source, outgoingEdges] of outgoingBySource.entries()) {
    const sourceNode = nodesById.get(source);
    if (!sourceNode || sourceNode.kind === 'branch' || outgoingEdges.length <= 1) continue;
    const edgeIds = outgoingEdges.map((edge) => edge.id ?? '<unknown>').join(', ');
    errors.push(
      `${filePath}: non-branch ${sourceNode.kind} node ${source} has multiple outgoing edges (${edgeIds}); connect normal steps serially or use a branch node`,
    );
  }

  for (const [targetKey, incomingEdges] of incomingByTargetHandle.entries()) {
    if (incomingEdges.length <= 1) continue;
    const [target, targetHandle] = targetKey.split(':');
    const edgeIds = incomingEdges.map((edge) => edge.id ?? '<unknown>').join(', ');
    errors.push(
      `${filePath}: target handle ${target}.${targetHandle} has multiple incoming edges (${edgeIds}); merge data upstream or connect nodes serially`,
    );
  }
}

function formatHandleList(handles) {
  return [...handles].sort().join(', ') || '<none>';
}

function getBranchSourceHandles(node) {
  const handles = new Set();
  const conditions = Array.isArray(node.config?.conditions) ? node.config.conditions : [];
  for (const condition of conditions) {
    if (!isObject(condition) || typeof condition.id !== 'string') continue;
    const conditionId = condition.id.trim();
    if (conditionId) handles.add(conditionId);
  }
  if (node.config?.elseBranch !== false) handles.add('else');
  return handles;
}

function getExpectedEdgeHandles(node, direction) {
  if (!isObject(node) || typeof node.kind !== 'string') return null;
  if (direction === 'source' && node.kind === 'branch') return getBranchSourceHandles(node);
  const portEntry = NODE_PORT_REGISTRY.get(node.kind);
  if (!portEntry) return null;
  return direction === 'source' ? portEntry.outputs : portEntry.inputs;
}

function validateEdgeHandle(filePath, edge, node, direction) {
  const expectedHandles = getExpectedEdgeHandles(node, direction);
  if (!expectedHandles) return;

  const handleKey = direction === 'source' ? 'sourceHandle' : 'targetHandle';
  const portDirection = direction === 'source' ? 'output' : 'input';
  const edgeId = edge.id ?? '<unknown>';
  const nodeLabel = `${node.kind} node ${node.id}`;

  if (expectedHandles.size === 0) {
    errors.push(
      `${filePath}: edge ${edgeId} cannot use ${nodeLabel} as ${direction}; it has no ${portDirection} ports`,
    );
    return;
  }

  const actualHandle = typeof edge[handleKey] === 'string' ? edge[handleKey].trim() : '';
  if (!actualHandle) {
    errors.push(
      `${filePath}: edge ${edgeId} must include ${handleKey} for ${nodeLabel}; expected one of: ${formatHandleList(expectedHandles)}`,
    );
    return;
  }
  if (!expectedHandles.has(actualHandle)) {
    errors.push(
      `${filePath}: edge ${edgeId} ${handleKey} "${actualHandle}" is not an ${portDirection} port of ${nodeLabel}; expected one of: ${formatHandleList(expectedHandles)}`,
    );
  }
}

function validateEdgePortHandles(filePath, edge, sourceNode, targetNode) {
  if (sourceNode) validateEdgeHandle(filePath, edge, sourceNode, 'source');
  if (targetNode) validateEdgeHandle(filePath, edge, targetNode, 'target');
}

function collectContextReferences(value, pathSegments = [], output = []) {
  if (typeof value === 'string') {
    for (const match of value.matchAll(RESERVED_CONTEXT_PATTERN)) {
      output.push({
        reference: match[0],
        root: match[1],
        path: pathSegments.join('.') || '<root>',
      });
    }
    return output;
  }
  if (Array.isArray(value)) {
    value.forEach((item, index) =>
      collectContextReferences(item, [...pathSegments, String(index)], output),
    );
    return output;
  }
  if (!isObject(value)) return output;
  for (const [key, nested] of Object.entries(value)) {
    collectContextReferences(nested, [...pathSegments, key], output);
  }
  return output;
}

function collectStringValues(value, pathSegments = [], output = []) {
  if (typeof value === 'string') {
    output.push({
      value,
      path: pathSegments.join('.') || '<root>',
    });
    return output;
  }
  if (Array.isArray(value)) {
    value.forEach((item, index) =>
      collectStringValues(item, [...pathSegments, String(index)], output),
    );
    return output;
  }
  if (!isObject(value)) return output;
  for (const [key, nested] of Object.entries(value)) {
    collectStringValues(nested, [...pathSegments, key], output);
  }
  return output;
}

function collectConstantTypeObjects(value, pathSegments = [], output = []) {
  if (Array.isArray(value)) {
    value.forEach((item, index) =>
      collectConstantTypeObjects(item, [...pathSegments, String(index)], output),
    );
    return output;
  }
  if (!isObject(value)) return output;
  if (value.__type__ === 'constant') {
    output.push(pathSegments.join('.') || '<root>');
  }
  for (const [key, nested] of Object.entries(value)) {
    collectConstantTypeObjects(nested, [...pathSegments, key], output);
  }
  return output;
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

function validateApi(filePath, doc) {
  if (!isObject(doc)) {
    errors.push(`${filePath}: api must be a JSON object`);
    return;
  }
  if (doc.type !== 'api-gateway') errors.push(`${filePath}: type must be "api-gateway"`);
  validateLocodeId(filePath, 'API id', doc.id);
  if (typeof doc.name !== 'string' || !doc.name.trim())
    errors.push(`${filePath}: missing string name`);
  validatePublicParams(filePath, doc);
  for (const stringValue of collectStringValues(doc)) {
    if (stringValue.value.includes('{{') || stringValue.value.includes('}}')) {
      errors.push(
        `${filePath}: ${stringValue.path} must not use "{{ ... }}"; use variable values, =expression, or \${expression}`,
      );
    }
    if (LEGACY_CONTEXT_PATTERN.test(stringValue.value)) {
      errors.push(
        `${filePath}: ${stringValue.path} uses legacy request.query/request.body context; use __request_params or __request_body`,
      );
    }
    for (const match of stringValue.value.matchAll(INVALID_SESSION_CONTEXT_PATTERN)) {
      errors.push(
        `${filePath}: ${stringValue.path} uses invalid session context "${match[0]}"; use __session_user or __session_login`,
      );
    }
  }
  for (const constantObjectPath of collectConstantTypeObjects(doc)) {
    errors.push(
      `${filePath}: ${constantObjectPath} must not use "__type__: constant"; store constant values directly`,
    );
  }
  const documentText = stringifyValue(doc);
  if (!Array.isArray(doc.nodes)) errors.push(`${filePath}: nodes must be an array`);
  if (!Array.isArray(doc.edges)) errors.push(`${filePath}: edges must be an array`);
  if (!Array.isArray(doc.nodes) || !Array.isArray(doc.edges)) return;

  const sqlQueryShapes = buildSqlQueryResultShapes(doc.nodes);
  const nodeIds = new Set();
  const nodesById = new Map();
  for (const node of doc.nodes) {
    if (!isObject(node) || typeof node.id !== 'string' || !node.id.trim()) {
      errors.push(`${filePath}: every node must include string id`);
      continue;
    }
    if (nodeIds.has(node.id)) errors.push(`${filePath}: duplicate node id ${node.id}`);
    if (!NODE_ID_PATTERN.test(node.id)) {
      errors.push(
        `${filePath}: node id ${node.id} must match [A-Za-z_][A-Za-z0-9_]* so backend variable references can resolve it`,
      );
    }
    nodeIds.add(node.id);
    nodesById.set(node.id, node);
    if (node.kind === 'branch') validateBranchConfig(filePath, node, sqlQueryShapes);
    if (node.kind === 'script') validateScriptConfig(filePath, node);
    if (node.kind === 'query' || node.kind === 'update') {
      if (
        !isObject(node.config) ||
        typeof node.config.tableId !== 'string' ||
        !node.config.tableId.trim()
      ) {
        errors.push(`${filePath}: ${node.kind} node ${node.id} must include config.tableId`);
      }
    }
    if (node.kind === 'query') validateMetadataQueryConfig(filePath, node);
    if (node.kind === 'update') validateMetadataUpdateConfig(filePath, node);
    if (node.kind === 'sql-query') validateSqlQueryConfig(filePath, node);
    if (node.kind === 'sql-run') validateSqlRunConfig(filePath, node);
    if (node.kind === 'excel-out') validateExcelOutConfig(filePath, node);
    if (node.kind === 'report') validateReportConfig(filePath, node);
    if (node.kind === 'check') validateCheckConfig(filePath, node);
    if (node.kind === 'session-data') validateSessionDataConfig(filePath, node);
  }

  const startNode = doc.nodes.find((node) => node.kind === 'start');
  const endNode = doc.nodes.find((node) => node.kind === 'end');
  if (!startNode) errors.push(`${filePath}: missing start node`);
  if (!endNode) errors.push(`${filePath}: missing end node`);

  for (const node of doc.nodes) {
    if (node.kind !== 'end' || !isObject(node.config)) continue;
    const returnRef = unwrapVariableReference(node.config.returnData);
    if (returnRef && !NODE_ID_PATTERN.test(returnRef) && !returnRef.includes('.')) {
      errors.push(
        `${filePath}: end node ${node.id} returnData variable "${returnRef}" is not expression-safe; use an upstream node id like node_query`,
      );
    }
    const dotIndex = returnRef.indexOf('.');
    if (dotIndex <= 0) continue;
    const referencedNodeId = returnRef.slice(0, dotIndex);
    if (nodeIds.has(referencedNodeId)) {
      errors.push(
        `${filePath}: end node ${node.id} returnData should use upstream node id "${referencedNodeId}", not "${returnRef}"`,
      );
    }
  }
  validateFileReturnConfig(filePath, doc, nodesById);

  if (startNode) {
    const method = startNode.config?.httpMethod;
    const routePath = startNode.config?.path;
    if (!['GET', 'POST', 'PUT', 'PATCH', 'DELETE'].includes(method)) {
      errors.push(`${filePath}: start.config.httpMethod must be GET, POST, PUT, PATCH, or DELETE`);
    }
    if (typeof routePath !== 'string' || !routePath.startsWith('/')) {
      errors.push(`${filePath}: start.config.path must start with /`);
    }

    const taskType = getTaskType(doc, startNode);
    const expectedMethod = TASK_TYPE_TO_HTTP_METHOD[taskType];
    if (expectedMethod && method !== expectedMethod) {
      errors.push(
        `${filePath}: meta.taskType ${taskType} expects start.config.httpMethod ${expectedMethod}`,
      );
    }
  }

  const availableContextRoots = getAvailableContextRoots(doc, startNode);
  const reportedContextRefs = new Set();
  for (const contextRef of collectContextReferences(doc)) {
    if (availableContextRoots.has(contextRef.root)) continue;
    const reportKey = `${contextRef.path}:${contextRef.reference}`;
    if (reportedContextRefs.has(reportKey)) continue;
    reportedContextRefs.add(reportKey);
    errors.push(
      `${filePath}: ${contextRef.reference} at ${contextRef.path} is not available for taskType ${getTaskType(doc, startNode)}`,
    );
  }

  for (const edge of doc.edges) {
    if (!isObject(edge) || typeof edge.source !== 'string' || typeof edge.target !== 'string') {
      errors.push(`${filePath}: every edge must include source and target`);
      continue;
    }
    if (edge.expression !== undefined) {
      errors.push(
        `${filePath}: edge ${edge.id ?? '<unknown>'} uses expression in editor JSON; put branch expressions in branch.config.conditions[].expression`,
      );
    }
    if (!nodeIds.has(edge.source))
      errors.push(`${filePath}: edge ${edge.id ?? '<unknown>'} has missing source ${edge.source}`);
    if (!nodeIds.has(edge.target))
      errors.push(`${filePath}: edge ${edge.id ?? '<unknown>'} has missing target ${edge.target}`);
    const sourceNode = nodesById.get(edge.source);
    const targetNode = nodesById.get(edge.target);
    validateEdgePortHandles(filePath, edge, sourceNode, targetNode);
  }

  validateEdgeGraphShape(filePath, doc.edges, nodesById);

  const text = documentText;
  const routePath = startNode?.config?.path ?? '';
  const roleText = `${doc.id} ${doc.name} ${routePath}`.toLowerCase();
  const isSave = roleText.includes('save') || roleText.includes('保存');
  const isDelete = roleText.includes('delete') || roleText.includes('删除');
  const hasMetadataListQuery = doc.nodes.some(
    (node) => node.kind === 'query' && node.config?.queryType === 'list',
  );
  const hasPagedSqlListQuery = doc.nodes.some(
    (node) => node.kind === 'sql-query' && node.config?.isPaging === true,
  );
  const hasPageInfoListQuery = doc.nodes.some(
    (node) =>
      (node.kind === 'query' &&
        node.config?.queryType === 'list' &&
        node.config?.isReturnPageInfo !== false) ||
      (node.kind === 'sql-query' &&
        node.config?.isPaging === true &&
        node.config?.isReturnPageInfo === true),
  );
  const isListQuery =
    roleText.includes('list') ||
    roleText.includes('列表') ||
    hasMetadataListQuery ||
    hasPagedSqlListQuery;

  if (
    isListQuery &&
    !hasPageInfoListQuery &&
    (!text.includes('objList') || !text.includes('pageDesc'))
  ) {
    errors.push(`${filePath}: query/list API should return objList and pageDesc`);
  }
  if (isListQuery && text.includes('__request_params.current')) {
    errors.push(
      `${filePath}: query/list API should use __request_params.pageNo, not __request_params.current`,
    );
  }
  if (
    isListQuery &&
    text.includes('pageDesc') &&
    (text.includes('"current"') || text.includes('"total"'))
  ) {
    errors.push(
      `${filePath}: metadata list pageDesc should use pageNo, pageSize, and totalRows; do not use current or total`,
    );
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
