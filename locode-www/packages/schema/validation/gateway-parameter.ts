import { isRecord, pointer } from './shared';

interface Token {
  kind: 'identifier' | 'string' | 'number' | 'punctuation';
  value: string;
}

interface ExpressionInspection {
  malformed: boolean;
  usesCurrent: boolean;
}

export interface GatewayParameterInspection {
  malformedExpressions: string[];
  invalidValues: string[];
  currentReferences: string[];
}

/**
 * A conservative lexical check, not a parser or evaluator for the native formula language.
 * Only unclosed delimiters/strings and incomplete member access are reported here. Unknown
 * operators, functions and runtime values remain the native engine's responsibility.
 */
function inspectExpression(expression: string): ExpressionInspection {
  const tokens: Token[] = [];
  const delimiters: string[] = [];
  let malformed = expression.trim() === '';
  for (let index = 0; index < expression.length; ) {
    const char = expression[index]!;
    if (/\s/.test(char)) {
      index++;
      continue;
    }
    if (char === '/' && expression[index + 1] === '/') {
      const end = expression.indexOf('\n', index + 2);
      index = end < 0 ? expression.length : end + 1;
      continue;
    }
    if (char === '/' && expression[index + 1] === '*') {
      const end = expression.indexOf('*/', index + 2);
      index = end < 0 ? expression.length : end + 2;
      continue;
    }
    if (char === "'" || char === '"' || char === '`') {
      const quote = char;
      let closed = false;
      index++;
      while (index < expression.length) {
        const next = expression[index++]!;
        if (next === '\\' && quote !== '`') {
          index++;
        } else if (next === quote) {
          if (expression[index] === quote) {
            index++;
          } else {
            closed = true;
            break;
          }
        }
      }
      if (!closed) malformed = true;
      tokens.push({ kind: 'string', value: '' });
      continue;
    }
    if (char === '$' && expression[index + 1] === '{') {
      tokens.push({ kind: 'punctuation', value: '${' });
      delimiters.push('{');
      index += 2;
      continue;
    }
    const letter = String.fromCodePoint(expression.codePointAt(index)!);
    if (/[\p{L}\p{M}_$]/u.test(letter)) {
      const begin = index;
      index += letter.length;
      while (index < expression.length) {
        const next = String.fromCodePoint(expression.codePointAt(index)!);
        if (!/[\p{L}\p{M}\p{N}_$:]/u.test(next)) break;
        index += next.length;
      }
      tokens.push({ kind: 'identifier', value: expression.slice(begin, index) });
      continue;
    }
    if (/\d/.test(char) || (char === '.' && /\d/.test(expression[index + 1] ?? ''))) {
      const number = expression.slice(index).match(/^(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?/)!;
      tokens.push({ kind: 'number', value: number[0] });
      index += number[0].length;
      continue;
    }
    tokens.push({ kind: 'punctuation', value: char });
    if ('([{'.includes(char)) delimiters.push(char);
    else if (')]}'.includes(char)) {
      const expected = { ')': '(', ']': '[', '}': '{' }[char];
      if (delimiters.pop() !== expected) malformed = true;
    }
    index++;
  }
  if (delimiters.length) malformed = true;
  let usesCurrent = false;
  tokens.forEach((token, index) => {
    // Native paths include Unicode names, numeric dot indexes and .field/..field scopes.
    // Do not apply JavaScript member grammar to those paths or to unknown native syntax.
    if (
      token.kind === 'punctuation' &&
      token.value === '.' &&
      ['identifier', 'number'].includes(tokens[index - 1]?.kind ?? '') &&
      (tokens[index + 1] === undefined || ['[', ')', '}', ','].includes(tokens[index + 1]!.value))
    )
      malformed = true;
    if (
      token.kind !== 'identifier' ||
      token.value !== '__request_params' ||
      tokens[index - 1]?.value === '.'
    )
      return;
    const member = tokens[index + 1];
    const property = tokens[index + 2];
    if (member?.value === '.' && property?.kind === 'identifier' && property.value === 'current')
      usesCurrent = true;
  });
  return { malformed, usesCurrent };
}

function inspectTemplate(template: string): ExpressionInspection {
  if (template.startsWith('=')) return inspectExpression(template.slice(1));
  // Literal/JSONPath modes do not evaluate formula fragments.
  if (template.startsWith('@') || template.startsWith('#'))
    return { malformed: false, usesCurrent: false };
  let malformed = false;
  let usesCurrent = false;
  for (let index = 0; index < template.length; index++) {
    if (template[index] === '\\') {
      index++;
      continue;
    }
    // Pretreatment permits both {expr} and ${expr}; an escaped opening brace stays literal.
    if (template[index] !== '{') continue;
    const begin = index + 1;
    let depth = 1;
    let quote = '';
    index = begin;
    for (; index < template.length; index++) {
      const char = template[index]!;
      if (quote) {
        if (char === '\\' && quote !== '`') index++;
        else if (char === quote) {
          if (template[index + 1] === quote) index++;
          else quote = '';
        }
      } else if (char === "'" || char === '"' || char === '`') quote = char;
      else if (char === '{') depth++;
      else if (char === '}' && --depth === 0) break;
    }
    if (depth !== 0) return { malformed: true, usesCurrent };
    const result = inspectExpression(template.slice(begin, index));
    malformed ||= result.malformed;
    usesCurrent ||= result.usesCurrent;
  }
  return { malformed, usesCurrent };
}

/** Inspect only values the native parameter accessor evaluates; raw strings remain constants. */
export function inspectGatewayParameter(
  value: unknown,
  path: string,
  templateMode = false,
): GatewayParameterInspection {
  const result: GatewayParameterInspection = {
    malformedExpressions: [],
    invalidValues: [],
    currentReferences: [],
  };
  const inspect = (input: unknown, inputPath: string, transform: boolean): void => {
    if (Array.isArray(input)) {
      input.forEach((item, index) => inspect(item, pointer(inputPath, index), transform));
    } else if (isRecord(input)) {
      if (transform) {
        // JSONTransformer recursively transforms JSON. A nested __type__ property is ordinary
        // template data, not another OptNodeParamUtil wrapper.
        Object.entries(input).forEach(([key, item]) =>
          inspect(item, pointer(inputPath, key), true),
        );
        return;
      }
      const kind = input.__type__;
      if (kind === 'template' || kind === 'variable' || kind === 'variable-template') {
        const valuePath = pointer(inputPath, 'value');
        if (!Object.hasOwn(input, 'value')) {
          result.invalidValues.push(valuePath);
        } else if (kind === 'template') {
          inspect(input.value, valuePath, true);
        } else if (typeof input.value !== 'string') {
          result.invalidValues.push(valuePath);
        } else {
          const expression = inspectExpression(input.value);
          if (expression.malformed) result.malformedExpressions.push(valuePath);
          if (expression.usesCurrent) result.currentReferences.push(valuePath);
        }
      } else if (kind === 'json-string' || kind === 'json-string-template') {
        const valuePath = pointer(inputPath, 'value');
        if (typeof input.value !== 'string') result.invalidValues.push(valuePath);
        else {
          try {
            const decoded: unknown = JSON.parse(input.value);
            if (kind === 'json-string-template') {
              const decodedResult = inspectGatewayParameter(decoded, valuePath, true);
              // The JSON is stored inside one string, so a diagnostic must point at that string,
              // never at a nonexistent JSON Pointer beneath it.
              if (decodedResult.malformedExpressions.length)
                result.malformedExpressions.push(valuePath);
              if (decodedResult.currentReferences.length) result.currentReferences.push(valuePath);
            }
          } catch {
            result.invalidValues.push(valuePath);
          }
        }
      } else if (kind === 'list-as-map') {
        const valuePath = pointer(inputPath, 'value');
        if (!Array.isArray(input.value)) result.invalidValues.push(valuePath);
        else
          input.value.forEach((item, index) => {
            const itemPath = pointer(valuePath, index);
            if (!isRecord(item)) result.invalidValues.push(itemPath);
            else if (item.template !== undefined && item.template !== null)
              inspect(item.template, pointer(itemPath, 'template'), true);
            else inspect(item.value, pointer(itemPath, 'value'), false);
          });
      } else {
        Object.entries(input).forEach(([key, item]) =>
          inspect(item, pointer(inputPath, key), transform),
        );
      }
    } else if (transform && typeof input === 'string') {
      const expression = inspectTemplate(input);
      if (expression.malformed) result.malformedExpressions.push(inputPath);
      if (expression.usesCurrent) result.currentReferences.push(inputPath);
    }
  };
  inspect(value, path, templateMode);
  return result;
}
