import { describe, expect, it } from 'vitest';
import { buildMonthlyMatrix } from './monthly-matrix';
import { buildTableExcel } from './table-excel';

const options = {
  idField: 'itemId',
  nameField: 'itemName',
  metrics: [{ key: 'count', title: '数量' }],
};

describe('buildMonthlyMatrix', () => {
  it('indexes unordered items, fills months, sums monthly fragments and keeps numeric export values', () => {
    const source = [
      { itemId: 'b', itemName: '乙', monthNo: 2, count: '1200' },
      { itemId: 'a', itemName: '甲', monthNo: 1, count: 3 },
      { itemId: 'b', itemName: '乙', monthNo: 2, count: 34 },
      { itemId: 'b', itemName: '乙', monthNo: 0, count: 999 },
      { itemId: 'a', itemName: '甲', monthNo: 4, count: 'invalid' },
    ];
    const original = structuredClone(source);
    const result = buildMonthlyMatrix(source, options);
    expect(source).toEqual(original);
    expect(result.rows).toHaveLength(13);
    expect(result.rows[0]!.b0_count).toBe(0);
    expect(result.rows[1]!.b0_count).toBe(1234);
    expect(result.rows[1]!.b0_count_display).toBe('1,234');
    expect(result.rows[12]!.b0_count).toBe(1234);
    expect(result.rows[12]!.b1_count).toBe(3);
    expect(result.exportColumns[1]).toMatchObject({
      title: '乙',
      children: [{ dataIndex: 'b0_count' }],
    });
  });

  it('uses server totals once, including zero, and falls back only for groups without totals', () => {
    const result = buildMonthlyMatrix(
      {
        objList: [
          { itemId: 'a', itemName: '甲', monthNo: 1, count: 7 },
          { itemId: 'b', itemName: '乙', monthNo: 1, count: 4 },
          { itemId: 'a', itemName: '甲', monthNo: 13, count: 0 },
        ],
      },
      options,
    );
    expect(result.rows[12]!.b0_count).toBe(0);
    expect(result.rows[12]!.b1_count).toBe(4);
    expect(result.rows[0]!.b0_count).toBe(7);
  });

  it('handles empty and invalid month responses', () => {
    expect(buildMonthlyMatrix(null, options).rows).toHaveLength(13);
    const result = buildMonthlyMatrix(
      [
        { itemId: 'x', monthNo: 1.5, count: 9 },
        { monthNo: 1, count: 99 },
      ],
      options,
    );
    expect(result.exportColumns).toHaveLength(2);
    expect(result.rows[12]!.b0_count).toBe(0);
  });

  it('writes numeric Excel cells with grouped headers and the same total', async () => {
    const result = buildMonthlyMatrix(
      [{ itemId: 'a', itemName: '项目甲', monthNo: 1, count: 1234 }],
      options,
    );
    const buffer = await buildTableExcel({
      columns: result.exportColumns,
      rows: result.rows,
      filename: 'matrix.xlsx',
    });
    const { default: ExcelJS } = await import('exceljs');
    const workbook = new ExcelJS.Workbook();
    await workbook.xlsx.load(buffer);
    const sheet = workbook.worksheets[0]!;
    expect(sheet.getCell('B1').value).toBe('项目甲');
    expect(sheet.getCell('B3').value).toBe(1234);
    expect(sheet.getCell('B15').value).toBe(1234);
  });
});
