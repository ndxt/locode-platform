import React, { useEffect, useMemo, useState } from 'react';
import * as antd from 'antd';
import { AlertCircle, Check, Loader2 } from 'lucide-react';
import type {
  DatabaseResourceBatchBindResult,
  DatabaseResourceSummary,
} from '../types';
import type {
  DatabaseResourceReferenceBatchExecutionOptions,
  DatabaseResourceReferenceBatchProgress,
} from './database-resource-reference-batch';
import {
  deriveDatabaseResourceReferenceDisplayFields,
} from './database-resource-reference-display';

export interface DatabaseResourceReferenceModalProps {
  open: boolean;
  loading?: boolean;
  canBind?: boolean;
  disabledReason?: string;
  resources: DatabaseResourceSummary[];
  onCancel: () => void;
  onBind: (
    resources: DatabaseResourceSummary[],
    options?: DatabaseResourceReferenceBatchExecutionOptions,
  ) => Promise<DatabaseResourceBatchBindResult>;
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
  const [selectedServiceIds, setSelectedServiceIds] = useState<string[]>([]);
  const [dismissedServiceIds, setDismissedServiceIds] = useState<string[]>([]);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [submissionStateByServiceId, setSubmissionStateByServiceId] = useState<
    Record<string, DatabaseResourceReferenceBatchProgress['status']>
  >({});
  const [failureMessagesByServiceId, setFailureMessagesByServiceId] = useState<
    Record<string, string>
  >({});
  const [submissionMessage, setSubmissionMessage] = useState<{
    type: 'warning' | 'error';
    message: string;
  } | null>(null);

  useEffect(() => {
    if (!open) {
      setKeyword('');
      setSelectedServiceIds([]);
      setDismissedServiceIds([]);
      setIsSubmitting(false);
      setSubmissionStateByServiceId({});
      setFailureMessagesByServiceId({});
      setSubmissionMessage(null);
    }
  }, [open]);

  useEffect(() => {
    const resourceIdSet = new Set(resources.map((resource) => resource.serviceId));
    setSelectedServiceIds((current) => current.filter((serviceId) => resourceIdSet.has(serviceId)));
    setDismissedServiceIds((current) =>
      current.filter((serviceId) => resourceIdSet.has(serviceId)),
    );
    setSubmissionStateByServiceId((current) =>
      Object.fromEntries(
        Object.entries(current).filter(([serviceId]) => resourceIdSet.has(serviceId)),
      ) as Record<string, DatabaseResourceReferenceBatchProgress['status']>,
    );
    setFailureMessagesByServiceId((current) =>
      Object.fromEntries(
        Object.entries(current).filter(([serviceId]) => resourceIdSet.has(serviceId)),
      ),
    );
  }, [resources]);

  const dismissedServiceIdSet = useMemo(() => new Set(dismissedServiceIds), [dismissedServiceIds]);
  const visibleResources = useMemo(
    () => resources.filter((resource) => !dismissedServiceIdSet.has(resource.serviceId)),
    [dismissedServiceIdSet, resources],
  );
  const filteredResources = useMemo(
    () => visibleResources.filter((resource) => matchesKeyword(resource, keyword)),
    [keyword, visibleResources],
  );
  const selectedServiceIdSet = useMemo(() => new Set(selectedServiceIds), [selectedServiceIds]);
  const selectedResources = useMemo(
    () => visibleResources.filter((resource) => selectedServiceIdSet.has(resource.serviceId)),
    [selectedServiceIdSet, visibleResources],
  );

  const handleToggleSelection = (resource: DatabaseResourceSummary) => {
    if (!canBind || isSubmitting) {
      return;
    }

    setFailureMessagesByServiceId((current) => {
      if (!current[resource.serviceId]) {
        return current;
      }
      const next = { ...current };
      delete next[resource.serviceId];
      return next;
    });
    setSubmissionMessage(null);
    setSubmissionStateByServiceId((current) => {
      if (!current[resource.serviceId]) {
        return current;
      }
      const next = { ...current };
      delete next[resource.serviceId];
      return next;
    });
    setSelectedServiceIds((current) =>
      current.includes(resource.serviceId)
        ? current.filter((serviceId) => serviceId !== resource.serviceId)
        : [...current, resource.serviceId],
    );
  };

  const handleSubmit = async () => {
    if (!canBind || isSubmitting || selectedResources.length === 0) {
      return;
    }

    setIsSubmitting(true);
    setSubmissionMessage(null);
    setSubmissionStateByServiceId({});
    setFailureMessagesByServiceId({});

    try {
      const result = await onBind(selectedResources, {
        onProgress: ({ resource, status, message }) => {
          setSubmissionStateByServiceId((current) => ({
            ...current,
            [resource.serviceId]: status,
          }));

          if (status === 'failure' && message) {
            setFailureMessagesByServiceId((current) => ({
              ...current,
              [resource.serviceId]: message,
            }));
            return;
          }

          setFailureMessagesByServiceId((current) => {
            if (!current[resource.serviceId]) {
              return current;
            }
            const next = { ...current };
            delete next[resource.serviceId];
            return next;
          });
        },
      });
      if (result.failures.length === 0) {
        onCancel();
        return;
      }

      const successServiceIds = result.successes.map((resource) => resource.serviceId);
      const nextFailureMessages = Object.fromEntries(
        result.failures.map((failure) => [failure.resource.serviceId, failure.message]),
      );
      if (successServiceIds.length > 0) {
        setDismissedServiceIds((current) => [
          ...current,
          ...successServiceIds.filter((serviceId) => !current.includes(serviceId)),
        ]);
      }
      setSubmissionStateByServiceId(
        Object.fromEntries(
          result.failures.map((failure) => [failure.resource.serviceId, 'failure']),
        ) as Record<string, DatabaseResourceReferenceBatchProgress['status']>,
      );
      setFailureMessagesByServiceId(nextFailureMessages);
      setSelectedServiceIds(result.failures.map((failure) => failure.resource.serviceId));
      setSubmissionMessage({
        type: result.successes.length > 0 ? 'warning' : 'error',
        message:
          result.successes.length > 0
            ? `已引用 ${result.successes.length} 个资源，${result.failures.length} 个失败，请修正后重试。`
            : '所选数据库资源引用失败，请检查错误后重试。',
      });
    } catch (error) {
      const message = error instanceof Error && error.message ? error.message : '数据库资源引用失败。';
      setSubmissionStateByServiceId(
        Object.fromEntries(
          selectedResources.map((resource) => [resource.serviceId, 'failure']),
        ) as Record<string, DatabaseResourceReferenceBatchProgress['status']>,
      );
      setFailureMessagesByServiceId(
        Object.fromEntries(
          selectedResources.map((resource) => [resource.serviceId, message]),
        ),
      );
      setSubmissionMessage({
        type: 'error',
        message,
      });
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <antd.Modal
      open={open}
      title="引用数据库资源"
      width={860}
      destroyOnHidden
      maskClosable={!isSubmitting}
      keyboard={!isSubmitting}
      onCancel={() => {
        if (isSubmitting) {
          return;
        }
        onCancel();
      }}
      footer={[
        <antd.Button key="cancel" onClick={onCancel} disabled={isSubmitting}>
          关闭
        </antd.Button>,
        <antd.Button
          key="submit"
          type="primary"
          loading={isSubmitting}
          disabled={!canBind || selectedResources.length === 0}
          onClick={() => {
            void handleSubmit();
          }}
        >
          {selectedResources.length > 0
            ? `引用所选 ${selectedResources.length} 个`
            : '引用所选资源'}
        </antd.Button>,
      ]}
    >
      <div className="database-resource-reference-modal">
        <div className="database-resource-reference-modal__hint">
          选择一个或多个数据库资源后统一引用。批量成功时只自动打开第一个资源，避免一次性打开过多标签页。
        </div>

        <div className="database-resource-reference-modal__toolbar">
          <antd.Input
            allowClear
            disabled={isSubmitting}
            value={keyword}
            placeholder="搜索连接名称、资源编码或 JDBC 地址"
            onChange={(event) => {
              setKeyword(event.target.value);
            }}
          />
          <span className="database-resource-reference-modal__count">
            已选 {selectedResources.length} 项
          </span>
        </div>

        {disabledReason ? (
          <antd.Alert showIcon type="warning" message={disabledReason} />
        ) : null}
        {submissionMessage ? (
          <antd.Alert
            showIcon
            type={submissionMessage.type}
            message={submissionMessage.message}
          />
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
                description={
                  keyword ? '没有匹配的数据库资源' : '当前没有可引用的数据库资源'
                }
              />
            </div>
          ) : (
            filteredResources.map((resource) => {
              const displayFields = deriveDatabaseResourceReferenceDisplayFields(resource);
              const isSelected = selectedServiceIdSet.has(resource.serviceId);
              const submissionState = submissionStateByServiceId[resource.serviceId];
              const failureMessage = failureMessagesByServiceId[resource.serviceId];
              const isBinding = submissionState === 'binding';
              const isSuccess = submissionState === 'success';
              return (
                <div
                  key={resource.serviceId}
                  role="button"
                  tabIndex={canBind && !isSubmitting ? 0 : -1}
                  aria-pressed={isSelected}
                  aria-label={`${resource.serviceName} 数据库资源`}
                  className={[
                    'database-resource-reference-modal__item',
                    isSelected ? 'database-resource-reference-modal__item--selected' : '',
                    failureMessage ? 'database-resource-reference-modal__item--failure' : '',
                    isBinding ? 'database-resource-reference-modal__item--binding' : '',
                  ]
                    .filter(Boolean)
                    .join(' ')}
                  onClick={() => {
                    handleToggleSelection(resource);
                  }}
                  onKeyDown={(event) => {
                    if (event.key === 'Enter' || event.key === ' ') {
                      event.preventDefault();
                      handleToggleSelection(resource);
                    }
                  }}
                >
                  <div className="database-resource-reference-modal__item-main">
                    <div className="database-resource-reference-modal__item-header">
                      <div className="database-resource-reference-modal__item-title-block">
                        <div className="database-resource-reference-modal__item-title-row">
                          <span className="database-resource-reference-modal__item-title">
                            {resource.serviceName}
                          </span>
                          <antd.Tag className="database-resource-reference-modal__item-tag">
                            {displayFields.databaseTypeLabel}
                          </antd.Tag>
                        </div>
                      </div>

                      <div className="database-resource-reference-modal__item-badges">
                        <span className="database-resource-reference-modal__item-select-indicator">
                          {isBinding ? (
                            <Loader2
                              size={14}
                              className="database-resource-reference-modal__item-select-spinner"
                            />
                          ) : failureMessage ? (
                            <AlertCircle size={14} />
                          ) : isSuccess || isSelected ? (
                            <Check size={14} />
                          ) : null}
                        </span>
                      </div>
                    </div>

                    <div className="database-resource-reference-modal__item-fields">
                      <div className="database-resource-reference-modal__item-field">
                        <span className="database-resource-reference-modal__item-field-label">
                          数据库地址
                        </span>
                        <antd.Tooltip title={displayFields.fullJdbc}>
                          <span className="database-resource-reference-modal__item-field-value">
                            {displayFields.host}
                          </span>
                        </antd.Tooltip>
                      </div>
                      <div className="database-resource-reference-modal__item-field">
                        <span className="database-resource-reference-modal__item-field-label">
                          端口
                        </span>
                        <span className="database-resource-reference-modal__item-field-value">
                          {displayFields.port}
                        </span>
                      </div>
                      <div className="database-resource-reference-modal__item-field">
                        <span className="database-resource-reference-modal__item-field-label">
                          实例名
                        </span>
                        <span className="database-resource-reference-modal__item-field-value">
                          {displayFields.instanceName}
                        </span>
                      </div>
                    </div>

                    <div className="database-resource-reference-modal__item-meta">
                      <span className="database-resource-reference-modal__item-subtitle">
                        资源编码: {resource.serviceId}
                      </span>
                      {resource.serviceDesc ? (
                        <span className="database-resource-reference-modal__item-desc">
                          {resource.serviceDesc}
                        </span>
                      ) : null}
                      {displayFields.fullJdbc ? (
                        <antd.Tooltip title={displayFields.fullJdbc}>
                          <span className="database-resource-reference-modal__item-jdbc-link">
                            查看完整 JDBC
                          </span>
                        </antd.Tooltip>
                      ) : null}
                    </div>

                    {failureMessage ? (
                      <div className="database-resource-reference-modal__item-error">
                        {failureMessage}
                      </div>
                    ) : isBinding ? (
                      <div className="database-resource-reference-modal__item-status">
                        正在顺序引用所选资源...
                      </div>
                    ) : isSuccess ? (
                      <div className="database-resource-reference-modal__item-status">
                        已引用成功，正在处理剩余资源...
                      </div>
                    ) : null}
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
