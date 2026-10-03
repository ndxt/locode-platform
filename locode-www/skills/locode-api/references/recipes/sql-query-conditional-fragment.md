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
- A direct unchanged binding may use the same source and SQL name. A pretreatment that changes the
  value must use a distinct SQL alias: final execution merges translated params with configured params
  and rejects a same-name different value.
- Pretreat labels are the backend `QueryUtils` labels, for example `like`, `number`, `dateTime`,
  `splitForIn`, or `inplace`.

## Example

```sql
select u.user_code, u.user_name, u.login_name
from users u
where 1=1
[(userName != null && userName != '')(userName:(like)userNameLike)| and u.user_name like :userNameLike]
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

The condition and source read `userName` from configured `queryParams`; translation adds
`userNameLike` for SQL binding. Do not replace the source key with the alias. Request parameters are
not automatically available because `isAppendRequestParams` defaults to `false`. Gateway request
roots only appear in `queryParams` values.

If an upstream script already supplies a LIKE pattern, bind it directly without `(like)`. Test the
condition against a configured key that exists; missing, null, or empty source values disable this
fragment. Do not apply wildcard pretreatment twice.
