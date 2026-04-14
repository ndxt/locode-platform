import React, { useEffect, useMemo, useState } from 'react';
import {
  DndContext,
  KeyboardSensor,
  PointerSensor,
  closestCenter,
  useSensor,
  useSensors,
  type DragEndEvent,
} from '@dnd-kit/core';
import {
  SortableContext,
  sortableKeyboardCoordinates,
  useSortable,
  verticalListSortingStrategy,
} from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import * as antd from 'antd';
import {
  AlertCircle,
  Check,
  ChevronLeft,
  ChevronRight,
  Copy,
  GripVertical,
  Loader2,
  Plus,
} from 'lucide-react';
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
import {
  appendUniqueServiceIds,
  removeServiceIds,
  reorderServiceIds,
} from './database-resource-reference-transfer';

type SubmissionStatus = DatabaseResourceReferenceBatchProgress['status'];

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

interface DatabaseBrandMeta {
  bg: string;
  fg: string;
  abbr: string;
  label: string;
}

interface DbTypeIconProps {
  dbtype: BackendDatabaseType | string | undefined;
  size?: number;
}

interface ResourceListRowProps {
  resource: DatabaseResourceSummary;
  checked: boolean;
  isFocused: boolean;
  disabled: boolean;
  status: SubmissionStatus | undefined;
  failureMessage: string | undefined;
  checkboxLabel: string;
  dragHandle?: React.ReactNode;
  onToggleChecked: () => void;
  onFocus: () => void;
}

interface SortableTargetResourceRowProps {
  resource: DatabaseResourceSummary;
  checked: boolean;
  isFocused: boolean;
  disabled: boolean;
  status: SubmissionStatus | undefined;
  failureMessage: string | undefined;
  onToggleChecked: () => void;
  onFocus: () => void;
}

const DB_BRAND: Record<string, DatabaseBrandMeta> = {
  mysql: { bg: '#e8f0fe', fg: '#1a73e8', abbr: 'My', label: 'MySQL' },
  postgresql: { bg: '#e6f4f1', fg: '#0d7e6d', abbr: 'Pg', label: 'PostgreSQL' },
  oracle: { bg: '#fde8e8', fg: '#c5221f', abbr: 'Or', label: 'Oracle' },
  sqlserver: { bg: '#f3e8fd', fg: '#7c3aed', abbr: 'Ms', label: 'SQL Server' },
  clickhouse: { bg: '#fef3c7', fg: '#b45309', abbr: 'Ch', label: 'ClickHouse' },
  dm: { bg: '#fce7f3', fg: '#be185d', abbr: 'Dm', label: '达梦 DM' },
  kingbase: { bg: '#dbeafe', fg: '#2563eb', abbr: 'Kb', label: 'Kingbase' },
  sqlite: { bg: '#e0f2fe', fg: '#0284c7', abbr: 'Li', label: 'SQLite' },
  h2: { bg: '#ecfdf5', fg: '#059669', abbr: 'H2', label: 'H2' },
};

const DB_BRAND_DEFAULT: DatabaseBrandMeta = {
  bg: '#f1f5f9',
  fg: '#475569',
  abbr: 'DB',
  label: '数据库',
};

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

function getDbBrand(dbtype: BackendDatabaseType | string | undefined): DatabaseBrandMeta {
  return dbtype ? (DB_BRAND[dbtype] ?? DB_BRAND_DEFAULT) : DB_BRAND_DEFAULT;
}

function formatCompactAddress(host: string, port: string, instanceName: string): string {
  const authority = [host, port].filter((value) => value && value !== '--').join(':');
  if (authority && instanceName && instanceName !== '--') {
    return `${authority}/${instanceName}`;
  }
  return authority || instanceName || '--';
}

function pickFallbackFocusedServiceId(
  sourceResources: DatabaseResourceSummary[],
  chosenResources: DatabaseResourceSummary[],
): string | null {
  return sourceResources[0]?.serviceId ?? chosenResources[0]?.serviceId ?? null;
}

function DbTypeIcon({ dbtype, size = 28 }: DbTypeIconProps) {
  const brand = getDbBrand(dbtype);

  return (
    <span
      className="db-ref-modal__db-icon"
      style={{
        width: size,
        height: size,
        borderRadius: size <= 24 ? 6 : 8,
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

function ResourceListRow({
  resource,
  checked,
  isFocused,
  disabled,
  status,
  failureMessage,
  checkboxLabel,
  dragHandle,
  onToggleChecked,
  onFocus,
}: ResourceListRowProps) {
  const displayFields = deriveDatabaseResourceReferenceDisplayFields(resource);
  const compactAddress = formatCompactAddress(
    displayFields.host,
    displayFields.port,
    displayFields.instanceName,
  );

  const handleToggle = () => {
    onFocus();
    if (disabled) {
      return;
    }
    onToggleChecked();
  };

  return (
    <div
      className={[
        'db-ref-modal__row',
        checked ? 'db-ref-modal__row--checked' : '',
        isFocused ? 'db-ref-modal__row--focused' : '',
        failureMessage ? 'db-ref-modal__row--failure' : '',
        status === 'binding' ? 'db-ref-modal__row--binding' : '',
      ]
        .filter(Boolean)
        .join(' ')}
      onClick={handleToggle}
      onKeyDown={(event) => {
        if (event.key === 'Enter' || event.key === ' ') {
          event.preventDefault();
          handleToggle();
        }
      }}
      tabIndex={disabled ? -1 : 0}
    >
      <span
        className="db-ref-modal__row-checkbox"
        onClick={(event) => {
          event.stopPropagation();
        }}
      >
        <antd.Checkbox
          checked={checked}
          disabled={disabled}
          aria-label={checkboxLabel}
          onChange={() => {
            handleToggle();
          }}
        />
      </span>

      <DbTypeIcon dbtype={resource.dbtype} />

      <div className="db-ref-modal__row-main">
        <span className="db-ref-modal__row-name">{resource.serviceName}</span>
        <span className="db-ref-modal__row-address">{compactAddress}</span>
        {failureMessage ? (
          <span className="db-ref-modal__row-error" title={failureMessage}>
            {failureMessage}
          </span>
        ) : null}
      </div>

      <div className="db-ref-modal__row-tail">
        {status === 'binding' ? (
          <Loader2 size={14} className="db-ref-modal__spinner" />
        ) : status === 'failure' ? (
          <AlertCircle size={14} className="db-ref-modal__row-status-icon db-ref-modal__row-status-icon--failure" />
        ) : status === 'success' ? (
          <Check size={14} className="db-ref-modal__row-status-icon db-ref-modal__row-status-icon--success" />
        ) : null}
        {dragHandle}
      </div>
    </div>
  );
}

function SortableTargetResourceRow({
  resource,
  checked,
  isFocused,
  disabled,
  status,
  failureMessage,
  onToggleChecked,
  onFocus,
}: SortableTargetResourceRowProps) {
  const {
    attributes,
    listeners,
    setActivatorNodeRef,
    setNodeRef,
    transform,
    transition,
    isDragging,
  } = useSortable({
    id: resource.serviceId,
    disabled,
  });

  const style = {
    transform: CSS.Transform.toString(transform),
    transition,
  };

  return (
    <div
      ref={setNodeRef}
      style={style}
      className={isDragging ? 'db-ref-modal__sortable-item db-ref-modal__sortable-item--dragging' : 'db-ref-modal__sortable-item'}
    >
      <ResourceListRow
        resource={resource}
        checked={checked}
        isFocused={isFocused}
        disabled={disabled}
        status={status}
        failureMessage={failureMessage}
        checkboxLabel={`选择已选资源 ${resource.serviceName}`}
        dragHandle={
          <button
            ref={setActivatorNodeRef}
            type="button"
            className="db-ref-modal__drag-handle"
            aria-label={`拖动排序 ${resource.serviceName}`}
            disabled={disabled}
            onClick={(event) => {
              event.stopPropagation();
            }}
            {...attributes}
            {...listeners}
          >
            <GripVertical size={14} />
          </button>
        }
        onToggleChecked={onToggleChecked}
        onFocus={onFocus}
      />
    </div>
  );
}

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
  const [chosenServiceIds, setChosenServiceIds] = useState<string[]>([]);
  const [checkedSourceIds, setCheckedSourceIds] = useState<string[]>([]);
  const [checkedTargetIds, setCheckedTargetIds] = useState<string[]>([]);
  const [dismissedServiceIds, setDismissedServiceIds] = useState<string[]>([]);
  const [focusedServiceId, setFocusedServiceId] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [submissionStateByServiceId, setSubmissionStateByServiceId] = useState<
    Record<string, SubmissionStatus>
  >({});
  const [failureMessagesByServiceId, setFailureMessagesByServiceId] = useState<
    Record<string, string>
  >({});
  const [submissionMessage, setSubmissionMessage] = useState<{
    type: 'warning' | 'error';
    message: string;
  } | null>(null);
  const [copiedJdbc, setCopiedJdbc] = useState(false);

  const sensors = useSensors(
    useSensor(PointerSensor, {
      activationConstraint: {
        distance: 6,
      },
    }),
    useSensor(KeyboardSensor, {
      coordinateGetter: sortableKeyboardCoordinates,
    }),
  );

  useEffect(() => {
    if (!open) {
      setKeyword('');
      setChosenServiceIds([]);
      setCheckedSourceIds([]);
      setCheckedTargetIds([]);
      setDismissedServiceIds([]);
      setFocusedServiceId(null);
      setIsSubmitting(false);
      setSubmissionStateByServiceId({});
      setFailureMessagesByServiceId({});
      setSubmissionMessage(null);
      setCopiedJdbc(false);
    }
  }, [open]);

  useEffect(() => {
    const resourceIdSet = new Set(resources.map((resource) => resource.serviceId));
    setChosenServiceIds((current) => current.filter((serviceId) => resourceIdSet.has(serviceId)));
    setCheckedSourceIds((current) => current.filter((serviceId) => resourceIdSet.has(serviceId)));
    setCheckedTargetIds((current) => current.filter((serviceId) => resourceIdSet.has(serviceId)));
    setDismissedServiceIds((current) =>
      current.filter((serviceId) => resourceIdSet.has(serviceId)),
    );
    setSubmissionStateByServiceId((current) =>
      Object.fromEntries(
        Object.entries(current).filter(([serviceId]) => resourceIdSet.has(serviceId)),
      ) as Record<string, SubmissionStatus>,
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
  const visibleResourceById = useMemo(
    () =>
      new Map(visibleResources.map((resource) => [resource.serviceId, resource] as const)),
    [visibleResources],
  );
  const chosenIdSet = useMemo(() => new Set(chosenServiceIds), [chosenServiceIds]);
  const sourceResources = useMemo(
    () => visibleResources.filter((resource) => !chosenIdSet.has(resource.serviceId)),
    [chosenIdSet, visibleResources],
  );
  const sourceIdSet = useMemo(
    () => new Set(sourceResources.map((resource) => resource.serviceId)),
    [sourceResources],
  );
  const chosenResources = useMemo(
    () =>
      chosenServiceIds
        .map((serviceId) => visibleResourceById.get(serviceId))
        .filter((resource): resource is DatabaseResourceSummary => Boolean(resource)),
    [chosenServiceIds, visibleResourceById],
  );
  const filteredSourceResources = useMemo(
    () => sourceResources.filter((resource) => matchesKeyword(resource, keyword)),
    [keyword, sourceResources],
  );
  const checkedSourceIdSet = useMemo(() => new Set(checkedSourceIds), [checkedSourceIds]);
  const checkedTargetIdSet = useMemo(() => new Set(checkedTargetIds), [checkedTargetIds]);
  const focusedResource = useMemo(
    () => visibleResourceById.get(focusedServiceId ?? '') ?? null,
    [focusedServiceId, visibleResourceById],
  );
  const focusedDisplayFields = focusedResource
    ? deriveDatabaseResourceReferenceDisplayFields(focusedResource)
    : null;

  useEffect(() => {
    setCheckedSourceIds((current) => current.filter((serviceId) => sourceIdSet.has(serviceId)));
    setCheckedTargetIds((current) => current.filter((serviceId) => chosenIdSet.has(serviceId)));
  }, [chosenIdSet, sourceIdSet]);

  useEffect(() => {
    if (!open) {
      return;
    }

    if (focusedServiceId && visibleResourceById.has(focusedServiceId)) {
      return;
    }

    setFocusedServiceId(pickFallbackFocusedServiceId(sourceResources, chosenResources));
  }, [chosenResources, focusedServiceId, open, sourceResources, visibleResourceById]);

  const isInteractionDisabled = isSubmitting || !canBind;

  const clearResourceFeedback = (serviceIds: readonly string[]) => {
    if (serviceIds.length === 0) {
      return;
    }

    const clearSet = new Set(serviceIds);
    setSubmissionMessage(null);
    setSubmissionStateByServiceId((current) =>
      Object.fromEntries(
        Object.entries(current).filter(([serviceId]) => !clearSet.has(serviceId)),
      ) as Record<string, SubmissionStatus>,
    );
    setFailureMessagesByServiceId((current) =>
      Object.fromEntries(
        Object.entries(current).filter(([serviceId]) => !clearSet.has(serviceId)),
      ),
    );
  };

  const toggleSourceChecked = (serviceId: string) => {
    setCheckedSourceIds((current) =>
      current.includes(serviceId)
        ? current.filter((currentServiceId) => currentServiceId !== serviceId)
        : [...current, serviceId],
    );
  };

  const toggleTargetChecked = (serviceId: string) => {
    setCheckedTargetIds((current) =>
      current.includes(serviceId)
        ? current.filter((currentServiceId) => currentServiceId !== serviceId)
        : [...current, serviceId],
    );
  };

  const moveCheckedSourceToChosen = () => {
    if (isInteractionDisabled || checkedSourceIds.length === 0) {
      return;
    }

    clearResourceFeedback(checkedSourceIds);
    setChosenServiceIds((current) => appendUniqueServiceIds(current, checkedSourceIds));
    setCheckedSourceIds([]);
    setCheckedTargetIds([]);
    setFocusedServiceId(checkedSourceIds[0] ?? null);
  };

  const moveCheckedTargetToSource = () => {
    if (isInteractionDisabled || checkedTargetIds.length === 0) {
      return;
    }

    clearResourceFeedback(checkedTargetIds);
    setChosenServiceIds((current) => removeServiceIds(current, checkedTargetIds));
    setCheckedTargetIds([]);
    setCheckedSourceIds([]);
    setFocusedServiceId(checkedTargetIds[0] ?? null);
  };

  const handleCopyJdbc = () => {
    if (!focusedDisplayFields?.fullJdbc) {
      return;
    }

    void navigator.clipboard.writeText(focusedDisplayFields.fullJdbc);
    setCopiedJdbc(true);
    setTimeout(() => {
      setCopiedJdbc(false);
    }, 1500);
  };

  const handleSubmit = async () => {
    if (isInteractionDisabled || chosenResources.length === 0) {
      return;
    }

    setIsSubmitting(true);
    setSubmissionMessage(null);
    setCheckedSourceIds([]);
    setCheckedTargetIds([]);
    setSubmissionStateByServiceId({});
    setFailureMessagesByServiceId({});

    try {
      const result = await onBind(chosenResources, {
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

      const failedIds = result.failures.map((failure) => failure.resource.serviceId);
      const successIds = result.successes.map((resource) => resource.serviceId);

      if (successIds.length > 0) {
        setDismissedServiceIds((current) => appendUniqueServiceIds(current, successIds));
      }

      setChosenServiceIds(failedIds);
      setSubmissionStateByServiceId(
        Object.fromEntries(
          result.failures.map((failure) => [failure.resource.serviceId, 'failure']),
        ) as Record<string, SubmissionStatus>,
      );
      setFailureMessagesByServiceId(
        Object.fromEntries(
          result.failures.map((failure) => [failure.resource.serviceId, failure.message]),
        ),
      );
      setFocusedServiceId(failedIds[0] ?? pickFallbackFocusedServiceId(sourceResources, chosenResources));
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
      const failedIds = chosenResources.map((resource) => resource.serviceId);

      setSubmissionStateByServiceId(
        Object.fromEntries(failedIds.map((serviceId) => [serviceId, 'failure'])) as Record<
          string,
          SubmissionStatus
        >,
      );
      setFailureMessagesByServiceId(
        Object.fromEntries(
          chosenResources.map((resource) => [resource.serviceId, message]),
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

  const handleTargetDragEnd = (event: DragEndEvent) => {
    if (isInteractionDisabled) {
      return;
    }

    const activeId = String(event.active.id);
    const overId = event.over ? String(event.over.id) : undefined;

    setChosenServiceIds((current) => reorderServiceIds(current, activeId, overId));
    setFocusedServiceId(activeId);
  };

  return (
    <antd.Modal
      open={open}
      title="引用数据库资源"
      width={960}
      destroyOnHidden
      maskClosable={!isSubmitting}
      keyboard={!isSubmitting}
      className="db-ref-modal-root"
      onCancel={() => {
        if (isSubmitting) {
          return;
        }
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
                disabled={isSubmitting}
                onClick={() => {
                  onRequestCreate();
                }}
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
              disabled={isInteractionDisabled || chosenResources.length === 0}
              onClick={() => {
                void handleSubmit();
              }}
            >
              {chosenResources.length > 0 ? `引用 ${chosenResources.length} 个资源` : '引用所选资源'}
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

        <div className="db-ref-modal__transfer">
          <div className="db-ref-modal__panel db-ref-modal__panel--source">
            <div className="db-ref-modal__panel-header">
              <div className="db-ref-modal__panel-title-group">
                <span className="db-ref-modal__panel-title">可引用资源</span>
                <span className="db-ref-modal__panel-subtitle">勾选后加入右侧待执行区</span>
              </div>
              <span className="db-ref-modal__panel-count">{sourceResources.length}</span>
            </div>

            <div className="db-ref-modal__panel-search">
              <antd.Input
                allowClear
                disabled={isSubmitting}
                value={keyword}
                placeholder="搜索名称或地址"
                onChange={(event) => {
                  setKeyword(event.target.value);
                }}
              />
            </div>

            <div className="db-ref-modal__panel-list">
              {loading ? (
                <div className="db-ref-modal__panel-empty">
                  <antd.Spin size="small" />
                  <span>正在加载可引用资源...</span>
                </div>
              ) : filteredSourceResources.length === 0 ? (
                <div className="db-ref-modal__panel-empty">
                  <span>{keyword ? '无匹配结果' : '当前没有可引用资源'}</span>
                </div>
              ) : (
                filteredSourceResources.map((resource) => (
                  <ResourceListRow
                    key={resource.serviceId}
                    resource={resource}
                    checked={checkedSourceIdSet.has(resource.serviceId)}
                    isFocused={focusedServiceId === resource.serviceId}
                    disabled={isSubmitting}
                    status={undefined}
                    failureMessage={undefined}
                    checkboxLabel={`选择资源 ${resource.serviceName}`}
                    onToggleChecked={() => {
                      toggleSourceChecked(resource.serviceId);
                    }}
                    onFocus={() => {
                      setFocusedServiceId(resource.serviceId);
                    }}
                  />
                ))
              )}
            </div>
          </div>

          <div className="db-ref-modal__controls">
            <antd.Button
              type="primary"
              icon={<ChevronRight size={16} />}
              disabled={isInteractionDisabled || checkedSourceIds.length === 0}
              onClick={moveCheckedSourceToChosen}
            >
              加入所选
            </antd.Button>
            <antd.Button
              icon={<ChevronLeft size={16} />}
              disabled={isInteractionDisabled || checkedTargetIds.length === 0}
              onClick={moveCheckedTargetToSource}
            >
              移出所选
            </antd.Button>
          </div>

          <div className="db-ref-modal__panel db-ref-modal__panel--target">
            <div className="db-ref-modal__panel-header">
              <div className="db-ref-modal__panel-title-group">
                <span className="db-ref-modal__panel-title">已选择</span>
                <span className="db-ref-modal__panel-subtitle">右侧顺序即批量引用执行顺序</span>
              </div>
              <span className="db-ref-modal__panel-count">{chosenResources.length}</span>
            </div>

            <div className="db-ref-modal__panel-list db-ref-modal__panel-list--target">
              {chosenResources.length === 0 ? (
                <div className="db-ref-modal__panel-empty">
                  <span>先在左侧勾选资源，再点击中间按钮加入</span>
                </div>
              ) : (
                <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={handleTargetDragEnd}>
                  <SortableContext
                    items={chosenServiceIds}
                    strategy={verticalListSortingStrategy}
                  >
                    {chosenResources.map((resource) => (
                      <SortableTargetResourceRow
                        key={resource.serviceId}
                        resource={resource}
                        checked={checkedTargetIdSet.has(resource.serviceId)}
                        isFocused={focusedServiceId === resource.serviceId}
                        disabled={isSubmitting}
                        status={submissionStateByServiceId[resource.serviceId]}
                        failureMessage={failureMessagesByServiceId[resource.serviceId]}
                        onToggleChecked={() => {
                          toggleTargetChecked(resource.serviceId);
                        }}
                        onFocus={() => {
                          setFocusedServiceId(resource.serviceId);
                        }}
                      />
                    ))}
                  </SortableContext>
                </DndContext>
              )}
            </div>
          </div>
        </div>

        {focusedResource && focusedDisplayFields ? (
          <div className="db-ref-modal__detail" role="group" aria-label="资源详情">
            <div className="db-ref-modal__detail-header">
              <div className="db-ref-modal__detail-title-wrap">
                <DbTypeIcon dbtype={focusedResource.dbtype} size={24} />
                <span className="db-ref-modal__detail-name">{focusedResource.serviceName}</span>
                <span className="db-ref-modal__detail-type">
                  {focusedDisplayFields.databaseTypeLabel}
                </span>
              </div>

              {focusedDisplayFields.fullJdbc ? (
                <button
                  type="button"
                  className="db-ref-modal__detail-copy"
                  onClick={handleCopyJdbc}
                >
                  <Copy size={12} />
                  {copiedJdbc ? '已复制 JDBC' : '复制 JDBC'}
                </button>
              ) : null}
            </div>

            <div className="db-ref-modal__detail-fields">
              <div className="db-ref-modal__detail-field">
                <span className="db-ref-modal__detail-field-label">数据库地址</span>
                <span className="db-ref-modal__detail-field-value">{focusedDisplayFields.host}</span>
              </div>
              <div className="db-ref-modal__detail-field">
                <span className="db-ref-modal__detail-field-label">端口</span>
                <span className="db-ref-modal__detail-field-value">{focusedDisplayFields.port}</span>
              </div>
              <div className="db-ref-modal__detail-field">
                <span className="db-ref-modal__detail-field-label">实例名</span>
                <span className="db-ref-modal__detail-field-value">
                  {focusedDisplayFields.instanceName}
                </span>
              </div>
            </div>

            {focusedDisplayFields.fullJdbc ? (
              <div className="db-ref-modal__detail-jdbc" title={focusedDisplayFields.fullJdbc}>
                <span className="db-ref-modal__detail-jdbc-label">JDBC</span>
                <span className="db-ref-modal__detail-jdbc-value">
                  {focusedDisplayFields.fullJdbc}
                </span>
              </div>
            ) : null}

            {failureMessagesByServiceId[focusedResource.serviceId] ? (
              <div className="db-ref-modal__detail-error">
                <AlertCircle size={14} />
                <span>{failureMessagesByServiceId[focusedResource.serviceId]}</span>
              </div>
            ) : null}
          </div>
        ) : null}
      </div>
    </antd.Modal>
  );
}
