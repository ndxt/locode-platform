# SQL Query Permission Anchor

Use this when external data-scope filters must be inserted into SQL.

## Parameter-Driven SQL Anchor

```sql
{required table_name alias}
```

Example:

```sql
select u.user_code, u.user_name
from users u
where 1=1
{required users u}
```

- The anchor is interpreted by backend data-power translation.
- `required` is optional. When present and no external filter matches, backend inserts a denying
  condition.
- This anchor belongs inside `querySql`, usually in the `where` section.

## Do Not Confuse With `extraFilters`

- `querySql` permission anchor: `{users u}` or `{required users u}`.
- Gateway `extraFilters`: node config map that replaces literal `{condition}` with generated
  filter SQL.

Only use `extraFilters` when the API intentionally passes a Gateway filter map. For normal
permission control, keep the `{table alias}` anchor in `querySql`.
