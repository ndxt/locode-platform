import { Alert, Button, Empty, Input, Modal, Spin, Tabs, Tree } from 'antd';
import type { TreeDataNode } from 'antd';
import { Search, X } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import type { ReactNode } from 'react';
import { getFormulaDialogService } from './formula-tools-service';
import type {
  FormulaDialogService,
  FormulaDialogServiceOptions,
  FormulaReferenceItem,
  FormulaReferenceKind,
} from './types';

interface FormulaReferencePickerProps extends FormulaDialogServiceOptions {
  kind: FormulaReferenceKind | null;
  open: boolean;
  selectedItems: FormulaReferenceItem[];
  service?: FormulaDialogService | undefined;
  onCancel: () => void;
  onConfirm: (items: FormulaReferenceItem[]) => void;
}

interface FormulaReferenceTreeNode extends TreeDataNode {
  key: string;
  title: ReactNode;
  item: FormulaReferenceItem;
  children?: FormulaReferenceTreeNode[];
}

const PICKER_TITLES: Record<FormulaReferenceKind, string> = {
  user: '选择用户',
  organization: '选择机构',
  role: '选择角色',
  job: '选择职务',
};

const PICKER_PLACEHOLDERS: Record<FormulaReferenceKind, string> = {
  user: '搜索用户姓名 / 编码 / 登录名',
  organization: '搜索机构名称 / 编码',
  role: '搜索角色名称 / 编码',
  job: '搜索职务名称 / 编码',
};

function normalizeText(value: string): string {
  return value.trim().toLowerCase();
}

function getItemMeta(item: FormulaReferenceItem, key: string): string {
  const value = item.meta?.[key];
  return value === undefined ? '' : String(value);
}

function filterItems(items: FormulaReferenceItem[], keyword: string): FormulaReferenceItem[] {
  const normalizedKeyword = normalizeText(keyword);
  if (!normalizedKeyword) {
    return items;
  }
  return items.filter((item) =>
    [item.code, item.name, item.description ?? '', ...Object.values(item.meta ?? {}).map(String)]
      .join(' ')
      .toLowerCase()
      .includes(normalizedKeyword),
  );
}

function renderCheckButton(checked: boolean) {
  return (
    <span
      className={`formula-tools-reference-picker__check ${
        checked ? 'formula-tools-reference-picker__check--checked' : ''
      }`}
    >
      {checked ? '✓' : ''}
    </span>
  );
}

function renderItemMeta(kind: FormulaReferenceKind, item: FormulaReferenceItem): string {
  if (kind === 'user') {
    return [getItemMeta(item, 'loginName'), getItemMeta(item, 'unitCode')]
      .filter(Boolean)
      .join(' / ');
  }
  if (kind === 'organization') {
    return [getItemMeta(item, 'parentUnit'), getItemMeta(item, 'unitType')]
      .filter(Boolean)
      .join(' / ');
  }
  if (kind === 'role') {
    return getItemMeta(item, 'roleType');
  }
  return [getItemMeta(item, 'parentCode'), getItemMeta(item, 'dataStatus')]
    .filter(Boolean)
    .join(' / ');
}

function getOrganizationParentCode(item: FormulaReferenceItem): string {
  return getItemMeta(item, 'parentUnit');
}

function renderOrganizationTreeTitle(item: FormulaReferenceItem) {
  const metaText = renderItemMeta('organization', item);
  return (
    <span className="formula-tools-reference-picker__tree-node-title">
      <strong>{item.name}</strong>
      <small>{metaText ? `· ${metaText}` : ''} / {item.code}</small>
    </span>
  );
}

function getTreeCheckedIds(checkedKeys: unknown): string[] {
  if (Array.isArray(checkedKeys)) {
    return checkedKeys.map(String);
  }
  if (checkedKeys && typeof checkedKeys === 'object' && 'checked' in checkedKeys) {
    const checked = (checkedKeys as { checked?: unknown }).checked;
    return Array.isArray(checked) ? checked.map(String) : [];
  }
  return [];
}

function buildOrganizationTree(
  items: FormulaReferenceItem[],
  visibleItems: FormulaReferenceItem[],
): { treeData: FormulaReferenceTreeNode[]; expandedKeys: string[] } {
  const itemsByCode = new Map<string, FormulaReferenceItem>();
  const itemOrder = new Map<string, number>();

  items.forEach((item, index) => {
    if (item.code) {
      itemsByCode.set(item.code, item);
    }
    itemOrder.set(item.id, index);
  });

  const includedItems = new Map<string, FormulaReferenceItem>();
  const includeWithAncestors = (item: FormulaReferenceItem) => {
    let currentItem: FormulaReferenceItem | undefined = item;
    const visitedCodes = new Set<string>();

    while (currentItem) {
      includedItems.set(currentItem.id, currentItem);
      const parentCode = getOrganizationParentCode(currentItem);
      if (!parentCode || visitedCodes.has(parentCode)) {
        break;
      }
      visitedCodes.add(parentCode);
      const parentItem = itemsByCode.get(parentCode);
      if (!parentItem || parentItem.id === currentItem.id) {
        break;
      }
      currentItem = parentItem;
    }
  };

  visibleItems.forEach(includeWithAncestors);

  const nodesById = new Map<string, FormulaReferenceTreeNode>();
  includedItems.forEach((item) => {
    nodesById.set(item.id, {
      key: item.id,
      title: renderOrganizationTreeTitle(item),
      item,
      children: [],
    });
  });

  const roots: FormulaReferenceTreeNode[] = [];
  includedItems.forEach((item) => {
    const node = nodesById.get(item.id);
    if (!node) {
      return;
    }
    const parentItem = itemsByCode.get(getOrganizationParentCode(item));
    const parentNode = parentItem ? nodesById.get(parentItem.id) : undefined;
    if (parentNode && parentNode.key !== node.key) {
      parentNode.children = [...(parentNode.children ?? []), node];
      return;
    }
    roots.push(node);
  });

  const sortNodes = (nodes: FormulaReferenceTreeNode[]) => {
    nodes.sort((left, right) => (itemOrder.get(left.key) ?? 0) - (itemOrder.get(right.key) ?? 0));
    nodes.forEach((node) => {
      if (node.children?.length) {
        sortNodes(node.children);
      } else {
        delete node.children;
      }
    });
  };
  sortNodes(roots);

  return {
    treeData: roots,
    expandedKeys: Array.from(nodesById.values())
      .filter((node) => node.children?.length)
      .map((node) => node.key),
  };
}

export function FormulaReferencePicker({
  kind,
  open,
  selectedItems,
  topUnit,
  unitCode,
  apiPrefix,
  service,
  onCancel,
  onConfirm,
}: FormulaReferencePickerProps) {
  const [keyword, setKeyword] = useState('');
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [items, setItems] = useState<FormulaReferenceItem[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [expandedOrganizationIds, setExpandedOrganizationIds] = useState<string[]>([]);
  const activeService = service ?? getFormulaDialogService();

  useEffect(() => {
    if (!open || !kind) {
      return;
    }
    let ignore = false;
    setKeyword('');
    setSelectedIds(selectedItems.filter((item) => item.kind === kind).map((item) => item.id));
    setItems([]);
    setError('');
    setLoading(true);
    void (
      activeService.loadReferences?.({ kind, topUnit, unitCode, apiPrefix }) ?? Promise.resolve([])
    )
      .then((nextItems) => {
        if (!ignore) {
          setItems(nextItems);
        }
      })
      .catch((reason: unknown) => {
        if (!ignore) {
          setError(reason instanceof Error ? reason.message : '引用对象加载失败');
        }
      })
      .finally(() => {
        if (!ignore) {
          setLoading(false);
        }
      });
    return () => {
      ignore = true;
    };
  }, [activeService, apiPrefix, kind, open, selectedItems, topUnit, unitCode]);

  const filteredItems = useMemo(() => filterItems(items, keyword), [items, keyword]);
  const currentSelectedItems = useMemo(
    () => items.filter((item) => selectedIds.includes(item.id)),
    [items, selectedIds],
  );
  const organizationTree = useMemo<{
    treeData: FormulaReferenceTreeNode[];
    expandedKeys: string[];
  }>(
    () =>
      kind === 'organization'
        ? buildOrganizationTree(items, filteredItems)
        : { treeData: [], expandedKeys: [] },
    [filteredItems, items, kind],
  );

  useEffect(() => {
    if (kind === 'organization') {
      setExpandedOrganizationIds(organizationTree.expandedKeys);
      return;
    }
    setExpandedOrganizationIds([]);
  }, [kind, organizationTree.expandedKeys]);

  const toggleItem = (item: FormulaReferenceItem) => {
    setSelectedIds((previous) =>
      previous.includes(item.id) ? previous.filter((id) => id !== item.id) : [...previous, item.id],
    );
  };

  const toggleItemWithChildren = (
    treeData: FormulaReferenceTreeNode[],
    targetKey: string,
    currentlySelected: string[],
  ): string[] => {
    const findNode = (nodes: FormulaReferenceTreeNode[]): FormulaReferenceTreeNode | undefined => {
      for (const node of nodes) {
        if (node.key === targetKey) return node;
        if (node.children) {
          const found = findNode(node.children);
          if (found) return found;
        }
      }
      return undefined;
    };

    const collectIds = (node: FormulaReferenceTreeNode): string[] => {
      const ids = [node.key];
      if (node.children) {
        for (const child of node.children) {
          ids.push(...collectIds(child));
        }
      }
      return ids;
    };

    const node = findNode(treeData);
    if (!node) return currentlySelected;
    const allIds = collectIds(node);
    const isCurrentlyChecked = allIds.every((id) => currentlySelected.includes(id));

    if (isCurrentlyChecked) {
      return currentlySelected.filter((id) => !allIds.includes(id));
    } else {
      const next = new Set(currentlySelected);
      allIds.forEach((id) => next.add(id));
      return Array.from(next);
    }
  };

  if (!kind) {
    return null;
  }

  const title = PICKER_TITLES[kind];
  const modalClassName =
    kind === 'user' || kind === 'role' || kind === 'job'
      ? 'formula-tools-reference-picker-modal formula-tools-reference-picker-modal--card-grid'
      : 'formula-tools-reference-picker-modal';
  const renderPickerContent = () => {
    if (kind === 'organization') {
      return (
        <div className="formula-tools-reference-picker__list formula-tools-reference-picker__list--tree">
          {organizationTree.treeData.length > 0 ? (
            <Tree
              blockNode
              checkable
              multiple
              className="formula-tools-reference-picker__tree"
              checkedKeys={selectedIds}
              expandedKeys={expandedOrganizationIds}
              selectedKeys={selectedIds}
              treeData={organizationTree.treeData}
              onCheck={(checkedKeys) => setSelectedIds(getTreeCheckedIds(checkedKeys))}
              onExpand={(expandedKeys) => setExpandedOrganizationIds(expandedKeys.map(String))}
              onSelect={(_, info) => {
                const treeNode = info.node as FormulaReferenceTreeNode;
                const item = treeNode.item;
                if (item) {
                  const nextIds = toggleItemWithChildren(organizationTree.treeData, item.id, selectedIds);
                  setSelectedIds(nextIds);
                }
              }}
            />
          ) : !loading ? (
            <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description="暂无可选对象" />
          ) : null}
        </div>
      );
    }

    return (
      <div className="formula-tools-reference-picker__list">
        {filteredItems.map((item) => (
          <button
            key={item.id}
            type="button"
            className={`formula-tools-reference-picker__list-item ${
              selectedIds.includes(item.id) ? 'formula-tools-reference-picker__list-item--selected' : ''
            }`}
            onClick={() => toggleItem(item)}
          >
            {renderCheckButton(selectedIds.includes(item.id))}
            <span>
              <strong>{item.name}</strong>
              <small>
                {item.code}
                {renderItemMeta(kind, item) ? ` · ${renderItemMeta(kind, item)}` : ''}
              </small>
            </span>
          </button>
        ))}
        {filteredItems.length === 0 && !loading ? (
          <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description="暂无可选对象" />
        ) : null}
      </div>
    );
  };

  return (
    <Modal
      mask={{ blur: true, closable: false }}
      width={920}
      centered
      className={modalClassName}
      title={
        <div className="formula-tools-reference-picker__title">
          <strong>{title}</strong>
          <button type="button" title="关闭" onClick={onCancel}>
            <X size={22} />
          </button>
        </div>
      }
      open={open}
      closeIcon={null}
      onCancel={onCancel}
      footer={[
        <span key="selected" className="formula-tools-reference-picker__selected-count">
          已选择 {currentSelectedItems.length} 项
          {currentSelectedItems.length > 0 ? (
            <button type="button" onClick={() => setSelectedIds([])}>
              清空
            </button>
          ) : null}
        </span>,
        <Button key="cancel" onClick={onCancel}>
          取消
        </Button>,
        <Button key="confirm" type="primary" onClick={() => onConfirm(currentSelectedItems)}>
          确定并插入表达式
        </Button>,
      ]}
    >
      <div className="formula-tools-reference-picker">
        <Input
          size="large"
          allowClear
          prefix={<Search size={18} />}
          placeholder={PICKER_PLACEHOLDERS[kind]}
          value={keyword}
          onChange={(event) => setKeyword(event.target.value)}
        />
        {error ? <Alert type="warning" showIcon message={error} /> : null}
        <Tabs
          className="formula-tools-reference-picker__tabs"
          items={[
            {
              key: 'all',
              label: title,
              children: <Spin spinning={loading}>{renderPickerContent()}</Spin>,
            },
            {
              key: 'recent',
              label: '最近使用',
              children: <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description="暂无最近使用对象" />,
            },
          ]}
        />
      </div>
    </Modal>
  );
}

