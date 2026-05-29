# SQL Query Compact Fragment

Use this for the common case where a fragment is enabled when one parameter is non-empty.

## Syntax

```sql
[param-descriptor| sql fragment]
```

Examples:

```sql
[:(like)userName| and u.user_name like :userName]
[loginName:name| and u.login_name = :name]
[status| and u.status is not null]
[:status| and u.status = :status]
```

- `[:(like)userName| ... :userName]`: if `userName` is non-empty, pretreat it with `like` and bind
  `:userName`.
- `[loginName:name| ... :name]`: if `loginName` is non-empty, bind it as SQL param `name`.
- `[status| ...]`: if `status` is non-empty, enable a fixed SQL fragment without adding a param.
- `[:status| ... :status]`: if `status` is non-empty, bind it as `:status`.

## Recommended List Filter Example

```sql
select u.user_code as userCode, u.user_name as userName, u.status
from users u
where 1=1
[:(like)userName| and u.user_name like :userName]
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
