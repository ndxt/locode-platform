# Locode Examples

Use these examples as canonical shapes. Replace ids with new unique 8-character values for each generated application.

## API Examples

Query list:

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

Update:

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

Delete:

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

## Form Page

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
        <param name="userId" type="string" required="true" />
    </params>
    <methods>
        <method name="load">
            <params>
                <param name="userId" type="string" required="true" />
            </params>
            <script>
                user = get("d5e6f7a8", { userId });
            </script>
        </method>
        <method name="submit">
            <script>
                userForm.validate();
                put("e7f8a9b0", user);
            </script>
        </method>
    </methods>
</page>
```

## List Page With Modal Modules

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
            <table datasource="users">
                <table.column name="userId" label="用户ID" />
                <table.column name="userName" label="用户姓名" />
                <table.column name="action" label="操作">
                    <button name="edit" label="编辑" onClick="openEdit" />
                    <button name="delete" label="删除" onClick="deleteUser" />
                </table.column>
            </table>
            <modal ref="editModal" title="用户" ok="submitEdit">
                <module ref="userFormModule" pageId="a7b8c9d0" params="{ userId }" />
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
        <method name="openEdit">
            <params>
                <param name="row" type="object" required="true" />
            </params>
            <script>
                userId = row.userId;
                editModal.open({ userId });
            </script>
        </method>
        <method name="submitEdit">
            <script>
                userFormModule.submit();
                editModal.close();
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
