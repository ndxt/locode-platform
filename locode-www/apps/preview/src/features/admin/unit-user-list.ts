import {
  extractRows,
  firstQueryString,
  type AdminListCommandParams,
  type AdminListCommandResult,
} from './locode-admin-utils';

/** The organization membership endpoint returns all members without server-side filtering/paging. */
export function queryUnitUsers(
  payload: unknown,
  input: AdminListCommandParams,
): AdminListCommandResult {
  const keyword = firstQueryString(input.query, ['userName', 'keyword'])?.toLocaleLowerCase();
  const rows = extractRows(payload).filter(
    (row) =>
      !keyword ||
      String(row.userName ?? '')
        .toLocaleLowerCase()
        .includes(keyword),
  );
  const pageSize = input.page?.pageSize;
  const offset = (Math.max(1, input.page?.pageNo ?? 1) - 1) * (pageSize ?? 0);
  return {
    rows: pageSize && pageSize > 0 ? rows.slice(offset, offset + pageSize) : rows,
    total: rows.length,
  };
}
