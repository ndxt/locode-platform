# Locode Page DSL

## Page Files

Path: `页面和接口/<业务逻辑路径>/page.<中文描述>.md`

Each page file defines one page. A business logic directory can contain multiple pages.

Group page and API files by business logic. Put the list page, modal module pages, and related APIs for one business logic in the same directory. Put shared page modules and shared APIs under `页面和接口/通用/<能力>/`. Menus are navigation entries and should not drive page/API directory splits.

```xml
<page id="c9d0e1f2" name="userList" label="用户管理">
    <body>
        <container />
    </body>
</page>
```

## Supported Tags

Layout:

- `container`
- `row`
- `col`

Form:

- `form`
- `form.item`
- `input`
- `select`
- `datepicker`
- `fileupload`

Table:

- `table`
- `table.column`

Other:

- `description`
- `description.item`
- `button`
- `icon`
- `tag`
- `modal`
- `module`

## Data Binding

Use `datasource` consistently:

- `<form datasource="user">`
- `<table datasource="users">`
- `<description datasource="user">`

Do not use standalone table `source`.

Page and API data fields should be camelCase:

- `userId`
- `userName`
- `createTime`

Database fields may remain snake_case:

- `user_id`
- `user_name`
- `create_time`

## Page Params and Methods

Use `<params>` to declare external page inputs. The `load` method is called automatically when present and receives declared page params.

For reusable add/edit/view modules, prefer `mode` plus the entity id. Use `mode="create"` for add, `mode="edit"` for update, and `mode="view"` for read-only display.

```xml
<params>
    <param name="mode" type="string" required="true" />
    <param name="userId" type="string" />
</params>
<methods>
    <method name="load">
        <params>
            <param name="mode" type="string" required="true" />
            <param name="userId" type="string" />
        </params>
        <script>
            if (mode !== "create") {
                user = get("d5e6f7a8", { userId });
            }
        </script>
    </method>
</methods>
```

Use JavaScript-style script expressions. API calls must use only:

- `get("8charid", params)`
- `post("8charid", body)`
- `put("8charid", body)`
- `remove("8charid", params)`

Never use `fetch(...)` or `delete(...)`.

## Buttons

Use `onClick` to bind page methods.

```xml
<button name="search" label="搜索" onClick="search" />
```

For buttons inside `table.column`, the platform passes the current row as the first method argument. Declare it as `row`.

```xml
<button name="edit" label="编辑" onClick="openEdit" />
```

```xml
<method name="openEdit">
    <params>
        <param name="row" type="object" required="true" />
    </params>
    <script>
        userId = row.userId;
        editModal.open({ mode: "edit", userId });
    </script>
</method>
```

## Modals and Reuse

List pages own search forms, tables, row actions, and modal containers. Add, edit, and view workflows should open modals.

Modal content must be implemented by reusable page modules:

```xml
<modal ref="editModal" title="用户" ok="submitEdit">
    <module ref="userFormModule" pageId="a7b8c9d0" params="{ mode, userId }" />
</modal>
```

Scripts open and close modals through the `ref`:

```xml
<script>
    editModal.open({ mode: "edit", userId });
    editModal.close();
</script>
```

`ok` binds the modal confirmation button to a current-page method. View-only modals may omit `ok`.

## Modules

`module` embeds another page and must use:

- `pageId`: 8-character target page `id`
- `ref`: local module instance name
- `params`: object passed into the target page

Do not use `moduleId`.

Parent pages may call child page methods through the module `ref`.

```xml
<script>
    userFormModule.submit();
    editModal.close();
    search();
</script>
```

`module ref` is local to the current page. It is not a global module registry.
