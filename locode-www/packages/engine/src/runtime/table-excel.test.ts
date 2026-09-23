import { describe, expect, it } from 'vitest';
import ExcelJS from 'exceljs';
import { buildTableExcel } from './table-excel';

describe('table Excel export', () => {
  it('round-trips merged headers, numeric totals and compact table styles', async () => {
    const months = Array.from({ length: 12 }, (_, i) => ({
      rowId: `month-${i + 1}`,
      month: `${i + 1}月`,
      received: 1234,
      accepted: 0,
    }));
    const bytes = await buildTableExcel({
      filename: '统计.xlsx',
      columns: [
        { title: '月份', dataIndex: 'month', width: 76 },
        {
          title: '完整的行政审批业务名称',
          children: [
            { title: '收件', dataIndex: 'received', width: 48 },
            { title: '受理', dataIndex: 'accepted', width: 48 },
          ],
        },
      ],
      rows: [...months, { rowId: 'total', month: '合计', received: 14808, accepted: 0 }],
    });
    const workbook = new ExcelJS.Workbook();
    await workbook.xlsx.load(bytes);
    const sheet = workbook.worksheets[0]!;
    expect(sheet.rowCount).toBe(15);
    expect(sheet.model.merges).toEqual(expect.arrayContaining(['A1:A2', 'B1:C1']));
    expect(sheet.getCell('B1').value).toBe('完整的行政审批业务名称');
    expect(sheet.getCell('B1').note).toBe('完整的行政审批业务名称');
    expect(sheet.getCell('B3').value).toBe(1234);
    expect(sheet.getCell('B3').numFmt).toBe('#,##0');
    expect(sheet.getCell('C3').value).toBe(0);
    expect(sheet.getCell('B15').value).toBe(14808);
    for (const address of ['A15', 'B15', 'C15']) {
      expect(sheet.getCell(address).font.color?.argb).toBe('FFFA8C16');
      expect(sheet.getCell(address).font.bold).toBe(true);
    }
    expect(sheet.getCell('A3').font.bold).toBe(true);
    expect(sheet.getRow(3).height).toBe(21.75);
    expect(sheet.views[0]).toMatchObject({ state: 'frozen', xSplit: 1, ySplit: 2 });
  });

  it('keeps formula-like backend text as text and rejects empty exports', async () => {
    const bytes = await buildTableExcel({
      filename: 'test',
      columns: [{ title: '=1+1', dataIndex: 'v' }],
      rows: [{ v: '=HYPERLINK("https://example.com")' }],
    });
    const workbook = new ExcelJS.Workbook();
    await workbook.xlsx.load(bytes);
    expect(workbook.worksheets[0]!.getCell('A2').type).toBe(ExcelJS.ValueType.String);
    await expect(buildTableExcel({ filename: 'empty', columns: [], rows: [] })).rejects.toThrow(
      '没有可导出的数据',
    );
  });
});
