# 操作日志记录完善计划 - 设计方案与研发计划

## 一、现状分析

### 1.1 日志记录方式

系统当前有两种日志记录方式：

**方式一：@RecordOperationLog 注解（AOP 切面）**
- 位置：`framework/logbook/RecordOperationLogAspect.java`
- 特点：声明式，在 Controller 方法上标注即可
- 能力：自动获取方法参数、Session 用户信息、请求 IP、执行时间
- 限制：只能获取方法参数和 Session 信息，无法获取 Service 层的业务上下文（如操作前后的对象差异）
- 当前使用：仅 2 个 Controller 使用（DictionaryController 2处、OptLogController 1处）

**方式二：OperationLogCenter.log() 静态方法**
- 位置：`framework/logbook/OperationLogCenter.java`
- 特点：编程式，可在任意位置调用
- 能力：完全灵活，可记录任意上下文信息，支持 makeDifference 差异比较
- 当前使用：
  - `FlowEngineImpl` - 6 处（流程创建、回退、节点状态变更等）
  - `FlowInstManagerImpl` - 17 处（流程实例管理各类操作）
  - `FlowTaskManagerImpl` - 2 处（任务分配）
  - `FileManagerImpl` - 1 处（文件下载）
  - `TenantManagerImpl` - 1 处（租户负责人交接）
  - `UploadController` - 2 处（文件上传）
  - `LogWriteOperation` - 1 处（DDE 引擎日志写入组件）

### 1.2 日志覆盖率统计

| 模块 | Controller 数 | 写操作方法数 | 已有日志 | 覆盖率 |
|------|-------------|------------|---------|--------|
| system（系统管理） | 8 | 71 | 1(Service层) | ~1% |
| application（应用管理） | 6 | 27 | 0 | 0% |
| resource（资源元数据） | 8 | 44 | 2(注解) | ~5% |
| workflow（工作流） | 5 | 73 | 25(Service层) | ~34% |
| file（文件管理） | 4 | 11 | 3 | ~27% |
| page（页面管理） | 1 | 6 | 0 | 0% |
| dde（数据引擎） | 7 | 23 | 1(DDE组件) | ~4% |
| foundation（基础服务） | 3 | 6 | 1(注解) | ~17% |
| im（即时通讯） | 2 | 10 | 0 | 0% |
| pm（项目管理） | 2 | 5 | 0 | 0% |
| **合计** | **46** | **276** | **33** | **~12%** |

### 1.3 OperationLog 结构评估

当前字段：

```java
logId          // ES文档ID
logLevel       // 日志级别：0信息 1错误 2警告 3调试 4机构可见 5仅自己可见
userCode       // 操作用户
unitCode       // 用户所属机构
topUnit        // 租户
correlationId  // 请求协作号（用于链路追踪）
optTime        // 操作时间（Long毫秒时间戳）
applicationId  // 业务系统编号
moduleId       // 操作业务编号
optMethod      // 业务操作方法
optTag         // 业务对象主键
loginIp        // 登录IP
optContent     // 日志内容描述
newValue       // 更新后新值
oldValue       // 更新前旧值
```

**评估结论：结构基本满足需求，但有以下不足：**

1. **optMethod 取值不统一**：无法快速区分 create/update/delete/other，需要规范化取值
2. **moduleId 取值不统一**：无法快速定位操作的业务模块，需要规范化取值
3. **缺少操作结果**：无法知道操作是否成功（虽然 @RecordOperationLog 的 AfterThrowing 会记录错误）
4. **optContent 格式不统一**：有的是模板字符串，有的是自由文本，不利于 AI 总结

## 二、设计方案

### 2.1 日志记录原则

**记录范围（关键操作）：**
- 所有实体的创建、修改、删除操作
- 状态变更操作（任务状态、流程状态、应用状态等）
- 权限变更操作（角色分配、成员管理等）
- 关键业务操作（文件上传下载、流程提交审批等）

**不记录：**
- 纯查询操作（GET 请求）
- DDE RunApi 执行（量大且已有独立的 CallApiLog）
- AI 对话和生成操作（非业务变更）
- 调试和测试操作
- 验证码获取、心跳等技术性操作

### 2.2 OperationLog 结构评估结论：无需修改

现有字段已能满足需求：
- `optMethod` 已对应操作类型（create/update/delete），且已有常量定义 `P_OPT_LOG_METHOD_C/U/D`
- `moduleId` 已对应操作对象类型（标识操作所属的业务模块）

**关键是规范化这两个字段的取值**，确保填写一致，便于后续查询和 AI 总结。

### 2.3 日志记录方式选择策略

| 场景 | 推荐方式 | 理由 |
|------|---------|------|
| Controller 层简单 CRUD | @RecordOperationLog 注解 | 信息足够，代码简洁 |
| 需要记录操作前后差异 | OperationLogCenter.log() 在 Service 层 | 需要读取旧值做对比 |
| 复杂业务流程中的关键节点 | OperationLogCenter.log() 在 Service 层 | 需要业务上下文 |
| 批量操作 | OperationLogCenter.log() 在 Service 层 | 需要循环中记录 |

### 2.4 @RecordOperationLog 注解现状评估

当前注解已具备足够的能力：
- `content` - 日志内容模板，支持变量替换
- `module` - 对应 moduleId
- `method` - 对应 optMethod
- `tag` - 业务对象主键
- `newValue`/`oldValue` - 变更前后值
- `timing` - 记录执行耗时
- `appendRequest` - 将请求参数放入 newValue

**无需修改注解结构**，只需在使用时规范化 `module` 和 `method` 的取值。

### 2.5 optContent 内容规范

为了让 AI 能更好地理解和总结操作日志，统一 optContent 的格式：

**格式模板：** `{动作}{对象}[：{关键信息}]`

示例：
- `创建应用：测试管理系统`
- `修改用户信息：张三(zhangsan)`
- `删除模块：用户管理`
- `发布流程定义：请假审批流程 v2`
- `提交流程：请假申请(FLOW001)`
- `上传文件：设计文档.pdf(2.3MB)`
- `修改元数据表：sys_user_info，新增字段phone`

**规范要点：**
1. 使用中文动词开头（创建/修改/删除/发布/提交/上传/下载/分配/回退）
2. 紧跟操作对象类型
3. 冒号后附关键标识信息（名称、编号等）
4. 控制在 100 字以内

## 三、各模块日志记录方案

### 3.1 system 模块（系统管理）- 高优先级

| Controller | 方法 | 记录方式 | optMethod | optContent 模板 |
|-----------|------|---------|-----------|----------------|
| UserManagerController | createUser | 编程式 | create | 创建用户：{userName}({userCode}) |
| UserManagerController | updateUserInfo | 注解 | update | 修改用户信息：{userName} |
| UserManagerController | changeUserPassword | 注解 | changePassword | 重置用户密码：{userCode} |
| UserManagerController | changeUserStatus | 注解 | changeStatus | 变更用户状态：{userCode} |
| UserManagerController | removeUserFromTenant | 注解 | removeFromTenant | 移出租户用户：{userCode} |
| OrganizeController | saveUnit | 注解 | create | 创建机构：{unitInfo.unitName} |
| OrganizeController | updateUnit | 注解 | update | 修改机构：{unitInfo.unitName} |
| OrganizeController | deleteUnit | 编程式 | delete | 删除机构：{unitCode} |
| OrganizeController | saveUserUnit | 注解 | addUserUnit | 添加用户机构关系：{userUnit.userCode} |
| OrganizeController | updateUserUnit | 注解 | updateUserUnit | 修改用户机构关系：{userUnit.userCode} |
| OrganizeController | deleteUserUnit | 编程式 | deleteUserUnit | 删除用户机构关系：{userCode} |
| OrganizeController | inviteUserJoinTenant | 注解 | inviteUser | 邀请用户加入租户：{tenantMemberApply.userCode} |
| OrganizeController | cancelInviteUserJoinTenant | 注解 | cancelInvite | 取消邀请用户：{tenantMemberApply.userCode} |
| OrganizeController | acceptUserApplyJoinTenant | 注解 | acceptApply | 接受用户加入申请：{tenantMemberApply.userCode} |
| OrganizeController | rejectUserApplyJoinTenant | 注解 | rejectApply | 拒绝用户加入申请：{tenantMemberApply.userCode} |
| GroupController | createGroupMember | 注解 | addMember | 添加工作组成员：{workGroup.userCode} |
| GroupController | updateGroupMember | 注解 | update | 修改工作组成员：{workGroup.userCode} |
| GroupController | leaderHandOver | 注解 | handover | 转移工作组组长：{workGroup.userCode} |
| GroupController | deleteGroupMember | 编程式 | removeMember | 移除工作组成员：{userCode} |
| RolePowerController | saveRole | 注解 | create | 创建角色：{roleInfo.roleName} |
| RolePowerController | updateRole | 注解 | update | 修改角色：{roleInfo.roleName} |
| RolePowerController | deleteRole | 编程式 | delete | 删除角色：{roleName}({roleCode}) |
| RolePowerController | saveRolePower | 注解 | addPower | 添加角色权限：{rolePower.roleCode} |
| RolePowerController | deleteRolePower | 编程式 | deletePower | 删除角色权限：{roleCode} |
| RolePowerController | saveUserRole | 注解 | addUserRole | 添加用户角色：{userRole.userCode} |
| RolePowerController | deleteUserRole | 编程式 | deleteUserRole | 删除用户角色：{userCode}-{roleCode} |
| TenantController | createTenant | 注解 | create | 创建租户：{tenantInfo.tenantName} |
| TenantController | setTenantAdmin | 注解 | setAdmin | 设置租户管理员：{workGroup.userCode} |
| TenantController | deleteTenantAdmin | 注解 | deleteAdmin | 删除租户管理员：{userCode} |
| TenantController | transferTenant | 注解 | transfer | 转让租户：{workGroup.topUnit} |
| TenantController | deregisterTenant | 注解 | deregister | 注销租户：{tenantInfo.topUnit} |
| TenantController | configureResources | 注解 | configResources | 配置租户资源：{tenantInfo.topUnit} |
| AuthController | login | 编程式 | login | 用户登录：{userName}({userCode}) |
| AuthController | logout | 编程式 | logout | 用户登出：{userName}({userCode}) |

### 3.2 application 模块（应用管理）- 高优先级

| Controller | 方法 | 记录方式 | optMethod | optContent 模板 |
|-----------|------|---------|-----------|----------------|
| ApplicationController | createApp | 注解 | create | 创建应用：{appName} |
| ApplicationController | updateApp | 注解 | update | 修改应用：{appName} |
| ApplicationController | deleteApp | 注解 | delete | 删除应用：{applicationId} |
| ApplicationController | updateConfig | 注解 | update | 修改应用前端配置：{applicationId} |
| ApplicationController | changePM | 注解 | changePM | 更换应用负责人：{applicationId} |
| ApplicationController | configResources | 注解 | configResources | 配置项目资源 |
| ModuleController | createModule | 注解 | create | 创建模块：{moduleName} |
| ModuleController | updateModule | 注解 | update | 修改模块：{moduleName} |
| ModuleController | deleteModule | 注解 | delete | 删除模块：{moduleId} |
| ApplicationVersionController | createVersion | 注解 | create | 创建应用版本 |
| ApplicationVersionController | publishVersion | 注解 | publish | 发布应用版本 |
| GitVersionController | rollback | 注解 | rollback | 回滚版本：{objectType} |
| GitVersionController | commit | 注解 | commit | 手动提交版本 |

### 3.3 resource 模块（资源元数据）- 中优先级

| Controller | 方法 | 记录方式 | optMethod | optContent 模板 |
|-----------|------|---------|-----------|----------------|
| MetaDataController | updateTable | 注解 | update | 修改表元数据：{tableId} |
| MetaDataController | updateColumn | 注解 | update | 修改列元数据：{tableId}.{columnCode} |
| MetaDataController | syncTables | 注解 | syncTables | 同步数据库表结构 |
| MetaDataController | syncDatabase | 注解 | syncDatabase | 反向工程同步数据库：{databaseId} |
| MetaDataController | createRelation | 注解 | create | 创建关联关系 |
| MetaDataController | deleteRelation | 注解 | delete | 删除关联关系：{relationId} |
| TableDesignController | createTable | 编程式 | create | 创建数据表：{tableName} |
| TableDesignController | deleteTable | 编程式 | delete | 删除数据表：{tableId} |
| TableDesignController | syncToDb | 注解 | syncToDb | 同步表结构到数据库：{tableId} |
| DictionaryController | create | 已有注解 | create | （保持现有） |
| DictionaryController | update | 已有注解 | update | （保持现有） |
| CheckRuleController | create | 注解 | create | 创建校验规则 |
| CheckRuleController | update | 注解 | update | 修改校验规则 |
| CheckRuleController | delete | 注解 | delete | 删除校验规则 |

### 3.4 page 模块（页面管理）- 中优先级

| Controller | 方法 | 记录方式 | optMethod | optContent 模板 |
|-----------|------|---------|-----------|----------------|
| PageController | createPage | 注解 | create | 创建页面：{pageName} |
| PageController | updatePage | 注解 | update | 修改页面：{pageName} |
| PageController | deletePage | 注解 | delete | 删除页面：{pageId} |
| PageController | publishPage | 注解 | publish | 发布页面：{pageName} |
| PageController | saveDraft | 不记录 | - | 草稿保存频繁，不记录 |

### 3.5 dde 模块（数据引擎）- 中优先级

| Controller | 方法 | 记录方式 | optMethod | optContent 模板 |
|-----------|------|---------|-----------|----------------|
| OptApiInfoController | createApi | 注解 | create | 创建API：{apiName} |
| OptApiInfoController | updateApi | 注解 | update | 修改API：{apiName} |
| OptApiInfoController | deleteApi | 注解 | delete | 删除API：{apiId} |
| OptApiInfoController | publishApi | 注解 | publish | 发布API：{apiName} |
| OptScopeController | createScope | 注解 | create | 创建数据权限范围 |
| OptScopeController | updateScope | 注解 | update | 修改数据权限范围 |
| OptScopeController | deleteScope | 注解 | delete | 删除数据权限范围 |
| RunApiController | runApi | 不记录 | - | DDE已有独立的CallApiLog |
| RunDraftController | * | 不记录 | - | 草稿执行操作不记录 |

### 3.6 workflow 模块（工作流）- 已有较好覆盖

工作流模块已在 Service 层有 25 处日志记录，覆盖了核心流程操作。需要补充的：

| Controller | 方法 | 记录方式 | optMethod | optContent 模板 |
|-----------|------|---------|-----------|----------------|
| FlowDefineController | createFlow | 注解 | create | 创建流程定义：{flowName} |
| FlowDefineController | updateFlow | 注解 | update | 修改流程定义：{flowName} |
| FlowDefineController | deleteFlow | 注解 | delete | 删除流程定义：{flowCode} |
| FlowDefineController | publishFlow | 注解 | publish | 发布流程定义：{flowName} |
| FlowModuleController | createModule | 注解 | create | 创建流程模块 |
| FlowModuleController | updateModule | 注解 | update | 修改流程模块 |
| FlowModuleController | deleteModule | 注解 | delete | 删除流程模块 |

### 3.7 file 模块（文件管理）- 已有部分覆盖

| Controller | 方法 | 记录方式 | optMethod | optContent 模板 |
|-----------|------|---------|-----------|----------------|
| UploadController | upload | 已有 | upload | （保持现有） |
| FileController | deleteFile | 注解 | delete | 删除文件：{fileName} |
| FileController | moveFile | 注解 | move | 移动文件：{fileName} |
| FileController | createLibrary | 注解 | createLibrary | 创建文件库：{libraryName} |
| FileController | deleteLibrary | 注解 | delete | 删除文件库 |
| DownloadController | download | 已有(编程式) | download | （保持现有） |

### 3.8 im 模块（即时通讯）- 低优先级

| Controller | 方法 | 记录方式 | optMethod | optContent 模板 |
|-----------|------|---------|-----------|----------------|
| ImGroupController | createGroup | 注解 | create | 创建群组：{groupName} |
| ImGroupController | deleteGroup | 注解 | delete | 删除群组 |
| ImGroupController | addMember | 注解 | addMember | 添加群组成员 |
| ImGroupController | removeMember | 注解 | removeMember | 移除群组成员 |
| ImMessageController | sendMessage | 不记录 | - | 消息发送量大，不记录 |

### 3.9 foundation 模块（基础服务）

| Controller | 方法 | 记录方式 | optMethod | optContent 模板 |
|-----------|------|---------|-----------|----------------|
| CalendarController | create | 注解 | create | 创建工作日历 |
| CalendarController | update | 注解 | update | 修改工作日历 |
| NotifyController | send | 不记录 | - | 通知发送不记录 |
| OptLogController | delete | 已有注解 | delete | （保持现有） |

## 四、实施方案

### 4.1 第一步：制定 moduleId 和 optMethod 规范

**定义各模块的标准 moduleId 值：**

| 模块 | moduleId | 说明 |
|------|----------|------|
| 用户管理 | userManager | 用户增删改、状态变更 |
| 机构管理 | organize | 机构和用户机构关系 |
| 工作组 | workGroup | 工作组和成员管理 |
| 角色权限 | rolePower | 角色和权限管理 |
| 租户管理 | tenant | 租户管理 |
| 认证登录 | auth | 登录登出 |
| 应用管理 | application | 应用生命周期 |
| 模块管理 | module | 应用模块管理 |
| 版本管理 | appVersion | 应用版本和Git |
| 元数据 | metadata | 表和字段元数据 |
| 数据字典 | dictionary | 已有 |
| 页面管理 | page | 页面设计和发布 |
| API管理 | optApi | DDE API管理 |
| 数据权限 | dataScope | 数据权限范围 |
| 工作流 | workflow | 已有 |
| 文件管理 | file | 文件上传下载管理 |
| 即时通讯 | im | 群组管理 |

**定义标准 optMethod 值：**
- `create` - 创建
- `update` - 修改
- `delete` - 删除
- `changeState` - 状态变更
- `publish` - 发布
- `login` / `logout` - 登录登出
- `upload` / `download` - 上传下载（已有）
- 其他业务特定方法保持语义化命名

### 4.2 第二步：高优先级模块日志补全

按以下顺序实施：
1. **system 模块**（~24 个方法）- 用户、机构、角色、租户管理
2. **application 模块**（~13 个方法）- 应用、模块、版本管理

### 4.3 第三步：中优先级模块日志补全

3. **resource 模块**（~14 个方法）- 元数据、字典、校验规则
4. **page 模块**（~4 个方法）- 页面管理
5. **dde 模块**（~7 个方法）- API 管理

### 4.4 第四步：低优先级模块和优化

6. **workflow 模块**（~7 个方法）- 流程定义管理（补充 Controller 层）
7. **file 模块**（~5 个方法）- 文件管理补充
8. **im 模块**（~4 个方法）- 群组管理
9. 统一现有日志的 optContent 格式

## 五、研发计划

### 阶段一：规范制定（0.5天）

| 任务 | 说明 |
|------|------|
| 1.1 确定 moduleId 标准值 | 各模块统一命名 |
| 1.2 确定 optMethod 标准值 | 统一操作方法命名 |
| 1.3 确定 optContent 格式规范 | 统一日志内容模板 |

### 阶段二：system + application 模块（2天）

| 任务 | 文件 | 方法数 |
|------|------|--------|
| 2.1 UserManagerController | UserManagerController.java | 5 |
| 2.2 OrganizeController | OrganizeController.java | 10 |
| 2.3 GroupController | GroupController.java | 4 |
| 2.4 RolePowerController | RolePowerController.java | 4 |
| 2.5 TenantController | TenantController.java | 3 |
| 2.6 AuthController | AuthController.java | 2 |
| 2.7 ApplicationController | ApplicationController.java | 6 |
| 2.8 ModuleController | ModuleController.java | 3 |
| 2.9 ApplicationVersionController | ApplicationVersionController.java | 2 |
| 2.10 GitVersionController | GitVersionController.java | 2 |

### 阶段三：resource + page + dde 模块（2天）

| 任务 | 文件 | 方法数 |
|------|------|--------|
| 3.1 MetaDataController | MetaDataController.java | 6 |
| 3.2 TableDesignController | TableDesignController.java | 3 |
| 3.3 CheckRuleController | CheckRuleController.java | 3 |
| 3.4 RoleFormulaController | RoleFormulaController.java | 3 |
| 3.5 PageController | PageController.java | 4 |
| 3.6 OptApiInfoController | OptApiInfoController.java | 4 |
| 3.7 OptScopeController | OptScopeController.java | 3 |

### 阶段四：workflow + file + im + 优化（2天）

| 任务 | 文件 | 方法数 |
|------|------|--------|
| 4.1 FlowDefineController | FlowDefineController.java | 4 |
| 4.2 FlowModuleController | FlowModuleController.java | 3 |
| 4.3 FileController | FileController.java | 5 |
| 4.4 ImGroupController | ImGroupController.java | 4 |
| 4.5 统一现有日志格式 | FlowEngineImpl等 | 规范化 optContent |
| 4.6 规范化已有日志字段 | 现有日志代码 | 统一 moduleId 和 optMethod 取值 |

### 阶段五：验证与文档（1天）

| 任务 | 说明 |
|------|------|
| 5.1 集成测试 | 验证日志写入 ES 正确性 |
| 5.2 查询验证 | 验证按 moduleId 和 optMethod 过滤 |
| 5.3 工作总结联调 | 验证日志能被工作总结功能正确收集和总结 |

**总计：约 8 个工作日，新增约 80 个方法的日志记录**

## 六、注意事项

1. **性能影响**：日志写入是异步的（3秒批量刷盘），对接口响应时间无影响
2. **ES 存储**：新增约 80 个日志点，按每天每用户平均 50 次操作估算，日志量可控
3. **向后兼容**：不修改 OperationLog 结构，完全兼容
4. **注解 vs 编程式**：优先使用注解方式（约 70%），仅在需要业务上下文时使用编程式
5. **规范化**：统一 moduleId 和 optMethod 取值，便于后续查询过滤和 AI 工作总结
