/** Display-copy budgets, estimated retained bytes rather than exact V8 heap sizes. */
export const DEBUG_DATA_LIMITS = {
  detailBytes: 64 * 1024,
  traceCount: 500,
  traceBytes: 8 * 1024 * 1024,
  logCount: 200,
  logBytes: 4 * 1024 * 1024,
  totalBytes: 32 * 1024 * 1024,
  depth: 10,
  collectionItems: 100,
  stringChars: 2048, // at most 4 KiB of UTF-16 storage
} as const;

export interface DebugCapture<T = unknown> {
  value: T;
  estimatedBytes: number;
  truncated: boolean;
}

/** Never stringify or retain the source object, invoke getters, or call toJSON. */
export function captureDebugValue<T>(input: T): DebugCapture<T> {
  let bytes = 0;
  let truncated = false;
  const seen = new WeakSet<object>();
  const limit = DEBUG_DATA_LIMITS.detailBytes;
  const omit = (reason: string): string => {
    truncated = true;
    const marker = `[已省略: ${reason}]`;
    bytes += marker.length * 2 + 8;
    return marker;
  };
  const visit = (value: unknown, depth: number): unknown => {
    if (bytes > limit - 4096) return omit('体积超限');
    if (typeof value === 'string') {
      const length = Math.max(
        0,
        Math.min(
          value.length,
          DEBUG_DATA_LIMITS.stringChars,
          Math.floor((limit - bytes - 4096) / 2),
        ),
      );
      bytes += length * 2 + 8;
      return length < value.length ? value.slice(0, length) + omit('字符串截断') : value;
    }
    if (value === null || typeof value === 'boolean' || typeof value === 'number') {
      bytes += 8;
      return value;
    }
    if (typeof value !== 'object') {
      bytes += 16;
      return `[${typeof value}]`;
    }
    if (seen.has(value)) return omit('循环引用');
    if (depth >= DEBUG_DATA_LIMITS.depth) return omit('层级超限');
    if (value instanceof Error) {
      return visit({ name: value.name, message: value.message, stack: value.stack }, depth + 1);
    }
    seen.add(value);
    bytes += 32;
    const output: Record<string, unknown> | unknown[] = Array.isArray(value) ? [] : {};
    let count = 0;
    try {
      for (const key in value) {
        if (!Object.prototype.hasOwnProperty.call(value, key)) continue;
        if (
          ++count > DEBUG_DATA_LIMITS.collectionItems ||
          bytes > limit - 4096 ||
          key.length > 256
        ) {
          (output as Record<string, unknown>).__debug_omitted__ = omit('集合或体积超限');
          if (Array.isArray(output)) output.push('[已省略后续元素]');
          break;
        }
        bytes += key.length * 2 + 16;
        const property = Object.getOwnPropertyDescriptor(value, key);
        const child =
          property && 'value' in property ? visit(property.value, depth + 1) : omit('访问器');
        Object.defineProperty(output, key, {
          value: child,
          enumerable: true,
          writable: true,
          configurable: true,
        });
      }
    } catch {
      (output as Record<string, unknown>).__debug_omitted__ = omit('不可读取');
    }
    seen.delete(value);
    return output;
  };
  const value = visit(input, 0) as T;
  return { value, estimatedBytes: bytes, truncated };
}
