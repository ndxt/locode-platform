import type { OntologyPageInput } from './ontologyPageDraft.js';
import type { LocodeDatabaseDraftTableCreateInput } from './types.js';

type TableInput = OntologyPageInput & {
  objects: Array<OntologyPageInput['objects'][number] & { key: { properties: string[] } }>;
};

/** Explicit storage choices belong to the caller; this projection never guesses numeric scale. */
export function generateOntologyTableDrafts(
  input: TableInput,
  options: {
    resourceId: string;
    tableNames: Record<string, string>;
    stringLength: number;
    numericPrecision: number;
    tableLabelSuffix?: string;
    draftTag?: string;
  },
) {
  const issues: Array<{ field: string; code: string }> = [];
  const trace: Array<{ field: string; tableName: string; columnName: string }> = [];
  const tables: LocodeDatabaseDraftTableCreateInput[] = [];
  const seen = new Set<string>();
  if (
    !options.resourceId ||
    !Number.isInteger(options.stringLength) ||
    options.stringLength < 1 ||
    !Number.isInteger(options.numericPrecision) ||
    options.numericPrecision < 1 ||
    options.numericPrecision > 38
  ) {
    throw new Error('必须显式指定合法的数据源、字符串长度和数值总位数');
  }
  for (const object of input.objects) {
    const tableName = options.tableNames[object.id];
    if (!tableName || !/^[a-z][a-z0-9_]*$/.test(tableName) || seen.has(tableName))
      throw new Error('表名缺失、不合法或重复');
    seen.add(tableName);
    const columns: LocodeDatabaseDraftTableCreateInput['columns'] = [];
    const names = new Set<string>();
    const columnNames = new Set<string>();
    for (const property of object.properties) {
      if (names.has(property.id)) throw new Error('属性标识重复');
      names.add(property.id);
      if (property.derived) continue;
      // Persistence projection must not silently omit sensitive fields as if this were a full model.
      if (property.sensitive === 'hide' || property.sensitive === 'mask') {
        issues.push({
          field: `${object.id}.${property.id}`,
          code: 'sensitive-storage-review-required',
        });
        continue;
      }
      const field = `${object.id}.${property.id}`;
      const columnName = property.id.replace(/[A-Z]/g, (letter) => `_${letter.toLowerCase()}`);
      if (!/^[a-z][a-z0-9_]*$/.test(columnName) || columnNames.has(columnName))
        throw new Error('物理列名不合法或发生语义标识映射冲突');
      columnNames.add(columnName);
      const types: Record<string, string> = {
        string: 'string',
        objectKey: 'string',
        enum: 'string',
        text: 'text',
        integer: 'long',
        number: 'number',
        money: 'number',
        boolean: 'boolean',
        date: 'date',
        datetime: 'datetime',
      };
      const fieldType = types[property.type];
      if (!fieldType) {
        issues.push({ field, code: 'unsupported-storage-type' });
        continue;
      }
      const numeric = property.type === 'number' || property.type === 'money';
      if (
        property.scale !== undefined &&
        !numeric &&
        (property.type !== 'integer' || property.scale !== 0)
      ) {
        issues.push({ field, code: 'invalid-numeric-scale' });
        continue;
      }
      if (
        numeric &&
        (property.scale === undefined ||
          !Number.isInteger(property.scale) ||
          property.scale < 0 ||
          property.scale > 18 ||
          property.scale > options.numericPrecision)
      ) {
        issues.push({ field, code: 'numeric-scale-required' });
        continue;
      }
      columns.push({
        columnName,
        propertyName: property.id,
        fieldLabelName: property.displayName,
        fieldType,
        primaryKey: object.key.properties.includes(property.id),
        mandatory: property.required === true,
        ...(fieldType === 'string' ? { maxLength: options.stringLength } : {}),
        ...(numeric ? { maxLength: options.numericPrecision, scale: property.scale } : {}),
        columnComment: `${field}${property.unit ? `；单位：${property.unit}` : ''}`,
      });
      trace.push({ field, tableName, columnName });
    }
    if (
      !object.key.properties.length ||
      object.key.properties.some((key) => !columns.some((column) => column.propertyName === key))
    ) {
      issues.push({ field: object.id, code: 'primary-key-unavailable' });
    }
    tables.push({
      resourceId: options.resourceId,
      tableName,
      tableLabelName: `${object.displayName}${options.tableLabelSuffix ?? ''}`,
      tableComment: `${options.draftTag ?? `ontology-generated:${input.ontologyId}`}:${object.id}`,
      columns,
      confirmWrite: false,
    });
  }
  return {
    tables,
    trace,
    issues,
    ready: issues.length === 0,
    omittedContractSections: [
      'foreignKeys',
      'enumChecks',
      'property.constraints',
      'defaults',
      'permissions',
    ],
  };
}
