/** 千分位整数。 */
export function formatCount(value: number | undefined): string {
  const number = Number(value);
  if (!Number.isFinite(number)) return '0';
  return number.toLocaleString('zh-CN');
}

/** 字节大小，1024 进制，保留 1 位小数。 */
export function formatBytes(bytes: number | undefined): string {
  const number = Number(bytes);
  if (!Number.isFinite(number) || number <= 0) return '0 B';
  const units = ['B', 'KB', 'MB', 'GB', 'TB'];
  let value = number;
  let unitIndex = 0;
  while (value >= 1024 && unitIndex < units.length - 1) {
    value /= 1024;
    unitIndex += 1;
  }
  const text =
    Number.isInteger(value) || value >= 100 || unitIndex === 0
      ? String(Math.round(value))
      : value.toFixed(1);
  return `${text} ${units[unitIndex]}`;
}

/** 趋势桶时间标签：日桶（yyyy-MM-dd）取 MM-dd，小时桶（yyyy-MM-dd HH:mm:ss）取 HH:mm。 */
export function formatTrendBucket(label: string): string {
  if (label.length >= 10) {
    return label.slice(5, 10);
  }
  return label;
}

/** 通过率百分比（无分母时返回 undefined，由调用方显示占位）。 */
export function formatPercent(part: number, total: number): string | undefined {
  if (!Number.isFinite(total) || total <= 0) return undefined;
  const percent = Math.min((part / total) * 100, 100);
  const text = Number.isInteger(percent) ? String(percent) : percent.toFixed(1);
  return `${text}%`;
}
