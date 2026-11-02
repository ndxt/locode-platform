# 业务操作日志约定

本文说明当前日志切面、字段来源、命名及记录方式。历史缺口分析和整改清单保存在[日志评审记录](../process/business-logs-review.md)。源码入口为[RecordOperationLogAspect](../../../locode-platform-core/src/main/java/net/locode/platform/framework/logbook/RecordOperationLogAspect.java)。

## 一、字段填充与模板

### 1.1 @RecordOperationLog 切面行为

切面 `RecordOperationLogAspect` 的字段填充逻辑：

| OperationLog 字段 | 填充来源 | 说明 |
|---|---|---|
| userCode | Session 中的 UserInfo | 自动获取 |
| loginIp | request.getRemoteHost() + WebOptUtils.getRequestAddr() | 自动获取 |
| applicationId | `ConstValueRepo.LOCODE_APPLICATION_ID` | 注解切面记录平台操作；目标业务应用可放内容、tag，业务运行日志按真实上下文显式填写 |
| moduleId | 注解 module() → request.getParameter("moduleId") → Controller 字段 moduleId → "UNKNOWN" | 优先用注解指定 |
| optMethod | 注解 method() → Java 方法名 | 不指定则用方法名 |
| optContent | 注解 content() 模板替换 | 变量来自方法参数 + 请求参数 + loginUser |
| optTag | 注解 tag() 模板替换 | 同上 |
| newValue | 方法参数 JSON（或注解 newValue 模板） | 默认记录所有方法参数 |
| oldValue | 注解 oldValue 模板 或 returnValueAsOld | 需要显式配置 |
| topUnit | `resolveTopUnit`：注解表达式 → 参数 map 的 `topUnit` → `missing_topUnit` | 注解支持 `system` 常量和嵌套属性表达式 |
| unitCode / correlationId | 当前注解切面不自动填充 | 需要时由具备真实上下文的业务日志入口显式提供 |

### 1.2 租户与模块上下文

`topUnit` 已由 `resolveTopUnit` 填充。`topUnit="system"` 使用平台管理租户；其他注解值按方法/请求参数 map 的表达式解析，例如 `applicationInfo.topUnit`。未指定或表达式没有值时读取 map 的 `topUnit`；仍缺失时记录 `missing_topUnit`，它是上下文缺失的诊断标记，不是真实租户。接口作者必须提供实际授权上下文，不能把参数可见等同于已经完成租户授权。

模块名依次取注解 `module()`、请求参数 `moduleId`、Controller 字段，最终默认 `UNKNOWN`。显式填写可避免同一接口因调用参数而被归入不同模块。日志切面不从数据库补查目标对象；需要真实业务上下文或前后差异时使用编程日志。

### 1.3 模板变量解析机制

切面使用 `Pretreatment.mapTemplateString(template, map)` 做模板替换，`map` 中包含：

1. **方法参数**：参数名 → 参数值（支持 `@ParamName` 注解重命名）
2. **请求参数**：`BaseController.collectRequestParameters(request)` 收集的所有 query/form 参数
3. **loginUser**：Session 中的 UserInfo 对象（支持 `{loginUser.userName}` 嵌套访问）
4. **loginIp**：客户端 IP

因此模板中可以直接使用：
- `{topUnit}` - 请求参数中的租户代码
- `{applicationId}` - 请求参数中的应用ID
- `{loginUser.userName}` - 当前登录用户名
- `{loginUser.userCode}` - 当前登录用户代码
- `{参数名.属性名}` - 方法参数对象的属性

## 二、moduleId 规范

### 2.1 命名规则

- 使用英文小写驼峰（camelCase），与现有 workflow、tenant、dictionary 保持一致
- 表示业务领域，不包含动作动词
- 一个 Controller 对应一个 moduleId

### 2.2 标准值

| moduleId | 业务领域 | Controller |
|---|---|---|
| `user` | 用户管理 | UserManagerController |
| `organize` | 机构管理 | OrganizeController |
| `workGroup` | 工作组管理 | GroupController |
| `rolePower` | 角色权限 | RolePowerController |
| `tenant` | 租户管理 | TenantController |
| `auth` | 认证登录 | AuthController |
| `application` | 应用管理 | ApplicationController |
| `appModule` | 应用模块 | ModuleController |
| `appVersion` | 应用版本 | ApplicationVersionController |
| `gitVersion` | Git版本 | GitVersionController |
| `metadata` | 元数据 | MetaDataController |
| `tableDesign` | 表设计 | TableDesignController |
| `dictionary` | 数据字典（已有） | DictionaryController |
| `checkRule` | 校验规则 | CheckRuleController |
| `roleFormula` | 角色公式 | RoleFormulaController |
| `dataSchema` | 数据源 | DataSchemaController |
| `page` | 页面管理 | PageController |
| `optApi` | API管理 | OptApiInfoController |
| `dataScope` | 数据权限 | OptScopeController |
| `workflow` | 工作流（已有） | FlowDefineController / FlowEngineController |
| `flowModule` | 流程模块 | FlowModuleController |
| `file` | 文件管理 | FileController / UploadController / DownloadController |
| `im` | 即时通讯 | ImGroupController / ImMessageController |
| `calendar` | 工作日历 | CalendarController |
| `helpDoc` | 帮助文档 | HelpDocController |

文件上传/下载使用 `moduleId=file`，对应方法为 `upload`、`download`；工作流预警使用 `workflow / warning`。模块表示领域，方法表示动作。

## 三、optMethod 规范

### 3.1 命名规则

- 使用英文小写驼峰（camelCase）
- 如果不在注解中指定 method，切面默认使用 Java 方法名
- 对于通用 CRUD 操作，建议显式指定标准名称

### 3.2 标准值

**通用操作：**

| optMethod | 含义 |
|---|---|
| `create` | 创建实体 |
| `update` | 修改实体 |
| `delete` | 删除实体 |
| `publish` | 发布（版本/流程/页面） |
| `login` | 用户登录 |
| `logout` | 用户登出 |
| `upload` | 上传文件 |
| `download` | 下载文件 |

**业务特定操作（按模块）：**

| moduleId | optMethod | 含义 |
|---|---|---|
| user | `changePassword` | 修改密码 |
| user | `changeStatus` | 变更状态 |
| user | `removeFromTenant` | 移出租户 |
| organize | `addUserUnit` | 添加用户机构关系 |
| organize | `inviteUser` | 邀请用户 |
| organize | `acceptApply` | 接受申请 |
| organize | `rejectApply` | 拒绝申请 |
| workGroup | `addMember` | 添加成员 |
| workGroup | `removeMember` | 移除成员 |
| tenant | `transfer` | 转移负责人（已有） |
| application | `changePM` | 更换负责人 |
| application | `configResources` | 配置资源 |
| metadata | `syncTables` | 同步表结构 |
| metadata | `syncDatabase` | 反向工程 |
| tableDesign | `syncToDb` | 同步到数据库 |
| workflow | `createFlow` | 创建流程（已有） |
| workflow | `submitNode` | 提交节点（已有） |
| workflow | `rollback` | 回退（已有） |
| workflow | `updateFlowState` | 变更流程状态（已有） |
| workflow | `updateNodeState` | 变更节点状态（已有） |
| file | `move` | 移动文件 |
| file | `createLibrary` | 创建文件库 |
| im | `addMember` | 添加群成员 |
| im | `removeMember` | 移除群成员 |

### 3.3 命名一致性

新增日志沿用 camelCase 领域和方法标识，例如 `workflow / updateFlowState`。中文用于可读正文，不用作 `optMethod`；新增操作同步调用方与查询筛选，不为旧拼写新增日志别名。

## 四、optContent 规范

### 4.1 格式

```
{中文动词}{对象类型}：{关键标识}
```

- 中文动词：创建、修改、删除、发布、提交、上传、下载、分配、回退、转移、邀请
- 对象类型：用户、机构、应用、模块、页面、流程、文件、角色、工作组
- 关键标识：对象名称或编号，帮助定位具体操作了什么

### 4.2 模板示例

```java
// system 模块
"创建用户：{userInfo.userName}({userInfo.userCode})"
"修改用户信息：{userInfo.userName}"
"重置用户密码：{userInfo.userCode}"
"变更用户状态：{userInfo.userCode}"
"移出租户用户：{userCode}"
"创建机构：{unitInfo.unitName}"
"修改机构：{unitInfo.unitName}"
"删除机构：{unitCode}"
"添加用户机构关系：{userUnit.userCode}"
"邀请用户加入租户：{userCode}"
"创建工作组：{workGroup.groupName}"
"添加工作组成员：{userCode}"
"创建角色：{roleInfo.roleName}"
"修改角色权限：{roleCode}"

// application 模块
"创建应用：{applicationInfo.appName}"
"修改应用：{applicationInfo.appName}"
"删除应用：{applicationId}"
"更换应用负责人：{applicationId}"
"配置项目资源：{applicationId}"
"创建模块：{moduleInfo.moduleName}"
"修改模块：{moduleInfo.moduleName}"
"删除模块：{moduleId}"

// resource 模块
"修改表元数据：{tableId}"
"修改列元数据：{tableId}.{columnCode}"
"同步数据库表结构"
"反向工程同步数据库：{databaseId}"
"创建关联关系"
"删除关联关系：{relationId}"

// page 模块
"创建页面：{pageDefine.pageName}"
"修改页面：{pageDefine.pageName}"
"删除页面：{pageId}"
"发布页面：{pageId}"

// dde 模块
"创建API：{optApiInfo.apiName}"
"修改API：{optApiInfo.apiName}"
"删除API：{apiId}"
"发布API：{optApiInfo.apiName}"

// file 模块（已有，保持）
"上传文件：{fileName}"
"下载文件：{fileName}"
"删除文件：{fileId}"
"移动文件：{fileId}"
"创建文件库：{libraryInfo.libraryName}"
```

### 4.3 注解使用示例

```java
@RecordOperationLog(content = "创建应用：{applicationInfo.appName}", module = "application", method = "create")
public void createApp(@RequestBody ApplicationInfo applicationInfo, String topUnit) { ... }

@RecordOperationLog(content = "删除应用：{applicationId}", module = "application", method = "delete")
public void deleteApp(@PathVariable String applicationId, String topUnit) { ... }

@RecordOperationLog(content = "修改用户信息：{userInfo.userName}", module = "user", method = "update")
public void updateUserInfo(@RequestBody UserInfo userInfo, String topUnit) { ... }
```

## 五、记录方式选择

### 5.1 核心原则

**只有方法参数中包含了所有日志所需信息时，才能使用 @RecordOperationLog 注解。** 否则必须使用 `OperationLogCenter.log()`。

@RecordOperationLog 切面只能访问以下信息：
- 方法参数（通过反射获取参数名和值）
- 请求参数（query string / form data）
- Session 中的 UserInfo（通过 `{loginUser.xxx}` 访问）
- 客户端 IP

如果日志内容需要的信息不在上述范围内（比如需要从数据库查询对象名称、需要对比变更前后的值、需要业务计算结果），则必须使用编程方式。

### 5.2 可以使用 @RecordOperationLog 的场景

| 条件 | 示例 |
|---|---|
| @RequestBody 中包含了对象名称等关键信息 | 创建/修改用户，参数中有 userName |
| @PathVariable 中有对象标识 | 删除操作，路径中有 ID |
| 请求参数中有足够的上下文 | topUnit、applicationId 等 |
| 不需要记录变更前的旧值 | 创建操作、删除操作 |
| 不需要从数据库查询额外信息 | 参数本身就是完整的 |

**典型适用方法：**

```java
// ✅ 可以用注解：参数中有 applicationInfo，包含 appName
@RecordOperationLog(content = "创建应用：{applicationInfo.appName}", module = "application", method = "create")
public void createApp(@RequestBody ApplicationInfo applicationInfo, String topUnit) { ... }

// ✅ 可以用注解：PathVariable 中有 applicationId
@RecordOperationLog(content = "删除应用：{applicationId}", module = "application", method = "delete")
public void deleteApp(@PathVariable String applicationId, String topUnit) { ... }

// ✅ 可以用注解：参数中有 userInfo，包含 userName 和 userCode
@RecordOperationLog(content = "修改用户信息：{userInfo.userName}({userInfo.userCode})", module = "user", method = "update")
public void updateUserInfo(@RequestBody UserInfo userInfo, String topUnit) { ... }
```

### 5.3 必须使用 OperationLogCenter.log() 的场景

| 条件 | 示例 | 原因 |
|---|---|---|
| 需要记录变更前后差异 | 修改应用配置 | 需要先查数据库获取旧值 |
| 参数中没有对象名称，只有 ID | 变更状态接口只传 taskId + state | 日志需要显示任务标题，需查库 |
| 操作在 Service 层内部触发 | 工作流引擎自动流转 | 不经过 Controller |
| 批量操作需要逐条记录 | 批量删除、批量状态变更 | 循环中记录 |
| 操作结果影响日志内容 | 流程提交后需记录下一节点信息 | 需要执行后才知道结果 |
| 条件性记录 | 只在特定条件下才记录日志 | 注解无法做条件判断 |
| 需要记录计算值 | 文件大小、耗时等运行时数据 | 参数中没有这些信息 |

**典型适用方法：**

```java
// ❌ 不能用注解：参数只有 taskId 和 newState，日志需要显示任务标题
// 需要先查库获取 taskTitle
public void changeTaskState(@PathVariable String taskId, String newState, String topUnit) {
    DevelopTaskInfo task = taskDao.getObjectById(taskId);
    // ... 业务逻辑 ...
    OperationLogCenter.log(OperationLog.create()
        .module("developTask").method("changeState")
        .topUnit(topUnit).user(currentUser.getUserCode())
        .tag(taskId)
        .content("变更任务状态：" + task.getTaskTitle() + " → " + newState));
}

// ❌ 不能用注解：需要记录变更前后差异
public void updateAppConfig(String applicationId, JSONObject newConfig, String topUnit) {
    ApplicationInfo oldApp = appDao.getObjectById(applicationId);
    // ... 更新逻辑 ...
    OperationLog log = OperationLog.create()
        .module("application").method("update")
        .topUnit(topUnit).user(currentUser.getUserCode())
        .tag(applicationId)
        .content("修改应用前端配置：" + oldApp.getAppName());
    log.makeDifference(oldConfig, newConfig);
    OperationLogCenter.log(log);
}

// ❌ 不能用注解：Service 层内部操作，不经过 Controller
// （工作流引擎中的流程流转）
public void submitNode(FlowInstance flowInst, NodeInstance nodeInst, ...) {
    // ... 流转逻辑 ...
    OperationLogCenter.log(OperationLog.create()
        .module("workflow").method("submitNode")
        .topUnit(flowInst.getTopUnit())
        .application(flowInst.getApplicationId())
        .user(userCode)
        .tag(flowInst.getFlowInstId())
        .content("提交流程节点：" + nodeInst.getNodeName()));
}
```

### 5.4 判断流程图

```
方法参数中是否包含日志所需的全部信息？
  │
  ├─ 是 → 是否需要记录变更前的旧值？
  │         ├─ 否 → ✅ 使用 @RecordOperationLog
  │         └─ 是 → ❌ 使用 OperationLogCenter.log()
  │
  └─ 否 → ❌ 使用 OperationLogCenter.log()
```

## 六、维护与核对

修改日志时核对真实租户、平台/业务应用、模块、方法、操作者及对象标识；检查成功和异常分支是否各写一次，避免注解与编程日志重复。批量和异步操作使用各自真实上下文，不依赖不存在的 HTTP 参数。切面字段行为以源码及相应用例为准，阶段修复和执行结果另写 `process/`。
