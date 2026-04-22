import type { PageSchema } from '@shenbi/schema';

/**
 * Count how many times a context variable (state/param/method) is referenced
 * in the **current** page schema.
 *
 * References are found in:
 * - Expression strings (`$state.xxx`, `$params.xxx`, method calls)
 * - Method body action trees (recursively)
 * - Computed field deps
 * - DataSource URLs / params
 * - SyncToUrl definitions
 *
 * This is intentionally a best-effort heuristic — full expression parsing is
 * out of scope. We use simple pattern matching on serialized text.
 */
export function countContextReferences(
  schema: PageSchema,
  variableName: string,
  variableType: 'state' | 'param' | 'method',
): number {
  let count = 0;
  const name = variableName;

  // Build patterns to search for
  const patterns: string[] = [];
  if (variableType === 'state') {
    patterns.push(`$state.${name}`, `state.${name}`, `"${name}"`);
  } else if (variableType === 'param') {
    patterns.push(`$params.${name}`, `params.${name}`, `"${name}"`);
  } else {
    // method — might be called by name in action bodies
    patterns.push(`"${name}"`, `'${name}'`, name);
  }

  // Serialize the schema sections we care about (excluding the definition itself)
  const sections: unknown[] = [];

  // Scan all method bodies & action trees
  if (schema.methods) {
    for (const [methodName, methodDef] of Object.entries(schema.methods)) {
      if (variableType === 'method' && methodName === name) {
        continue; // Skip self-references in method definition
      }
      if (methodDef.body) {
        sections.push(methodDef.body);
      }
    }
  }

  // Scan computed deps
  if (schema.computed) {
    for (const [, computedDef] of Object.entries(schema.computed)) {
      if (computedDef.deps) {
        sections.push(computedDef.deps);
      }
    }
  }

  // Scan data sources
  if (schema.dataSources) {
    sections.push(schema.dataSources);
  }

  // Scan syncToUrl
  if (schema.syncToUrl) {
    sections.push(schema.syncToUrl);
  }

  // Scan node tree for event bindings and expressions
  if (schema.body) {
    sections.push(schema.body);
  }

  // Scan state default expressions (other states may reference this one)
  if (schema.state && variableType !== 'state') {
    for (const [, stateDef] of Object.entries(schema.state)) {
      if (typeof stateDef === 'object' && stateDef !== null) {
        const def = stateDef as Record<string, unknown>;
        if (def.default !== undefined) {
          sections.push(def.default);
        }
      }
    }
  }

  // Serialize everything and count pattern occurrences
  for (const section of sections) {
    const text = typeof section === 'string' ? section : JSON.stringify(section);
    for (const pattern of patterns) {
      let pos = 0;
      while (true) {
        const idx = text.indexOf(pattern, pos);
        if (idx === -1) break;
        count++;
        pos = idx + pattern.length;
      }
    }
  }

  return count;
}
