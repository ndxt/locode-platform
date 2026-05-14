# Core Locode Specification

## File Types

Generate only Markdown definition files under these root directories:

- `数据库`
- `元数据`
- `接口`
- `页面`
- `菜单`

Do not generate runtime source code, frontend code, backend code, migrations, READMEs, or unrelated helper files unless the user explicitly requests them.

## IDs and References

- `id` is an 8-character UUID short code.
- Every cross-file reference must use the target file or node `id`.
- `name`, `label`, and file names are readable identifiers only; they are never stable references.
- XML attributes must use quoted values. Boolean-style attributes such as `required` are invalid; write `required="true"`.
- API and SQL/meta return fields should be consumed by pages as camelCase values.
- Database table and column names may remain SQL-style snake_case.

## Database Files

Root directory: `数据库`

Each database is one file. File name should be readable, usually the database instance name.

```xml
<db id="a1b2c3d4" name="OA" label="人力资源系统" />
```

## Metadata Files

Root directory: `元数据`

Each table is one file.

```xml
<table id="b2c3d4e5" name="USERS" label="用户" db="a1b2c3d4">
    <column name="user_id" label="用户ID" type="String" primary="true" />
    <column name="user_name" label="用户姓名" type="String" notNull="true" />
</table>
```

`table@db` references the database `id`.

## API Files

Root directory: `接口`

Each API is one file and must declare `method`.

- `method="get"`: query list or query one row.
- `method="post"`: insert or custom submit.
- `method="put"`: update.
- `method="delete"`: delete.

Supported nodes:

- `begin`
- `sql`
- `meta`
- `end`

Supported `meta@type` values:

- `query`
- `get`
- `insert`
- `update`
- `delete`

Page scripts call APIs by `id`:

- `get(apiId, params)`
- `post(apiId, body)`
- `put(apiId, body)`
- `remove(apiId, params)` for `method="delete"`

```xml
<api id="c3d4e5f6" name="userList" label="用户列表" method="get">
    <params>
        <param name="userName" type="string" />
    </params>
    <begin />
    <meta id="d4e5f6a7" table="b2c3d4e5" type="query" params="params" />
    <end result="d4e5f6a7" />
</api>
```

## Menu Files

Root directory: `菜单`

Menu items mount pages through `pageId`, which must be the target page `id`.

```xml
<menu id="d0e1f2a3" name="userMenu" label="用户管理" pageId="c9d0e1f2" />
```
