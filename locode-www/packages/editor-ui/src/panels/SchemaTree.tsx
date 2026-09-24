import React, { useState } from 'react';
import {
  ChevronRight,
  ChevronDown,
  Layout,
  Type,
  Box,
  Image as ImageIcon,
  EyeOff,
} from 'lucide-react';
import * as LucideIcons from 'lucide-react';
import type { ComponentContract } from '@shenbi/schema';
import { useTranslation } from '@shenbi/i18n';
import { useDiagnosticStore } from '../store/diagnosticStore';
import { getPresentedFileProjection } from '../diagnostics/diagnostic-presentation';

export interface SchemaNode {
  id: string;
  type: string;
  name?: string;
  children?: SchemaNode[];
  isHidden?: boolean;
}

const mockSchemaTree: SchemaNode[] = [
  {
    id: 'root',
    type: 'Page',
    name: '页面根节点',
    children: [
      {
        id: 'header',
        type: 'Container',
        name: '头部容器',
        children: [
          { id: 'logo', type: 'Image', name: 'Logo' },
          { id: 'title', type: 'Text', name: '标题文案' },
        ],
      },
      {
        id: 'main',
        type: 'Container',
        name: '主要内容',
        children: [
          {
            id: 'grid-1',
            type: 'Grid',
            name: '数据网格',
            children: [
              { id: 'card-1', type: 'Container', name: '卡片 1' },
              { id: 'card-2', type: 'Container', name: '卡片 2' },
              { id: 'card-3', type: 'Container', name: '卡片 3' },
            ],
          },
        ],
      },
      {
        id: 'footer',
        type: 'Container',
        isHidden: true,
        name: '底部信息',
        children: [{ id: 'copyright', type: 'Text' }],
      },
    ],
  },
];

export interface SchemaTreeProps {
  nodes?: SchemaNode[];
  selectedNodeId?: string;
  onSelect?: (nodeId: string) => void;
  /** Fired when a node is double-clicked (used for drill-in editing). */
  onDoubleClick?: (nodeId: string) => void;
  contracts?: ComponentContract[];
  fileId?: string;
  /** When true, Drawer and Modal nodes are hidden (they appear in the Modules tab instead). */
  hideModules?: boolean;
}

export function SchemaTree({
  nodes = mockSchemaTree,
  selectedNodeId,
  onSelect,
  onDoubleClick,
  contracts = [],
  fileId,
  hideModules = false,
}: SchemaTreeProps) {
  const { t } = useTranslation('editorUi');
  const [expandedKeys, setExpandedKeys] = useState<Set<string>>(new Set());
  const internalSelectedId = selectedNodeId;

  const updatedAt = useDiagnosticStore((state) =>
    fileId ? state.files[fileId]?.updatedAt : undefined,
  );
  const projection = React.useMemo(
    () => (fileId ? getPresentedFileProjection(fileId, 'page') : undefined),
    [fileId, updatedAt],
  );

  React.useEffect(() => {
    const nextKeys = new Set<string>();
    const walk = (currentNodes: SchemaNode[]) => {
      for (const node of currentNodes) {
        if (node.children && node.children.length > 0) {
          nextKeys.add(node.id);
          walk(node.children);
        }
      }
    };
    walk(nodes);
    setExpandedKeys(nextKeys);
  }, [nodes]);

  const toggleExpand = (id: string, e: React.MouseEvent) => {
    e.stopPropagation();
    const newKeys = new Set(expandedKeys);
    if (newKeys.has(id)) {
      newKeys.delete(id);
    } else {
      newKeys.add(id);
    }
    setExpandedKeys(newKeys);
  };

  const getIconFromContract = (componentType: string) => {
    // 快速特判：如果是 Page 或 Container，使用通用图标
    if (componentType === 'Page' || componentType === 'Container') {
      return <Layout size={14} strokeWidth={1.5} />;
    }

    // 查找组件契约
    const contract = contracts.find((c: ComponentContract) => c.componentType === componentType);
    if (!contract || !contract.icon) {
      // 兜底图标
      if (componentType === 'Text') return <Type size={14} strokeWidth={1.5} />;
      if (componentType === 'Image') return <ImageIcon size={14} strokeWidth={1.5} />;
      if (componentType === 'Grid') return <Box size={14} strokeWidth={1.5} />;
      return <Box size={14} strokeWidth={1.5} />;
    }

    const IconComponent = (LucideIcons as any)[contract.icon];
    if (!IconComponent) {
      return <Box size={14} strokeWidth={1.5} />;
    }
    return <IconComponent size={14} strokeWidth={1.5} />;
  };

  const renderNode = (node: SchemaNode, depth: number = 0) => {
    // When hideModules is true, Drawer and Modal are managed in the Modules tab
    if (hideModules && (node.type === 'Drawer' || node.type === 'Modal')) {
      return null;
    }

    const isExpanded = expandedKeys.has(node.id);
    const isSelected = node.id === internalSelectedId;
    const hasChildren = node.children && node.children.length > 0;

    const nodeErrorCount = projection?.nodeErrorCount?.[node.id] || 0;
    const errorMessage = projection?.nodeFirstMessage?.[node.id];
    const hasError = nodeErrorCount > 0;

    return (
      <div key={node.id}>
        <div
          className={`flex items-center h-[28px] cursor-pointer text-[12px] group relative transition-colors rounded-sm mx-1 border
            ${
              isSelected
                ? hasError
                  ? 'border-red-500/40 bg-red-500/10 text-red-600'
                  : 'border-primary/20 bg-primary/10 text-primary'
                : hasError
                  ? 'border-red-500/25 bg-red-500/[0.06] text-red-600 hover:bg-red-500/[0.1]'
                  : 'border-transparent text-text-primary/90 hover:bg-text-primary/5'
            }
            ${node.isHidden ? 'opacity-50' : ''}
          `}
          style={{ paddingLeft: `${depth * 14 + 6}px` }}
          onClick={() => onSelect?.(node.id)}
          onDoubleClick={() => onDoubleClick?.(node.id)}
          title={errorMessage}
        >
          <div
            className={`w-4 h-4 flex items-center justify-center -ml-1 mr-1 transition-colors ${
              hasError
                ? 'text-red-500/80 hover:text-red-500'
                : 'text-text-secondary/70 hover:text-text-primary'
            }`}
            onClick={(e) => (hasChildren ? toggleExpand(node.id, e) : undefined)}
          >
            {hasChildren &&
              (isExpanded ? (
                <ChevronDown size={14} strokeWidth={1.5} />
              ) : (
                <ChevronRight size={14} strokeWidth={1.5} />
              ))}
          </div>

          {/* Type Icon */}
          <div
            className={`mr-2 flex items-center justify-center ${
              hasError ? 'text-red-500' : isSelected ? 'text-primary' : 'text-text-secondary'
            }`}
          >
            {getIconFromContract(node.type)}
          </div>

          {/* Label */}
          <span className={`truncate flex-1 ${hasError ? 'text-red-600' : ''}`}>
            {node.name || node.id}
          </span>

          {/* Error Badge */}
          {nodeErrorCount > 0 && (
            <div
              className="mr-2 inline-flex h-[16px] min-w-[16px] shrink-0 items-center justify-center rounded-full border border-red-500/40 bg-red-500/20 px-1 text-[10px] font-bold leading-none text-red-500"
              title={errorMessage}
            >
              {nodeErrorCount > 99 ? '99+' : nodeErrorCount}
            </div>
          )}

          {/* Right Actions (Hidden state, etc.) */}
          {node.isHidden && (
            <div className="mr-2 text-text-secondary/60" title={t('schemaTree.hidden')}>
              <EyeOff size={12} strokeWidth={1.5} />
            </div>
          )}
        </div>

        {isExpanded && hasChildren && (
          <div>{node.children!.map((child) => renderNode(child, depth + 1))}</div>
        )}
      </div>
    );
  };

  return (
    <div className="h-full overflow-y-auto bg-bg-sidebar py-2">
      {nodes.map((node) => renderNode(node))}
    </div>
  );
}
