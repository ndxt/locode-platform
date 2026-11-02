import { erText, useErLocale, erMessage, useErMessageState, ErDisplayError } from '../i18n';
import type { DatabaseResourceSummary, DatabaseTablePublishPreview } from '../types';
import { useRef, useState } from 'react';
import { Alert, Button, Checkbox, Input, Modal, Table, Tabs, Tag, Tooltip } from 'antd';
import {
  CheckCheck,
  Download,
  ListChecks,
  RefreshCw,
  RotateCcw,
  Search,
  Upload,
  X,
} from 'lucide-react';
import {
  executeTableOperation,
  defaultTableOperationSelection,
  reconcileTableOperationResults,
  type TableOperation,
  type TableOperationResult,
  type TableOperationRow,
  type TableOperationService,
} from '../table-operations';
import { RelationPublishPanel, type RelationPublishPanelProps } from './RelationPublishPanel';
import { getTablePublicationLabel } from './table-structure-presentation';
import {
  getTableStructureStatusDescription,
  getTableStructureStatusLabel,
} from '../table-structure-status';
import '../styles/table-operations.css';

export interface TableOperationPanelProps {
  operation: TableOperation;
  resourceName: string;
  initialRows: TableOperationRow[];
  initialTableKey?: string;
  viewKeys?: string[];
  selectedKeys?: string[];
  resources?: DatabaseResourceSummary[];
  relationPublish?: Omit<RelationPublishPanelProps, 'onClose' | 'onBusyChange'> | undefined;
  service: TableOperationService;
  onClose(): void;
}
const phaseLabels: Record<TableOperationResult['phase'], string> = {
  get previewing() {
    return erText('ui.previewing');
  },
  get ready() {
    return erText('ui.awaitingConfirmation');
  },
  get running() {
    return erText('ui.running');
  },
  get checking() {
    return erText('ui.verifying');
  },
  get success() {
    return erText('ui.success');
  },
  get skipped() {
    return erText('ui.skipped');
  },
  get failed() {
    return erText('ui.failed');
  },
  get uncertain() {
    return erText('ui.unconfirmed');
  },
};

function TableOperationFeedback({
  result,
  row,
}: {
  result: TableOperationResult;
  row: TableOperationRow;
}) {
  const receipt = result.publicationReceipt;
  return (
    <div className="er-table-operations__result">
      <div className="er-table-operations__result-heading">
        <Tag
          color={
            result.phase === 'success'
              ? 'success'
              : result.phase === 'failed'
                ? 'error'
                : result.phase === 'uncertain'
                  ? 'warning'
                  : 'default'
          }
        >
          {phaseLabels[result.phase]}
        </Tag>
        <span>{result.message}</span>
      </div>
      {receipt && (
        <details>
          <summary>{erText('ui.publicationExecutionDetails')}</summary>
          <div className="er-table-operations__receipt">
            {result.phase === 'uncertain' &&
              (receipt.status === 'unknown' || receipt.status === 'unverified') && (
                <p>{erText('ui.publicationReceiptIncomplete')}</p>
              )}
            <dl>
              <dt>{erText('ui.table')}</dt>
              <dd>{row.tableName}</dd>
              <dt>{erText('ui.database')}</dt>
              <dd>{receipt.resourceId}</dd>
              <dt>{erText('ui.publicationDraftId')}</dt>
              <dd>{receipt.draftTableId}</dd>
              {receipt.attemptId && (
                <>
                  <dt>{erText('ui.publicationAttemptId')}</dt>
                  <dd>{receipt.attemptId}</dd>
                </>
              )}
            </dl>
            {receipt.errors.length > 0 && (
              <section aria-label={erText('ui.publicationErrorDetails')}>
                <strong>{erText('ui.publicationErrorDetails')}</strong>
                {receipt.errors.map((error, index) => (
                  <pre key={index}>{error}</pre>
                ))}
              </section>
            )}
            {(['executed', 'remaining'] as const).map((kind) => (
              <details key={kind}>
                <summary>
                  {erText(
                    kind === 'executed'
                      ? 'ui.publicationExecutedSql'
                      : 'ui.publicationRemainingSql',
                    { count: receipt[kind].length },
                  )}
                </summary>
                {receipt[kind].map((sql, index) => (
                  <pre key={index}>{sql}</pre>
                ))}
              </details>
            ))}
          </div>
        </details>
      )}
    </div>
  );
}

export function TableOperationPanel({
  operation,
  resourceName,
  initialRows,
  initialTableKey,
  viewKeys,
  selectedKeys,
  resources,
  relationPublish,
  service,
  onClose,
}: TableOperationPanelProps) {
  useErLocale();
  const [rows, setRows] = useState(initialRows);
  const [selected, setSelected] = useState<string[]>(() =>
    defaultTableOperationSelection(
      initialRows.filter(
        (row) => !viewKeys || Boolean(initialTableKey) || viewKeys.includes(row.key),
      ),
      operation,
      initialTableKey,
    ),
  );
  const [scope, setScope] = useState(initialTableKey ? 'selected' : 'view');
  const [resourceId, setResourceId] = useState(
    resources?.[0]?.serviceId ?? initialRows.find((row) => row.resourceId)?.resourceId ?? '',
  );
  const groupRows = useRef(initialRows);
  const resourceOptions =
    resources ??
    [...new Set(initialRows.flatMap((row) => (row.resourceId ? [row.resourceId] : [])))].map(
      (serviceId) => ({ serviceId, serviceName: serviceId }),
    );
  const inNamedScope = (row: TableOperationRow, nextScope: string) =>
    nextScope === 'view'
      ? (viewKeys ?? initialRows.map((item) => item.key)).includes(row.key)
      : nextScope === 'selected'
        ? initialTableKey
          ? row.key === initialTableKey
          : (selectedKeys ?? []).includes(row.key)
        : !resourceId || row.resourceId === resourceId;
  const inScope = (row: TableOperationRow) => inNamedScope(row, scope);
  const [search, setSearch] = useState('');
  const [busy, setBusy] = useState(false);
  const [relationBusy, setRelationBusy] = useState(false);
  const [activeTab, setActiveTab] = useState('tables');
  const dialogBusy = busy || relationBusy;
  const locked = useRef(false);
  const [error, setError] = useErMessageState('');
  const [results, setResults] = useState<Record<string, TableOperationResult>>({});
  const [previews, setPreviews] = useState<Record<string, DatabaseTablePublishPreview> | null>(
    null,
  );
  const [syncConfirmed, setSyncConfirmed] = useState(false);
  const publish = operation === 'publish';
  const review = operation !== 'sync';
  const verb = publish
    ? erText('ui.publish2')
    : operation === 'revert'
      ? erText('ui.revertChanges')
      : erText('ui.reverseEngineer3');
  const uncertainKeys = new Set(
    Object.keys(results).filter((key) => results[key]?.phase === 'uncertain'),
  );
  const selectable = rows.filter(
    (row) => inScope(row) && row.eligible && !uncertainKeys.has(row.key),
  );
  const chosen = selectable.filter((row) => selected.includes(row.key));
  const failed = rows.filter((row) => row.eligible && results[row.key]?.phase === 'failed');
  const visible = rows.filter(
    (row) =>
      inScope(row) &&
      `${row.tableName} ${row.label}`.toLowerCase().includes(search.trim().toLowerCase()),
  );
  const ready =
    chosen.length > 0 && chosen.every((row) => previews && Object.hasOwn(previews, row.key));
  const summary = Object.values(results);
  const report = (row: TableOperationRow, result: TableOperationResult) =>
    setResults((current) => ({ ...current, [row.key]: result }));
  const choose = (keys: string[]) => {
    setSelected(keys);
    setPreviews(null);
    setSyncConfirmed(false);
  };
  async function task(work: () => Promise<void>) {
    if (locked.current) return;
    locked.current = true;
    setBusy(true);
    setError('');
    try {
      service.assertReady();
      await work();
    } catch (cause) {
      setError(
        cause instanceof ErDisplayError
          ? cause.displayMessage
          : cause instanceof Error
            ? cause.message
            : String(cause),
      );
    } finally {
      locked.current = false;
      setBusy(false);
    }
  }
  async function refresh() {
    await task(async () => {
      const fresh = await readRows();
      setRows(fresh);
      setResults((current) => reconcileTableOperationResults(current, fresh));
      setPreviews(null);
      setSyncConfirmed(false);
      setSelected((current) =>
        current.filter((key) => fresh.some((row) => row.key === key && row.eligible)),
      );
    });
  }
  async function readRows() {
    if (operation === 'sync' && scope === 'database') {
      if (!resourceId || !service.readDatabase) return [];
      return service.readDatabase(resourceId);
    }
    const fresh = await service.read(rows.filter(inScope));
    acceptRows(fresh);
    return mergeRows(rows, fresh);
  }
  function mergeRows(current: TableOperationRow[], fresh: TableOperationRow[]) {
    const updates = new Map(fresh.map((row) => [row.key, row]));
    return current.map((row) => ({ ...row, ...updates.get(row.key) }));
  }
  function acceptRows(fresh: TableOperationRow[]) {
    groupRows.current = mergeRows(groupRows.current, fresh);
    setRows((current) => mergeRows(current, fresh));
    return fresh;
  }
  async function changeScope(nextScope: string, nextResourceId = resourceId) {
    setScope(nextScope);
    setResourceId(nextResourceId);
    setSearch('');
    choose([]);
    if (operation !== 'sync' || nextScope !== 'database') {
      setRows(groupRows.current);
      choose(
        defaultTableOperationSelection(
          groupRows.current.filter((row) => inNamedScope(row, nextScope)),
          operation,
          nextScope === 'selected' ? initialTableKey : undefined,
        ),
      );
      return;
    }
    setRows([]);
    await task(async () => {
      if (!nextResourceId || !service.readDatabase) return;
      const fresh = await service.readDatabase(nextResourceId);
      setRows(fresh);
    });
  }
  async function preview(scope = chosen) {
    await task(async () => {
      const sql: Record<string, DatabaseTablePublishPreview> = {};
      for (const row of scope) {
        report(row, {
          phase: 'previewing',
          get message() {
            return erText('ui.loadingOperationPreview');
          },
        });
        try {
          service.assertReady();
          sql[row.key] = await service.preview(row);
          report(row, {
            phase: 'ready',
            get message() {
              return sql[row.key]!.sql.length
                ? erText('ui.sqlStatements', { value1: sql[row.key]!.sql.length })
                : publish
                  ? erText('ui.publishMetadataOnlyNoDDLRequired')
                  : erText('ui.restoreDraftNoDDLExecuted');
            },
          });
        } catch (cause) {
          report(row, {
            phase: 'failed',
            message: cause instanceof Error ? cause.message : String(cause),
          });
        }
      }
      setPreviews(sql);
      setSelected(scope.filter((row) => Object.hasOwn(sql, row.key)).map((row) => row.key));
    });
  }
  async function run() {
    const scope = [...chosen];
    if (!scope.length || (review ? !ready : !syncConfirmed)) return;
    await task(async () => {
      const operationService: TableOperationService = {
        ...service,
        read: async (targets) => acceptRows(await service.read(targets)),
        accept: (bundle) => acceptRows(service.accept(bundle)),
      };
      const successful = new Set<string>();
      for (const row of scope) {
        const result = await executeTableOperation(
          operationService,
          operation,
          row,
          previews?.[row.key],
          (next) => report(row, next),
        );
        report(row, result);
        if (result.phase === 'success') successful.add(row.key);
        // Publication outcomes stay attached to their table and never cancel the other
        // confirmed publications. Uncertain tables remain excluded from retries.
        if (!publish && (result.phase === 'failed' || result.phase === 'uncertain')) break;
      }
      setPreviews(null);
      setSyncConfirmed(false);
      setSelected((current) => current.filter((key) => !successful.has(key)));
    });
  }
  const tableContent = (
    <>
      <p className="er-table-operations__description">
        {resourceName} ·{' '}
        {scope === 'database' && operation === 'sync'
          ? erText('ui.readPhysicalTablesFromTheSelectedDatabaseAndAddReverseEngineeredTables')
          : erText('ui.onlySelectedTablesInTheCurrentScopeAreAffected')}
      </p>
      {error && <Alert type="error" showIcon message={error} />}
      {!publish && (
        <Alert
          type="warning"
          showIcon
          message={
            operation === 'revert'
              ? erText('ui.restoreSelectedDraftsFromPublishedMetadataAndTheCompleteBaselineNoDDL')
              : erText('ui.reverseEngineeringUpdatesMetadata')
          }
          description={
            operation === 'revert'
              ? erText('ui.reverseEngineerTablesWithoutACompleteBaselineFirstNewDraftsArePreserved')
              : scope === 'database'
                ? erText(
                    'ui.existingTableDraftsArePreservedTablesWithoutDraftsReceiveSharedDraftsBased',
                  )
                : erText('ui.ifThePhysicalTableIsMissingPreserveMetadataAndMarkItFor')
          }
        />
      )}
      {uncertainKeys.size > 0 && (
        <Alert
          type="warning"
          showIcon
          message={erText(
            publish
              ? 'ui.unconfirmedPublicationsContinue'
              : 'ui.someResultsAreUnconfirmedRefreshTheStatusTheseTablesAreNotRetried',
          )}
        />
      )}
      <div className="er-table-operations__tools">
        <select
          aria-label={erText('ui.operationScope')}
          value={scope}
          disabled={busy}
          onChange={(event) => void changeScope(event.target.value)}
        >
          <option value="view">{erText('ui.allTablesInTheCurrentGroup')}</option>
          <option value="selected">{erText('ui.selectedTables')}</option>
          {(operation !== 'sync' || service.readDatabase) && (
            <option value="database">
              {erText('ui.byDatabase')}
              {operation === 'sync' ? erText('ui.reverseEngineer3') : erText('ui.actions')}
            </option>
          )}
        </select>
        {scope === 'database' && (
          <select
            aria-label={erText('ui.targetDatabase')}
            value={resourceId}
            disabled={busy}
            onChange={(event) => void changeScope('database', event.target.value)}
          >
            {resourceOptions.length === 0 && (
              <option value="">{erText('ui.noLinkedDatabases')}</option>
            )}
            {resourceOptions.map((resource) => (
              <option key={resource.serviceId} value={resource.serviceId}>
                {resource.serviceName}
              </option>
            ))}
          </select>
        )}
        <Input
          allowClear
          prefix={<Search size={15} />}
          aria-label={erText('ui.searchBatchOperationTables')}
          placeholder={erText('ui.searchTableNameOrDisplayName')}
          value={search}
          onChange={(event) => setSearch(event.target.value)}
        />
        <Tooltip title={erText('ui.refreshStatus')}>
          <Button
            aria-label={erText('ui.refreshStatus')}
            icon={<RefreshCw size={16} />}
            disabled={busy}
            onClick={() => void refresh()}
          />
        </Tooltip>
        <Tooltip title={erText('ui.selectAllTablesEligibleFor', { value1: verb })}>
          <Button
            aria-label={erText('ui.selectAllTablesEligibleFor', { value1: verb })}
            icon={<CheckCheck size={16} />}
            disabled={busy}
            onClick={() => choose(selectable.map((row) => row.key))}
          />
        </Tooltip>
        <Tooltip title={erText('ui.clearSelection')}>
          <Button
            aria-label={erText('ui.clearSelection')}
            icon={<X size={16} />}
            disabled={busy}
            onClick={() => choose([])}
          />
        </Tooltip>
        {failed.length > 0 && (
          <Tooltip title={erText('ui.retryFailedItemsOnlyVerifyAndConfirmAgain')}>
            <Button
              icon={<RotateCcw size={16} />}
              disabled={busy}
              onClick={() => {
                choose(failed.map((row) => row.key));
                if (review) void preview(failed);
              }}
            >
              {erText('ui.retryFailedItemsOnly')}
              {failed.length}）
            </Button>
          </Tooltip>
        )}
      </div>
      <div className="er-table-operations__summary" aria-live="polite">
        {erText('operation.summary', {
          success: summary.filter((r) => r.phase === 'success').length,
          skipped: summary.filter((r) => r.phase === 'skipped').length,
          failed: summary.filter((r) => r.phase === 'failed').length,
          uncertain: summary.filter((r) => r.phase === 'uncertain').length,
        })}
      </div>
      <Table<TableOperationRow>
        size="small"
        rowKey="key"
        dataSource={visible}
        pagination={false}
        tableLayout="fixed"
        scroll={{ y: 'min(38vh, 360px)', x: 1230 }}
        rowSelection={{
          columnWidth: 40,
          selectedRowKeys: selected,
          onChange: (keys) => {
            const visibleKeys = new Set(visible.map((row) => row.key));
            choose([
              ...new Set([...selected.filter((key) => !visibleKeys.has(key)), ...keys.map(String)]),
            ]);
          },
          getCheckboxProps: (row) => ({
            disabled: busy || !row.eligible || uncertainKeys.has(row.key),
            'aria-label': erText('ui.selectTable', { value1: row.tableName }),
          }),
        }}
        columns={[
          {
            title: erText('ui.table'),
            dataIndex: 'tableName',
            width: 220,
            render: (_, row) => (
              <div className="er-table-operations__name">
                <span title={row.tableName}>{row.tableName}</span>
                <small title={row.label}>{row.label}</small>
              </div>
            ),
          },
          {
            title: erText('ui.currentResults'),
            width: 340,
            render: (_, row) =>
              results[row.key] ? (
                <TableOperationFeedback result={results[row.key]!} row={row} />
              ) : (
                '—'
              ),
          },
          {
            title: erText('ui.database'),
            dataIndex: 'resourceId',
            width: 160,
            render: (id) => (
              <span className="er-table-operations__wrap">
                {resourceOptions.find((resource) => resource.serviceId === id)?.serviceName ??
                  id ??
                  resourceName}
              </span>
            ),
          },
          {
            title: erText('ui.status'),
            dataIndex: 'structureStatus',
            width: 140,
            render: (_, row) => (
              <span
                className={`er-structure-status er-structure-status--${row.structureStatus ?? 'unverified'}`}
                title={getTableStructureStatusDescription(row.structureStatus ?? 'unverified')}
              >
                {getTableStructureStatusLabel(row.structureStatus ?? 'unverified')}
              </span>
            ),
          },
          {
            title: erText('ui.structurePublicationInfo'),
            width: 120,
            render: (_, row) =>
              row.publishStatusCheckError
                ? erText('ui.publicationStatusUnchecked')
                : getTablePublicationLabel(row.publicationStatus, row.pendingRebuild),
          },
          {
            title: erText('ui.operationInstructions'),
            width: 210,
            render: (_, row) =>
              row.publishStatusCheckError ||
              row.reason ||
              (publish
                ? erText('ui.publishableDrafts')
                : operation === 'revert'
                  ? erText('ui.previewTheCompleteRestorationScope')
                  : erText('ui.updateMetadataAndPreserveDrafts')),
          },
        ]}
      />
      {review && previews && (
        <div
          className="er-table-operations__sql"
          aria-label={
            publish ? erText('ui.publishSQLPreview') : erText('ui.draftRestorationPreview')
          }
        >
          <p>
            {publish
              ? erText('ui.afterConfirmationSQLIsExecutedAndMetadataUpdatedOneTableAtA')
              : erText('ui.afterConfirmationDraftsAreRestoredOneTableAtATimeThePhysical')}
          </p>
          {chosen
            .filter((row) => Object.hasOwn(previews, row.key))
            .map((row) => (
              <details key={row.key} open={chosen.length === 1}>
                <summary>
                  {row.tableName} · {previews[row.key]!.sql.length}
                  {erText('ui.sqlStatements2')}
                </summary>
                <pre>
                  {previews[row.key]!.sql.join('\n\n') ||
                    (publish
                      ? erText('ui.onlyMetadataIsPublishedNoDDLIsExecuted')
                      : erText('ui.onlyDraftsAreRestoredNoDDLIsExecuted'))}
                </pre>
                <details>
                  <summary>
                    {publish
                      ? erText('ui.metadataDraftOverwritePreview')
                      : erText('ui.draftOverwritePreview')}
                  </summary>
                  <pre>
                    {JSON.stringify(
                      {
                        before: previews[row.key]!.metadataBefore,
                        after: previews[row.key]!.metadataAfter,
                      },
                      null,
                      2,
                    )}
                  </pre>
                </details>
              </details>
            ))}
        </div>
      )}
      {!review && (
        <Checkbox
          disabled={busy || !chosen.length}
          checked={syncConfirmed}
          onChange={(event) => setSyncConfirmed(event.target.checked)}
        >
          {erText('ui.confirmReverseEngineeringPreservesDraft')}
        </Checkbox>
      )}
    </>
  );
  return (
    <Modal
      open
      title={
        publish && relationPublish
          ? erText('ui.publish2')
          : erText('ui.batchTables', { value1: verb })
      }
      width={1440}
      style={{ maxWidth: 'calc(100vw - 32px)', top: 16, paddingBottom: 16 }}
      styles={{
        body: { overflowY: 'auto', minWidth: 0, minHeight: 0, flex: '1 1 auto' },
        header: { flexShrink: 0 },
        footer: { flexShrink: 0 },
      }}
      className="er-table-operations"
      onCancel={() => {
        if (!locked.current && !relationBusy) onClose();
      }}
      maskClosable={false}
      keyboard={!dialogBusy}
      closable={!dialogBusy}
      footer={
        activeTab === 'relations' ? null : (
          <div className="er-table-operations__footer">
            <span>
              {erText('ui.selected')}
              {chosen.length}
              {erText('ui.eligible')}
              {verb} {selectable.length}
              {erText('ui.tables')}
            </span>
            <div>
              <Button
                aria-label={erText('ui.closeBatchOperations')}
                disabled={busy}
                onClick={onClose}
              >
                {erText('ui.close')}
              </Button>
              {review && !ready ? (
                <Button
                  type="primary"
                  disabled={busy || !chosen.length}
                  loading={busy}
                  icon={<ListChecks size={16} />}
                  onClick={() => void preview()}
                >
                  {erText('ui.previewChanges')}
                  {chosen.length}）
                </Button>
              ) : (
                <Button
                  type="primary"
                  disabled={busy || !chosen.length || (!review && !syncConfirmed)}
                  loading={busy}
                  icon={publish ? <Upload size={16} /> : <Download size={16} />}
                  onClick={() => void run()}
                >
                  {erText('ui.confirm')}
                  {verb}（{chosen.length}）
                </Button>
              )}
            </div>
          </div>
        )
      }
    >
      {publish && relationPublish ? (
        <Tabs
          activeKey={activeTab}
          onChange={setActiveTab}
          items={[
            {
              key: 'tables',
              label: erText('ui.publishTable'),
              children: tableContent,
              disabled: dialogBusy,
              forceRender: true,
            },
            {
              key: 'relations',
              label: erText('ui.publishRelations2'),
              disabled: dialogBusy,
              forceRender: true,
              children: (
                <RelationPublishPanel
                  {...relationPublish}
                  onClose={onClose}
                  onBusyChange={setRelationBusy}
                />
              ),
            },
          ]}
        />
      ) : (
        tableContent
      )}
    </Modal>
  );
}
