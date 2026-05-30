import type { AdminHostAction, AdminPageActionContribution, AdminPageListData } from '../types';

export type AdminPageContentState =
  | { kind: 'empty'; title: string; description: string }
  | { kind: 'loading'; title: string; description: string }
  | { kind: 'error'; title: string; description: string }
  | { kind: 'list'; data: AdminPageListData };

interface AdminPageContentShellProps {
  state: AdminPageContentState;
  rowActions?: AdminPageActionContribution[] | undefined;
  onRowAction?: ((action: AdminHostAction, row: Record<string, unknown>) => void) | undefined;
}

function formatCellValue(value: unknown): string {
  if (value === null || value === undefined) {
    return '-';
  }
  if (typeof value === 'string' || typeof value === 'number' || typeof value === 'boolean') {
    return String(value);
  }
  return JSON.stringify(value);
}

export function isAdminPageListData(value: unknown): value is AdminPageListData {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    return false;
  }
  const record = value as Partial<AdminPageListData>;
  return (
    Array.isArray(record.columns) && Array.isArray(record.rows) && typeof record.total === 'number'
  );
}

export function AdminPageContentShell({
  state,
  rowActions = [],
  onRowAction,
}: AdminPageContentShellProps) {
  if (state.kind === 'empty' || state.kind === 'loading' || state.kind === 'error') {
    return (
      <section className={`admin-content admin-content--${state.kind}`}>
        <strong>{state.title}</strong>
        <p>{state.description}</p>
      </section>
    );
  }

  const { data } = state;
  const hasRowActions = rowActions.length > 0;

  return (
    <section className="admin-content admin-content--list">
      <div className="admin-content__heading">
        <div>
          <strong>{data.title}</strong>
          <p>{data.description}</p>
        </div>
        <span>{data.mock ? 'Mock 数据' : '真实数据'}</span>
      </div>
      <div className="admin-content__table-wrap">
        <table className="admin-content__table">
          <thead>
            <tr>
              {data.columns.map((column) => (
                <th key={column.key} style={column.width ? { width: column.width } : undefined}>
                  {column.label}
                </th>
              ))}
              {hasRowActions ? <th className="admin-content__actions-cell">操作</th> : null}
            </tr>
          </thead>
          <tbody>
            {data.rows.map((row, index) => (
              <tr key={typeof row.id === 'string' ? row.id : index}>
                {data.columns.map((column) => (
                  <td key={column.key}>{formatCellValue(row[column.key])}</td>
                ))}
                {hasRowActions ? (
                  <td className="admin-content__row-actions">
                    {rowActions.map((item) => (
                      <button
                        key={item.action}
                        type="button"
                        className={
                          item.variant ? `admin-content__row-action--${item.variant}` : undefined
                        }
                        onClick={() => onRowAction?.(item.action, row)}
                      >
                        {item.label}
                      </button>
                    ))}
                  </td>
                ) : null}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="admin-content__footer">
        <span>共 {data.total} 条</span>
        <span>{data.hostNamespace}</span>
      </div>
    </section>
  );
}
