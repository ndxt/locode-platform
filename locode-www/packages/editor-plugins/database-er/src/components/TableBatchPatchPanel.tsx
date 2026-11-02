import { erText, useErLocale, erFieldTypeLabel, erMessage, useErMessageState } from '../i18n';
import { useState } from 'react';
import { Alert, Checkbox, Input, InputNumber, Modal, Select, Table } from 'antd';
import { DATABASE_FIELD_TYPE_OPTIONS, getDatabaseFieldTypeSizing } from '@shenbi/schema';
import type { TableOperationRow } from '../table-operations';
import type { DatabaseTableTarget } from '../types';
import { normalizeDatabaseIdentifier } from '../table-identity';

export type TableBatchAction = 'tableProps' | 'columnProps' | 'addColumn' | 'deleteColumn';
export const tableBatchLabels: Record<TableBatchAction, string> = {
  get tableProps() {
    return erText('ui.changeTableProperties');
  },
  get columnProps() {
    return erText('ui.changeColumnProperties');
  },
  get addColumn() {
    return erText('ui.addTableColumns');
  },
  get deleteColumn() {
    return erText('ui.deleteTableColumns');
  },
};
const tableFields = () => [
  ['tableLabelName', erText('ui.displayName')],
  ['tableComment', erText('ui.description')],
  ['accessType', erText('ui.accessMode')],
  ['objectTitle', erText('ui.titleColumn')],
  ['deleteTagField', erText('ui.softDeleteColumn')],
  ['checkVersionField', erText('ui.versionColumn')],
  ['fulltextSearch', erText('ui.fullTextSearch')],
  ['writeOptLog', erText('ui.operationLog')],
];
const columnFields = () => [
  ['fieldLabelName', erText('ui.displayName')],
  ['columnComment', erText('ui.description')],
  ['mandatory', erText('ui.notNull')],
  ['lazyFetch', erText('ui.lazyLoading')],
  ['referenceType', erText('ui.referenceType')],
  ['referenceData', erText('ui.referenceData')],
  ['autoCreateRule', erText('ui.generationRule')],
  ['autoCreateParam', erText('ui.generationParameters')],
];
export function TableBatchPatchPanel({
  action,
  rows,
  execute,
  onClose,
  onWritten,
}: {
  action: TableBatchAction;
  rows: TableOperationRow[];
  execute(input: {
    action: TableBatchAction;
    targets: TableOperationRow[];
    props: Record<string, unknown>;
  }): Promise<unknown>;
  onClose(): void;
  onWritten(targets: DatabaseTableTarget[]): Promise<void>;
}) {
  useErLocale();
  const metadata = action === 'tableProps' || action === 'columnProps';
  const eligible = rows.filter((row) => (metadata ? row.metadataTableId : row.tableId));
  const [selected, setSelected] = useState(eligible.map((row) => row.key));
  const [property, setProperty] = useState(
    metadata ? (action === 'tableProps' ? 'tableLabelName' : 'fieldLabelName') : '',
  );
  const [value, setValue] = useState('');
  const [clear, setClear] = useState(false);
  const [columnName, setColumnName] = useState('');
  const [columnType, setColumnType] = useState('string');
  const [columnLength, setColumnLength] = useState<number | undefined>();
  const [columnScale, setColumnScale] = useState<number | undefined>();
  const sizing = getDatabaseFieldTypeSizing(columnType);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useErMessageState('');
  const [result, setResult] = useState<unknown>();
  async function submit() {
    if (busy) return;
    const targets = eligible.filter((row) => selected.includes(row.key));
    if (!targets.length || targets.length > 100) {
      setError(erMessage('ui.selectBetween1And100TablesPerBatch'));
      return;
    }
    if (action !== 'tableProps' && !columnName.trim()) {
      setError(erMessage('ui.enterAColumnName'));
      return;
    }
    if (metadata && !clear && !value) {
      setError(erMessage('ui.enterANewValueOrExplicitlySelectClearProperty'));
      return;
    }
    const props: Record<string, unknown> =
      action === 'tableProps' ? {} : { columnName: normalizeDatabaseIdentifier(columnName) };
    if (metadata) props[property] = clear ? null : value;
    if (action === 'addColumn') {
      props.fieldType = columnType;
      if (columnType === 'identity') props.mandatory = true;
      const length = sizing.fixedLength ?? columnLength;
      const scale = sizing.fixedScale ?? columnScale;
      if (sizing.length || sizing.fixedLength !== undefined) {
        if (length !== undefined) props.maxLength = length;
      }
      if (sizing.scale || sizing.fixedScale !== undefined) {
        if (scale !== undefined) props.scale = scale;
      }
    }
    setBusy(true);
    setError('');
    try {
      const written = await execute({ action, targets, props });
      setResult(written);
      try {
        await onWritten(
          targets.map((target) => ({
            resourceId: target.resourceId!,
            tableName: target.tableName,
          })),
        );
      } catch (cause) {
        setError(erMessage('ui.changesSucceededButRefreshingFailed', { value1: String(cause) }));
      }
    } catch (cause) {
      setError(String(cause));
    } finally {
      setBusy(false);
    }
  }
  return (
    <Modal
      open
      title={tableBatchLabels[action]}
      width={760}
      onCancel={() => {
        if (!busy) onClose();
      }}
      onOk={() => void submit()}
      okText={erText('ui.confirmChanges')}
      confirmLoading={busy}
      okButtonProps={{ disabled: !!result || !selected.length }}
    >
      <Alert
        type="info"
        message={
          metadata
            ? erText(
                'ui.onlySelectedPublishedMetadataPropertiesWillBeChangedOtherPropertiesRetainTheir',
              )
            : erText('ui.onlyDraftsAreChangedAddingAnExistingColumnDoesNotOverwriteIt')
        }
      />
      {error && <Alert type="warning" message={error} />}
      {action !== 'tableProps' && (
        <Input
          aria-label={erText('ui.columnName')}
          placeholder={erText('ui.columnName')}
          value={columnName}
          onChange={(event) => setColumnName(event.target.value.toUpperCase())}
        />
      )}
      {action === 'addColumn' && (
        <>
          <Select<string>
            aria-label={erText('ui.columnType')}
            value={columnType}
            disabled={busy || !!result}
            options={DATABASE_FIELD_TYPE_OPTIONS.map(({ value, label }) => ({
              value,
              label: erFieldTypeLabel(value) ?? label,
            }))}
            style={{ width: 180 }}
            onChange={(value) => {
              setColumnType(value);
              setColumnLength(undefined);
              setColumnScale(undefined);
            }}
          />
          <InputNumber
            aria-label={erText('ui.columnLength')}
            placeholder={erText('ui.length')}
            min={1}
            precision={0}
            disabled={!sizing.length || busy || !!result}
            value={sizing.fixedLength ?? columnLength ?? null}
            onChange={(value) => setColumnLength(value ?? undefined)}
          />
          <InputNumber
            aria-label={erText('ui.columnDecimalPlaces')}
            placeholder={erText('ui.decimalPlaces')}
            min={0}
            precision={0}
            disabled={!sizing.scale || busy || !!result}
            value={sizing.fixedScale ?? columnScale ?? null}
            onChange={(value) => setColumnScale(value ?? undefined)}
          />
        </>
      )}
      {metadata && (
        <>
          <Select
            aria-label={erText('ui.propertyToChange')}
            value={property}
            onChange={setProperty}
            options={(action === 'tableProps' ? tableFields() : columnFields()).map(
              ([value, label]) => ({ value: value!, label: label! }),
            )}
            style={{ width: 180 }}
          />
          <Input
            aria-label={erText('ui.newPropertyValue')}
            disabled={clear}
            value={value}
            onChange={(event) => setValue(event.target.value)}
            placeholder={erText('ui.newValueUseTrueFalseForBooleanProperties')}
          />
          <Checkbox checked={clear} onChange={(event) => setClear(event.target.checked)}>
            {erText('ui.clearThisProperty')}
          </Checkbox>
        </>
      )}
      <Table
        rowKey="key"
        size="small"
        dataSource={eligible}
        pagination={{ pageSize: 10 }}
        rowSelection={{
          selectedRowKeys: selected,
          preserveSelectedRowKeys: true,
          onChange: (keys) => setSelected(keys.map(String)),
          getCheckboxProps: () => ({ disabled: busy || !!result }),
        }}
        columns={[
          { title: erText('ui.database'), dataIndex: 'resourceId' },
          { title: erText('ui.table'), dataIndex: 'tableName' },
          { title: erText('ui.description'), dataIndex: 'label' },
        ]}
      />
      {result !== undefined && <pre role="status">{JSON.stringify(result, null, 2)}</pre>}
    </Modal>
  );
}
