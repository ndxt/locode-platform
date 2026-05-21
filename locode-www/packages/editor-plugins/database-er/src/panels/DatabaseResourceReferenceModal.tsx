import React, { useEffect, useMemo, useState } from 'react';
import * as antd from 'antd';
import { Eye, Plus } from 'lucide-react';
import type { DatabaseResourceReferenceItem } from '../types';
import { DatabaseBrandIcon } from './DatabaseBrandIcon';

export interface DatabaseResourceReferenceModalProps {
  open: boolean;
  loading?: boolean;
  submitting?: boolean;
  canManageSelection?: boolean;
  canCreate?: boolean;
  disabledReason?: string;
  items: DatabaseResourceReferenceItem[];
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
    resource.databaseTypeLabel,
    resource.host,
    resource.instanceName,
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
  // This package can type-check/run against antd 5, while the shell may run antd 6.
  const modalMaskProps = (antd.version?.startsWith('5.')
    ? { maskClosable: !submitting }
    : { mask: { closable: !submitting } }) as unknown as Pick<
    React.ComponentProps<typeof antd.Modal>,
    'mask' | 'maskClosable'
  >;

  const toggleSelection = (serviceId: string) => {
    const nextSelectedServiceIds = selectedServiceIdSet.has(serviceId)
      ? selectedServiceIds.filter((currentServiceId) => currentServiceId !== serviceId)
      : [...selectedServiceIds, serviceId];

    onSelectionChange(nextSelectedServiceIds);
  };

  return (
    <antd.Modal
      open={open}
      title="引用资源"
      width={980}
      destroyOnHidden
      styles={{
        header: { padding: '24px 28px 0' },
        body: { padding: '18px 28px 24px' },
        footer: { padding: '0 28px 26px', marginTop: 18 },
      }}
      {...modalMaskProps}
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
          disabled={!canManageSelection || selectedServiceIds.length === 0}
          onClick={() => {
            void onSubmit();
          }}
        >
          关联资源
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
              type="primary"
              icon={<Plus size={14} />}
              disabled={!canCreate || submitting}
              onClick={onCreate}
            >
              新增资源
            </antd.Button>
          ) : null}
        </div>

        {disabledReason ? <antd.Alert showIcon type="warning" message={disabledReason} /> : null}

        {loading ? (
          <div className="database-resource-reference-modal__empty">
            <antd.Spin size="small" />
            <span>正在加载资源列表...</span>
          </div>
        ) : filteredItems.length === 0 ? (
          <div className="database-resource-reference-modal__empty">
            <antd.Empty
              image={antd.Empty.PRESENTED_IMAGE_SIMPLE}
              description={keyword ? '没有匹配的数据库资源' : '当前没有可引用的数据库资源'}
            >
              {!keyword && onCreate ? (
                <antd.Button type="primary" onClick={onCreate} disabled={!canCreate || submitting}>
                  新增资源
                </antd.Button>
              ) : null}
            </antd.Empty>
          </div>
        ) : (
          <div className="database-resource-reference-modal__grid">
            {filteredItems.map((resource) => {
              const isSelected = selectedServiceIdSet.has(resource.serviceId);
              return (
                <div
                  key={resource.serviceId}
                  role="button"
                  tabIndex={0}
                  aria-pressed={isSelected}
                  aria-label={`选择资源 ${resource.serviceName}`}
                  className={`database-resource-reference-modal__card ${isSelected ? 'database-resource-reference-modal__card--selected' : ''}`}
                  onClick={() => {
                    if (!canManageSelection || submitting) {
                      return;
                    }
                    toggleSelection(resource.serviceId);
                  }}
                  onKeyDown={(event) => {
                    if (event.key !== 'Enter' && event.key !== ' ') {
                      return;
                    }
                    event.preventDefault();
                    if (!canManageSelection || submitting) {
                      return;
                    }
                    toggleSelection(resource.serviceId);
                  }}
                >
                  <antd.Button
                    type="text"
                    size="small"
                    aria-label="查看信息"
                    title="查看信息"
                    className="database-resource-reference-modal__detail-button"
                    icon={<Eye size={14} />}
                    onClick={(event) => {
                      event.stopPropagation();
                      onViewDetail(resource);
                    }}
                    onKeyDown={(event) => {
                      event.stopPropagation();
                    }}
                  />

                  <div className="database-resource-reference-modal__card-main">
                    <DatabaseBrandIcon
                      className="database-resource-reference-modal__brand-icon"
                      serviceUrl={resource.serviceUrl}
                      dbtype={resource.dbtype}
                    />
                    <div className="database-resource-reference-modal__card-content">
                      <div className="database-resource-reference-modal__card-title">
                        {resource.serviceName}
                      </div>
                      <div className="database-resource-reference-modal__card-subtitle">
                        <span>{resource.host}</span>
                        <span className="database-resource-reference-modal__card-separator">/</span>
                        <span>{resource.instanceName}</span>
                      </div>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </antd.Modal>
  );
}
