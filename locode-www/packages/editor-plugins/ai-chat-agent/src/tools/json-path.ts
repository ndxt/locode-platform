function isIntegerToken(value: string): boolean {
  return /^\d+$/.test(value);
}

const APPEND_TOKEN = '-' as const;

export type JsonPathToken = string | number;
export type JsonPatchOperationType =
  | 'set'
  | 'delete'
  | 'insert'
  | 'replace'
  | 'add'
  | 'remove'
  | 'test';

export interface JsonPatchOperation {
  op: JsonPatchOperationType;
  path: string;
  value?: unknown;
  oldValue?: unknown;
}

function isAppendToken(value: JsonPathToken): boolean {
  return value === APPEND_TOKEN;
}

function decodePointerToken(token: string): JsonPathToken {
  const decoded = token.replace(/~1/g, '/').replace(/~0/g, '~');
  if (decoded === APPEND_TOKEN) {
    return APPEND_TOKEN;
  }
  return isIntegerToken(decoded) ? Number(decoded) : decoded;
}

export function parseJsonPath(path: string): JsonPathToken[] {
  const normalized = path.trim();
  if (!normalized || normalized === '$') {
    return [];
  }

  if (normalized.startsWith('/')) {
    return normalized
      .split('/')
      .slice(1)
      .map(decodePointerToken);
  }

  const cleaned = normalized.startsWith('$.') ? normalized.slice(2) : normalized.replace(/^\$/, '');
  const tokens: Array<string | number> = [];
  const matcher = /([^[./\]]+)|\[(\d+)\]/g;
  let match: RegExpExecArray | null = matcher.exec(cleaned);
  while (match) {
    if (match[1]) {
      tokens.push(isIntegerToken(match[1]) ? Number(match[1]) : match[1]);
    } else if (match[2]) {
      tokens.push(Number(match[2]));
    }
    match = matcher.exec(cleaned);
  }
  return tokens;
}

function cloneJsonValue<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

function getContainerAtPath(
  source: Record<string, unknown>,
  tokens: JsonPathToken[],
  options?: { createMissing?: boolean },
): unknown {
  let current: unknown = source;
  for (let index = 0; index < tokens.length; index += 1) {
    const token = tokens[index]!;
    const nextToken = tokens[index + 1];
    if (isAppendToken(token)) {
      throw new Error('Append token "-" can only be used as the final segment of a path');
    }
    if (typeof token === 'number') {
      if (!Array.isArray(current)) {
        throw new Error('Array segment can only be used on arrays');
      }
      if (current[token] === undefined) {
        if (!options?.createMissing) {
          return undefined;
        }
        current[token] = typeof nextToken === 'number' ? [] : {};
      }
      current = current[token];
      continue;
    }

    if (!isRecord(current)) {
      throw new Error('Object segment can only be used on objects');
    }
    if (current[token] === undefined) {
      if (!options?.createMissing) {
        return undefined;
      }
      current[token] = typeof nextToken === 'number' ? [] : {};
    }
    current = current[token];
  }
  return current;
}

export function getJsonPathValue(source: Record<string, unknown>, path: string): unknown {
  const tokens = parseJsonPath(path);
  if (tokens.length === 0) {
    return source;
  }

  const parent = getContainerAtPath(source, tokens.slice(0, -1));
  if (parent === undefined) {
    return undefined;
  }

  const lastToken = tokens[tokens.length - 1]!;
  if (isAppendToken(lastToken)) {
    throw new Error('Append token "-" can only be used with add or insert operations on arrays');
  }
  if (typeof lastToken === 'number') {
    if (!Array.isArray(parent)) {
      throw new Error('Final array segment can only be used on arrays');
    }
    return parent[lastToken];
  }

  if (!isRecord(parent)) {
    throw new Error('Final object segment can only be used on objects');
  }
  return parent[lastToken];
}

export function setJsonPathValue(
  source: Record<string, unknown>,
  path: string,
  value: unknown,
): Record<string, unknown> {
  const cloned = cloneJsonValue(source);
  const tokens = parseJsonPath(path);
  if (tokens.length === 0) {
    if (!isRecord(value)) {
      throw new Error('Root replacement value must be a JSON object');
    }
    return value as Record<string, unknown>;
  }

  const current = getContainerAtPath(cloned, tokens.slice(0, -1), { createMissing: true });

  const lastToken = tokens[tokens.length - 1]!;
  if (isAppendToken(lastToken)) {
    if (Array.isArray(current)) {
      current.push(value);
      return cloned;
    }
    if (isRecord(current) && isRecord(value)) {
      Object.assign(current, value);
      return cloned;
    }
    throw new Error('Append token "-" can only be used on arrays');
  }
  if (typeof lastToken === 'number') {
    if (!Array.isArray(current)) {
      throw new Error('Final array segment can only be used on arrays');
    }
    current[lastToken] = value;
    return cloned;
  }

  if (!current || typeof current !== 'object' || Array.isArray(current)) {
    throw new Error('Final object segment can only be used on objects');
  }
  (current as Record<string, unknown>)[lastToken] = value;
  return cloned;
}

function addJsonPathValue(
  source: Record<string, unknown>,
  path: string,
  value: unknown,
): Record<string, unknown> {
  const cloned = cloneJsonValue(source);
  const tokens = parseJsonPath(path);
  if (tokens.length === 0) {
    if (!isRecord(value)) {
      throw new Error('Root replacement value must be a JSON object');
    }
    return value as Record<string, unknown>;
  }

  const parent = getContainerAtPath(cloned, tokens.slice(0, -1), { createMissing: true });
  const lastToken = tokens[tokens.length - 1]!;

  if (isAppendToken(lastToken)) {
    if (Array.isArray(parent)) {
      parent.push(value);
      return cloned;
    }
    // LLM 经常误用 `/-` 追加到对象上；如果 value 本身是对象，降级为合并字段。
    if (isRecord(parent) && isRecord(value)) {
      Object.assign(parent, value);
      return cloned;
    }
    throw new Error('Append token "-" can only be used on arrays');
  }

  if (typeof lastToken === 'number') {
    if (!Array.isArray(parent)) {
      throw new Error('Final array segment can only be used on arrays');
    }
    if (lastToken < 0 || lastToken > parent.length) {
      throw new Error('Add index is out of bounds');
    }
    parent.splice(lastToken, 0, value);
    return cloned;
  }

  if (!isRecord(parent)) {
    throw new Error('Final object segment can only be used on objects');
  }
  parent[lastToken] = value;
  return cloned;
}

function replaceJsonPathValue(
  source: Record<string, unknown>,
  path: string,
  value: unknown,
): Record<string, unknown> {
  const existingValue = getJsonPathValue(source, path);
  if (existingValue === undefined) {
    throw new Error('Replace target does not exist');
  }
  return setJsonPathValue(source, path, value);
}

function deleteJsonPathValue(source: Record<string, unknown>, path: string): Record<string, unknown> {
  const cloned = cloneJsonValue(source);
  const tokens = parseJsonPath(path);
  if (tokens.length === 0) {
    throw new Error('Root path cannot be deleted');
  }
  const current = getContainerAtPath(cloned, tokens.slice(0, -1));
  const lastToken = tokens[tokens.length - 1]!;
  if (isAppendToken(lastToken)) {
    throw new Error('Append token "-" cannot be removed');
  }

  if (typeof lastToken === 'number') {
    if (!Array.isArray(current)) {
      throw new Error('Final array segment can only be used on arrays');
    }
    if (lastToken < 0 || lastToken >= current.length) {
      throw new Error('Delete target does not exist');
    }
    current.splice(lastToken, 1);
    return cloned;
  }

  if (!isRecord(current)) {
    throw new Error('Final object segment can only be used on objects');
  }
  if (!(lastToken in current)) {
    throw new Error('Delete target does not exist');
  }
  delete current[lastToken];
  return cloned;
}

function insertJsonPathValue(
  source: Record<string, unknown>,
  path: string,
  value: unknown,
): Record<string, unknown> {
  const cloned = cloneJsonValue(source);
  const tokens = parseJsonPath(path);
  if (tokens.length === 0) {
    throw new Error('Insert path must target an array index');
  }
  const parent = getContainerAtPath(cloned, tokens.slice(0, -1), { createMissing: true });
  const lastToken = tokens[tokens.length - 1]!;
  if (isAppendToken(lastToken)) {
    if (!Array.isArray(parent)) {
      throw new Error('Append token "-" can only be used on arrays');
    }
    parent.push(value);
    return cloned;
  }
  if (typeof lastToken !== 'number') {
    throw new Error('Insert path must end with an array index');
  }
  if (!Array.isArray(parent)) {
    throw new Error('Final array segment can only be used on arrays');
  }
  if (lastToken < 0 || lastToken > parent.length) {
    throw new Error('Insert index is out of bounds');
  }
  parent.splice(lastToken, 0, value);
  return cloned;
}

function isJsonEqual(left: unknown, right: unknown): boolean {
  return JSON.stringify(left) === JSON.stringify(right);
}

export function applyJsonPatchOperations(
  source: Record<string, unknown>,
  operations: JsonPatchOperation[],
): Record<string, unknown> {
  let next = cloneJsonValue(source);

  for (const operation of operations) {
    try {
      if (Object.prototype.hasOwnProperty.call(operation, 'oldValue')) {
        const currentValue = getJsonPathValue(next, operation.path);
        if (!isJsonEqual(currentValue, operation.oldValue)) {
          throw new Error('Current value does not match oldValue');
        }
      }

      switch (operation.op) {
        case 'set':
          next = setJsonPathValue(next, operation.path, operation.value);
          break;
        case 'add':
          next = addJsonPathValue(next, operation.path, operation.value);
          break;
        case 'replace':
          next = replaceJsonPathValue(next, operation.path, operation.value);
          break;
        case 'delete':
        case 'remove':
          next = deleteJsonPathValue(next, operation.path);
          break;
        case 'insert':
          next = insertJsonPathValue(next, operation.path, operation.value);
          break;
        case 'test':
          if (!isJsonEqual(getJsonPathValue(next, operation.path), operation.value)) {
            throw new Error('Test operation failed');
          }
          break;
      }
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Patch operation failed';
      throw new Error(`patch_json ${operation.op} ${operation.path}: ${message}`);
    }
  }

  return next;
}
