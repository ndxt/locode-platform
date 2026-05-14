# Locode Examples

Use these examples as canonical shapes. Replace ids with new unique 8-character values for each generated application.

## Database and Metadata

File: `数据库和元数据/OA/db.人力资源系统.md`

```xml
<db id="a1b2c3d4" name="OA" label="人力资源系统" />
```

File: `数据库和元数据/OA/meta.业务用户.md`

```xml
<table id="b2c3d4e5" name="USERS" label="用户" db="a1b2c3d4">
    <column name="user_id" label="用户ID" type="String" primary="true" />
    <column name="user_name" label="用户姓名" type="String" notNull="true" />
    <column name="user_phone" label="用户电话" type="String" />
</table>
```

Do not generate these user tables for platform account management. This example represents business-domain users only when the requirement explicitly needs such a business entity.

## API Examples

File: `页面和接口/用户管理/业务用户/api.业务用户列表.md`

```xml
<api id="c3d4e5f6" name="userList" label="用户列表" method="get">
    <params>
        <param name="userName" type="string" />
        <param name="userPhone" type="string" />
    </params>
    <begin />
    <meta id="d4e5f6a7" table="b2c3d4e5" type="query" params="params" />
    <end result="d4e5f6a7" />
</api>
```

File: `页面和接口/用户管理/业务用户/api.业务用户详情.md`

```xml
<api id="d5e6f7a8" name="userGet" label="用户详情" method="get">
    <params>
        <param name="userId" type="string" required="true" />
    </params>
    <begin />
    <meta id="e6f7a8b9" table="b2c3d4e5" type="get" params="params" />
    <end result="e6f7a8b9" />
</api>
```

File: `页面和接口/用户管理/业务用户/api.新增业务用户.md`

```xml
<api id="f6a7b8c9" name="userCreate" label="新增用户" method="post">
    <params>
        <param name="userName" type="string" required="true" />
        <param name="userPhone" type="string" />
    </params>
    <begin />
    <meta id="a7b8c9d1" table="b2c3d4e5" type="insert" params="params" />
    <end result="a7b8c9d1" />
</api>
```

File: `页面和接口/用户管理/业务用户/api.更新业务用户.md`

```xml
<api id="e7f8a9b0" name="userUpdate" label="更新用户" method="put">
    <params>
        <param name="userId" type="string" required="true" />
        <param name="userName" type="string" required="true" />
    </params>
    <begin />
    <meta id="f8a9b0c1" table="b2c3d4e5" type="update" params="params" />
    <end result="f8a9b0c1" />
</api>
```

File: `页面和接口/用户管理/业务用户/api.删除业务用户.md`

```xml
<api id="f9a0b1c2" name="userDelete" label="删除用户" method="delete">
    <params>
        <param name="userId" type="string" required="true" />
    </params>
    <begin />
    <meta id="a0b1c2d3" table="b2c3d4e5" type="delete" params="params" />
    <end result="a0b1c2d3" />
</api>
```

## Reusable Form Page

File: `页面和接口/用户管理/业务用户/page.业务用户表单.md`

```xml
<page id="a7b8c9d0" name="userForm" label="用户表单">
    <body>
        <container>
            <form ref="userForm" datasource="user">
                <form.item>
                    <input name="userName" label="用户姓名" />
                </form.item>
                <form.item>
                    <input name="userPhone" label="用户电话" />
                </form.item>
            </form>
        </container>
    </body>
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
        <method name="submit">
            <script>
                userForm.validate();
                if (mode === "create") {
                    post("f6a7b8c9", user);
                } else {
                    put("e7f8a9b0", user);
                }
            </script>
        </method>
    </methods>
</page>
```

## List Page With Modal Modules

File: `页面和接口/用户管理/业务用户/page.业务用户管理.md`

```xml
<page id="c9d0e1f2" name="userList" label="用户管理">
    <body>
        <container>
            <form ref="searchForm" datasource="query" inline="true">
                <form.item>
                    <input name="userName" label="用户姓名" />
                </form.item>
            </form>
            <button name="search" label="搜索" onClick="search" />
            <button name="add" label="新增" onClick="openAdd" />
            <table datasource="users">
                <table.column name="userId" label="用户ID" />
                <table.column name="userName" label="用户姓名" />
                <table.column name="action" label="操作">
                    <button name="view" label="查看" onClick="openView" />
                    <button name="edit" label="编辑" onClick="openEdit" />
                    <button name="delete" label="删除" onClick="deleteUser" />
                </table.column>
            </table>
            <modal ref="userModal" title="用户" ok="submitUser">
                <module ref="userFormModule" pageId="a7b8c9d0" params="{ mode, userId }" />
            </modal>
        </container>
    </body>
    <methods>
        <method name="load">
            <script>
                search();
            </script>
        </method>
        <method name="search">
            <script>
                users = get("c3d4e5f6", query);
            </script>
        </method>
        <method name="openAdd">
            <script>
                mode = "create";
                userId = null;
                userModal.open({ mode, userId });
            </script>
        </method>
        <method name="openView">
            <params>
                <param name="row" type="object" required="true" />
            </params>
            <script>
                mode = "view";
                userId = row.userId;
                userModal.open({ mode, userId });
            </script>
        </method>
        <method name="openEdit">
            <params>
                <param name="row" type="object" required="true" />
            </params>
            <script>
                mode = "edit";
                userId = row.userId;
                userModal.open({ mode, userId });
            </script>
        </method>
        <method name="submitUser">
            <script>
                userFormModule.submit();
                userModal.close();
                search();
            </script>
        </method>
        <method name="deleteUser">
            <params>
                <param name="row" type="object" required="true" />
            </params>
            <script>
                remove("f9a0b1c2", { userId: row.userId });
                search();
            </script>
        </method>
    </methods>
</page>
```

## Menu Tree

File: `菜单/menu.业务管理.md`

```xml
<menu id="d0e1f2a3" name="businessManage" label="业务管理">
    <menu id="e0f1a2b3" name="userManage" label="用户管理" pageId="c9d0e1f2" />
</menu>
```
