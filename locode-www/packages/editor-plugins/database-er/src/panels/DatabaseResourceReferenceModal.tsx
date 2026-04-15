import React, { useEffect, useMemo, useState } from 'react';
import * as antd from 'antd';
import { Eye, Plus } from 'lucide-react';
import type { DatabaseResourceReferenceItem } from '../types';
import { areServiceIdSelectionsEqual } from './database-resource-reference-items';

export interface DatabaseResourceReferenceModalProps {
  open: boolean;
  loading?: boolean;
  submitting?: boolean;
  canManageSelection?: boolean;
  canCreate?: boolean;
  disabledReason?: string;
  items: DatabaseResourceReferenceItem[];
  initialSelectedServiceIds: string[];
  selectedServiceIds: string[];
  onSelectionChange: (serviceIds: string[]) => void;
  onCancel: () => void;
  onSubmit: () => Promise<void>;
  onViewDetail: (resource: DatabaseResourceReferenceItem) => void;
  onCreate?: () => void;
}

function matchesKeyword(resource: DatabaseResourceReferenceItem, keyword: string): boolean {
  if (!keyword) {
    return true;
  }

  const normalizedKeyword = keyword.trim().toLowerCase();
  if (!normalizedKeyword) {
    return true;
  }

  return [
    resource.serviceName,
    resource.serviceId,
    resource.serviceUrl,
    resource.serviceDesc,
    resource.dbtype,
  ]
    .filter((value): value is string => Boolean(value))
    .some((value) => value.toLowerCase().includes(normalizedKeyword));
}

export function DatabaseResourceReferenceModal({
  open,
  loading = false,
  submitting = false,
  canManageSelection = true,
  canCreate = true,
  disabledReason,
  items,
  initialSelectedServiceIds,
  selectedServiceIds,
  onSelectionChange,
  onCancel,
  onSubmit,
  onViewDetail,
  onCreate,
}: DatabaseResourceReferenceModalProps) {
  const [keyword, setKeyword] = useState('');

  useEffect(() => {
    if (!open) {
      setKeyword('');
    }
  }, [open]);

  const selectedServiceIdSet = useMemo(() => new Set(selectedServiceIds), [selectedServiceIds]);
  const filteredItems = useMemo(
    () => items.filter((resource) => matchesKeyword(resource, keyword)),
    [items, keyword],
  );
  const hasSelectionChanges = useMemo(
    () => !areServiceIdSelectionsEqual(initialSelectedServiceIds, selectedServiceIds),
    [initialSelectedServiceIds, selectedServiceIds],
  );

  const toggleSelection = (serviceId: string, checked: boolean) => {
    const nextSelectedServiceIds = checked
      ? selectedServiceIds.includes(serviceId)
        ? selectedServiceIds
        : [...selectedServiceIds, serviceId]
      : selectedServiceIds.filter((currentServiceId) => currentServiceId !== serviceId);

    onSelectionChange(nextSelectedServiceIds);
  };

  return (
    <antd.Modal
      open={open}
      title="引用资源"
      width={760}
      destroyOnHidden
      maskClosable={!submitting}
      keyboard={!submitting}
      onCancel={() => {
        if (submitting) {
          return;
        }
        onCancel();
      }}
      footer={[
        <antd.Button key="cancel" onClick={onCancel} disabled={submitting}>
          取消
        </antd.Button>,
        <antd.Button
          key="submit"
          type="primary"
          loading={submitting}
          disabled={!canManageSelection || !hasSelectionChanges}
          onClick={() => {
            void onSubmit();
          }}
        >
          保存引用
        </antd.Button>,
      ]}
    >
      <div className="database-resource-reference-modal">
        <div className="database-resource-reference-modal__toolbar">
          <antd.Input
            allowClear
            value={keyword}
            placeholder="搜索连接名称、资源编码或 JDBC 地址"
            onChange={(event) => {
              setKeyword(event.target.value);
            }}
          />
          {onCreate ? (
            <antd.Button
              icon={<Plus size={14} />}
              disabled={!canCreate || submitting}
              onClick={onCreate}
            >
              新增资源
            </antd.Button>
          ) : null}
        </div>

        {disabledReason ? <antd.Alert showIcon type="warning" message={disabledReason} /> : null}

        <div className="database-resource-reference-modal__list">
          {loading ? (
            <div className="database-resource-reference-modal__empty">
              <antd.Spin size="small" />
              <span>正在加载资源列表...</span>
            </div>
          ) : filteredItems.length === 0 ? (
            <div className="database-resource-reference-modal__empty">
              <antd.Empty
                image={antd.Empty.PRESENTED_IMAGE_SIMPLE}
                description={keyword ? '没有匹配的数据库资源' : '当前没有可管理的数据库资源'}
              >
                {!keyword && onCreate ? (
                  <antd.Button onClick={onCreate} disabled={!canCreate || submitting}>
                    新增资源
                  </antd.Button>
                ) : null}
              </antd.Empty>
            </div>
          ) : (
            filteredItems.map((resource) => {
              const isSelected = selectedServiceIdSet.has(resource.serviceId);
              return (
                <div
                  key={resource.serviceId}
                  className={`database-resource-reference-modal__item ${isSelected ? 'database-resource-reference-modal__item--selected' : ''}`}
                >
                  <antd.Checkbox
                    checked={isSelected}
                    disabled={!canManageSelection || submitting}
                    className="database-resource-reference-modal__checkbox"
                    aria-label={`选择资源 ${resource.serviceName}`}
                    onChange={(event) => {
                      toggleSelection(resource.serviceId, event.target.checked);
                    }}
                  />

                  <div className="database-resource-reference-modal__item-main">
                    <div className="database-resource-reference-modal__item-title-row">
                      <span className="database-resource-reference-modal__item-title">
                        {resource.serviceName}
                      </span>
                      <antd.Tag className="database-resource-reference-modal__item-status-tag">
                        {isSelected ? '已引用' : '未引用'}
                      </antd.Tag>
                      {resource.dbtype ? (
                        <antd.Tag className="database-resource-reference-modal__item-tag">
                          {resource.dbtype}
                        </antd.Tag>
                      ) : null}
                    </div>
                    <div className="database-resource-reference-modal__item-meta">
                      <span>{resource.serviceId}</span>
                      {resource.serviceUrl ? <span>{resource.serviceUrl}</span> : null}
                      {resource.serviceDesc ? <span>{resource.serviceDesc}</span> : null}
                    </div>
                  </div>

                  <div className="database-resource-reference-modal__item-actions">
                    <antd.Button
                      type="link"
                      icon={<Eye size={14} />}
                      onClick={() => {
                        onViewDetail(resource);
                      }}
                    >
                      查看信息
                    </antd.Button>
                  </div>
                </div>
              );
            })
          )}
        </div>
      </div>
    </antd.Modal>
  );
}
