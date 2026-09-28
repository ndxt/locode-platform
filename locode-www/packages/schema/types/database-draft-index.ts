export interface DatabaseDraftIndex {
  indexName: string;
  indexType: 'NORMAL' | 'UNIQUE';
  indexFields: string[];
  /** Draft documentation, not a published database index comment. */
  indexComment?: string;
}

const identifier = '^[A-Za-z_][A-Za-z0-9_]*$';
export const DATABASE_DRAFT_INDEXES_SCHEMA = {
  type: 'array',
  description:
    'Complete desired draft indexes. Omit to preserve existing definitions. Publication only adds missing NORMAL/UNIQUE indexes; omission never drops physical indexes. Fields are ordered ascending unquoted column names, not expressions.',
  items: {
    type: 'object',
    properties: {
      indexName: { type: 'string', pattern: identifier },
      indexType: { type: 'string', enum: ['NORMAL', 'UNIQUE'] },
      indexFields: {
        type: 'array',
        minItems: 1,
        uniqueItems: true,
        items: { type: 'string', pattern: identifier },
      },
      indexComment: { type: 'string' },
    },
    required: ['indexName', 'indexType', 'indexFields'],
    additionalProperties: false,
  },
};

/** Shared by MCP and the editor host. Invalid entries must never disappear during normalization. */
export function normalizeDatabaseDraftIndexes(
  value: unknown,
  columnNames: string[],
): DatabaseDraftIndex[] | undefined {
  if (value === undefined) return undefined;
  if (!Array.isArray(value)) throw new Error('indexes must be an array.');
  const names = new Set<string>();
  const columns = new Set(columnNames.map((name) => name.toLowerCase()));
  const validIdentifier = (name: unknown): name is string =>
    typeof name === 'string' && new RegExp(identifier).test(name);
  return value.map((entry) => {
    if (!entry || typeof entry !== 'object' || Array.isArray(entry)) {
      throw new Error('Each index must be an object.');
    }
    const { indexName, indexType, indexFields, indexComment } = entry;
    if (
      Object.keys(entry).some(
        (key) => !['indexName', 'indexType', 'indexFields', 'indexComment'].includes(key),
      ) ||
      !validIdentifier(indexName) ||
      names.has(indexName.toLowerCase()) ||
      !['NORMAL', 'UNIQUE'].includes(indexType) ||
      !Array.isArray(indexFields) ||
      indexFields.length === 0 ||
      !indexFields.every((field) => validIdentifier(field) && columns.has(field.toLowerCase())) ||
      new Set(indexFields.map((field: string) => field.toLowerCase())).size !==
        indexFields.length ||
      (indexComment !== undefined && typeof indexComment !== 'string')
    ) {
      throw new Error(
        'Invalid index definition: require distinct names, NORMAL/UNIQUE, and ordered distinct existing column names; expressions, filters and extra fields are unsupported.',
      );
    }
    names.add(indexName.toLowerCase());
    return {
      indexName,
      indexType,
      indexFields: [...indexFields],
      ...(indexComment !== undefined ? { indexComment } : {}),
    };
  });
}
