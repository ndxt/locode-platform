# 数据处理引擎DDE

本模块提供 数据处理引擎DDE 相关的接口服务。

## 接口列表

### ApiDocumentController.java

**功能**: api接口规格文档；前端页面 按照项目 来展示

**基础路径**: `/dde/doc`

#### 修改接口文档{params:\

- **HTTP 方法**: `PUT`
- **请求路径**: `/dde/doc/{optApiId}`

---

### ApiFakeController.java

**功能**: API桩数据，测试服务

**基础路径**: `/dde/fake`

---

### ApiRouteController.java

**功能**: api网关

**基础路径**: `/dde/gateway`

---

### DebugApiController.java

**功能**: 调试时接口

**基础路径**: `/dde/debug`

---

### DoApiController.java

---

### OptApiInfoController.java

**功能**: 接口管理

**基础路径**: `/dde/info`

#### 根据模块查询API草稿列表

- **HTTP 方法**: `GET`
- **请求路径**: `/dde/info/draft/module/{moduleId}`

#### 条件查询API草稿列表

- **HTTP 方法**: `GET`
- **请求路径**: `/dde/info/draft/query`

#### 新增API草稿

- **HTTP 方法**: `POST`
- **请求路径**: `/dde/info/draft`

#### 修改API草稿

- **HTTP 方法**: `PUT`
- **请求路径**: `/dde/info/draft`

#### 根据API草稿信息

- **HTTP 方法**: `GET`
- **请求路径**: `/dde/info/draft/{optApiId}`

#### 发布API草稿

- **HTTP 方法**: `POST`
- **请求路径**: `/dde/info/publish/{optApiId}`

#### 查询回收站

- **HTTP 方法**: `GET`
- **请求路径**: `/dde/info/recycle`

#### 移动API到回收站

- **HTTP 方法**: `POST`
- **请求路径**: `/dde/info/recycle/{optApiId}`

#### 从回收站恢复API

- **HTTP 方法**: `POST`
- **请求路径**: `/dde/info/recover/{optApiId}`

#### 从回收站删除API

- **HTTP 方法**: `DELETE`
- **请求路径**: `/dde/info/recycle/{optApiId}`

---

### OptScopeController.java

**功能**: 接口数据操作范围维护，用于权限和角色关联

**基础路径**: `/dde/optScope`

#### 删除数据权限范围

- **HTTP 方法**: `DELETE`
- **请求路径**: `/dde/optScope/{optScopeCode}`

#### 按模块查询数据权限范围

- **HTTP 方法**: `GET`
- **请求路径**: `/dde/optScope/module/{moduleId}`

---

### RunApiController.java

**功能**: Http触发任务响应

**基础路径**: `/dde/run`

---
