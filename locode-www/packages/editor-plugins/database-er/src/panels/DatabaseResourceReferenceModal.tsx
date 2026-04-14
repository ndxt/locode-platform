import React, { useEffect, useMemo, useState } from 'react';
import * as antd from 'antd';
import { AlertCircle, Check, ChevronLeft, ChevronRight, Copy, Loader2, Plus } from 'lucide-react';
import type {
  BackendDatabaseType,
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
  onRequestCreate?: () => void;
}

/* ── helpers ── */

function matchesKeyword(resource: DatabaseResourceSummary, keyword: string): boolean {
  if (!keyword) return true;
  const k = keyword.trim().toLowerCase();
  if (!k) return true;
  return [resource.serviceName, resource.serviceUrl, resource.serviceDesc, resource.dbtype]
    .filter((v): v is string => Boolean(v))
    .some((v) => v.toLowerCase().includes(k));
}

function formatCompactAddress(host: string, port: string, instance: string): string {
  const parts: string[] = [];
  if (host && host !== '--') parts.push(host);
  if (port && port !== '--') parts.push(`:${port}`);
  if (instance && instance !== '--') parts.push(`/${instance}`);
  return parts.join('') || '--';
}

/* ── DB brand badges ── */

const DB_BRAND: Record<string, { bg: string; fg: string; abbr: string; label: string }> = {
  mysql:      { bg: '#e8f0fe', fg: '#1a73e8', abbr: 'My', label: 'MySQL' },
  postgresql: { bg: '#e6f4f1', fg: '#0d7e6d', abbr: 'Pg', label: 'PostgreSQL' },
  oracle:     { bg: '#fde8e8', fg: '#c5221f', abbr: 'Or', label: 'Oracle' },
  sqlserver:  { bg: '#f3e8fd', fg: '#7c3aed', abbr: 'Ms', label: 'SQL Server' },
  clickhouse: { bg: '#fef3c7', fg: '#b45309', abbr: 'Ch', label: 'ClickHouse' },
  dm:         { bg: '#fce7f3', fg: '#be185d', abbr: 'Dm', label: '达梦 DM' },
  kingbase:   { bg: '#dbeafe', fg: '#2563eb', abbr: 'Kb', label: 'Kingbase' },
  sqlite:     { bg: '#e0f2fe', fg: '#0284c7', abbr: 'Li', label: 'SQLite' },
  h2:         { bg: '#ecfdf5', fg: '#059669', abbr: 'H2', label: 'H2' },
};
const DB_BRAND_DEFAULT = { bg: '#f1f5f9', fg: '#475569', abbr: 'DB', label: '数据库' };
function getDbBrand(dbtype: BackendDatabaseType | string | undefined) {
  return dbtype ? (DB_BRAND[dbtype] ?? DB_BRAND_DEFAULT) : DB_BRAND_DEFAULT;
}

function DbTypeIcon({ dbtype, size = 28 }: { dbtype?: BackendDatabaseType | string; size?: number }) {
  const brand = getDbBrand(dbtype);
  return (
    <span
      className="db-ref-modal__db-icon"
      style={{
        width: size,
        height: size,
        borderRadius: size <= 24 ? 5 : 7,
        background: brand.bg,
        color: brand.fg,
        fontSize: size <= 24 ? 9 : 11,
      }}
      title={brand.label}
    >
      {brand.abbr}
    </span>
  );
}

/* ── Resource row used in both panels ── */

interface ResourceRowProps {
  resource: DatabaseResourceSummary;
  isFocused: boolean;
  status?: 'binding' | 'success' | 'failure';
  failureMessage?: string;
  onFocus: () => void;
  onAction: () => void;
  actionSide: 'source' | 'target';
  disabled?: boolean;
}

function ResourceRow({
  resource,
  isFocused,
  status,
  failureMessage,
  onFocus,
  onAction,
  actionSide,
  disabled,
}: ResourceRowProps) {
  const displayFields = deriveDatabaseResourceReferenceDisplayFields(resource);
  const compactAddr = formatCompactAddress(
    displayFields.host,
    displayFields.port,
    displayFields.instanceName,
  );

  return (
    <div
      className={[
        'db-ref-modal__row',
        isFocused ? 'db-ref-modal__row--focused' : '',
        failureMessage ? 'db-ref-modal__row--failure' : '',
        status === 'binding' ? 'db-ref-modal__row--binding' : '',
      ]
        .filter(Boolean)
        .join(' ')}
      onClick={onFocus}
    >
      <DbTypeIcon dbtype={resource.dbtype} size={28} />
      <div className="db-ref-modal__row-main">
        <span className="db-ref-modal__row-name">{resource.serviceName}</span>
        <span className="db-ref-modal__row-address">{compactAddr}</span>
      </div>

      {/* Inline status icons */}
      {status === 'binding' ? (
        <Loader2 size={14} className="db-ref-modal__spinner" style={{ color: 'var(--color-primary)' }} />
      ) : status === 'failure' ? (
        <AlertCircle size={14} style={{ color: '#dc2626', flexShrink: 0 }} />
      ) : status === 'success' ? (
        <Check size={14} style={{ color: '#16a34a', flexShrink: 0 }} />
      ) : null}

      {/* Transfer button per row */}
      <button
        type="button"
        className={`db-ref-modal__row-transfer-btn ${actionSide === 'source' ? 'db-ref-modal__row-transfer-btn--add' : 'db-ref-modal__row-transfer-btn--remove'}`}
        disabled={disabled}
        title={actionSide === 'source' ? '添加到已选' : '移出已选'}
        onClick={(e) => {
          e.stopPropagation();
          onAction();
        }}
      >
        {actionSide === 'source' ? <ChevronRight size={14} /> : <ChevronLeft size={14} />}
      </button>
    </div>
  );
}

/* ── Main modal ── */

export function DatabaseResourceReferenceModal({
  open,
  loading = false,
  canBind = true,
  disabledReason,
  resources,
  onCancel,
  onBind,
  onRequestCreate,
}: DatabaseResourceReferenceModalProps) {
  const [keyword, setKeyword] = useState('');
  const [selectedServiceIds, setSelectedServiceIds] = useState<string[]>([]);
  const [focusedServiceId, setFocusedServiceId] = useState<string | null>(null);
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
  const [copiedJdbc, setCopiedJdbc] = useState(false);

  useEffect(() => {
    if (!open) {
      setKeyword('');
      setSelectedServiceIds([]);
      setFocusedServiceId(null);
      setIsSubmitting(false);
      setSubmissionStateByServiceId({});
      setFailureMessagesByServiceId({});
      setSubmissionMessage(null);
      setCopiedJdbc(false);
    }
  }, [open]);

  // Sync state when resources list changes
  useEffect(() => {
    const ids = new Set(resources.map((r) => r.serviceId));
    setSelectedServiceIds((c) => c.filter((id) => ids.has(id)));
    setSubmissionStateByServiceId((c) =>
      Object.fromEntries(Object.entries(c).filter(([id]) => ids.has(id))) as Record<
        string,
        DatabaseResourceReferenceBatchProgress['status']
      >,
    );
    setFailureMessagesByServiceId((c) =>
      Object.fromEntries(Object.entries(c).filter(([id]) => ids.has(id))),
    );
  }, [resources]);

  const selectedIdSet = useMemo(() => new Set(selectedServiceIds), [selectedServiceIds]);

  // Source = available (not yet selected), Target = selected
  const sourceResources = useMemo(
    () => resources.filter((r) => !selectedIdSet.has(r.serviceId)),
    [resources, selectedIdSet],
  );
  const targetResources = useMemo(
    () => resources.filter((r) => selectedIdSet.has(r.serviceId)),
    [resources, selectedIdSet],
  );
  const filteredSourceResources = useMemo(
    () => sourceResources.filter((r) => matchesKeyword(r, keyword)),
    [sourceResources, keyword],
  );

  // Focused resource for detail strip
  const focusedResource = useMemo(
    () => resources.find((r) => r.serviceId === focusedServiceId) ?? null,
    [focusedServiceId, resources],
  );
  const focusedDisplayFields = focusedResource
    ? deriveDatabaseResourceReferenceDisplayFields(focusedResource)
    : null;

  const addToSelected = (resource: DatabaseResourceSummary) => {
    if (isSubmitting) return;
    clearSubmissionState(resource.serviceId);
    setSelectedServiceIds((c) =>
      c.includes(resource.serviceId) ? c : [...c, resource.serviceId],
    );
    setFocusedServiceId(resource.serviceId);
  };

  const removeFromSelected = (resource: DatabaseResourceSummary) => {
    if (isSubmitting) return;
    clearSubmissionState(resource.serviceId);
    setSelectedServiceIds((c) => c.filter((id) => id !== resource.serviceId));
  };

  const clearSubmissionState = (serviceId: string) => {
    setSubmissionMessage(null);
    setSubmissionStateByServiceId((c) => {
      if (!c[serviceId]) return c;
      const n = { ...c };
      delete n[serviceId];
      return n;
    });
    setFailureMessagesByServiceId((c) => {
      if (!c[serviceId]) return c;
      const n = { ...c };
      delete n[serviceId];
      return n;
    });
  };

  const handleCopyJdbc = () => {
    if (!focusedDisplayFields?.fullJdbc) return;
    void navigator.clipboard.writeText(focusedDisplayFields.fullJdbc);
    setCopiedJdbc(true);
    setTimeout(() => setCopiedJdbc(false), 1500);
  };

  const handleSubmit = async () => {
    if (!canBind || isSubmitting || targetResources.length === 0) return;

    setIsSubmitting(true);
    setSubmissionMessage(null);
    setSubmissionStateByServiceId({});
    setFailureMessagesByServiceId({});

    try {
      const result = await onBind(targetResources, {
        onProgress: ({ resource, status, message }) => {
          setSubmissionStateByServiceId((c) => ({ ...c, [resource.serviceId]: status }));
          if (status === 'failure' && message) {
            setFailureMessagesByServiceId((c) => ({ ...c, [resource.serviceId]: message }));
          } else {
            setFailureMessagesByServiceId((c) => {
              if (!c[resource.serviceId]) return c;
              const n = { ...c };
              delete n[resource.serviceId];
              return n;
            });
          }
        },
      });

      if (result.failures.length === 0) {
        onCancel();
        return;
      }

      // Keep only failures in target
      const failedIds = result.failures.map((f) => f.resource.serviceId);
      setSelectedServiceIds(failedIds);
      setSubmissionStateByServiceId(
        Object.fromEntries(result.failures.map((f) => [f.resource.serviceId, 'failure'])) as Record<
          string,
          DatabaseResourceReferenceBatchProgress['status']
        >,
      );
      setFailureMessagesByServiceId(
        Object.fromEntries(result.failures.map((f) => [f.resource.serviceId, f.message])),
      );
      setSubmissionMessage({
        type: result.successes.length > 0 ? 'warning' : 'error',
        message:
          result.successes.length > 0
            ? `已引用 ${result.successes.length} 个资源，${result.failures.length} 个失败。`
            : '所选数据库资源引用失败，请检查后重试。',
      });
    } catch (error) {
      const message =
        error instanceof Error && error.message ? error.message : '数据库资源引用失败。';
      setSubmissionStateByServiceId(
        Object.fromEntries(targetResources.map((r) => [r.serviceId, 'failure'])) as Record<
          string,
          DatabaseResourceReferenceBatchProgress['status']
        >,
      );
      setFailureMessagesByServiceId(
        Object.fromEntries(targetResources.map((r) => [r.serviceId, message])),
      );
      setSubmissionMessage({ type: 'error', message });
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
      className="db-ref-modal-root"
      onCancel={() => {
        if (isSubmitting) return;
        onCancel();
      }}
      footer={
        <div className="db-ref-modal__footer">
          <div className="db-ref-modal__footer-left">
            {onRequestCreate ? (
              <antd.Button
                type="primary"
                ghost
                icon={<Plus size={14} />}
                onClick={() => onRequestCreate()}
                disabled={isSubmitting}
              >
                新建连接
              </antd.Button>
            ) : null}
          </div>
          <div className="db-ref-modal__footer-actions">
            <antd.Button onClick={onCancel} disabled={isSubmitting}>
              关闭
            </antd.Button>
            <antd.Button
              type="primary"
              loading={isSubmitting}
              disabled={!canBind || targetResources.length === 0}
              onClick={() => void handleSubmit()}
            >
              {targetResources.length > 0
                ? `引用 ${targetResources.length} 个资源`
                : '引用所选资源'}
            </antd.Button>
          </div>
        </div>
      }
    >
      <div className="db-ref-modal">
        {disabledReason ? <antd.Alert showIcon type="warning" message={disabledReason} /> : null}
        {submissionMessage ? (
          <antd.Alert showIcon type={submissionMessage.type} message={submissionMessage.message} />
        ) : null}

        {/* Transfer panels */}
        <div className="db-ref-modal__transfer">
          {/* ── Source panel ── */}
          <div className="db-ref-modal__panel db-ref-modal__panel--source">
            <div className="db-ref-modal__panel-header">
              <span className="db-ref-modal__panel-title">可引用资源</span>
              <span className="db-ref-modal__panel-count">{sourceResources.length}</span>
            </div>
            <div className="db-ref-modal__panel-search">
              <antd.Input
                allowClear
                size="small"
                disabled={isSubmitting}
                value={keyword}
                placeholder="搜索名称或地址"
                onChange={(e) => setKeyword(e.target.value)}
              />
            </div>
            <div className="db-ref-modal__panel-list">
              {loading ? (
                <div className="db-ref-modal__panel-empty">
                  <antd.Spin size="small" />
                  <span>加载中...</span>
                </div>
              ) : filteredSourceResources.length === 0 ? (
                <div className="db-ref-modal__panel-empty">
                  <span>{keyword ? '无匹配结果' : '没有可引用资源'}</span>
                </div>
              ) : (
                filteredSourceResources.map((resource) => (
                  <ResourceRow
                    key={resource.serviceId}
                    resource={resource}
                    isFocused={focusedServiceId === resource.serviceId}
                    onFocus={() => setFocusedServiceId(resource.serviceId)}
                    onAction={() => addToSelected(resource)}
                    actionSide="source"
                    disabled={isSubmitting}
                  />
                ))
              )}
            </div>
          </div>

          {/* ── Target panel ── */}
          <div className="db-ref-modal__panel db-ref-modal__panel--target">
            <div className="db-ref-modal__panel-header">
              <span className="db-ref-modal__panel-title">已选择</span>
              <span className="db-ref-modal__panel-count">{targetResources.length}</span>
            </div>
            <div className="db-ref-modal__panel-list db-ref-modal__panel-list--target">
              {targetResources.length === 0 ? (
                <div className="db-ref-modal__panel-empty">
                  <span>点击左侧 <ChevronRight size={12} style={{ verticalAlign: -2 }} /> 添加资源</span>
                </div>
              ) : (
                targetResources.map((resource) => (
                  <ResourceRow
                    key={resource.serviceId}
                    resource={resource}
                    isFocused={focusedServiceId === resource.serviceId}
                    status={submissionStateByServiceId[resource.serviceId]}
                    failureMessage={failureMessagesByServiceId[resource.serviceId]}
                    onFocus={() => setFocusedServiceId(resource.serviceId)}
                    onAction={() => removeFromSelected(resource)}
                    actionSide="target"
                    disabled={isSubmitting}
                  />
                ))
              )}
            </div>
          </div>
        </div>

        {/* ── Detail strip ── */}
        {focusedResource && focusedDisplayFields ? (
          <div className="db-ref-modal__detail-strip">
            <DbTypeIcon dbtype={focusedResource.dbtype} size={22} />
            <span className="db-ref-modal__detail-strip-name">
              {focusedResource.serviceName}
            </span>
            <span className="db-ref-modal__detail-strip-type">
              {focusedDisplayFields.databaseTypeLabel}
            </span>
            <span className="db-ref-modal__detail-strip-sep">·</span>
            <span className="db-ref-modal__detail-strip-addr">
              {focusedDisplayFields.host}:{focusedDisplayFields.port}
              {focusedDisplayFields.instanceName !== '--'
                ? `/${focusedDisplayFields.instanceName}`
                : ''}
            </span>
            {focusedDisplayFields.fullJdbc ? (
              <button
                type="button"
                className="db-ref-modal__detail-strip-copy"
                title="复制 JDBC 地址"
                onClick={handleCopyJdbc}
              >
                <Copy size={11} />
                {copiedJdbc ? '已复制' : '复制 JDBC'}
              </button>
            ) : null}

            {failureMessagesByServiceId[focusedResource.serviceId] ? (
              <span className="db-ref-modal__detail-strip-error">
                <AlertCircle size={12} />
                {failureMessagesByServiceId[focusedResource.serviceId]}
              </span>
            ) : null}
          </div>
        ) : null}
      </div>
    </antd.Modal>
  );
}
