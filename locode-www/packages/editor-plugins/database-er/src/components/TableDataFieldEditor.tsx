import React from 'react';
import { Input } from 'antd';
import type { ColumnDef } from '../types';
import {
  tableDataDateTimeInput,
  tableDataFieldKey,
  tableDataGenerated,
  tableDataValueKind,
  type TableDataFieldValue,
} from './table-data-model';

export function TableDataFieldEditor({
  column,
  value,
  onChange,
  onKeyDown,
  isNew,
  expanded = false,
  disabled = false,
  error,
}: {
  column: ColumnDef;
  value: TableDataFieldValue;
  onChange: (value: TableDataFieldValue) => void;
  onKeyDown: React.KeyboardEventHandler<HTMLDivElement>;
  isNew: boolean;
  expanded?: boolean;
  disabled?: boolean;
  error?: string | undefined;
}) {
  const key = tableDataFieldKey(column);
  const kind = tableDataValueKind(column);
  return (
    <div className="er-table-data__field-editor" onKeyDown={onKeyDown}>
      <select
        aria-label={`${key} 值方式`}
        value={value.mode}
        disabled={disabled}
        onChange={(event) =>
          onChange({ ...value, mode: event.target.value as TableDataFieldValue['mode'] })
        }
      >
        <option value="value">填写值</option>
        {!column.notNull && !column.isPrimaryKey && <option value="null">空值（NULL）</option>}
        <option value="default">
          {!isNew
            ? '保留原值'
            : column.defaultValue !== undefined && column.defaultValue !== ''
              ? '使用默认值'
              : tableDataGenerated(column)
                ? '自动生成'
                : '不设置'}
        </option>
      </select>
      {value.mode === 'value' &&
        (kind === 'boolean' ? (
          <select
            aria-label={`${key} 值`}
            value={value.text}
            disabled={disabled}
            autoFocus
            onChange={(event) => onChange({ ...value, text: event.target.value })}
          >
            <option value="">请选择</option>
            <option value="true">是（true）</option>
            <option value="false">否（false）</option>
          </select>
        ) : expanded && (kind === 'json' || kind === 'text') ? (
          <Input.TextArea
            aria-label={`${key} 值`}
            value={value.text}
            disabled={disabled}
            autoFocus
            autoSize={{ minRows: 6, maxRows: 18 }}
            aria-invalid={Boolean(error)}
            onChange={(event) => onChange({ ...value, text: event.target.value })}
          />
        ) : (
          <Input
            aria-label={`${key} 值`}
            disabled={disabled}
            autoFocus
            aria-invalid={Boolean(error)}
            type={
              kind === 'datetime'
                ? 'datetime-local'
                : kind === 'date' || kind === 'time'
                  ? kind
                  : 'text'
            }
            step={kind === 'time' || kind === 'datetime' ? 'any' : undefined}
            inputMode={kind === 'integer' ? 'numeric' : kind === 'decimal' ? 'decimal' : 'text'}
            value={
              kind === 'datetime'
                ? tableDataDateTimeInput(value.text)
                : kind === 'date'
                  ? value.text.slice(0, 10)
                  : value.text
            }
            onChange={(event) => onChange({ ...value, text: event.target.value })}
          />
        ))}
      {error && (
        <span role="alert" className="er-table-data__field-error">
          {error}
        </span>
      )}
    </div>
  );
}
