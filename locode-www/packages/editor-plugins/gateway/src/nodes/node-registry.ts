// ---------------------------------------------------------------------------
// Node Registry — maps node kinds to React components for React Flow
// ---------------------------------------------------------------------------

import type { NodeTypes } from '@xyflow/react';
import { StartNode } from './StartNode';
import { EndNode } from './EndNode';
import { DataDefNode } from './DataDefNode';
import { MetadataNode } from './MetadataNode';
import { SqlQueryNode } from './SqlQueryNode';
import { BranchNode } from './BranchNode';
import { LoopNode } from './LoopNode';
import { BaseNode } from './BaseNode';
import { NODE_CONTRACTS } from '../types';

// Specialized node components
const specializedNodes: NodeTypes = {
  start: StartNode,
  end: EndNode,
  'data-definition': DataDefNode,
  metadata: MetadataNode,
  'sql-query': SqlQueryNode,
  branch: BranchNode,
  'loop-start': LoopNode,
  'loop-end': LoopNode,
  'loop-break': LoopNode,
  'loop-continue': LoopNode,
};

export const nodeTypes: NodeTypes = {
  ...specializedNodes,
  // Contracts are the node-kind source of truth. Every kind without a
  // specialized renderer must still use the shared Gateway card shell.
  ...Object.fromEntries(
    Object.keys(NODE_CONTRACTS)
      .filter((k) => !(k in specializedNodes))
      .map((k) => [k, BaseNode]),
  ),
};
