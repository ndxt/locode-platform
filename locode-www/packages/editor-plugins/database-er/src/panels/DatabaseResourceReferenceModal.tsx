import React, { useEffect, useMemo, useState } from 'react';
import * as antd from 'antd';
import { Link2 } from 'lucide-react';
import type { DatabaseResourceSummary } from '../types';

export interface DatabaseResourceReferenceModalProps {
  open: boolean;
  loading?: boolean;
  canBind?: boolean;
  disabledReason?: string;
  resources: DatabaseResourceSummary[];
  onCancel: () => void;
  onBind: (resource: DatabaseResourceSummary) => Promise<void>;
}

function matchesKeyword(resource: DatabaseResourceSummary, keyword: string): boolean {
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
  canBind = true,
  disabledReason,
  resources,
  onCancel,
  onBind,
}: DatabaseResourceReferenceModalProps) {
  const [keyword, setKeyword] = useState('');
  const [bindingServiceId, setBindingServiceId] = useState<string | null>(null);

  useEffect(() => {
    if (!open) {
      setKeyword('');
      setBindingServiceId(null);
    }
  }, [open]);

  const filteredResources = useMemo(
    () => resources.filter((resource) => matchesKeyword(resource, keyword)),
    [keyword, resources],
  );

  return (
    <antd.Modal
      open={open}
      title="引用数据库资源"
      width={680}
      destroyOnHidden
      maskClosable={!bindingServiceId}
      keyboard={!bindingServiceId}
      onCancel={() => {
        if (bindingServiceId) {
          return;
        }
        onCancel();
      }}
      footer={[
        <antd.Button key="cancel" onClick={onCancel} disabled={Boolean(bindingServiceId)}>
          关闭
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
        </div>

        {disabledReason ? (
          <antd.Alert showIcon type="warning" message={disabledReason} />
        ) : null}

        <div className="database-resource-reference-modal__list">
          {loading ? (
            <div className="database-resource-reference-modal__empty">
              <antd.Spin size="small" />
              <span>正在加载可引用资源...</span>
            </div>
          ) : filteredResources.length === 0 ? (
            <div className="database-resource-reference-modal__empty">
              <antd.Empty
                image={antd.Empty.PRESENTED_IMAGE_SIMPLE}
                description={keyword ? '没有匹配的数据库资源' : '当前没有可引用的数据库资源'}
              />
            </div>
          ) : (
            filteredResources.map((resource) => {
              const isBinding = bindingServiceId === resource.serviceId;
              return (
                <div
                  key={resource.serviceId}
                  className="database-resource-reference-modal__item"
                >
                  <div className="database-resource-reference-modal__item-main">
                    <div className="database-resource-reference-modal__item-title-row">
                      <span className="database-resource-reference-modal__item-title">
                        {resource.serviceName}
                      </span>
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

                  <antd.Button
                    type="primary"
                    icon={<Link2 size={14} />}
                    loading={isBinding}
                    disabled={!canBind || Boolean(bindingServiceId)}
                    onClick={() => {
                      setBindingServiceId(resource.serviceId);
                      void onBind(resource).finally(() => {
                        setBindingServiceId((current) =>
                          current === resource.serviceId ? null : current,
                        );
                      });
                    }}
                  >
                    引用并打开
                  </antd.Button>
                </div>
              );
            })
          )}
        </div>
      </div>
    </antd.Modal>
  );
}
