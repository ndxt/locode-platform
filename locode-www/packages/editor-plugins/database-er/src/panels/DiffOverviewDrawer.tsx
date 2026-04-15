import React, { useMemo } from 'react';
import { Download, GitCompareArrows, Upload, X } from 'lucide-react';
import type {
  DatabaseCompareResult,
  DisplaySchemaStatus,
  PhysicalColumnDriftState,
  PhysicalDriftStatus,
  PhysicalTableDriftState,
  SchemaStatus,
  TableCompareState,
} from '../types';
import '../styles/er.css';

export interface DiffOverviewDrawerProps {
  compareResult: DatabaseCompareResult | undefined;
  open: boolean;
  focusedTableName: string | undefined;
  filters: SchemaStatus[];
  readOnly?: boolean;
  onClose: () => void;
  onFiltersChange: (filters: SchemaStatus[]) => void;
  onFocusTable: (tableName: string) => void;
  onDiffTable: (tableName: string) => void;
  onPullTable: (tableName: string) => void;
  onPushTable: (tableName: string) => void;
  onPullAll: () => void;
  onPushAll: () => void;
}

const FILTER_OPTIONS: Array<{ value: SchemaStatus; label: string }> = [
  { value: 'synced', label: '已同步' },
  { value: 'remote_only', label: '已发布仅有' },
  { value: 'local_only', label: '草稿仅有' },
  { value: 'different', label: '有差异' },
];

type DrawerTableAction = 'diff' | 'pull' | 'push';

function getTableActions(status: DisplaySchemaStatus | SchemaStatus, readOnly?: boolean) {
  switch (status) {
    case 'different':
      return readOnly ? (['diff'] as DrawerTableAction[]) : (['diff', 'pull', 'push'] as DrawerTableAction[]);
    case 'local_only':
    case 'deleted_intent':
      return readOnly ? (['diff'] as DrawerTableAction[]) : (['diff', 'push'] as DrawerTableAction[]);
    case 'remote_missing':
    case 'remote_only':
      return readOnly ? (['diff'] as DrawerTableAction[]) : (['diff', 'pull'] as DrawerTableAction[]);
    case 'synced':
    default:
      return [] as DrawerTableAction[];
  }
}

function getStatusLabel(status: DisplaySchemaStatus | SchemaStatus) {
  switch (status) {
    case 'deleted_intent':
      return '主动删除';
    case 'remote_missing':
    case 'remote_only':
      return '已发布仅有';
    case 'local_only':
      return '草稿仅有';
    case 'different':
      return '有差异';
    default:
      return '已同步';
  }
}

function getOriginLabel(source: TableCompareState['source']) {
  switch (source) {
    case 'remote':
      return '来源：已发布元数据';
    case 'local':
      return '来源：草稿';
    default:
      return '来源：草稿 / 已发布元数据';
  }
}

function getPhysicalStatusLabel(status: PhysicalDriftStatus | PhysicalColumnDriftState['status']) {
  switch (status) {
    case 'different':
      return '属性不同';
    case 'metadata_missing_in_physical':
      return '已发布仅有';
    case 'physical_only':
      return '真实库仅有';
    default:
      return '一致';
  }
}

function getPhysicalStatusBadgeClass(status: PhysicalDriftStatus | PhysicalColumnDriftState['status']) {
  switch (status) {
    case 'different':
      return 'different';
    case 'metadata_missing_in_physical':
      return 'deleted_intent';
    case 'physical_only':
      return 'remote_missing';
    default:
      return 'synced';
  }
}

function getPhysicalCardClass(status: PhysicalDriftStatus) {
  switch (status) {
    case 'different':
      return 'different';
    case 'metadata_missing_in_physical':
      return 'deleted_intent';
    case 'physical_only':
      return 'remote_missing';
    default:
      return 'synced';
  }
}

export function DiffOverviewDrawer({
  compareResult,
  open,
  focusedTableName,
  filters,
  readOnly,
  onClose,
  onFiltersChange,
  onFocusTable,
  onDiffTable,
  onPullTable,
  onPushTable,
  onPullAll,
  onPushAll,
}: DiffOverviewDrawerProps) {
  const visibleTables = useMemo(() => {
    if (!compareResult) {
      return [];
    }
    return compareResult.tables.filter((table) => (
      filters.includes(table.status)
      && (!focusedTableName || table.tableName === focusedTableName)
    ));
  }, [compareResult, filters, focusedTableName]);

  const physicalDriftTables = useMemo<PhysicalTableDriftState[]>(() => {
    if (!compareResult) {
      return [];
    }
    return compareResult.physicalDrift.tables.filter((table) => table.status !== 'matched');
  }, [compareResult]);

  if (!open) {
    return null;
  }

  return (
    <aside className="er-diff-drawer">
      <div className="er-diff-drawer__header">
        <div>
          <h3 className="er-diff-drawer__title">差异总览</h3>
          <p className="er-diff-drawer__subtitle">
            {compareResult ? `最近扫描：${new Date(compareResult.scannedAt).toLocaleString()}` : '点击 Diff 开始对比草稿与已发布元数据'}
          </p>
        </div>
        <button type="button" className="er-diff-drawer__close" onClick={onClose}>
          <X size={16} />
        </button>
      </div>

      {!readOnly ? (
        <div className="er-diff-drawer__toolbar">
          <button
            type="button"
            className="er-diff-drawer__action er-diff-drawer__action--pull"
            onClick={onPullAll}
          >
            <Download size={14} />
            <span>同步全部</span>
          </button>
          <button
            type="button"
            className="er-diff-drawer__action er-diff-drawer__action--push"
            onClick={onPushAll}
          >
            <Upload size={14} />
            <span>发布全部</span>
          </button>
        </div>
      ) : null}

      <div className="er-diff-drawer__filters">
        {FILTER_OPTIONS.map((option) => {
          const active = filters.includes(option.value);
          return (
            <button
              key={option.value}
              type="button"
              className={`er-diff-drawer__filter er-diff-drawer__filter--${option.value} ${active ? 'er-diff-drawer__filter--active' : ''}`}
              onClick={() => {
                const nextFilters = active
                  ? filters.filter((item) => item !== option.value)
                  : [...filters, option.value];
                onFiltersChange(nextFilters.length > 0 ? nextFilters : [option.value]);
              }}
            >
              {option.label}
            </button>
          );
        })}
      </div>

      {!compareResult ? (
        <div className="er-diff-drawer__empty">尚未执行 Diff，暂无草稿与已发布元数据对比结果。</div>
      ) : visibleTables.length === 0 ? (
        <div className="er-diff-drawer__empty">当前筛选下没有差异项。</div>
      ) : (
        <div className="er-diff-drawer__list">
          {visibleTables.map((table) => (
            <section
              key={table.tableName}
              className={`er-diff-drawer__card er-diff-drawer__card--${table.displayStatus ?? table.status} ${focusedTableName === table.tableName ? 'er-diff-drawer__card--focused' : ''}`}
            >
              <div className="er-diff-drawer__card-header">
                <div>
                  <div className="er-diff-drawer__card-title-row">
                    <strong className="er-diff-drawer__card-title">{table.tableName}</strong>
                    <span className={`er-status-badge er-status-badge--${table.displayStatus ?? table.status}`}>
                      {getStatusLabel(table.displayStatus ?? table.status)}
                    </span>
                  </div>
                  <div className="er-diff-drawer__card-meta">{getOriginLabel(table.source)}</div>
                </div>
                {(() => {
                  const actions = getTableActions(table.displayStatus ?? table.status, readOnly);
                  if (actions.length === 0) {
                    return null;
                  }
                  return (
                    <div className="er-diff-drawer__card-actions">
                      {actions.includes('diff') ? (
                        <button type="button" className="er-diff-drawer__icon" title="查看差异" onClick={() => onDiffTable(table.tableName)}>
                          <GitCompareArrows size={14} />
                        </button>
                      ) : null}
                      {actions.includes('pull') ? (
                        <button type="button" className="er-diff-drawer__icon" title="同步该表" onClick={() => onPullTable(table.tableName)}>
                          <Download size={14} />
                        </button>
                      ) : null}
                      {actions.includes('push') ? (
                        <button type="button" className="er-diff-drawer__icon" title="发布该表" onClick={() => onPushTable(table.tableName)}>
                          <Upload size={14} />
                        </button>
                      ) : null}
                    </div>
                  );
                })()}
              </div>

              <button type="button" className="er-diff-drawer__locate" onClick={() => onFocusTable(table.tableName)}>
                定位到画布
              </button>

              <div className="er-diff-drawer__column-list">
                {table.columns.map((column) => (
                  <div key={`${table.tableName}-${column.columnName}`} className="er-diff-drawer__column-row">
                    <span className="er-diff-drawer__column-name">{column.columnName}</span>
                    <span className={`er-status-badge er-status-badge--${column.displayStatus ?? column.status}`}>
                      {getStatusLabel(column.displayStatus ?? column.status)}
                    </span>
                  </div>
                ))}
              </div>
            </section>
          ))}
        </div>
      )}

      {compareResult ? (
        <div className="er-diff-drawer__section">
          <div className="er-diff-drawer__section-header">
            <strong className="er-diff-drawer__section-title">真实库漂移</strong>
            <span className="er-diff-drawer__section-meta">
              {compareResult.physicalDrift.driftedTableCount} 张表
            </span>
          </div>
          {physicalDriftTables.length === 0 ? (
            <div className="er-diff-drawer__empty er-diff-drawer__empty--section">
              当前真实数据库与已发布元数据一致。
            </div>
          ) : (
            <div className="er-diff-drawer__list er-diff-drawer__list--secondary">
              {physicalDriftTables.map((table) => (
                <section
                  key={`physical-${table.tableName}`}
                  className={`er-diff-drawer__card er-diff-drawer__card--${getPhysicalCardClass(table.status)}`}
                >
                  <div className="er-diff-drawer__card-header">
                    <div>
                      <div className="er-diff-drawer__card-title-row">
                        <strong className="er-diff-drawer__card-title">{table.tableName}</strong>
                        <span className={`er-status-badge er-status-badge--${getPhysicalStatusBadgeClass(table.status)}`}>
                          {getPhysicalStatusLabel(table.status)}
                        </span>
                      </div>
                      <div className="er-diff-drawer__card-meta">来源：已发布元数据 / 真实数据库</div>
                    </div>
                  </div>

                  <button
                    type="button"
                    className="er-diff-drawer__locate"
                    onClick={() => onFocusTable(table.tableName)}
                  >
                    定位到画布
                  </button>

                  <div className="er-diff-drawer__column-list">
                    {table.columns.map((column) => (
                      <div
                        key={`physical-${table.tableName}-${column.columnName}`}
                        className="er-diff-drawer__column-row"
                      >
                        <span className="er-diff-drawer__column-name">{column.columnName}</span>
                        <span
                          className={`er-status-badge er-status-badge--${getPhysicalStatusBadgeClass(column.status)}`}
                        >
                          {getPhysicalStatusLabel(column.status)}
                        </span>
                      </div>
                    ))}
                  </div>
                </section>
              ))}
            </div>
          )}
        </div>
      ) : null}
    </aside>
  );
}
