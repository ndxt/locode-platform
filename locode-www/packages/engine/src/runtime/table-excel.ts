export interface ExcelTableColumn {
  title: string;
  dataIndex?: string;
  width?: number;
  children?: ExcelTableColumn[];
}

export interface ExcelTableExport {
  columns: ExcelTableColumn[];
  rows: Record<string, unknown>[];
  filename: string;
  sheetName?: string;
  rowKey?: string;
  totalRowKey?: string;
}

/** Export a snapshot of the displayed table, preserving grouped headers and numeric cells. */
export async function buildTableExcel(input: ExcelTableExport): Promise<ArrayBuffer> {
  if (!input.columns.length || !input.rows.length) throw new Error('没有可导出的数据');
  const { default: ExcelJS } = await import('exceljs');
  const workbook = new ExcelJS.Workbook();
  const sheetName = (input.sheetName || '统计数据').replace(/[\\/*?:\[\]]/g, '_').slice(0, 31);
  const sheet = workbook.addWorksheet(sheetName || '统计数据');
  const depthOf = (columns: ExcelTableColumn[]): number =>
    Math.max(
      ...columns.map((column) => (column.children?.length ? 1 + depthOf(column.children) : 1)),
    );
  const depth = depthOf(input.columns);
  const leaves: ExcelTableColumn[] = [];
  const headers: { row: number; column: number; title: string }[] = [];
  const addHeaders = (columns: ExcelTableColumn[], row: number) => {
    for (const column of columns) {
      const start = leaves.length + 1;
      headers.push({ row, column: start, title: column.title });
      if (column.children?.length) {
        addHeaders(column.children, row + 1);
        if (leaves.length > start) sheet.mergeCells(row, start, row, leaves.length);
      } else {
        leaves.push(column);
        if (row < depth) sheet.mergeCells(row, start, depth, start);
      }
    }
  };
  addHeaders(input.columns, 1);
  leaves.forEach((column, i) => {
    sheet.getColumn(i + 1).width = Math.max(4, ((column.width || 80) - 5) / 7);
  });
  const border = { style: 'thin' as const, color: { argb: 'FFF0F0F0' } };
  for (let row = 1; row <= depth + input.rows.length; row++) {
    const isHeader = row <= depth;
    const record = isHeader ? undefined : input.rows[row - depth - 1];
    const isTotal = record?.[input.rowKey || 'rowId'] === (input.totalRowKey || 'total');
    sheet.getRow(row).height = isHeader ? 28.5 : 21.75;
    for (let col = 1; col <= leaves.length; col++) {
      const cell = sheet.getCell(row, col);
      cell.font = {
        name: '微软雅黑',
        size: 10.5,
        bold: isHeader || col === 1 || isTotal,
        color: { argb: isTotal ? 'FFFA8C16' : 'FF000000' },
      };
      cell.alignment = { horizontal: 'center', vertical: 'middle', wrapText: false };
      cell.border = { top: border, bottom: border, left: border, right: border };
      if (isHeader)
        cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFFAFAFA' } };
      if (record) {
        const value = record[leaves[col - 1]!.dataIndex || ''];
        // Assign strings as strings, never formulas derived from user or backend content.
        cell.value =
          typeof value === 'number' && Number.isFinite(value) ? value : String(value ?? '');
        if (typeof value === 'number') cell.numFmt = '#,##0';
      }
    }
  }
  for (const header of headers) {
    const cell = sheet.getCell(header.row, header.column);
    cell.value = header.title;
    cell.note = header.title;
  }
  sheet.views = [{ state: 'frozen', xSplit: 1, ySplit: depth }];
  sheet.pageSetup = { orientation: 'landscape', fitToPage: true, fitToWidth: 1, fitToHeight: 0 };
  sheet.pageSetup.printTitlesRow = `1:${depth}`;
  const bytes = await workbook.xlsx.writeBuffer();
  return Uint8Array.from(new Uint8Array(bytes)).buffer;
}

export async function exportTableExcel(input: ExcelTableExport): Promise<void> {
  const buffer = await buildTableExcel(input);
  const url = URL.createObjectURL(
    new Blob([buffer], {
      type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    }),
  );
  const link = document.createElement('a');
  link.href = url;
  link.download = input.filename.replace(/[\\/:*?"<>|]/g, '_').replace(/(?:\.xlsx)?$/i, '.xlsx');
  link.style.display = 'none';
  document.body.appendChild(link);
  try {
    link.click();
  } finally {
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 30_000);
  }
}
