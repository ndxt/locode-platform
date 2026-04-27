import { describe, it, expect } from 'vitest';
import {
  TABLE_STATE_PRESET,
  SELECT_OPTIONS_PRESET,
  BUILTIN_STATE_PRESETS,
  buildPresetFromTemplate,
  getDefaultSelectedFieldKeys,
  type StatePresetTemplate,
  type ContextValueSchema,
} from '../contracts/page/state-presets';

describe('state-presets', () => {
  describe('TABLE_STATE_PRESET', () => {
    it('has the correct id and field count', () => {
      expect(TABLE_STATE_PRESET.id).toBe('table-state');
      expect(TABLE_STATE_PRESET.fields).toHaveLength(6);
    });

    it('uses pageNo/totalRows naming in pagination', () => {
      const pagination = TABLE_STATE_PRESET.fields.find((f) => f.key === 'pagination');
      expect(pagination).toBeDefined();
      const props = pagination!.schema.properties ?? {};
      expect(props.pageNo).toBeDefined();
      expect(props.totalRows).toBeDefined();
      expect(props['current']).toBeUndefined();
      expect(props['total']).toBeUndefined();
      expect(pagination!.defaultValue).toEqual({ pageNo: 1, pageSize: 10, totalRows: 0 });
    });

    it('defaults all table state fields on', () => {
      const defaults = getDefaultSelectedFieldKeys(TABLE_STATE_PRESET);
      expect(defaults.has('loading')).toBe(true);
      expect(defaults.has('pagination')).toBe(true);
      expect(defaults.has('selectedRowKeys')).toBe(true);
      expect(defaults.has('selectedRows')).toBe(true);
      expect(defaults.has('sorter')).toBe(true);
      expect(defaults.has('tableData')).toBe(true);
    });

    it('marks selectedRows and tableData as injectRowSchema', () => {
      const selectedRows = TABLE_STATE_PRESET.fields.find((f) => f.key === 'selectedRows');
      const tableData = TABLE_STATE_PRESET.fields.find((f) => f.key === 'tableData');
      expect(selectedRows?.injectRowSchema).toBe(true);
      expect(tableData?.injectRowSchema).toBe(true);
    });
  });

  describe('SELECT_OPTIONS_PRESET', () => {
    it('has the correct id', () => {
      expect(SELECT_OPTIONS_PRESET.id).toBe('select-options');
    });

    it('does not require row schema', () => {
      expect(SELECT_OPTIONS_PRESET.requiresRowSchema).toBe(false);
    });

    it('options field has value+label item schema', () => {
      const options = SELECT_OPTIONS_PRESET.fields.find((f) => f.key === 'options');
      expect(options?.schema.kind).toBe('array');
      const itemProps = options?.schema.items?.properties ?? {};
      expect(itemProps.value).toBeDefined();
      expect(itemProps.label).toBeDefined();
      expect(itemProps.value.required).toBe(true);
      expect(itemProps.label.required).toBe(true);
    });
  });

  describe('BUILTIN_STATE_PRESETS', () => {
    it('contains both presets', () => {
      expect(BUILTIN_STATE_PRESETS).toHaveLength(2);
      const ids = BUILTIN_STATE_PRESETS.map((p) => p.id);
      expect(ids).toContain('table-state');
      expect(ids).toContain('select-options');
    });
  });

  describe('buildPresetFromTemplate', () => {
    it('builds a preset with only selected fields', () => {
      const selected = new Set(['loading', 'tableData']);
      const result = buildPresetFromTemplate(TABLE_STATE_PRESET, selected);

      expect(result.defaultValue).toEqual({
        loading: false,
        tableData: [],
      });
      expect(result.schema.kind).toBe('object');
      expect(Object.keys(result.schema.properties ?? {})).toEqual(['loading', 'tableData']);
    });

    it('injects row schema into injectRowSchema fields', () => {
      const rowSchema: ContextValueSchema = {
        kind: 'object',
        properties: {
          id: { kind: 'number' },
          name: { kind: 'string' },
        },
      };
      const selected = new Set(['tableData', 'selectedRows']);
      const result = buildPresetFromTemplate(TABLE_STATE_PRESET, selected, rowSchema);

      const tableDataSchema = result.schema.properties?.tableData;
      expect(tableDataSchema?.kind).toBe('array');
      expect(tableDataSchema?.items?.kind).toBe('object');
      expect(tableDataSchema?.items?.properties?.id?.kind).toBe('number');
      expect(tableDataSchema?.items?.properties?.name?.kind).toBe('string');
      expect(result.schema.typeRef).toEqual(
        expect.objectContaining({
          kind: 'component-state',
          id: 'table-state',
          fields: ['tableData', 'selectedRows'],
        }),
      );

      const selectedRowsSchema = result.schema.properties?.selectedRows;
      expect(selectedRowsSchema?.items?.kind).toBe('object');
    });

    it('does not inject row schema into non-injectRowSchema fields', () => {
      const rowSchema: ContextValueSchema = {
        kind: 'object',
        properties: { id: { kind: 'number' } },
      };
      const selected = new Set(['loading', 'pagination']);
      const result = buildPresetFromTemplate(TABLE_STATE_PRESET, selected, rowSchema);

      expect(result.schema.properties?.loading?.kind).toBe('boolean');
      expect(result.schema.properties?.pagination?.kind).toBe('object');
    });

    it('returns empty result when no fields selected', () => {
      const result = buildPresetFromTemplate(TABLE_STATE_PRESET, new Set());
      expect(result.defaultValue).toEqual({});
      expect(Object.keys(result.schema.properties ?? {})).toEqual([]);
    });

    it('works for select-options without rowSchema', () => {
      const selected = new Set(['options', 'loading']);
      const result = buildPresetFromTemplate(SELECT_OPTIONS_PRESET, selected);

      expect(result.defaultValue).toEqual({ options: [], loading: false });
      expect(result.schema.properties?.options?.kind).toBe('array');
      expect(result.schema.properties?.loading?.kind).toBe('boolean');
    });
  });

  describe('getDefaultSelectedFieldKeys', () => {
    it('returns only defaultOn fields', () => {
      const keys = getDefaultSelectedFieldKeys(TABLE_STATE_PRESET);
      expect(keys.size).toBe(6);
      for (const field of TABLE_STATE_PRESET.fields) {
        if (field.defaultOn) {
          expect(keys.has(field.key)).toBe(true);
        } else {
          expect(keys.has(field.key)).toBe(false);
        }
      }
    });
  });
});
