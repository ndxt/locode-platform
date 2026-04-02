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
  children: React.ReactNode;
}

export function ExpressionSchemaProvider({
  schema,
  children,
}: ExpressionSchemaProviderProps) {
  const variables = useMemo(() => extractVariables(schema), [schema]);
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
