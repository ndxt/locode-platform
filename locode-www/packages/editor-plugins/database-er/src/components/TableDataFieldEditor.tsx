import { erText, useErLocale } from '../i18n';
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
  useErLocale();
  const key = tableDataFieldKey(column);
  const kind = tableDataValueKind(column);
  return (
    <div className="er-table-data__field-editor" onKeyDown={onKeyDown}>
      <select
        aria-label={erText('ui.valueMode', { value1: key })}
        value={value.mode}
        disabled={disabled}
        onChange={(event) =>
          onChange({ ...value, mode: event.target.value as TableDataFieldValue['mode'] })
        }
      >
        <option value="value">{erText('ui.enterValue')}</option>
        {!column.notNull && !column.isPrimaryKey && (
          <option value="null">{erText('ui.nullNULL')}</option>
        )}
        <option value="default">
          {!isNew
            ? erText('ui.keepOriginalValue')
            : column.defaultValue !== undefined && column.defaultValue !== ''
              ? erText('ui.useDefaultValue')
              : tableDataGenerated(column)
                ? erText('ui.generateAutomatically')
                : erText('ui.notSet')}
        </option>
      </select>
      {value.mode === 'value' &&
        (kind === 'boolean' ? (
          <select
            aria-label={erText('ui.value', { value1: key })}
            value={value.text}
            disabled={disabled}
            autoFocus
            onChange={(event) => onChange({ ...value, text: event.target.value })}
          >
            <option value="">{erText('ui.select')}</option>
            <option value="true">{erText('ui.yesTrue')}</option>
            <option value="false">{erText('ui.noFalse')}</option>
          </select>
        ) : expanded && (kind === 'json' || kind === 'text') ? (
          <Input.TextArea
            aria-label={erText('ui.value', { value1: key })}
            value={value.text}
            disabled={disabled}
            autoFocus
            autoSize={{ minRows: 6, maxRows: 18 }}
            aria-invalid={Boolean(error)}
            onChange={(event) => onChange({ ...value, text: event.target.value })}
          />
        ) : (
          <Input
            aria-label={erText('ui.value', { value1: key })}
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
