# Core Locode Specification

## File Types

Generate only Markdown definition files under these output roots and file name patterns:

- `数据库和元数据/<数据库实例>/db.<中文描述>.md`
- `数据库和元数据/<数据库实例>/meta.<中文描述>.md`
- `页面和接口/<业务逻辑路径>/api.<中文描述>.md`
- `页面和接口/<业务逻辑路径>/page.<中文描述>.md`
- `菜单/menu.<中文业务描述>.md`

Do not use the old top-level directories `数据库`, `元数据`, `接口`, or `页面`. Do not generate plain `.md` definition files.

File names must put the type prefix first, then a Chinese business description, then `.md`. Examples:

- `db.考勤系统.md`
- `meta.考勤记录.md`
- `api.考勤记录列表.md`
- `page.考勤记录管理.md`
- `menu.考勤管理.md`

Do not generate runtime source code, frontend code, backend code, migrations, READMEs, or unrelated helper files unless the user explicitly requests them.

## Platform Built-ins

The platform already includes people, organizations, roles, permissions, workflow approval, menu management, page management, their tables, and their admin pages.

- Do not generate business metadata, APIs, or pages for these built-in capabilities.
- Do not recreate platform tables for users, organizations, roles, permissions, menus, pages, workflow tasks, or approvals.
- It is valid to generate business application menus under `菜单/menu.<中文业务描述>.md` so the generated pages can be mounted in the platform menu tree.

## IDs and References

- `id` is an 8-character UUID short code.
- Every cross-file reference must use the target file or node `id`.
- `name`, `label`, and file names are readable identifiers only; they are never stable references.
- XML attributes must use quoted values. Boolean-style attributes such as `required` are invalid; write `required="true"`.
- API and SQL/meta return fields should be consumed by pages as camelCase values.
- Database table and column names may remain SQL-style snake_case.

## Database Files

Path: `数据库和元数据/<数据库实例>/db.<中文描述>.md`

Each database is one file. File name should start with `db.` and use a Chinese description.

```xml
<db id="a1b2c3d4" name="OA" label="人力资源系统" />
```

## Metadata Files

Path: `数据库和元数据/<数据库实例>/meta.<中文描述>.md`

Each table is one file under the database instance directory.

```xml
<table id="b2c3d4e5" name="USERS" label="用户" db="a1b2c3d4">
    <column name="user_id" label="用户ID" type="String" primary="true" />
    <column name="user_name" label="用户姓名" type="String" notNull="true" />
</table>
```

`table@db` references the database `id`.

## Page and API Grouping

`页面和接口` is organized by business logic, not by menu structure.

- Put the list page, add/edit/view modal module pages, and related APIs for the same business logic in one directory, such as `页面和接口/考勤记录/`.
- A directory can and usually should contain multiple `page.*.md` and `api.*.md` files.
- Put shared page modules and shared APIs under `页面和接口/通用/<能力>/`.
- Menus only mount entry pages; they do not decide page/API directory granularity.

## API Files

Path: `页面和接口/<业务逻辑路径>/api.<中文描述>.md`

Each API operation is one file and must declare `method`. A CRUD-style business logic usually has multiple API files, such as list, get, create, update, delete, and custom submit actions.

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

Path: `菜单/menu.<中文业务描述>.md`

Menu files use nested `<menu>` nodes.

- If detailed requirements define the menu structure, follow them.
- Otherwise use a concise admin navigation structure with business domain parents and primary entry pages.
- Parent menus may omit `pageId`.
- Leaf menus must include `pageId`, which references the target page `id`.

```xml
<menu id="d0e1f2a3" name="systemBusiness" label="业务管理">
    <menu id="e0f1a2b3" name="userMenu" label="用户管理" pageId="c9d0e1f2" />
</menu>
```
