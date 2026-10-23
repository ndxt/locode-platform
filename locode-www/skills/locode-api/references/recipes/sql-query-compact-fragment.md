# SQL Query Compact Fragment

Use this for the common case where a fragment is enabled when one parameter is non-empty.

## Syntax

```sql
[param-descriptor| sql fragment]
```

Examples:

```sql
[:name | and u.user_name = :name]
[userName:(like)userNameLike| and u.user_name like :userNameLike]
[loginName:name| and u.login_name = :name]
[status| and u.status is not null]
[:status| and u.status = :status]
```

- `[:name | ... :name]` is the shortest same-name check-and-bind form: enable the fragment
  when `name` is non-empty and bind it as SQL parameter `:name`.
- The single `|` separates the parameter descriptor from the SQL fragment. `:` introduces a
  SQL binding or a source-to-alias mapping; it does not replace `|`.
- `[userName:(like)userNameLike| ... :userNameLike]`: if configured source `userName` is non-empty,
  pretreat it with `like` and bind the distinct SQL alias `:userNameLike`.
- `[loginName:name| ... :name]`: if `loginName` is non-empty, bind it as SQL param `name`.
- `[status| ...]`: only check whether `status` is non-empty; enable the SQL fragment without
  declaring a binding. Use `[:status| ... :status]` when the fragment needs that SQL parameter.
- `[:status| ... :status]`: if `status` is non-empty, bind it as `:status`.

An ordinary enabled fragment is appended as written; the engine does not insert `WHERE` or
`AND`. Supply them in the surrounding SQL or inside the fragment, as in `where 1=1` followed
by `[:name | and u.user_name = :name]`.

## Recommended List Filter Example

```sql
select u.user_code, u.user_name, u.status
from users u
where 1=1
[userName:(like)userNameLike| and u.user_name like :userNameLike]
[:status| and u.status = :status]
order by u.add_time desc
```

```json
{
  "queryParams": {
    "userName": { "__type__": "template", "value": "${__request_params.userName}" },
    "status": { "__type__": "template", "value": "${__request_params.status}" }
  },
  "isAppendRequestParams": false
}
```

Keep the source key `userName` in `queryParams`; the translator generates `userNameLike` only when
the fragment is enabled. Do not configure a different value under the generated alias: the final
parameter merge rejects same-name differences. Missing, null, or empty source values disable the
fragment. Conditions and source names do not read HTTP request values automatically;
`isAppendRequestParams` defaults to `false`. Bind upstream-normalized LIKE patterns directly without
another `(like)` pretreatment.
