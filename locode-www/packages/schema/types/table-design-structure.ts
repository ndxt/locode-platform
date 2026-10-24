/** Current V2 document structure only. This never proves that a live source ID exists. */
export interface TableDesignStructureIssue {
  code: 'TABLE_DESIGN_STRUCTURE_INVALID';
  target: string;
  message: string;
}

export interface DraftTableDefinitionIssue {
  code:
    | 'no_columns'
    | 'missing_primary_key'
    | 'missing_column_name'
    | 'missing_column_type'
    | 'duplicate_column_name';
  columnIndex?: number;
  columnName?: string;
}

function record(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}
function text(value: unknown): value is string {
  return typeof value === 'string' && value.length > 0 && value === value.trim();
}

function inspectColumnDefinition(value: unknown, names: Set<string>) {
  const name = record(value) && text(value.name) ? value.name : undefined;
  const type = record(value) && text(value.type) ? value.type : undefined;
  let duplicate = false;
  // Only complete canonical definitions participate in the existing structure gate's uniqueness rule.
  if (name && type) {
    const normalizedName = name.toUpperCase();
    duplicate = names.has(normalizedName);
    names.add(normalizedName);
  }
  return { name, type, duplicate };
}

/** Draft diagnostics only; this does not change the document structure/save gate. */
export function collectDraftTableDefinitionIssues(input: {
  columns: unknown;
  tableType?: string;
  complete?: boolean;
}): DraftTableDefinitionIssue[] {
  if (!Array.isArray(input.columns)) return [];
  const issues: DraftTableDefinitionIssue[] = [];
  const names = new Set<string>();
  input.columns.forEach((column, columnIndex) => {
    const definition = inspectColumnDefinition(column, names);
    const target = { columnIndex, ...(definition.name ? { columnName: definition.name } : {}) };
    if (!definition.name) issues.push({ code: 'missing_column_name', ...target });
    if (!definition.type) issues.push({ code: 'missing_column_type', ...target });
    if (definition.duplicate) issues.push({ code: 'duplicate_column_name', ...target });
  });
  if (input.complete !== false && input.tableType?.trim().toUpperCase() !== 'V') {
    if (input.columns.length === 0) issues.push({ code: 'no_columns' });
    else if (!input.columns.some((column) => record(column) && column.isPrimaryKey === true))
      issues.push({ code: 'missing_primary_key' });
  }
  return issues;
}

export function collectTableDesignStructureIssues(value: unknown): TableDesignStructureIssue[] {
  const issues: TableDesignStructureIssue[] = [];
  const fail = (target: string, message: string) =>
    issues.push({ code: 'TABLE_DESIGN_STRUCTURE_INVALID', target, message });
  if (
    !record(value) ||
    value.type !== 'database-er-module-table-design' ||
    value.version !== 2 ||
    value.format !== 'unified' ||
    !Array.isArray(value.resources) ||
    !Array.isArray(value.tables) ||
    !record(value.graph)
  ) {
    fail(
      'content',
      'Live database documents require the complete current V2 tableDesign envelope.',
    );
    return issues;
  }
  const resources = new Set<string>();
  value.resources.forEach((resource, index) => {
    if (!record(resource) || !text(resource.resourceId) || resources.has(resource.resourceId))
      fail(`resources[${index}]`, 'Resources require unique explicit resourceId values.');
    else resources.add(resource.resourceId);
  });
  const ids = new Set<string>();
  const identities = new Set<string>();
  value.tables.forEach((table, index) => {
    const target = `tables[${index}]`;
    if (
      !record(table) ||
      !text(table.id) ||
      !text(table.resourceId) ||
      !text(table.tableName) ||
      !record(table.sources)
    ) {
      fail(
        target,
        'A live table member requires a separate canvas ID, resource, name and source objects.',
      );
      return;
    }
    const identity = JSON.stringify([table.resourceId, table.tableName.toUpperCase()]);
    if (!resources.has(table.resourceId) || ids.has(table.id) || identities.has(identity))
      fail(target, 'A member must use a declared resource and unique table/canvas identities.');
    ids.add(table.id);
    identities.add(identity);
    if (Object.hasOwn(table, 'columns'))
      fail(`${target}.columns`, 'V2 columns belong in the authoritative source snapshot.');
    for (const kind of ['draft', 'metadata', 'physical'] as const) {
      if (!Object.hasOwn(table.sources, kind)) continue;
      const source = table.sources[kind];
      if (!record(source) || !text(source.id)) {
        fail(`${target}.sources.${kind}`, 'A declared source must carry its actual source ID.');
        continue;
      }
      // Exact old source snapshots may lack a complete view. The native delta validator
      // permits only unchanged historical records and requires full columns on new/changed sources.
      if (!Object.hasOwn(source, 'columns')) continue;
      if (!Array.isArray(source.columns)) {
        fail(`${target}.sources.${kind}.columns`, 'Source columns must be a complete array.');
        continue;
      }
      const names = new Set<string>();
      source.columns.forEach((column, columnIndex) => {
        const columnTarget = `${target}.sources.${kind}.columns[${columnIndex}]`;
        const definition = inspectColumnDefinition(column, names);
        if (!record(column) || !definition.name || !definition.type) {
          fail(
            columnTarget,
            'Source columns use canonical ColumnDef name/type; live input aliases are not snapshots.',
          );
          return;
        }
        if (definition.duplicate) fail(columnTarget, 'Normalized column names must be unique.');
        for (const alias of [
          'columnName',
          'fieldLabelName',
          'maxLength',
          'primaryKey',
          'mandatory',
        ])
          if (Object.hasOwn(column, alias))
            fail(
              `${columnTarget}.${alias}`,
              'Use canonical source fields; retain native fields only in raw.',
            );
        for (const flag of ['isPrimaryKey', 'isForeignKey', 'notNull', 'autoIncrement'])
          if (Object.hasOwn(column, flag) && typeof column[flag] !== 'boolean')
            fail(`${columnTarget}.${flag}`, 'Canonical source flags must be booleans.');
        // JDBC numeric scale is signed, including Oracle's unspecified scale -127.
        for (const size of ['length', 'scale'])
          if (
            Object.hasOwn(column, size) &&
            (typeof column[size] !== 'number' ||
              !Number.isSafeInteger(column[size]) ||
              (size === 'length' && column[size] < 0))
          )
            fail(
              `${columnTarget}.${size}`,
              size === 'length'
                ? 'Canonical source length must be a nonnegative safe integer.'
                : 'Canonical source scale must be a safe integer.',
            );
        for (const field of ['label', 'comment', 'fieldType', 'propertyName', 'defaultValue'])
          if (Object.hasOwn(column, field) && typeof column[field] !== 'string')
            fail(`${columnTarget}.${field}`, 'Canonical source text fields must be strings.');
        if (Object.hasOwn(column, 'raw') && !record(column.raw))
          fail(`${columnTarget}.raw`, 'Native column raw must be an object when retained.');
      });
    }
  });
  const layoutIds = new Set<string>();
  if (Object.hasOwn(value.graph, 'tables') && !Array.isArray(value.graph.tables))
    fail('graph.tables', 'The current V2 graph tables property must be an array when present.');
  if (Array.isArray(value.graph.tables))
    value.graph.tables.forEach((layout, index) => {
      if (!record(layout) || !text(layout.id) || !ids.has(layout.id) || layoutIds.has(layout.id))
        fail(`graph.tables[${index}]`, 'Layouts reference an existing separate canvas member ID.');
      if (record(layout) && text(layout.id)) layoutIds.add(layout.id);
      if (record(layout) && record(layout.data) && Object.hasOwn(layout.data, 'columns'))
        fail(
          `graph.tables[${index}].data.columns`,
          'Graph layout data is not an authoritative V2 column source.',
        );
    });
  return issues;
}

export function assertTableDesignStructure(value: unknown): void {
  const issues = collectTableDesignStructureIssues(value);
  if (issues.length)
    throw new Error(issues.map((issue) => `${issue.target}: ${issue.message}`).join('; '));
}
