// Components
export { ExpressionInput } from './ExpressionInput';
export type { ExpressionInputProps } from './ExpressionInput';

// Context
export { ExpressionSchemaProvider, useExpressionSchema } from './context/SchemaContext';
export type { ExpressionSchemaProviderProps } from './context/SchemaContext';

// Nodes
export { ExpressionNode, $createExpressionNode, $isExpressionNode } from './nodes/ExpressionNode';
export type { SerializedExpressionNode } from './nodes/ExpressionNode';

// Utils
export {
  extractVariables,
  filterVariables,
  groupByCategory,
  CATEGORY_META,
} from './utils/schema-extractor';
export type { VariableCategory, VariableOption } from './utils/schema-extractor';
