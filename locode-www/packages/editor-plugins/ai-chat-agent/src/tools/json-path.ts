function isIntegerToken(value: string): boolean {
  return /^\d+$/.test(value);
}

export function parseJsonPath(path: string): Array<string | number> {
  const normalized = path.trim();
  if (!normalized || normalized === '$') {
    return [];
  }

  if (normalized.startsWith('/')) {
    return normalized
      .split('/')
      .filter(Boolean)
      .map((token) => (isIntegerToken(token) ? Number(token) : token));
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

export function setJsonPathValue(
  source: Record<string, unknown>,
  path: string,
  value: unknown,
): Record<string, unknown> {
  const cloned = JSON.parse(JSON.stringify(source)) as Record<string, unknown>;
  const tokens = parseJsonPath(path);
  if (tokens.length === 0) {
    if (!value || typeof value !== 'object' || Array.isArray(value)) {
      throw new Error('Root replacement value must be a JSON object');
    }
    return value as Record<string, unknown>;
  }

  let current: unknown = cloned;
  for (let index = 0; index < tokens.length - 1; index += 1) {
    const token = tokens[index]!;
    const nextToken = tokens[index + 1]!;
    if (typeof token === 'number') {
      if (!Array.isArray(current)) {
        throw new Error('Array segment can only be used on arrays');
      }
      if (current[token] === undefined) {
        current[token] = typeof nextToken === 'number' ? [] : {};
      }
      current = current[token];
      continue;
    }

    if (!current || typeof current !== 'object' || Array.isArray(current)) {
      throw new Error('Object segment can only be used on objects');
    }

    const record = current as Record<string, unknown>;
    if (record[token] === undefined) {
      record[token] = typeof nextToken === 'number' ? [] : {};
    }
    current = record[token];
  }

  const lastToken = tokens[tokens.length - 1]!;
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
