import { pointerSegments } from '@shenbi/schema';

/** Select the exact value, or its nearest existing parent for a missing property. */
export function jsonPointerRange(source: string, pointer: string): [number, number] {
  const target = pointerSegments(pointer);
  let cursor = 0;
  let depth = -1;
  let range: [number, number] = [0, source.length];
  const space = () => {
    while (/\s/.test(source[cursor] ?? '') && cursor < source.length) cursor++;
  };
  const string = () => {
    const start = cursor++;
    while (cursor < source.length) {
      const character = source[cursor++];
      if (character === '\\') cursor++;
      else if (character === '"') break;
    }
    return JSON.parse(source.slice(start, cursor)) as string;
  };
  const value = (path: string[]) => {
    space();
    const start = cursor;
    const matches = path.length <= target.length && path.every((part, i) => part === target[i]);
    if (source[cursor] === '{') {
      cursor++;
      space();
      while (source[cursor] !== '}' && cursor < source.length) {
        const key = string();
        space();
        cursor++;
        value([...path, key]);
        space();
        if (source[cursor] !== ',') break;
        cursor++;
        space();
      }
      cursor++;
    } else if (source[cursor] === '[') {
      cursor++;
      space();
      for (let index = 0; source[cursor] !== ']' && cursor < source.length; index++) {
        value([...path, String(index)]);
        space();
        if (source[cursor] !== ',') break;
        cursor++;
      }
      cursor++;
    } else if (source[cursor] === '"') string();
    else while (cursor < source.length && !/[\s,\]}]/.test(source[cursor]!)) cursor++;
    if (matches && path.length > depth) {
      depth = path.length;
      range = [start, cursor];
    }
  };
  try {
    value([]);
  } catch {
    /* Invalid JSON still opens at its current text. */
  }
  return range;
}
