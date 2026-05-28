import { Alert, Button, Input, Modal, Spin, Tabs } from 'antd';
import { BriefcaseBusiness, Building2, Search, UserRound, UsersRound, X } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { getFormulaDialogService } from './formula-dialog-service';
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

const KIND_ICONS = {
  user: UserRound,
  organization: Building2,
  role: UsersRound,
  job: BriefcaseBusiness,
} satisfies Record<FormulaReferenceKind, typeof UserRound>;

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
      className={`formula-reference-picker__check ${
        checked ? 'formula-reference-picker__check--checked' : ''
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

  const toggleItem = (item: FormulaReferenceItem) => {
    setSelectedIds((previous) =>
      previous.includes(item.id) ? previous.filter((id) => id !== item.id) : [...previous, item.id],
    );
  };

  if (!kind) {
    return null;
  }

  const title = PICKER_TITLES[kind];
  const ItemIcon = KIND_ICONS[kind];

  return (
    <Modal
      mask={{ blur: true, closable: false }}
      width={920}
      centered
      className={`formula-reference-picker-modal formula-reference-picker-modal--${kind}`}
      title={
        <div className="formula-reference-picker__title">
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
        <span key="selected" className="formula-reference-picker__selected-count">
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
      <div className="formula-reference-picker">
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
          className="formula-reference-picker__tabs"
          items={[
            {
              key: 'all',
              label: title,
              children: (
                <Spin spinning={loading}>
                  <div className="formula-reference-picker__list">
                    {filteredItems.map((item) => (
                      <button
                        key={item.id}
                        type="button"
                        className={`formula-reference-picker__list-item ${
                          selectedIds.includes(item.id)
                            ? 'formula-reference-picker__list-item--selected'
                            : ''
                        }`}
                        onClick={() => toggleItem(item)}
                      >
                        {renderCheckButton(selectedIds.includes(item.id))}
                        <ItemIcon size={20} />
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
                      <div className="formula-empty">暂无可选对象</div>
                    ) : null}
                  </div>
                </Spin>
              ),
            },
            {
              key: 'recent',
              label: '最近使用',
              children: <div className="formula-empty">暂无最近使用对象</div>,
            },
          ]}
        />
      </div>
    </Modal>
  );
}
