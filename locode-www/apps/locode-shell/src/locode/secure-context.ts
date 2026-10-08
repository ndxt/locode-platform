/**
 * 非安全上下文（纯 HTTP + 局域网 IP 等）下 crypto.randomUUID 不可用，
 * 而工作区/版本绑定/ER 建模等模块直接调用它，会在初始化时抛错导致整页白屏。
 * 应用入口（preview / applications 的 main.tsx）必须最先 import 本模块，
 * 补一个基于 crypto.getRandomValues 的 UUID v4 降级实现（后者不要求安全上下文）。
 */
if (typeof crypto !== 'undefined' && typeof crypto.randomUUID !== 'function') {
  crypto.randomUUID = function randomUUIDPolyfill(): `${string}-${string}-${string}-${string}-${string}` {
    const bytes = crypto.getRandomValues(new Uint8Array(16));
    bytes[6] = ((bytes[6] ?? 0) & 0x0f) | 0x40; // version 4
    bytes[8] = ((bytes[8] ?? 0) & 0x3f) | 0x80; // variant 10xx
    const hex = Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('');
    return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20, 32)}`;
  };
}
