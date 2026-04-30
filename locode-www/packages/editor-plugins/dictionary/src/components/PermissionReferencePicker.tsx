import { Button, Input, Modal, Tabs } from 'antd';
import {
  BriefcaseBusiness,
  Building2,
  ChevronDown,
  ChevronRight,
  Folder,
  Search,
  UserRound,
  X,
} from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { PERMISSION_REFERENCE_ITEMS } from '../permission-expression-mock';
import type { PermissionReferenceItem, PermissionReferenceKind } from '../types';

interface PermissionReferencePickerProps {
  kind: PermissionReferenceKind | null;
  open: boolean;
  selectedItems: PermissionReferenceItem[];
  onCancel: () => void;
  onConfirm: (items: PermissionReferenceItem[]) => void;
}

const PICKER_TITLES: Record<PermissionReferenceKind, string> = {
  user: '选择用户',
  organization: '选择机构',
  role: '选择角色',
  job: '选择职务',
};

const PICKER_PLACEHOLDERS: Record<PermissionReferenceKind, string> = {
  user: '搜索用户姓名 / 编码 / 登录名',
  organization: '搜索机构名称 / 编码',
  role: '搜索角色名称 / 编码',
  job: '搜索职务名称 / 编码',
};

function normalizeText(value: string): string {
  return value.trim().toLowerCase();
}

function getItemMeta(item: PermissionReferenceItem, key: string): string {
  const value = item.meta?.[key];
  return value === undefined ? '' : String(value);
}

function filterItems(items: PermissionReferenceItem[], keyword: string): PermissionReferenceItem[] {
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

function getKindItems(kind: PermissionReferenceKind): PermissionReferenceItem[] {
  return PERMISSION_REFERENCE_ITEMS.filter((item) => item.kind === kind);
}

function renderCheckButton(checked: boolean) {
  return (
    <span
      className={`dictionary-permission-picker__check ${
        checked ? 'dictionary-permission-picker__check--checked' : ''
      }`}
    >
      {checked ? '✓' : ''}
    </span>
  );
}

export function PermissionReferencePicker({
  kind,
  open,
  selectedItems,
  onCancel,
  onConfirm,
}: PermissionReferencePickerProps) {
  const [keyword, setKeyword] = useState('');
  const [selectedIds, setSelectedIds] = useState<string[]>([]);

  useEffect(() => {
    if (!open || !kind) {
      return;
    }
    setKeyword('');
    setSelectedIds(selectedItems.filter((item) => item.kind === kind).map((item) => item.id));
  }, [kind, open, selectedItems]);

  const items = useMemo(
    () => (kind ? filterItems(getKindItems(kind), keyword) : []),
    [kind, keyword],
  );
  const currentSelectedItems = useMemo(
    () => (kind ? getKindItems(kind).filter((item) => selectedIds.includes(item.id)) : []),
    [kind, selectedIds],
  );
  const activeItem = items.find((item) => selectedIds.includes(item.id)) ?? items[0] ?? null;

  const toggleItem = (item: PermissionReferenceItem) => {
    setSelectedIds((previous) =>
      previous.includes(item.id) ? previous.filter((id) => id !== item.id) : [...previous, item.id],
    );
  };

  const confirmSelection = () => {
    onConfirm(currentSelectedItems);
  };

  if (!kind) {
    return null;
  }

  const title = PICKER_TITLES[kind];

  return (
    <Modal
      width={920}
      centered
      className={`dictionary-permission-picker-modal dictionary-permission-picker-modal--${kind}`}
      title={
        <div className="dictionary-permission-picker__title">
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
        <span key="selected" className="dictionary-permission-picker__selected-count">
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
        <Button key="confirm" type="primary" onClick={confirmSelection}>
          确定并插入表达式
        </Button>,
      ]}
    >
      <div className="dictionary-permission-picker">
        <Input
          size="large"
          allowClear
          prefix={<Search size={18} />}
          placeholder={PICKER_PLACEHOLDERS[kind]}
          value={keyword}
          onChange={(event) => setKeyword(event.target.value)}
        />

        {kind === 'role' ? (
          <Tabs
            className="dictionary-permission-picker__tabs"
            items={[
              {
                key: 'system',
                label: '系统角色',
                children: (
                  <div className="dictionary-permission-role-tree">
                    <div className="dictionary-permission-picker__tree-title">
                      <ChevronDown size={16} />
                      <Folder size={18} />
                      <strong>财务管理</strong>
                    </div>
                    {items.map((item) => (
                      <button
                        key={item.id}
                        type="button"
                        className="dictionary-permission-picker__tree-item"
                        onClick={() => toggleItem(item)}
                      >
                        {renderCheckButton(selectedIds.includes(item.id))}
                        <span>{item.name}</span>
                      </button>
                    ))}
                    {items.length === 0 ? <div className="dictionary-empty">暂无角色</div> : null}
                  </div>
                ),
              },
              {
                key: 'business',
                label: '业务角色',
                children: <div className="dictionary-empty">暂无更多业务角色</div>,
              },
            ]}
          />
        ) : null}

        {kind === 'user' ? (
          <Tabs
            className="dictionary-permission-picker__tabs"
            items={[
              {
                key: 'tree',
                label: '组织树选择',
                children: (
                  <div className="dictionary-permission-user-layout">
                    <div className="dictionary-permission-picker__org-tree">
                      <span>
                        <ChevronDown size={15} />
                        <Building2 size={17} />
                        总部
                      </span>
                      <span>
                        <ChevronDown size={15} />
                        <Building2 size={17} />
                        华东大区
                      </span>
                      <span className="dictionary-permission-picker__org-tree-active">
                        <Building2 size={17} />
                        财务部
                      </span>
                      <span>
                        <Building2 size={17} />
                        人力资源部
                      </span>
                      <span>
                        <ChevronRight size={15} />
                        <Building2 size={17} />
                        华南大区
                      </span>
                    </div>
                    <div className="dictionary-permission-user-table">
                      <div className="dictionary-permission-user-table__caption">
                        华东大区 / 财务部（{items.length}）
                      </div>
                      <div className="dictionary-permission-user-table__head">
                        <span />
                        <span>用户名</span>
                        <span>登录名</span>
                        <span>所属部门</span>
                      </div>
                      {items.map((item) => (
                        <button
                          key={item.id}
                          type="button"
                          className={`dictionary-permission-user-table__row ${
                            selectedIds.includes(item.id)
                              ? 'dictionary-permission-user-table__row--selected'
                              : ''
                          }`}
                          onClick={() => toggleItem(item)}
                        >
                          {renderCheckButton(selectedIds.includes(item.id))}
                          <span>
                            <UserRound size={18} />
                            {item.name}
                          </span>
                          <span>{getItemMeta(item, 'loginName')}</span>
                          <span>{getItemMeta(item, 'department')}</span>
                        </button>
                      ))}
                    </div>
                  </div>
                ),
              },
              {
                key: 'recent',
                label: '最近使用',
                children: <div className="dictionary-empty">暂无最近使用用户</div>,
              },
            ]}
          />
        ) : null}

        {kind === 'organization' ? (
          <Tabs
            className="dictionary-permission-picker__tabs"
            items={[
              {
                key: 'tree',
                label: '组织树选择',
                children: (
                  <div className="dictionary-permission-org-layout">
                    <div className="dictionary-permission-picker__org-tree">
                      <span>
                        <ChevronDown size={15} />
                        <Building2 size={17} />
                        总部
                      </span>
                      <span>
                        <ChevronDown size={15} />
                        <Building2 size={17} />
                        华东大区
                      </span>
                      {items.map((item) => (
                        <button
                          key={item.id}
                          type="button"
                          className={`dictionary-permission-picker__org-option ${
                            selectedIds.includes(item.id)
                              ? 'dictionary-permission-picker__org-option--selected'
                              : ''
                          }`}
                          onClick={() => toggleItem(item)}
                        >
                          {renderCheckButton(selectedIds.includes(item.id))}
                          <Building2 size={17} />
                          <span>{item.name}</span>
                        </button>
                      ))}
                      <span>
                        <ChevronRight size={15} />
                        <Building2 size={17} />
                        华南大区
                      </span>
                    </div>
                    <div className="dictionary-permission-org-card">
                      <strong>机构详情</strong>
                      {activeItem ? (
                        <>
                          <p>机构名称：{activeItem.name}</p>
                          <p>机构编码：{activeItem.code}</p>
                          <p>上级机构：{getItemMeta(activeItem, 'parent')}</p>
                          <p>负责人：{getItemMeta(activeItem, 'leader')}</p>
                          <p>人员数：{getItemMeta(activeItem, 'headcount')}</p>
                          <p>机构路径：</p>
                          <p>{getItemMeta(activeItem, 'path')}</p>
                        </>
                      ) : (
                        <p>暂无机构</p>
                      )}
                    </div>
                  </div>
                ),
              },
              {
                key: 'recent',
                label: '最近使用',
                children: <div className="dictionary-empty">暂无最近使用机构</div>,
              },
            ]}
          />
        ) : null}

        {kind === 'job' ? (
          <Tabs
            className="dictionary-permission-picker__tabs"
            items={[
              {
                key: 'all',
                label: '全部职务',
                children: (
                  <div className="dictionary-permission-job-list">
                    <div className="dictionary-permission-job-list__head">
                      <span>职务名称 / 编码</span>
                      <span>所属序列</span>
                      <span>职级</span>
                    </div>
                    {['管理类', '专业类', '支持类', '销售类'].map((category) => (
                      <div key={category} className="dictionary-permission-job-list__group">
                        <div className="dictionary-permission-job-list__group-title">
                          <span>
                            <ChevronDown size={15} />
                            <Folder size={17} />
                            <strong>{category}</strong>
                          </span>
                          <span>—</span>
                          <span>—</span>
                        </div>
                        {items
                          .filter((item) => getItemMeta(item, 'category') === category)
                          .map((item) => (
                            <button
                              key={item.id}
                              type="button"
                              className={`dictionary-permission-job-list__item ${
                                selectedIds.includes(item.id)
                                  ? 'dictionary-permission-job-list__item--selected'
                                  : ''
                              }`}
                              onClick={() => toggleItem(item)}
                            >
                              {renderCheckButton(selectedIds.includes(item.id))}
                              <span className="dictionary-permission-job-list__item-name">
                                <strong>{item.name}</strong>
                                <small>{item.code}</small>
                              </span>
                              <span>{getItemMeta(item, 'sequence')}</span>
                              <span>{getItemMeta(item, 'level')}</span>
                            </button>
                          ))}
                      </div>
                    ))}
                    {activeItem ? (
                      <div className="dictionary-permission-job-card">
                        <BriefcaseBusiness size={30} />
                        <div>
                          <strong>{activeItem.name}</strong>
                          <p>职务编码：{activeItem.code}</p>
                          <p>所属序列：{getItemMeta(activeItem, 'sequence')}</p>
                          <p>职级：{getItemMeta(activeItem, 'level')}</p>
                          <p>适用机构：{getItemMeta(activeItem, 'applicableOrganization')}</p>
                          <p>说明：{activeItem.description}</p>
                        </div>
                      </div>
                    ) : null}
                  </div>
                ),
              },
              {
                key: 'recent',
                label: '最近使用',
                children: <div className="dictionary-empty">暂无最近使用职务</div>,
              },
            ]}
          />
        ) : null}
      </div>
    </Modal>
  );
}
