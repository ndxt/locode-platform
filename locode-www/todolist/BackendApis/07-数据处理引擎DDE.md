# 07-数据处理引擎DDE

本模块提供 07-数据处理引擎DDE 相关的接口服务。

## 接口列表

### ApiDocumentController

**功能**: 

**基础路径**: `/dde/doc`

---


#### 获取接口文档

- **HTTP 方法**: `GET`
- **请求路径**: `/dde/doc/{optApiId}`

- **返回示例**:
```json
{
  "code": 0, "message": "OK",
  "data": {}
}
```

---

#### 获取接口文档

- **HTTP 方法**: `GET`
- **请求路径**: `/dde/doc/{optApiId}`

- **返回示例**:
```json
{
  "code": 0, "message": "OK",
  "data": {}
}
```

---
### ApiFakeController

**功能**: 

**基础路径**: `/dde/fake`

---


#### 桩数据：立即执行任务GET

- **HTTP 方法**: `GET`
- **请求路径**: `/dde/fake/**`

- **返回示例**:
```json
{
  "code": 0, "message": "OK",
  "data": {}
}
```

---

#### 桩数据：立即执行任务POST

- **HTTP 方法**: `POST`
- **请求路径**: `/dde/fake/**`

- **返回示例**:
```json
{
  "code": 0, "message": "OK",
  "data": {}
}
```

---

#### 桩数据：立即执行任务PUT

- **HTTP 方法**: `PUT`
- **请求路径**: `/dde/fake/**`

- **返回示例**:
```json
{
  "code": 0, "message": "OK",
  "data": {}
}
```

---

#### 桩数据：立即执行任务DELETE

- **HTTP 方法**: `DELETE`
- **请求路径**: `/dde/fake/**`

- **返回示例**:
```json
{
  "code": 0, "message": "OK",
  "data": {}
}
```

---
### ApiRouteController

**功能**: api网关 - gateway

**基础路径**: `/dde/gateway`

---


#### 执行get方法

- **HTTP 方法**: `GET`
- **请求路径**: `/dde/gateway/**`

- **返回示例**:
```json
{
  "code": 0, "message": "OK",
  "data": {}
}
```

---

#### 发布：立即执行任务POST

- **HTTP 方法**: `POST`
- **请求路径**: `/dde/gateway/**`

- **返回示例**:
```json
{
  "code": 0, "message": "OK",
  "data": {}
}
```

---

#### 发布：立即执行任务PUT

- **HTTP 方法**: `PUT`
- **请求路径**: `/dde/gateway/**`

- **返回示例**:
```json
{
  "code": 0, "message": "OK",
  "data": {}
}
```

---

#### 发布：立即执行任务DELETE

- **HTTP 方法**: `DELETE`
- **请求路径**: `/dde/gateway/**`

- **返回示例**:
```json
{
  "code": 0, "message": "OK",
  "data": {}
}
```

---
### DebugApiController

**功能**: 调试DDE数据处理引擎

**基础路径**: `/dde/debug`

---


#### 草稿：立即执行任务GET

- **HTTP 方法**: `GET`
- **请求路径**: `/dde/debug/{optApiId}`

- **路径参数**:
  - `optApiId` (String, 必填) - 

- **返回示例**:
```json
{
  "code": 0, "message": "OK",
  "data": {}
}
```

---

#### 草稿：立即执行任务GET

- **HTTP 方法**: `GET`
- **请求路径**: `/dde/debug/{optApiId}`

- **路径参数**:
  - `optApiId` (String, 必填) - 

- **返回示例**:
```json
{
  "code": 0, "message": "OK",
  "data": {}
}
```

---

#### 草稿：立即执行任务POST

- **HTTP 方法**: `POST`
- **请求路径**: `/dde/debug/{optApiId}`

- **路径参数**:
  - `optApiId` (String, 必填) - 

- **返回示例**:
```json
{
  "code": 0, "message": "OK",
  "data": {}
}
```

---

#### 草稿：立即执行任务PUT

- **HTTP 方法**: `PUT`
- **请求路径**: `/dde/debug/{optApiId}`

- **路径参数**:
  - `optApiId` (String, 必填) - 

- **返回示例**:
```json
{
  "code": 0, "message": "OK",
  "data": {}
}
```

---

#### 草稿：立即执行任务DELETE

- **HTTP 方法**: `POST`
- **请求路径**: `/dde/debug/{optApiId}`

- **请求体** (`application/json`):
```json
{}
```

- **返回示例**:
```json
{
  "code": 0, "message": "OK",
  "data": {}
}
```

---
### OptApiInfoController

**功能**: 接口的新建、维护、发布、模版创建

**基础路径**: `/dde/info`

---


#### 获取租户api接口树，用于全局角色定义

- **HTTP 方法**: `GET`
- **请求路径**: `/dde/info/apiTree/{topUnit}`

- **返回示例**:
```json
{
  "code": 0, "message": "OK",
  "data": {
    "objList": [{}],
    "pageDesc": { "totalRows": 100, "pageSize": 20, "pageNo": 1 }
  }
}
```

---

#### 获取租户api接口树，用于全局角色定义

- **HTTP 方法**: `GET`
- **请求路径**: `/dde/info/apiTree/{topUnit}`

- **返回示例**:
```json
{
  "code": 0, "message": "OK",
  "data": {
    "objList": [{}],
    "pageDesc": { "totalRows": 100, "pageSize": 20, "pageNo": 1 }
  }
}
```

---

#### 条件查询API草稿列表

- **HTTP 方法**: `GET`
- **请求路径**: `/dde/info/draft/query`

- **返回示例**:
```json
{
  "code": 0, "message": "OK",
  "data": {
    "objList": [{}],
    "pageDesc": { "totalRows": 100, "pageSize": 20, "pageNo": 1 }
  }
}
```

---

#### 根据API草稿信息

- **HTTP 方法**: `GET`
- **请求路径**: `/dde/info/draft/{optApiId}`

- **路径参数**:
  - `optApiId` (String, 必填) - 

- **返回示例**:
```json
{
  "code": 0, "message": "OK",
  "data": {}
}
```

---

#### 发布API草稿

- **HTTP 方法**: `POST`
- **请求路径**: `/dde/info/publish/{optApiId}`

- **返回示例**:
```json
{
  "code": 0, "message": "OK",
  "data": {}
}
```

---

#### 查询回收站

- **HTTP 方法**: `GET`
- **请求路径**: `/dde/info/recycle`

- **返回示例**:
```json
{
  "code": 0, "message": "OK",
  "data": {
    "objList": [{}],
    "pageDesc": { "totalRows": 100, "pageSize": 20, "pageNo": 1 }
  }
}
```

---

#### 移动API到回收站

- **HTTP 方法**: `POST`
- **请求路径**: `/dde/info/recycle/{optApiId}`

- **返回示例**:
```json
{
  "code": 0, "message": "OK",
  "data": {}
}
```

---

#### 从回收站恢复API

- **HTTP 方法**: `POST`
- **请求路径**: `/dde/info/recover/{optApiId}`

- **返回示例**:
```json
{
  "code": 0, "message": "OK",
  "data": {}
}
```

---
### OptScopeController

**功能**: 

**基础路径**: `/dde/optScope`

---


#### 新增数据权限范围

- **HTTP 方法**: `POST`
- **请求路径**: `/dde/optScope`

- **返回示例**:
```json
{
  "code": 0, "message": "OK",
  "data": {}
}
```

---

#### 修改数据权限范围

- **HTTP 方法**: `PUT`
- **请求路径**: `/dde/optScope`

- **返回示例**:
```json
{
  "code": 0, "message": "OK",
  "data": {}
}
```

---

#### 删除数据权限范围

- **HTTP 方法**: `DELETE`
- **请求路径**: `/dde/optScope/{optScopeCode}`

- **返回示例**:
```json
{
  "code": 0, "message": "OK",
  "data": {}
}
```

---

#### 按模块查询数据权限范围

- **HTTP 方法**: `GET`
- **请求路径**: `/dde/optScope/module/{moduleId}`

- **返回示例**:
```json
{
  "code": 0, "message": "OK",
  "data": {
    "objList": [{}],
    "pageDesc": { "totalRows": 100, "pageSize": 20, "pageNo": 1 }
  }
}
```

---
### RunApiController

**功能**: Http触发任务响应

**基础路径**: `/dde/run`

---


#### 发布：立即执行任务GET

- **HTTP 方法**: `GET`
- **请求路径**: `/dde/run/{optApiId}`

- **路径参数**:
  - `optApiId` (String, 必填) - 

- **返回示例**:
```json
{
  "code": 0, "message": "OK",
  "data": {}
}
```

---

#### 发布：立即执行任务GET

- **HTTP 方法**: `GET`
- **请求路径**: `/dde/run/{optApiId}`

- **路径参数**:
  - `optApiId` (String, 必填) - 

- **返回示例**:
```json
{
  "code": 0, "message": "OK",
  "data": {}
}
```

---

#### 发布：立即执行任务POST

- **HTTP 方法**: `POST`
- **请求路径**: `/dde/run/{optApiId}`

- **路径参数**:
  - `optApiId` (String, 必填) - 

- **返回示例**:
```json
{
  "code": 0, "message": "OK",
  "data": {}
}
```

---

#### 发布：立即执行任务PUT

- **HTTP 方法**: `PUT`
- **请求路径**: `/dde/run/{optApiId}`

- **路径参数**:
  - `optApiId` (String, 必填) - 

- **返回示例**:
```json
{
  "code": 0, "message": "OK",
  "data": {}
}
```

---
