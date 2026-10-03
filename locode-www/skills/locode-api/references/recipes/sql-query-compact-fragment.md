# SQL Query Compact Fragment

Use this for the common case where a fragment is enabled when one parameter is non-empty.

## Syntax

```sql
[param-descriptor| sql fragment]
```

Examples:

```sql
[userName:(like)userNameLike| and u.user_name like :userNameLike]
[loginName:name| and u.login_name = :name]
[status| and u.status is not null]
[:status| and u.status = :status]
```

- `[userName:(like)userNameLike| ... :userNameLike]`: if configured source `userName` is non-empty,
  pretreat it with `like` and bind the distinct SQL alias `:userNameLike`.
- `[loginName:name| ... :name]`: if `loginName` is non-empty, bind it as SQL param `name`.
- `[status| ...]`: if `status` is non-empty, enable a fixed SQL fragment without adding a param.
- `[:status| ... :status]`: if `status` is non-empty, bind it as `:status`.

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
