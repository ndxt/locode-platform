# SQL Query Conditional Fragment

Use this when a SQL fragment should be enabled only when a parameter condition is true.

## Syntax

```sql
[(condition)(param-list)| sql fragment]
```

- `condition` is a boolean or numeric expression over the SQL parameter map.
- `param-list` is optional. It lists parameters added to the final SQL execution params when the
  fragment is enabled.
- The SQL fragment can appear anywhere in SQL, including `select`, `from`, `join`, `where`, and
  `order by`.

## Parameter List

```text
sourceParam:(pretreat)sqlParam
```

- `sourceParam` reads from `queryParams`.
- `sqlParam` is the named SQL parameter used as `:sqlParam`.
- If source and SQL names are the same, the source name can be omitted in compact forms.
- Pretreat labels are the backend `QueryUtils` labels, for example `like`, `number`, `dateTime`,
  `splitForIn`, or `inplace`.

## Example

```sql
select u.user_code, u.user_name, u.login_name
from users u
where 1=1
[(userName != null && userName != '')(userName:(like)userName)| and u.user_name like :userName]
[(status != null && status != '')(:status)| and u.status = :status]
```

```json
{
  "queryParams": {
    "userName": { "__type__": "template", "value": "${__request_params.userName}" },
    "status": { "__type__": "template", "value": "${__request_params.status}" }
  }
}
```

The SQL text uses `userName` and `status`; Gateway request roots only appear in `queryParams`.
