import React, { useMemo } from 'react';
import { Download, GitCompareArrows, Upload, X } from 'lucide-react';
import { canPublishTable, canSyncMetadata, getPublishActionLabel } from '../compare-kind';
import type {
  DatabaseCompareResult,
  DisplaySchemaStatus,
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
  onFocusTable: (tableName: string, resourceId?: string) => void;
  onDiffTable: (tableName: string, resourceId?: string) => void;
  onPullTable: (tableName: string, resourceId?: string) => void;
  onPushTable: (tableName: string, resourceId?: string) => void;
  onSyncMetadataTable: (tableName: string, resourceId?: string) => void;
  onPullAll: () => void;
  onPushAll: () => void;
}

type DrawerTableAction = 'diff' | 'pull' | 'push' | 'syncMetadata';

const FILTER_OPTIONS: Array<{
  key: 'synced' | 'different' | 'out_of_sync';
  label: string;
  statuses: SchemaStatus[];
}> = [
  { key: 'synced', label: '已一致', statuses: ['synced'] },
  { key: 'different', label: '有差异', statuses: ['different'] },
  { key: 'out_of_sync', label: '未对齐', statuses: ['physical_only', 'metadata_only'] },
];

function appendAction(actions: DrawerTableAction[], action: DrawerTableAction) {
  if (!actions.includes(action)) {
    actions.push(action);
  }
}

function getTableActions(table: TableCompareState, readOnly?: boolean) {
  if (table.compareKind === 'synced') {
    return [] as DrawerTableAction[];
  }

  const actions: DrawerTableAction[] = ['diff'];
  if (table.compareKind === 'physical_missing') {
    return actions;
  }

  if (canSyncMetadata(table.compareKind, table.physicalDriftStatus, table.publishStatus)) {
    appendAction(actions, 'syncMetadata');
  }
  if (canPublishTable(table.compareKind, table.publishStatus)) {
    appendAction(actions, 'push');
  }
  if (readOnly) {
    return actions;
  }

  if (table.compareKind === 'different') {
    appendAction(actions, 'pull');
    appendAction(actions, 'push');
  } else if (table.compareKind === 'metadata_only') {
    appendAction(actions, 'pull');
  } else if (table.compareKind === 'draft_only' || table.compareKind === 'delete_intent') {
    appendAction(actions, 'push');
  }

  return actions;
}

function getStatusLabel(status: DisplaySchemaStatus | SchemaStatus) {
  switch (status) {
    case 'local_only':
      return '新增';
    case 'deleted_intent':
      return '删除';
    case 'different':
      return '有差异';
    case 'physical_only':
    case 'metadata_only':
    case 'out_of_sync':
      return '未对齐';
    case 'synced':
    default:
      return '已一致';
  }
}

function getOriginLabel(source: TableCompareState['source']) {
  switch (source) {
    case 'metadata':
      return '来源：元数据';
    case 'physical':
      return '来源：真实库';
    default:
      return '来源：真实库 / 元数据';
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
  onSyncMetadataTable,
  onPullAll,
  onPushAll,
}: DiffOverviewDrawerProps) {
  const visibleTables = useMemo(() => {
    if (!compareResult) {
      return [];
    }
    return compareResult.tables.filter(
      (table) =>
        filters.includes(table.status) &&
        (!focusedTableName || table.tableName === focusedTableName),
    );
  }, [compareResult, filters, focusedTableName]);

  if (!open) {
    return null;
  }

  return (
    <aside className="er-diff-drawer">
      <div className="er-diff-drawer__header">
        <div>
          <h3 className="er-diff-drawer__title">差异总览</h3>
          <p className="er-diff-drawer__subtitle">
            {compareResult
              ? `最近扫描：${new Date(compareResult.scannedAt).toLocaleString()}`
              : '点击 Diff 开始对比真实库与元数据'}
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
          const active = option.statuses.every((status) => filters.includes(status));
          return (
            <button
              key={option.key}
              type="button"
              className={`er-diff-drawer__filter er-diff-drawer__filter--${option.key} ${active ? 'er-diff-drawer__filter--active' : ''}`}
              onClick={() => {
                const nextFilters = active
                  ? filters.filter((status) => !option.statuses.includes(status))
                  : Array.from(new Set([...filters, ...option.statuses]));
                onFiltersChange(nextFilters.length > 0 ? nextFilters : [...option.statuses]);
              }}
            >
              {option.label}
            </button>
          );
        })}
      </div>

      {!compareResult ? (
        <div className="er-diff-drawer__empty">尚未执行 Diff，暂无真实库与元数据对比结果。</div>
      ) : visibleTables.length === 0 ? (
        <div className="er-diff-drawer__empty">当前筛选下没有差异项。</div>
      ) : (
        <div className="er-diff-drawer__list">
          {visibleTables.map((table) => (
            <section
              key={JSON.stringify([table.resourceId, table.tableName])}
              className={`er-diff-drawer__card er-diff-drawer__card--${table.displayStatus} er-diff-drawer__card--kind-${table.compareKind} ${focusedTableName === table.tableName ? 'er-diff-drawer__card--focused' : ''}`}
            >
              <div className="er-diff-drawer__card-header">
                <div>
                  <div className="er-diff-drawer__card-title-row">
                    <strong className="er-diff-drawer__card-title">{table.tableName}</strong>
                    <span className={`er-status-badge er-status-badge--${table.displayStatus}`}>
                      {getStatusLabel(table.displayStatus)}
                    </span>
                  </div>
                  <div className="er-diff-drawer__card-meta">{getOriginLabel(table.source)}</div>
                </div>
                {(() => {
                  const actions = getTableActions(table, readOnly);
                  if (actions.length === 0) {
                    return null;
                  }
                  return (
                    <div className="er-diff-drawer__card-actions">
                      {actions.includes('diff') ? (
                        <button
                          type="button"
                          className="er-diff-drawer__icon"
                          title="查看差异"
                          onClick={() => onDiffTable(table.tableName, table.resourceId)}
                        >
                          <GitCompareArrows size={14} />
                        </button>
                      ) : null}
                      {actions.includes('pull') ? (
                        <button
                          type="button"
                          className="er-diff-drawer__icon"
                          title="同步该表"
                          onClick={() => onPullTable(table.tableName, table.resourceId)}
                        >
                          <Download size={14} />
                        </button>
                      ) : null}
                      {actions.includes('push') ? (
                        <button
                          type="button"
                          className="er-diff-drawer__icon"
                          title={getPublishActionLabel(table.publishStatus)}
                          aria-label={getPublishActionLabel(table.publishStatus)}
                          onClick={() => onPushTable(table.tableName, table.resourceId)}
                        >
                          <Upload size={14} />
                        </button>
                      ) : null}
                      {actions.includes('syncMetadata') ? (
                        <button
                          type="button"
                          className="er-diff-drawer__icon"
                          title="同步到元数据"
                          aria-label="同步到元数据"
                          onClick={() => onSyncMetadataTable(table.tableName, table.resourceId)}
                        >
                          <Download size={14} />
                        </button>
                      ) : null}
                    </div>
                  );
                })()}
              </div>

              <button
                type="button"
                className="er-diff-drawer__locate"
                onClick={() => onFocusTable(table.tableName, table.resourceId)}
              >
                定位到画布
              </button>

              <div className="er-diff-drawer__column-list">
                {table.columns.map((column) => (
                  <div
                    key={`${table.tableName}-${column.columnName}`}
                    className={`er-diff-drawer__column-row er-diff-drawer__column-row--kind-${column.compareKind}`}
                  >
                    <span className="er-diff-drawer__column-name">{column.columnName}</span>
                    <span className={`er-status-badge er-status-badge--${column.displayStatus}`}>
                      {getStatusLabel(column.displayStatus)}
                    </span>
                  </div>
                ))}
              </div>
            </section>
          ))}
        </div>
      )}
    </aside>
  );
}
