import type { ColumnDef } from '../types';

export type TableDataRow = Record<string, unknown>;
export type TableDataPrimaryKey = Record<string, string | number | boolean>;
export interface TableDataQuery {
  pageNo: number;
  pageSize: number;
  filters: Record<string, unknown>;
}
export type TableDataValueKind =
  | 'text'
  | 'integer'
  | 'decimal'
  | 'boolean'
  | 'date'
  | 'time'
  | 'datetime'
  | 'json'
  | 'binary';
export type TableDataFieldMode = 'value' | 'null' | 'default';
export interface TableDataFieldValue {
  mode: TableDataFieldMode;
  text: string;
}
export type TableDataFormValues = Record<string, TableDataFieldValue>;

export function tableDataFieldKey(column: ColumnDef): string {
  return column.propertyName?.trim() || column.name;
}

export function tableDataFieldLabel(column: ColumnDef): string {
  return column.label?.trim() || column.comment?.trim() || column.name;
}

export function tableDataValueKind(column: ColumnDef): TableDataValueKind {
  const semantic = column.fieldType?.toLowerCase();
  if (semantic === 'identity' || semantic === 'long' || semantic === 'integer') return 'integer';
  if (semantic === 'bytes' || semantic === 'file') return 'binary';
  if (['decimal', 'money', 'float', 'double'].includes(semantic ?? '')) return 'decimal';
  if (semantic === 'date') return 'date';
  if (semantic === 'datetime' || semantic === 'timestamp') return 'datetime';
  if (semantic === 'boolean' || semantic === 'bool') return 'boolean';
  if (semantic === 'json' || semantic === 'object') return 'json';
  const type = (column.type || column.fieldType || '').toLowerCase().replace(/\s+/g, '');
  if (/json/.test(type)) return 'json';
  if (/bool/.test(type)) return 'boolean';
  if (/blob|binary|bytea|image/.test(type)) return 'binary';
  if (/datetime|timestamp/.test(type)) return 'datetime';
  if (/^date$/.test(type)) return 'date';
  if (/^time(?:\(|$)/.test(type)) return 'time';
  if (
    /^(?:tiny|small|medium|big)?int|^integer|^long$|^serial|^bigserial/.test(type) ||
    (/^number(?:\(|$)/.test(type) && column.scale === 0)
  )
    return 'integer';
  if (/decimal|numeric|number|float|double|real|money/.test(type)) return 'decimal';
  return 'text';
}

export function tableDataDateTimeInput(text: string): string {
  return text.replace(' ', 'T').replace(/(?:Z|[+-]\d{2}:?\d{2})$/, '');
}

export function tableDataMutationUncertain(error: unknown): boolean {
  const detail = error && typeof error === 'object' ? (error as Record<string, unknown>) : {};
  // Business codes (for example 611) are not HTTP server failures.
  if (['validation', 'auth', 'conflict'].includes(String(detail.category))) return false;
  if (typeof detail.businessCode === 'number' && detail.httpStatus === 200) return false;
  const status = Number(detail.httpStatus ?? detail.status ?? 0);
  const message = error instanceof Error ? error.message : String(error);
  return (
    (status >= 500 && status < 600) ||
    /timeout|timed.?out|network|failed to fetch|connection|aborted|超时|网络|连接|中断|断开|网关|502|503|504/i.test(
      message,
    )
  );
}

export function tableDataGenerated(column: ColumnDef): boolean {
  return Boolean(
    column.autoIncrement ||
    column.fieldType === 'identity' ||
    column.type === 'identity' ||
    (column.autoCreateRule && ['C', 'U', 'S', 'W', 'F', 'O'].includes(column.autoCreateRule)),
  );
}

export function tableDataRequired(column: ColumnDef): boolean {
  return Boolean(
    (column.notNull || column.isPrimaryKey) &&
    !tableDataGenerated(column) &&
    (column.defaultValue === undefined || column.defaultValue === ''),
  );
}

/** Resolve only a unique field. Case-insensitive fallback must never select one of two columns. */
export function resolveTableDataValue(
  column: ColumnDef,
  row: TableDataRow,
): { found: boolean; value?: unknown; ambiguous?: boolean } {
  const property = tableDataFieldKey(column);
  if (Object.prototype.hasOwnProperty.call(row, property))
    return { found: true, value: row[property] };
  if (Object.prototype.hasOwnProperty.call(row, column.name))
    return { found: true, value: row[column.name] };
  const aliases = new Set([property.toLowerCase(), column.name.toLowerCase()]);
  const keys = Object.keys(row).filter((key) => aliases.has(key.toLowerCase()));
  if (keys.length > 1) return { found: false, ambiguous: true };
  const key = keys[0];
  return key ? { found: true, value: row[key] } : { found: false };
}

export function tableDataColumnError(columns: readonly ColumnDef[]): string | undefined {
  const seen = new Set<string>();
  for (const column of columns) {
    const key = tableDataFieldKey(column);
    if (!key || seen.has(key.toLowerCase())) return '字段属性名重复或缺失，请先修正表元数据。';
    seen.add(key.toLowerCase());
  }
  return undefined;
}

export function tableDataPrimaryKey(
  columns: readonly ColumnDef[],
  row: TableDataRow,
): { keys?: TableDataPrimaryKey; error?: string } {
  const invalid = tableDataColumnError(columns);
  if (invalid) return { error: invalid };
  const keyColumns = columns.filter((column) => column.isPrimaryKey);
  if (!keyColumns.length) return { error: '此表没有主键，无法安全定位记录进行编辑或删除。' };
  const keys: TableDataPrimaryKey = {};
  for (const column of keyColumns) {
    const resolved = resolveTableDataValue(column, row);
    const value = resolved.value;
    if (
      !resolved.found ||
      value === null ||
      value === undefined ||
      value === '' ||
      !['string', 'number', 'boolean'].includes(typeof value) ||
      (typeof value === 'number' && (!Number.isFinite(value) || !Number.isSafeInteger(value)))
    ) {
      return { error: `主键 ${tableDataFieldKey(column)} 缺失、含糊或无法精确表示，请刷新核对。` };
    }
    keys[tableDataFieldKey(column)] = value as string | number | boolean;
  }
  return { keys };
}

export function formatTableDataValue(value: unknown): string {
  if (value === null) return 'NULL';
  if (value === undefined) return '未返回';
  if (typeof value === 'object') return JSON.stringify(value, null, 2);
  return String(value);
}

export function createTableDataForm(
  columns: readonly ColumnDef[],
  row?: TableDataRow,
): TableDataFormValues {
  return Object.fromEntries(
    columns.map((column) => {
      const current = row ? resolveTableDataValue(column, row) : { found: false, value: undefined };
      const mode: TableDataFieldMode =
        current.found && current.value !== undefined
          ? current.value === null
            ? 'null'
            : 'value'
          : !row && tableDataRequired(column)
            ? 'value'
            : 'default';
      return [
        tableDataFieldKey(column),
        {
          mode,
          text:
            current.value === null || current.value === undefined
              ? ''
              : formatTableDataValue(current.value),
        },
      ];
    }),
  );
}

function parseTableDataField(column: ColumnDef, text: string): { value?: unknown; error?: string } {
  const kind = tableDataValueKind(column);
  if (kind === 'integer' || kind === 'decimal') {
    const normalized = text.trim();
    const pattern = kind === 'integer' ? /^[+-]?\d+$/ : /^[+-]?(?:\d+(?:\.\d*)?|\.\d+)$/;
    if (!pattern.test(normalized))
      return { error: kind === 'integer' ? '请输入整数' : '请输入有效数字（不使用科学计数法）' };
    if (
      kind === 'decimal' &&
      column.scale !== undefined &&
      (normalized.split('.')[1]?.length ?? 0) > column.scale
    ) {
      return { error: `小数位不能超过 ${column.scale} 位` };
    }
    // JSON numbers lose BIGINT/DECIMAL precision; the host/backend accepts decimal strings.
    return { value: normalized };
  }
  if (kind === 'boolean') {
    if (text !== 'true' && text !== 'false') return { error: '请选择是或否' };
    return { value: text === 'true' };
  }
  if (kind === 'json') {
    // JDBC fields receive JSON text. Parsing is validation only, so large numeric literals stay intact.
    try {
      JSON.parse(text);
      return { value: text };
    } catch {
      return { error: '请输入有效的 JSON' };
    }
  }
  if (kind === 'date' && !/^\d{4}-\d{2}-\d{2}$/.test(text))
    return { error: '请输入日期，格式 YYYY-MM-DD' };
  if (kind === 'time' && !/^\d{2}:\d{2}(?::\d{2}(?:\.\d+)?)?$/.test(text))
    return { error: '请输入时间，格式 HH:mm:ss' };
  if (
    kind === 'datetime' &&
    !/^\d{4}-\d{2}-\d{2}[T ]\d{2}:\d{2}(?::\d{2}(?:\.\d+)?)?(?:Z|[+-]\d{2}:?\d{2})?$/.test(text)
  ) {
    return { error: '请输入日期时间，格式 YYYY-MM-DD HH:mm:ss' };
  }
  if (kind === 'datetime') {
    const normalized = text.replace('T', ' ');
    return { value: normalized.length === 16 ? `${normalized}:00` : normalized };
  }
  if (kind === 'binary') return { error: '二进制字段暂不支持编辑' };
  if (kind === 'text' && column.length && [...text].length > column.length)
    return { error: `内容不能超过 ${column.length} 个字符` };
  return { value: text };
}

export function buildTableDataValues(
  columns: readonly ColumnDef[],
  form: TableDataFormValues,
  original?: TableDataRow,
): {
  values: TableDataRow;
  errors: Record<string, string>;
} {
  const values: TableDataRow = {};
  const errors: Record<string, string> = {};
  const initial = createTableDataForm(columns, original);
  for (const column of columns) {
    const key = tableDataFieldKey(column);
    if (
      column.autoIncrement ||
      (original && column.isPrimaryKey) ||
      tableDataValueKind(column) === 'binary'
    )
      continue;
    const field = form[key];
    if (!field) continue;
    if (original && field.mode === initial[key]?.mode && field.text === initial[key]?.text)
      continue;
    if (field.mode === 'default') {
      if (!original && tableDataRequired(column)) errors[key] = '此字段必填';
      continue;
    }
    if (field.mode === 'null') {
      if (column.notNull || column.isPrimaryKey) errors[key] = '此字段不能为空';
      else values[key] = null;
      continue;
    }
    if (!original && tableDataRequired(column) && field.text === '') {
      errors[key] = '此字段必填';
      continue;
    }
    const parsed = parseTableDataField(column, field.text);
    if (parsed.error) errors[key] = parsed.error;
    else values[key] = parsed.value;
  }
  return { values, errors };
}

export function tableDataFormDirty(
  form: TableDataFormValues,
  initial: TableDataFormValues,
): boolean {
  return JSON.stringify(form) !== JSON.stringify(initial);
}
