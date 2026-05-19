# 乐扣低代码规范

## 基本介绍

乐扣低代码主要由五类定义文件组成：

- 数据库
- 元数据
- 接口
- 页面
- 菜单

元数据定义业务表和表字段，接口通过元数据查询或 SQL 返回数据，页面通过接口获取数据并展示，菜单用于把页面挂载到应用入口。

只要定义好以上几类文件，平台会自动生成应用。不需要再写其他代码，也不要生成这几类以外的文件。

## 通用

`id` 使用 8 位 UUID 短码。所有跨文件引用都必须使用 `id`，不能使用 `name`、`label` 或文件名作为引用依据。

`name` 和文件名只用于可读标识，方便人工查看。生成文件时每个 `id` 都必须填写真实唯一值，后续示例中的 `a1b2c3d4` 这类值只是 8 位占位示例。

页面、接口返回数据字段统一使用驼峰命名。数据库表字段和 SQL 字段可以保持下划线命名，平台返回给页面时转换为驼峰命名。

## 数据库

- `db` 数据库

根文件夹：`数据库`

每一个数据库一个单独文件，文件名就是数据库实例名，例如：

`OA.db.md`

```xml
<db id="a1b2c3d4" name="OA" label="人力资源系统" />
```

## 元数据

- `table` 表
- `column` 表字段

根文件夹：`元数据`

每一个表一个单独文件，文件名就是表名，例如：

`USERS.meta.md`

```xml
<table id="b2c3d4e5" name="USERS" label="用户" db="a1b2c3d4">
    <column name="user_id" label="用户ID" type="String" primary="true" />
    <column name="user_name" label="用户姓名" type="String" notNull="true" />
    <column name="user_phone" label="用户电话" type="String" />
    <column name="user_email" label="用户邮箱" type="String" />
    <column name="create_time" label="创建时间" type="DateTime" />
    <column name="update_time" label="更新时间" type="DateTime" />
</table>
```

## 接口

- `api` 接口
- `begin` 开始
- `sql` SQL 查询
- `meta` 元数据操作
- `end` 结束

根文件夹：`接口`

每一个接口一个单独文件，文件名使用可读名称，例如 `user-list.api.md`。页面调用接口时必须使用接口 `id`。

`api` 必须声明 `method`：

- `get`：查询列表或查询单条数据
- `post`：新增数据或自定义提交
- `put`：更新数据
- `delete`：删除数据

页面脚本调用接口时使用以下函数：

- `get(apiId, params)` 调用 `method="get"` 的接口
- `post(apiId, body)` 调用 `method="post"` 的接口
- `put(apiId, body)` 调用 `method="put"` 的接口
- `remove(apiId, params)` 调用 `method="delete"` 的接口，避免和 JavaScript `delete` 关键字冲突

其中 `meta` 的类型有：

- `query` 查询列表
- `get` 查询单条数据
- `insert` 插入
- `update` 更新
- `delete` 删除

注意：元数据查询和 SQL 查询返回给页面的数据字段都是驼峰命名变量。

### 根据 SQL 查询数据

```xml
<api id="b3c4d5e6" name="userListBySql" label="用户列表" method="get">
    <params>
        <param name="userName" type="string" />
        <param name="userPhone" type="string" />
        <param name="userEmail" type="string" />
    </params>
    <begin />
    <sql id="b4c5d6e7" db="a1b2c3d4">
        SELECT * FROM USERS
    </sql>
    <end result="b4c5d6e7" />
</api>
```

### 根据元数据查询列表

```xml
<api id="c3d4e5f6" name="userList" label="用户列表" method="get">
    <params>
        <param name="userName" type="string" />
        <param name="userPhone" type="string" />
        <param name="userEmail" type="string" />
    </params>
    <begin />
    <meta id="d4e5f6a7" table="b2c3d4e5" type="query" params="params" />
    <end result="d4e5f6a7" />
</api>
```

### 根据元数据查询单条数据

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

### 根据元数据新增数据

```xml
<api id="a2b3c4d5" name="userInsert" label="新增用户" method="post">
    <params>
        <param name="userName" type="string" required="true" />
        <param name="userPhone" type="string" />
        <param name="userEmail" type="string" />
    </params>
    <begin />
    <meta id="b3c4d5e7" table="b2c3d4e5" type="insert" params="params" />
    <end result="b3c4d5e7" />
</api>
```

### 根据元数据更新数据

```xml
<api id="e7f8a9b0" name="userUpdate" label="更新用户" method="put">
    <params>
        <param name="userId" type="string" required="true" />
        <param name="userName" type="string" required="true" />
        <param name="userPhone" type="string" />
        <param name="userEmail" type="string" />
    </params>
    <begin />
    <meta id="f8a9b0c1" table="b2c3d4e5" type="update" params="params" />
    <end result="f8a9b0c1" />
</api>
```

### 根据元数据删除数据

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

## 页面

根文件夹：`页面`

每一个页面一个单独文件，文件名使用可读名称，例如 `user-form.page.md`。页面引用其他页面时必须使用被引用页面的 `id`。

页面支持常用标签：

布局相关：

- `container` 根容器
- `row` 行容器
- `col` 列容器

表单相关：

- `form` 表单容器
- `form.item` 表单项
- `input` 输入框
- `select` 下拉选择框
- `datepicker` 日期选择框
- `fileupload` 文件上传

表格相关：

- `table` 表格
- `table.column` 表格列

其他：

- `description` 描述
- `description.item` 描述项
- `button` 按钮
- `icon` 图标
- `tag` 标签
- `modal` 弹窗
- `module` 模块，用于引用其他页面

### 页面数据和方法

- `<params>` 声明页面入参。页面被菜单打开或被 `module` 引用时，外部传入的参数必须匹配这里的声明。
- `<method name="load">` 是页面加载方法。如果存在，平台在页面创建后自动调用它，并传入 `<params>` 中声明的参数。
- `<script>` 使用 JavaScript 风格表达式，可以读取和赋值页面状态变量，例如 `user`、`users`、`query`、`userId`。
- `form`、`modal`、`module` 可以声明 `ref`。声明后，脚本中可以通过 `ref` 调用该实例的方法。
- 数据绑定统一使用 `datasource`，例如 `<form datasource="user">`、`<table datasource="users">`、`<description datasource="user">`。

### 按钮事件

按钮使用 `onClick` 绑定页面方法：

```xml
<button name="search" label="搜索" onClick="search" />
```

表格行内按钮默认把当前行数据作为第一个参数传给方法：

```xml
<button name="edit" label="编辑" onClick="openEdit" />
```

对应脚本：

```xml
<method name="openEdit">
    <params>
        <param name="row" type="object" required="true" />
    </params>
    <script>
        userId = row.userId;
        editModal.open({ userId });
    </script>
</method>
```

### 弹窗

`modal` 使用 `ref` 定义弹窗实例：

```xml
<modal ref="editModal" title="用户" ok="submitEdit">
    <module ref="userFormModule" pageId="a7b8c9d0" params="{ userId }" />
</modal>
```

脚本中通过 `ref.open(params)` 打开弹窗，通过 `ref.close()` 关闭弹窗。`ok` 绑定当前页面的方法名，点击弹窗确认按钮时执行该方法。

### 模块引用

`module` 用于引用其他页面：

- `pageId`：被引用页面的 8 位 `id`
- `ref`：当前页面脚本中使用的模块实例名
- `params`：传给被引用页面的参数对象

父页面可以通过模块 `ref` 调用子页面 `<methods>` 中声明的方法，例如：

```xml
<script>
    userFormModule.submit();
    editModal.close();
</script>
```

`module ref` 只在当前页面作用域内有效，不代表全局模块注册。

### 用户表单页示例

`user-form.page.md`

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
                <form.item>
                    <input name="userEmail" label="用户邮箱" />
                </form.item>
                <form.item>
                    <datepicker name="createTime" label="创建时间" />
                </form.item>
                <form.item>
                    <datepicker name="updateTime" label="更新时间" />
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

### 用户详情页示例

`user-view.page.md`

```xml
<page id="b8c9d0e1" name="userView" label="用户详情">
    <body>
        <container>
            <description datasource="user">
                <description.item name="userName" label="用户姓名" />
                <description.item name="userPhone" label="用户电话" />
                <description.item name="userEmail" label="用户邮箱" />
                <description.item name="createTime" label="创建时间" />
                <description.item name="updateTime" label="更新时间" />
            </description>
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
    </methods>
</page>
```

### 用户列表页示例

`user-list.page.md`

```xml
<page id="c9d0e1f2" name="userList" label="用户管理">
    <body>
        <container>
            <row>
                <col size="20">
                    <form ref="searchForm" datasource="query" inline="true">
                        <form.item>
                            <input name="userName" label="用户姓名" />
                        </form.item>
                        <form.item>
                            <input name="userPhone" label="用户电话" />
                        </form.item>
                        <form.item>
                            <input name="userEmail" label="用户邮箱" />
                        </form.item>
                        <form.item>
                            <datepicker name="createTime" label="创建时间" />
                        </form.item>
                        <form.item>
                            <datepicker name="updateTime" label="更新时间" />
                        </form.item>
                    </form>
                </col>
            </row>
            <row>
                <col size="4">
                    <button name="search" label="搜索" onClick="search" />
                </col>
            </row>
            <row>
                <col>
                    <table datasource="users">
                        <table.column name="userId" label="用户ID" />
                        <table.column name="userName" label="用户姓名" />
                        <table.column name="userPhone" label="用户电话" />
                        <table.column name="userEmail" label="用户邮箱" />
                        <table.column name="createTime" label="创建时间" />
                        <table.column name="updateTime" label="更新时间" />
                        <table.column name="action" label="操作">
                            <button name="edit" label="编辑" onClick="openEdit" />
                            <button name="view" label="查看" onClick="openView" />
                            <button name="delete" label="删除" onClick="deleteUser" />
                        </table.column>
                    </table>
                </col>
            </row>

            <modal ref="editModal" title="用户" ok="submitEdit">
                <module ref="userFormModule" pageId="a7b8c9d0" params="{ userId }" />
            </modal>
            <modal ref="viewModal" title="用户">
                <module ref="userViewModule" pageId="b8c9d0e1" params="{ userId }" />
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
        <method name="openView">
            <params>
                <param name="row" type="object" required="true" />
            </params>
            <script>
                userId = row.userId;
                viewModal.open({ userId });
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

## 菜单

- `menu` 菜单项

根文件夹：`菜单`

菜单通过 `pageId` 指向页面 `id`，用于把页面挂载到应用入口。菜单的 `pageId` 必须使用 8 位页面 `id`，不能使用页面文件名或页面 `name`。

`user.menu.md`

```xml
<menu id="d0e1f2a3" name="userMenu" label="用户管理" pageId="c9d0e1f2" />
```

## 生成要求

- 只生成 `数据库`、`元数据`、`接口`、`页面`、`菜单` 目录下的 Markdown 定义文件。
- 所有 XML 标签属性值都使用引号。
- 所有跨文件引用都使用 8 位 `id`。
- 页面脚本中接口调用只使用 `get`、`post`、`put`、`remove`。
- 页面引用页面只使用 `<module pageId="..." ref="..." params="..." />`。
- 弹窗必须通过 `modal ref` 暴露实例，并在脚本中使用 `ref.open(params)` 和 `ref.close()`。
- 表格行内按钮绑定的方法默认接收当前行 `row`。
