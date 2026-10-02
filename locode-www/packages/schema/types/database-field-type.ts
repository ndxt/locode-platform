/** Logical field codes from centit-database FieldType; list is not supported. */
export const DATABASE_FIELD_TYPES = [
  'identity',
  'string',
  'integer',
  'decimal',
  'float',
  'money',
  'double',
  'long',
  'boolean',
  'date',
  'datetime',
  'timestamp',
  'fileId',
  'enum',
  'text',
  'bytes',
  'file',
  'object',
] as const;

export type DatabaseFieldType = (typeof DATABASE_FIELD_TYPES)[number];

const labels: Record<DatabaseFieldType, string> = {
  identity: '自增字段',
  string: '字符串',
  integer: '整型',
  decimal: '定点数',
  float: '浮点型',
  money: '金额',
  double: '双精度浮点型',
  long: '长整型',
  boolean: '布尔型',
  date: '日期型',
  datetime: '日期时间型',
  timestamp: '时间戳',
  fileId: '文件ID',
  enum: '枚举名称',
  text: '大文本',
  bytes: '二进制',
  file: '文件',
  object: 'JSON对象',
};

export const DATABASE_FIELD_TYPE_OPTIONS = DATABASE_FIELD_TYPES.map((value) => ({
  value,
  label: labels[value],
}));

/** FieldType's DDL mapping fixes money to (24,4), fileId/enum to (64). */
export function getDatabaseFieldTypeSizing(fieldType: string): {
  length: boolean;
  scale: boolean;
  fixedLength?: number;
  fixedScale?: number;
} {
  switch (fieldType.trim().toLowerCase()) {
    case 'string':
      return { length: true, scale: false };
    case 'decimal':
      return { length: true, scale: true };
    case 'money':
      return { length: false, scale: false, fixedLength: 24, fixedScale: 4 };
    case 'fileid':
    case 'enum':
      return { length: false, scale: false, fixedLength: 64 };
    default:
      return { length: false, scale: false };
  }
}
