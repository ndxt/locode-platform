type QueryValues = Record<string, unknown>;

export interface QueryFilterOptions {
  ranges?: Record<string, [string, string]>;
  dateFields?: string[];
}

function formatDate(value: unknown): unknown {
  if (value == null || value === '') return undefined;
  if (typeof value === 'object' && 'format' in value && typeof value.format === 'function') {
    return value.format('YYYY-MM-DD');
  }
  return value;
}

/** Convert form ranges once, without changing the form's values or parsing legacy date strings. */
export function normalizeQueryFilters(
  input: QueryValues | QueryValues[] | null | undefined,
  options: QueryFilterOptions = {},
): QueryValues {
  const values = { ...(Array.isArray(input) ? input[0] : input) };
  for (const [range, fields] of Object.entries(options.ranges ?? {})) {
    if (!Object.prototype.hasOwnProperty.call(values, range)) continue;
    const dates = Array.isArray(values[range]) ? values[range] : [];
    fields.forEach((field, index) => {
      values[field] = formatDate(dates[index]);
    });
    delete values[range];
  }
  for (const field of options.dateFields ?? []) values[field] = formatDate(values[field]);
  return values;
}
