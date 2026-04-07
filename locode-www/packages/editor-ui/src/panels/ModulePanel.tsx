import React, { useMemo } from 'react';
import { Layers } from 'lucide-react';
import { useTranslation } from '@shenbi/i18n';
import type { ComponentContract } from '@shenbi/schema';
import { SchemaTree, type SchemaNode as TreeNode } from './SchemaTree';

const MODULE_TYPES = new Set(['Drawer', 'Modal']);

export interface ModulePanelProps {
  treeNodes?: TreeNode[];
  selectedNodeId?: string;
  onSelectNode?: (nodeId: string) => void;
  /** Double-click a Drawer/Modal node to drill into it for editing. */
  onEnterSubview?: (treeId: string) => void;
  contracts?: ComponentContract[];
  fileId?: string;
}

/**
 * Filter tree nodes to only include module‑level overlays
 * (Drawer, Modal) and their full subtrees.
 */
function filterModuleNodes(nodes: TreeNode[]): TreeNode[] {
  const result: TreeNode[] = [];
  for (const node of nodes) {
    if (MODULE_TYPES.has(node.type)) {
      // Keep the whole subtree as-is
      result.push(node);
    } else if (node.children && node.children.length > 0) {
      // Recurse into children to find nested Drawer/Modal
      const nested = filterModuleNodes(node.children);
      result.push(...nested);
    }
  }
  return result;
}

export function ModulePanel({ treeNodes, selectedNodeId, onSelectNode, onEnterSubview, contracts, fileId }: ModulePanelProps) {
  const { t } = useTranslation('editorUi');

  const moduleNodes = useMemo(() => {
    if (!treeNodes || treeNodes.length === 0) return [];
    return filterModuleNodes(treeNodes);
  }, [treeNodes]);

  if (!treeNodes || treeNodes.length === 0) {
    return (
      <div className="h-full overflow-y-auto bg-bg-sidebar flex flex-col items-center justify-start pt-12 gap-3">
        <Layers size={28} className="text-text-secondary/50" />
        <span className="text-[12px] text-text-secondary text-center px-4">
          {t('workbench.noSchema', { defaultValue: '暂无页面数据' })}
        </span>
      </div>
    );
  }

  if (moduleNodes.length === 0) {
    return (
      <div className="h-full overflow-y-auto bg-bg-sidebar flex flex-col items-center justify-start pt-12 gap-3">
        <Layers size={28} className="text-text-secondary/50" />
        <span className="text-[12px] text-text-secondary text-center px-4">
          {t('subviews.empty', { defaultValue: '暂无子视图，页面中添加 Drawer 或 Modal 后会在这里显示' })}
        </span>
      </div>
    );
  }

  return (
    <SchemaTree
      nodes={moduleNodes}
      {...(selectedNodeId ? { selectedNodeId } : {})}
      {...(onSelectNode ? { onSelect: onSelectNode } : {})}
      {...(onEnterSubview ? { onDoubleClick: onEnterSubview } : {})}
      {...(contracts ? { contracts } : {})}
      {...(fileId ? { fileId } : {})}
    />
  );
}
