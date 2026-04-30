import { Input } from 'antd';
import {
  Building2,
  Check,
  ChevronDown,
  ChevronRight,
  GripVertical,
  Menu,
  Plus,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import { useMemo, useState } from 'react';
import type { CSSProperties, DragEvent } from 'react';
import type { PermissionOrgUnit } from '../../types';
import {
  filterOrgTree,
  flattenVisibleOrgRows,
  ORG_STATUS_LABELS,
  type OrgDropTarget,
  type OrgTreeRow,
} from './org-utils';

interface OrgTreePanelProps {
  orgUnits: PermissionOrgUnit[];
  selectedOrgId: string;
  pendingDeleteId: string | null;
  onSelect: (orgId: string) => void;
  onCreateRoot: () => void;
  onCreateSibling: (org: PermissionOrgUnit) => void;
  onCreateChild: (org: PermissionOrgUnit) => void;
  onRequestDelete: (orgId: string) => void;
  onCancelDelete: () => void;
  onConfirmDelete: (org: PermissionOrgUnit) => void;
  onMove: (draggedId: string, target: OrgDropTarget, rows: OrgTreeRow[]) => void;
}

function getInitialExpandedIds(items: PermissionOrgUnit[]): Set<string> {
  const ids = new Set<string>();
  const visit = (orgs: PermissionOrgUnit[]) => {
    for (const org of orgs) {
      if (org.children?.length) {
        ids.add(org.id);
        visit(org.children);
      }
    }
  };
  visit(items);
  return ids;
}

export function OrgTreePanel({
  orgUnits,
  selectedOrgId,
  pendingDeleteId,
  onSelect,
  onCreateRoot,
  onCreateSibling,
  onCreateChild,
  onRequestDelete,
  onCancelDelete,
  onConfirmDelete,
  onMove,
}: OrgTreePanelProps) {
  const [keyword, setKeyword] = useState('');
  const [expandedIds, setExpandedIds] = useState(() => getInitialExpandedIds(orgUnits));
  const [draggedOrgId, setDraggedOrgId] = useState<string | null>(null);
  const [dropTarget, setDropTarget] = useState<OrgDropTarget | null>(null);
  const filteredTree = useMemo(() => filterOrgTree(orgUnits, keyword), [keyword, orgUnits]);
  const visibleRows = useMemo(
    () => flattenVisibleOrgRows(filteredTree, expandedIds),
    [expandedIds, filteredTree],
  );

  const toggleExpanded = (orgId: string) => {
    setExpandedIds((previous) => {
      const next = new Set(previous);
      if (next.has(orgId)) {
        next.delete(orgId);
      } else {
        next.add(orgId);
      }
      return next;
    });
  };

  const resolveDropTarget = (event: DragEvent<HTMLElement>, row: OrgTreeRow): OrgDropTarget => {
    const rect = event.currentTarget.getBoundingClientRect();
    const ratio = (event.clientY - rect.top) / rect.height;
    const relativeX = event.clientX - rect.left;
    let depth = row.depth;
    if (relativeX < row.depth * 18 + 18) {
      depth = Math.max(0, row.depth - 1);
    } else if (relativeX > row.depth * 18 + 96) {
      depth = row.depth + 1;
    }

    return {
      targetId: row.item.id,
      position: ratio < 0.5 ? 'before' : 'after',
      depth,
    };
  };

  const renderRow = ({ item, depth }: OrgTreeRow) => {
    const hasChildren = Boolean(item.children?.length);
    const expanded = expandedIds.has(item.id);
    const selected = item.id === selectedOrgId;
    const activeDropPosition = dropTarget?.targetId === item.id ? dropTarget.position : null;
    const rowStyle =
      activeDropPosition && dropTarget
        ? ({
            '--permission-drop-indent': `${dropTarget.depth * 18 + 10}px`,
          } as CSSProperties)
        : undefined;
    return (
      <div
        key={item.id}
        role="button"
        tabIndex={0}
        className={`permission-org-tree__row permission-menu-table__row ${
          selected ? 'permission-org-tree__row--selected' : ''
        } ${activeDropPosition ? `permission-menu-table__row--drop-${activeDropPosition}` : ''} ${
          draggedOrgId === item.id ? 'permission-menu-table__row--dragging' : ''
        }`}
        style={rowStyle}
        draggable
        onDragStart={(event) => {
          if (keyword.trim()) {
            event.preventDefault();
            return;
          }
          event.dataTransfer.effectAllowed = 'move';
          event.dataTransfer.setData('text/plain', item.id);
          setDraggedOrgId(item.id);
        }}
        onDragOver={(event) => {
          if (!draggedOrgId || draggedOrgId === item.id) {
            return;
          }
          event.preventDefault();
          event.dataTransfer.dropEffect = 'move';
          setDropTarget(resolveDropTarget(event, { item, depth }));
        }}
        onDragLeave={() => {
          setDropTarget((previous) => (previous?.targetId === item.id ? null : previous));
        }}
        onDrop={(event) => {
          event.preventDefault();
          onMove(
            draggedOrgId ?? event.dataTransfer.getData('text/plain'),
            resolveDropTarget(event, { item, depth }),
            visibleRows,
          );
          setDraggedOrgId(null);
          setDropTarget(null);
        }}
        onDragEnd={() => {
          setDraggedOrgId(null);
          setDropTarget(null);
        }}
        onClick={() => onSelect(item.id)}
        onKeyDown={(event) => {
          if (event.key === 'Enter') {
            onSelect(item.id);
          }
        }}
      >
        <span
          className="permission-org-tree__name permission-menu-table__name"
          style={{ paddingLeft: depth * 18 + 10 }}
        >
          <span className="permission-menu-table__drag-handle" title="拖拽排序">
            <GripVertical size={13} />
          </span>
          <button
            type="button"
            className="permission-menu-table__expand"
            disabled={!hasChildren}
            onClick={(event) => {
              event.stopPropagation();
              toggleExpanded(item.id);
            }}
          >
            {hasChildren ? expanded ? <ChevronDown size={13} /> : <ChevronRight size={13} /> : null}
          </button>
          {hasChildren ? (
            <Building2 size={15} className="permission-menu-table__folder-icon" />
          ) : (
            <Menu size={15} className="permission-menu-table__item-icon" />
          )}
          <span className="permission-org-tree__text">{item.name}</span>
          <span className="permission-menu-table__row-actions">
            {pendingDeleteId === item.id ? (
              <>
                <button
                  type="button"
                  className="permission-menu-table__action-confirm"
                  title="确认删除"
                  onClick={(event) => {
                    event.stopPropagation();
                    onConfirmDelete(item);
                  }}
                >
                  <Check size={13} />
                </button>
                <button
                  type="button"
                  title="取消删除"
                  onClick={(event) => {
                    event.stopPropagation();
                    onCancelDelete();
                  }}
                >
                  <X size={13} />
                </button>
              </>
            ) : (
              <>
                <button
                  type="button"
                  title="新增同级机构"
                  onClick={(event) => {
                    event.stopPropagation();
                    onCreateSibling(item);
                  }}
                >
                  <Plus size={13} />
                </button>
                <button
                  type="button"
                  title="新增子机构"
                  onClick={(event) => {
                    event.stopPropagation();
                    onCreateChild(item);
                    setExpandedIds((previous) => new Set(previous).add(item.id));
                  }}
                >
                  <Menu size={13} />
                </button>
                <button
                  type="button"
                  title="删除机构"
                  onClick={(event) => {
                    event.stopPropagation();
                    onRequestDelete(item.id);
                  }}
                >
                  <Trash2 size={13} />
                </button>
              </>
            )}
          </span>
        </span>
        <span>
          <span className={`permission-status permission-status--${item.status}`}>
            {ORG_STATUS_LABELS[item.status]}
          </span>
        </span>
        <span className="permission-org-tree__code">{item.code}</span>
      </div>
    );
  };

  return (
    <div className="permission-org-tree">
      <div className="permission-section-title">
        <span>机构列表</span>
        <div className="permission-menu-list__tools">
          <Input
            size="small"
            allowClear
            className="permission-menu-list__search"
            placeholder="搜索机构名称"
            prefix={<Search size={13} />}
            value={keyword}
            onChange={(event) => setKeyword(event.target.value)}
          />
          <button type="button" className="permission-role-list__create" onClick={onCreateRoot}>
            <Plus size={14} />
          </button>
        </div>
      </div>
      <div className="permission-org-tree__head">
        <span>机构名称</span>
        <span>状态</span>
        <span>编码</span>
      </div>
      <div className="permission-org-tree__body">
        {visibleRows.map((row) => renderRow(row))}
        {visibleRows.length === 0 ? (
          <div className="permission-role-list__empty">没有匹配的机构。</div>
        ) : null}
      </div>
    </div>
  );
}
