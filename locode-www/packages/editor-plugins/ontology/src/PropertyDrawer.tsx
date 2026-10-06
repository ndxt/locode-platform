import { useCurrentLocale } from '@shenbi/i18n/core';
import { ontologyText } from './i18n';
import React, { useEffect, useLayoutEffect, useMemo, useRef } from 'react';
import { Alert, Button, Checkbox } from 'antd';
import { Plus, Settings2, TableProperties, Trash2 } from 'lucide-react';
import {
  DataGrid,
  renderTextEditor,
  type Column,
  type DataGridHandle,
  type RenderEditCellProps,
} from 'react-data-grid';
import 'react-data-grid/lib/styles.css';
import { label, record, rows, type ModelEntry } from './model-graph';
import { patchEntry, propertyTypes, propertyPrecisionError } from './model-edit';
import type { ModelDialog } from './ModelDialogs';

const rowIndex: unique symbol = Symbol('ontology-property-index');
type PropertyRow = ModelEntry & { [rowIndex]: number };
export function PropertyDrawer({
  model,
  objectIndex,
  propertyIndex,
  readOnly,
  onChange,
  onDialog,
  onAdd,
  registerCommit,
}: {
  model: ModelEntry;
  objectIndex: number;
  propertyIndex?: number | undefined;
  readOnly: boolean;
  onChange: (model: object) => void;
  onDialog: (dialog: ModelDialog) => void;
  onAdd: () => void;
  registerCommit: (commit: () => void) => () => void;
}) {
  useCurrentLocale();
  const grid = useRef<DataGridHandle>(null);
  const pending = useRef<(() => void) | undefined>(undefined);
  useLayoutEffect(() => registerCommit(() => pending.current?.()), [registerCommit]);
  const object = rows(model.objects)[objectIndex];
  const properties = useMemo<PropertyRow[]>(
    () => rows(object?.properties).map((item, index) => ({ ...item, [rowIndex]: index })),
    [object?.properties],
  );
  const keys =
    record(object?.key) && Array.isArray(object.key.properties) ? object.key.properties : [];
  useEffect(() => {
    if (propertyIndex === undefined) return;
    const frame = requestAnimationFrame(() => {
      grid.current?.scrollToCell({ rowIdx: propertyIndex, idx: 1 });
      grid.current?.selectCell({ rowIdx: propertyIndex, idx: 1 }, { enableEditor: !readOnly });
    });
    return () => cancelAnimationFrame(frame);
  }, [propertyIndex, objectIndex, readOnly]);
  if (!object) return null;
  const patch = (row: PropertyRow, changes: ModelEntry) => {
    if (!readOnly)
      onChange(patchEntry(model, `objects:${objectIndex}:properties:${row[rowIndex]}`, changes));
  };
  const columns: Column<PropertyRow>[] = [
    {
      key: 'id',
      get name() {
        return ontologyText('propertyDrawer.columns.name.fieldId');
      },
      width: 140,
      frozen: true,
      renderCell: ({ row }) => label(row.id),
    },
    {
      key: 'displayName',
      get name() {
        return ontologyText('propertyDrawer.columns.name.name');
      },
      width: 150,
      editable: !readOnly,
      renderEditCell: renderTextEditor,
    },
    {
      key: 'type',
      get name() {
        return ontologyText('propertyDrawer.columns.name.type');
      },
      width: 110,
      editable: !readOnly,
      renderEditCell: ({ row, onRowChange, onClose }) => (
        <select
          aria-label={ontologyText('propertyDrawer.columns.renderEditCell.aria-label.fieldType')}
          autoFocus
          value={label(row.type)}
          onChange={(event) => onRowChange({ ...row, type: event.target.value }, true)}
          onBlur={() => onClose(true)}
        >
          {[...new Set([...propertyTypes, label(row.type)])].map((type) => (
            <option key={type}>{type}</option>
          ))}
        </select>
      ),
    },
    {
      key: 'required',
      get name() {
        return ontologyText('propertyDrawer.columns.name.required');
      },
      width: 56,
      renderCell: ({ row }) => (
        <Checkbox
          aria-label={ontologyText('fields.requiredAria', { id: label(row.id) })}
          disabled={readOnly}
          checked={row.required === true}
          onChange={(event) => patch(row, { required: event.target.checked })}
        />
      ),
    },
    {
      key: 'key',
      get name() {
        return ontologyText('propertyDrawer.columns.name.primaryKey');
      },
      width: 56,
      renderCell: ({ row }) => (
        <Checkbox
          aria-label={ontologyText('fields.primaryKeyAria', { id: label(row.id) })}
          disabled={readOnly}
          checked={keys.includes(row.id)}
          onChange={(event) =>
            onChange(
              patchEntry(model, `objects:${objectIndex}`, {
                key: {
                  ...(record(object.key) ? object.key : {}),
                  properties: event.target.checked
                    ? [...keys.filter((key) => key !== row.id), row.id]
                    : keys.filter((key) => key !== row.id),
                },
              }),
            )
          }
        />
      ),
    },
    {
      key: 'unit',
      get name() {
        return ontologyText('propertyDrawer.columns.name.unit');
      },
      width: 80,
      editable: !readOnly,
      renderEditCell: renderTextEditor,
    },
    {
      key: 'scale',
      get name() {
        return ontologyText('propertyDrawer.columns.name.precision');
      },
      width: 70,
      editable: (row) => !readOnly && ['number', 'money', 'integer'].includes(label(row.type)),
      renderEditCell: ({ row, onRowChange }) => (
        <input
          aria-label={ontologyText(
            'propertyDrawer.columns.renderEditCell.aria-label.fieldPrecision',
          )}
          autoFocus
          type="number"
          min={0}
          max={18}
          value={typeof row.scale === 'number' ? row.scale : ''}
          onChange={(event) => {
            if (event.target.value === '') {
              onRowChange({ ...row, scale: undefined });
              return;
            }
            const value = Number(event.target.value);
            if (
              Number.isInteger(value) &&
              value >= 0 &&
              value <= 18 &&
              (row.type !== 'integer' || value === 0)
            )
              onRowChange({ ...row, scale: value });
          }}
        />
      ),
    },
    {
      key: 'description',
      get name() {
        return ontologyText('propertyDrawer.columns.name.description');
      },
      width: 220,
      editable: !readOnly,
      renderEditCell: renderTextEditor,
    },
    {
      key: 'config',
      get name() {
        return ontologyText('propertyDrawer.columns.name.settings');
      },
      width: 90,
      renderCell: ({ row }) => (
        <>
          <Button
            aria-label={ontologyText('fields.configureAria', { id: label(row.id) })}
            size="small"
            type="text"
            icon={<Settings2 size={14} />}
            onClick={() =>
              onDialog({
                kind: 'property-config',
                object: objectIndex,
                property: row[rowIndex],
                entry: row,
              })
            }
          />
          <Button
            size="small"
            type="text"
            danger
            disabled={readOnly}
            aria-label={ontologyText('fields.deleteAria', { id: label(row.id) })}
            icon={<Trash2 size={13} />}
            onClick={() =>
              onDialog({ kind: 'delete-property', object: objectIndex, property: row[rowIndex] })
            }
          />
        </>
      ),
    },
  ];
  return (
    <section
      className="ontology-fields-panel ontology-ui"
      aria-label={ontologyText('propertyDrawer.PropertyDrawer.aria-label.fieldEditorPanel')}
    >
      <div className="ontology-fields-heading">
        <TableProperties size={16} />
        <strong>{label(object.displayName) || label(object.id)}</strong>
        <span className="ontology-muted">
          {label(object.id)} · {properties.length}{' '}
          {ontologyText('propertyDrawer.PropertyDrawer.fields')}
        </span>
        <Button size="small" disabled={readOnly} icon={<Plus size={14} />} onClick={onAdd}>
          {ontologyText('propertyDrawer.PropertyDrawer.addField')}
        </Button>
      </div>
      {object.properties !== undefined &&
      (!Array.isArray(object.properties) || !object.properties.every(record)) ? (
        <p role="alert">
          {ontologyText(
            'propertyDrawer.PropertyDrawer.invalidPropertyFormatCorrectItInAdvancedJson',
          )}
        </p>
      ) : (
        <DataGrid
          ref={grid}
          className="ontology-field-grid"
          aria-label={ontologyText('propertyDrawer.PropertyDrawer.aria-label.objectFields')}
          columns={columns.map((column) =>
            !column.renderEditCell
              ? column
              : {
                  ...column,
                  renderEditCell: (props: RenderEditCellProps<PropertyRow>) => (
                    <CellCommitBridge commit={() => props.onClose(true)} pending={pending}>
                      {column.renderEditCell!(props)}
                    </CellCommitBridge>
                  ),
                },
          )}
          rows={properties}
          rowKeyGetter={(row) => row[rowIndex]}
          rowHeight={32}
          headerRowHeight={32}
          onCellKeyDown={(args, event) => {
            if (
              args.mode === 'EDIT' &&
              (event.ctrlKey || event.metaKey) &&
              ['s', 'z', 'y'].includes(event.key.toLowerCase())
            )
              args.onClose(true);
          }}
          onCellClick={(args) => {
            if (!readOnly && args.column.renderEditCell) args.selectCell(true);
          }}
          onRowsChange={(next, { indexes }) => {
            if (readOnly) return;
            let updated = model;
            indexes.forEach((index) => {
              const { [rowIndex]: sourceIndex, ...entry } = next[index]!;
              updated = patchEntry(
                updated,
                `objects:${objectIndex}:properties:${sourceIndex}`,
                entry,
              );
            });
            onChange(updated);
          }}
          rowClass={(row) =>
            row[rowIndex] === propertyIndex ? 'ontology-field-highlight' : undefined
          }
        />
      )}
      {!readOnly && (
        <Button
          type="text"
          className="ontology-add-field"
          icon={<Plus size={13} />}
          onClick={onAdd}
        >
          {properties.length
            ? ontologyText('propertyDrawer.PropertyDrawer.continueAddingFields')
            : ontologyText('propertyDrawer.PropertyDrawer.addTheFirstField')}
        </Button>
      )}
      {properties.some((property) => propertyPrecisionError(property)) && (
        <Alert
          type="warning"
          showIcon
          title={ontologyText('propertyDrawer.PropertyDrawer.title.fieldPrecisionNeedsCorrection')}
          description={properties
            .filter((property) => propertyPrecisionError(property))
            .map((property) => `${label(property.id)}：${propertyPrecisionError(property)}`)
            .join('；')}
        />
      )}
      <div className="ontology-drawer-footer">
        {readOnly
          ? ontologyText('propertyDrawer.PropertyDrawer.thisModelIsReadOnly')
          : ontologyText('propertyDrawer.PropertyDrawer.clickACellToEditEnterConfirmsEsc')}
        <span>
          {ontologyText(
            'propertyDrawer.PropertyDrawer.maintainPrimaryKeyAndRequiredSettingsSeparately',
          )}
        </span>
      </div>
    </section>
  );
}

function CellCommitBridge({
  commit,
  pending,
  children,
}: {
  commit: () => void;
  pending: React.RefObject<(() => void) | undefined>;
  children: React.ReactNode;
}) {
  useCurrentLocale();
  useLayoutEffect(() => {
    pending.current = commit;
    return () => {
      pending.current = undefined;
    };
  }, [commit, pending]);
  return <>{children}</>;
}
