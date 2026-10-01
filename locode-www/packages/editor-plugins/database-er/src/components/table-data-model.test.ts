import { describe, expect, it } from 'vitest';
import type { ColumnDef } from '../types';
import {
  buildTableDataValues,
  createTableDataForm,
  resolveTableDataValue,
  tableDataColumnError,
  tableDataPrimaryKey,
  tableDataRequired,
  tableDataGenerated,
  tableDataValueKind,
  tableDataDateTimeInput,
  tableDataMutationUncertain,
} from './table-data-model';

const columns: ColumnDef[] = [
  { name: 'ID', propertyName: 'id', type: 'bigint', isPrimaryKey: true, autoIncrement: true },
  { name: 'NAME', propertyName: 'name', type: 'varchar', label: '名称', notNull: true, length: 10 },
  { name: 'AMOUNT', propertyName: 'amount', type: 'decimal', scale: 2, defaultValue: '0' },
  { name: 'NOTE', propertyName: 'note', type: 'text' },
];

describe('table data model', () => {
  it('omits default/generated fields and distinguishes null from an empty text value', () => {
    const form = createTableDataForm(columns);
    form.name = { mode: 'value', text: '测试' };
    form.note = { mode: 'value', text: '' };
    expect(buildTableDataValues(columns, form)).toEqual({
      values: { name: '测试', note: '' },
      errors: {},
    });
    form.note = { mode: 'null', text: '' };
    expect(buildTableDataValues(columns, form).values.note).toBeNull();
  });

  it('validates required/null/length instead of submitting an invalid create', () => {
    const form = createTableDataForm(columns);
    expect(buildTableDataValues(columns, form).errors.name).toBe('此字段必填');
    form.name = { mode: 'default', text: '' };
    expect(buildTableDataValues(columns, form).errors.name).toBe('此字段必填');
    form.name = { mode: 'null', text: '' };
    expect(buildTableDataValues(columns, form).errors.name).toBe('此字段不能为空');
    form.name = { mode: 'value', text: '12345678901' };
    expect(buildTableDataValues(columns, form).errors.name).toContain('10');
  });

  it('builds a partial update and preserves decimal precision and untouched values', () => {
    const row = {
      id: '9223372036854775807',
      name: '原名称',
      amount: '999999999999999999.00',
      note: null,
    };
    const form = createTableDataForm(columns, row);
    form.id = { mode: 'value', text: '123' };
    form.amount = { mode: 'value', text: '999999999999999999.01' };
    expect(buildTableDataValues(columns, form, row)).toEqual({
      values: { amount: '999999999999999999.01' },
      errors: {},
    });
    expect(tableDataPrimaryKey(columns, row)).toEqual({ keys: { id: '9223372036854775807' } });
  });

  it('keeps composite primary keys under property names and never rounds them', () => {
    const keys: ColumnDef[] = [
      { name: 'TENANT_CODE', propertyName: 'tenantCode', type: 'varchar', isPrimaryKey: true },
      { name: 'ROW_ID', propertyName: 'rowId', type: 'bigint', isPrimaryKey: true },
    ];
    expect(
      tableDataPrimaryKey(keys, { TENANT_CODE: 'tenant', ROW_ID: '9007199254740993' }),
    ).toEqual({ keys: { tenantCode: 'tenant', rowId: '9007199254740993' } });
    expect(
      tableDataPrimaryKey(keys, { TENANT_CODE: 'tenant', ROW_ID: Number('9007199254740993') })
        .error,
    ).toContain('精确表示');
    expect(tableDataPrimaryKey(keys, { ROW_ID: 12 }).error).toContain('缺失');
    expect(tableDataPrimaryKey([], {}).error).toContain('没有主键');
  });

  it('uses exact fields then unique case-insensitive fallback, rejecting ambiguous aliases', () => {
    const column: ColumnDef = { name: 'USER_ID', propertyName: 'userId', type: 'bigint' };
    expect(resolveTableDataValue(column, { userId: '1', USER_ID: '2' }).value).toBe('1');
    expect(resolveTableDataValue(column, { userid: '3' }).value).toBe('3');
    expect(resolveTableDataValue(column, { USERID: '4', userid: '5' })).toEqual({
      found: false,
      ambiguous: true,
    });
    expect(tableDataColumnError([{ ...column }, { ...column, name: 'ANOTHER' }])).toContain('重复');
  });

  it('supports booleans, JSON, dates and validates malformed numeric input', () => {
    const fields: ColumnDef[] = [
      { name: 'enabled', type: 'boolean' },
      { name: 'config', type: 'json' },
      { name: 'amount', type: 'numeric', scale: 2 },
      { name: 'date', type: 'date' },
    ];
    const form = createTableDataForm(fields);
    form.enabled = { mode: 'value', text: 'false' };
    form.config = { mode: 'value', text: '{"x":1}' };
    form.amount = { mode: 'value', text: '123.45' };
    form.date = { mode: 'value', text: '2026-09-22' };
    expect(buildTableDataValues(fields, form)).toEqual({
      values: { enabled: false, config: '{"x":1}', amount: '123.45', date: '2026-09-22' },
      errors: {},
    });
    form.config.text = '{';
    form.amount.text = '123.456';
    form.date.text = 'yesterday';
    expect(Object.keys(buildTableDataValues(fields, form).errors)).toEqual([
      'config',
      'amount',
      'date',
    ]);
  });

  it('keeps unchanged date and JSON representations out of updates', () => {
    const fields: ColumnDef[] = [
      { name: 'date', type: 'date' },
      { name: 'json', type: 'json' },
    ];
    const row = { date: '2026-09-22T00:00:00Z', json: { nested: true } };
    expect(buildTableDataValues(fields, createTableDataForm(fields, row), row)).toEqual({
      values: {},
      errors: {},
    });
  });

  it('validates JSON while retaining text and large numeric literals for the scalar JDBC contract', () => {
    const fields: ColumnDef[] = [{ name: 'config', type: 'json' }];
    const json = '{"id":9007199254740993}';
    expect(buildTableDataValues(fields, { config: { mode: 'value', text: json } }).values).toEqual({
      config: json,
    });
  });

  it('does not infer arbitrary generation rules or evaluate database default expressions', () => {
    expect(
      tableDataRequired({ name: 'id', type: 'varchar', notNull: true, autoCreateRule: 'C' }),
    ).toBe(false);
    expect(
      tableDataRequired({ name: 'id', type: 'varchar', notNull: true, autoCreateRule: 'N' }),
    ).toBe(true);
    const fields: ColumnDef[] = [
      { name: 'created', type: 'timestamp', defaultValue: 'CURRENT_TIMESTAMP' },
    ];
    expect(buildTableDataValues(fields, createTableDataForm(fields))).toEqual({
      values: {},
      errors: {},
    });
    expect(tableDataValueKind({ name: 'file', type: 'BLOB' })).toBe('binary');
  });

  it('honors semantic integer/boolean types and converts datetime-local without shifting time zones', () => {
    expect(tableDataValueKind({ name: 'id', type: 'NUMBER', fieldType: 'long' })).toBe('integer');
    expect(tableDataValueKind({ name: 'id', type: 'NUMBER', scale: 0 })).toBe('integer');
    expect(tableDataValueKind({ name: 'enabled', type: 'TINYINT', fieldType: 'boolean' })).toBe(
      'boolean',
    );
    expect(tableDataDateTimeInput('2026-09-22 08:20:00+08:00')).toBe('2026-09-22T08:20:00');
    const fields: ColumnDef[] = [{ name: 'occurred', type: 'TIMESTAMP' }];
    expect(
      buildTableDataValues(fields, { occurred: { mode: 'value', text: '2026-09-22T08:20' } })
        .values,
    ).toEqual({ occurred: '2026-09-22 08:20:00' });
  });

  it('uses new logical types for binary guards, dates, decimals and generated identity fields', () => {
    for (const fieldType of ['bytes', 'file'])
      expect(tableDataValueKind({ name: 'VALUE', type: fieldType, fieldType })).toBe('binary');
    for (const fieldType of ['decimal', 'money', 'float', 'double'])
      expect(tableDataValueKind({ name: 'VALUE', type: fieldType, fieldType })).toBe('decimal');
    expect(tableDataValueKind({ name: 'VALUE', type: 'VARCHAR', fieldType: 'datetime' })).toBe(
      'datetime',
    );
    expect(tableDataValueKind({ name: 'VALUE', type: 'VARCHAR', fieldType: 'date' })).toBe('date');
    expect(tableDataValueKind({ name: 'VALUE', type: 'VARCHAR', fieldType: 'object' })).toBe(
      'json',
    );
    const identity = { name: 'ID', type: 'identity', fieldType: 'identity', isPrimaryKey: true };
    expect(tableDataValueKind(identity)).toBe('integer');
    expect(tableDataGenerated(identity)).toBe(true);
    expect(tableDataRequired(identity)).toBe(false);
    expect(buildTableDataValues([identity], createTableDataForm([identity]))).toEqual({
      values: {},
      errors: {},
    });
  });

  it('identifies ambiguous write outcomes separately from explicit validation failures', () => {
    expect(tableDataMutationUncertain(new Error('网络超时'))).toBe(true);
    expect(tableDataMutationUncertain({ status: 503 })).toBe(true);
    expect(tableDataMutationUncertain({ status: 611 })).toBe(false);
    expect(
      tableDataMutationUncertain({
        status: 611,
        httpStatus: 200,
        businessCode: 611,
        category: 'validation',
      }),
    ).toBe(false);
    expect(tableDataMutationUncertain({ httpStatus: 503, category: 'transient' })).toBe(true);
    expect(tableDataMutationUncertain(new Error('字段名称不能为空'))).toBe(false);
  });
});
