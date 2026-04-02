import React, { createContext, useContext, useMemo } from 'react';
import type { PageSchema } from '@shenbi/schema';
import {
  extractVariables,
  type VariableOption,
} from '../utils/schema-extractor';

// ---------------------------------------------------------------------------
// Context
// ---------------------------------------------------------------------------

interface ExpressionSchemaContextValue {
  schema: PageSchema | undefined;
  variables: VariableOption[];
}

const ExpressionSchemaContext = createContext<ExpressionSchemaContextValue>({
  schema: undefined,
  variables: [],
});

// ---------------------------------------------------------------------------
// Provider
// ---------------------------------------------------------------------------

export interface ExpressionSchemaProviderProps {
  schema: PageSchema | undefined;
  extraVariables?: VariableOption[] | undefined;
  children: React.ReactNode;
}

function mergeVariables(
  baseVariables: VariableOption[],
  extraVariables: VariableOption[] | undefined,
): VariableOption[] {
  if (!extraVariables || extraVariables.length === 0) {
    return baseVariables;
  }

  const merged = [...baseVariables];
  const seen = new Set(baseVariables.map((item) => `${item.category}:${item.path}`));

  for (const variable of extraVariables) {
    const key = `${variable.category}:${variable.path}`;
    if (seen.has(key)) {
      continue;
    }
    seen.add(key);
    merged.push(variable);
  }

  return merged;
}

export function ExpressionSchemaProvider({
  schema,
  extraVariables,
  children,
}: ExpressionSchemaProviderProps) {
  const variables = useMemo(
    () => mergeVariables(extractVariables(schema), extraVariables),
    [schema, extraVariables],
  );
  const value = useMemo<ExpressionSchemaContextValue>(
    () => ({ schema, variables }),
    [schema, variables],
  );
  return (
    <ExpressionSchemaContext.Provider value={value}>
      {children}
    </ExpressionSchemaContext.Provider>
  );
}

// ---------------------------------------------------------------------------
// Hook
// ---------------------------------------------------------------------------

export function useExpressionSchema(): ExpressionSchemaContextValue {
  return useContext(ExpressionSchemaContext);
}
