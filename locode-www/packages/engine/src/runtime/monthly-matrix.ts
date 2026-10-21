import type { ExcelTableColumn } from './table-excel';

type Row = Record<string, unknown>;
type MatrixRow = Record<string, string | number>;

export interface MonthlyMatrixOptions {
  idField: string;
  nameField: string;
  metrics: { key: string; title: string }[];
  monthField?: string;
}

function cellStyle(record: MatrixRow, label = false) {
  const total = record.rowId === 'total';
  return {
    style: {
      fontWeight: label || total ? 600 : 400,
      color: total ? '#fa8c16' : undefined,
      whiteSpace: 'nowrap',
      paddingTop: 4,
      paddingBottom: 4,
      lineHeight: '20px',
    },
  };
}

/** Pivot monthly metrics in one indexed pass; month 13 is an optional authoritative total. */
export function buildMonthlyMatrix(
  input: Row[] | { objList?: Row[] } | null | undefined,
  options: MonthlyMatrixOptions,
) {
  const source = Array.isArray(input) ? input : (input?.objList ?? []);
  const { idField, nameField, metrics, monthField = 'monthNo' } = options;
  const groups = new Map<
    unknown,
    { index: number; name: string; months: number[][]; total?: number[] }
  >();
  for (const row of source) {
    const id = row[idField];
    if (id == null) continue;
    let group = groups.get(id);
    if (!group) {
      group = {
        index: groups.size,
        name: String(row[nameField] ?? ''),
        months: Array.from({ length: 12 }, () => metrics.map(() => 0)),
      };
      groups.set(id, group);
    }
    const month = Number(row[monthField]);
    if (!Number.isInteger(month) || month < 1 || month > 13) continue;
    const values = month === 13 ? (group.total ??= metrics.map(() => 0)) : group.months[month - 1];
    metrics.forEach((metric, index) => {
      const value = Number(row[metric.key]);
      if (values) values[index] = (values[index] ?? 0) + (Number.isFinite(value) ? value : 0);
    });
  }
  const firstColumn = {
    title: '月份',
    key: 'monthLabel',
    dataIndex: 'monthLabel',
    width: 76,
    fixed: 'left',
    align: 'center',
    onCell: (row: MatrixRow) => cellStyle(row, true),
  };
  const exportColumns: ExcelTableColumn[] = [{ title: '月份', dataIndex: 'monthLabel', width: 76 }];
  const columns: Record<string, unknown>[] = [firstColumn];
  const rows: MatrixRow[] = Array.from({ length: 12 }, (_, i) => ({
    rowId: `month-${i + 1}`,
    monthLabel: `${i + 1}月`,
  }));
  rows.push({ rowId: 'total', monthLabel: '合计' });
  for (const group of groups.values()) {
    const children = metrics.map((metric, index) => {
      const key = `b${group.index}_${metric.key}`;
      const total =
        group.total?.[index] ?? group.months.reduce((sum, month) => sum + (month[index] ?? 0), 0);
      rows.forEach((row, month) => {
        const value = month === 12 ? total : (group.months[month]?.[index] ?? 0);
        row[key] = value;
        row[`${key}_display`] = value.toLocaleString('en-US');
      });
      return {
        title: metric.title,
        key,
        dataIndex: `${key}_display`,
        width: 48,
        align: 'center',
        onCell: (row: MatrixRow) => cellStyle(row),
      };
    });
    columns.push({
      title: {
        component: 'Tooltip',
        props: { title: group.name, placement: 'top' },
        children: {
          component: 'Typography.Text',
          props: {
            style: {
              display: 'block',
              maxWidth: '100%',
              overflow: 'hidden',
              whiteSpace: 'nowrap',
              textOverflow: 'ellipsis',
              fontWeight: 600,
            },
          },
          children: group.name,
        },
      },
      businessName: group.name,
      key: `business_${group.index}`,
      align: 'center',
      ellipsis: { showTitle: false },
      onHeaderCell: () => ({
        title: undefined,
        style: {
          whiteSpace: 'nowrap',
          overflow: 'hidden',
          textOverflow: 'ellipsis',
          maxWidth: 192,
        },
      }),
      children,
    });
    exportColumns.push({
      title: group.name,
      children: children.map((c) => ({ title: c.title, dataIndex: c.key, width: c.width })),
    });
  }
  return { columns, rows, exportColumns };
}
