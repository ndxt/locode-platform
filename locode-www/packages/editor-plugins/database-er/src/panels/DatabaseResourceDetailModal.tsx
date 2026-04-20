import React from 'react';
import * as antd from 'antd';
import type { DatabaseResourceDetail, DatabaseResourceSummary } from '../types';

export interface DatabaseResourceDetailModalProps {
  open: boolean;
  loading?: boolean;
  resource?: DatabaseResourceSummary;
  detail?: DatabaseResourceDetail;
  onCancel: () => void;
}

function renderValue(value: string | undefined) {
  if (!value) {
    return <span className="database-resource-detail-modal__placeholder">未提供</span>;
  }
  return value;
}

export function DatabaseResourceDetailModal({
  open,
  loading = false,
  resource,
  detail,
  onCancel,
}: DatabaseResourceDetailModalProps) {
  const databaseType = detail?.dbtype ?? resource?.dbtype;
  const serviceName = detail?.serviceName ?? resource?.serviceName ?? '资源详情';
  const passwordValue = detail?.password ? '••••••••' : undefined;

  return (
    <antd.Modal
      open={open}
      title={`资源信息 · ${serviceName}`}
      width={680}
      destroyOnHidden
      footer={[
        <antd.Button key="close" onClick={onCancel}>
          关闭
        </antd.Button>,
      ]}
      onCancel={onCancel}
    >
      {loading ? (
        <div className="database-resource-detail-modal__loading">
          <antd.Spin size="small" />
          <span>正在加载资源信息...</span>
        </div>
      ) : (
        <antd.Descriptions
          bordered
          size="small"
          column={1}
          className="database-resource-detail-modal__descriptions"
        >
          <antd.Descriptions.Item label="连接名称">
            {renderValue(detail?.serviceName ?? resource?.serviceName)}
          </antd.Descriptions.Item>
          <antd.Descriptions.Item label="资源编码">
            {renderValue(detail?.serviceId ?? resource?.serviceId)}
          </antd.Descriptions.Item>
          <antd.Descriptions.Item label="数据库类型">
            {databaseType ? <antd.Tag>{databaseType}</antd.Tag> : renderValue(undefined)}
          </antd.Descriptions.Item>
          <antd.Descriptions.Item label="JDBC 连接">
            <span className="database-resource-detail-modal__multiline">
              {renderValue(detail?.serviceUrl ?? resource?.serviceUrl)}
            </span>
          </antd.Descriptions.Item>
          <antd.Descriptions.Item label="用户名">
            {renderValue(detail?.username)}
          </antd.Descriptions.Item>
          <antd.Descriptions.Item label="密码">{renderValue(passwordValue)}</antd.Descriptions.Item>
          <antd.Descriptions.Item label="备注">
            <span className="database-resource-detail-modal__multiline">
              {renderValue(detail?.serviceDesc ?? resource?.serviceDesc)}
            </span>
          </antd.Descriptions.Item>
        </antd.Descriptions>
      )}
    </antd.Modal>
  );
}
