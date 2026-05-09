# 操作日志 topUnit 重构结果记录

## 重构目标
为所有 `@RecordOperationLog` 注解和 `OperationLogCenter.log()` 调用确保 `topUnit` 字段可靠获取。

## A类：注解表达式方式（topUnit 从方法参数直接获取）

共 ~30 个方法，已通过 `topUnit = "xxx.topUnit"` 注解属性解决。

| 控制器 | 方法 | topUnit 来源 |
|--------|------|-------------|
| HelpDocController | createHelpDoc, updateHelpDoc | `helpDoc.topUnit` |
| PageController | createPageDraft | `pageDraft.topUnit` |
| OptApiInfoController | createOptApiDraft, updateOptApiDraft | `optApiDraft.topUnit` |
| CalendarController | saveWorkCalendar, deleteWorkDay | `workCalendar.topUnit` / PathVariable |
| RolePowerController | saveRole, updateRole, saveRolePower, saveUserRole | `*.topUnit` |
| OrganizeController | 8个方法 | `*.topUnit` |
| GroupController | createGroupMember, updateGroupMember, leaderHandOver | `workGroup.topUnit` |
| ImGroupController | createGroup, updateGroup | `group.topUnit` |
| ApplicationController | createApplication, updateApplication, configureApplicationResources | `*.topUnit` |
| CheckRuleController | createCheckRule, updateCheckRule | `checkRule.topUnit` |
| DictionaryController | createCatalog, updateCatalog | `dataCatalog.topUnit` |
| RoleFormulaController | createRoleFormula, updateRoleFormula | `roleFormula.topUnit` |
| FlowDefineController | updateFlowDefine | `flowInfo.topUnit` |
| FileController | createFileLibrary, updateFileLibrary | `fileLibraryInfo.topUnit` |

## B类：编程式日志方式（需 DB 查询获取 topUnit）

共 ~45 个方法，已转换为 `OperationLogCenter.log()` 编程式调用。

### FlowModuleController（12个方法）
| 方法 | topUnit 获取路径 |
|------|-----------------|
| saveFlowRoleDefine | `roleDefine.getModuleId()` → assertModule → applicationId → ApplicationInfo.topUnit |
| updateFlowRoleDefine | 同上 |
| deleteFlowRoleDefine | `moduleId` → assertModule → applicationId → ApplicationInfo.topUnit |
| saveFlowVariableDefine | `variableDefine.getModuleId()` → assertModule → ... |
| updateFlowVariableDefine | 同上 |
| deleteFlowVariableDefine | `moduleId` → assertModule → ... |
| saveFlowStageDefine | `stageDefine.getModuleId()` → assertModule → ... |
| updateFlowStageDefine | 同上 |
| deleteFlowStageDefine | `moduleId` → assertModule → ... |
| saveFlowOrganizeDefine | `organizeDefine.getModuleId()` → assertModule → ... |
| updateFlowOrganizeDefine | 同上 |
| deleteFlowOrganizeDefine | `moduleId` → assertModule → ... |

### FlowDefineController（7个方法）
| 方法 | topUnit 获取路径 |
|------|-----------------|
| createFlowDefine | assertModule/assertApplication → ApplicationInfo.topUnit |
| disableFlow | assertFlow → FlowInfo.topUnit |
| enableFlow | assertFlow → FlowInfo.topUnit |
| moveToRecycleBin | assertFlow → FlowInfo.topUnit |
| recoverFromRecycleBin | assertFlow → FlowInfo.topUnit |
| deleteFromRecycleBin | assertApplication → ApplicationInfo.topUnit |
| copyWorkFlow | assertFlow → FlowInfo.topUnit |

### FileController（3个方法）
| 方法 | topUnit 获取路径 |
|------|-----------------|
| createFileFolder | parentFolder.libraryId → FileLibraryInfo.topUnit |
| updateFileFolder | dbFolder.libraryId → FileLibraryInfo.topUnit |
| updateFileInfo | dbFileInfo.libraryId → FileLibraryInfo.topUnit |

### 补充：FileController 已有编程式日志补充 topUnit（3个方法）
| 方法 | topUnit 获取路径 |
|------|-----------------|
| deleteFileLibrary | FileLibraryInfo.topUnit（已有） |
| deleteFileFolder | folderInfo.libraryId → FileLibraryInfo.topUnit（新增） |
| deleteFile | folderInfo.libraryId → FileLibraryInfo.topUnit（新增） |

### OptScopeController（2+1个方法）
| 方法 | topUnit 获取路径 |
|------|-----------------|
| createOptDataScope | moduleId → checkOptModulePowerAndGetTopUnit → ApplicationInfo.topUnit |
| updateOptDataScope | 同上 |
| deleteOptDataScope | 同上（补充 topUnit） |

### ApplicationController（2个方法）
| 方法 | topUnit 获取路径 |
|------|-----------------|
| updateApplicationFrontendConfig | applicationId → ApplicationInfo.topUnit |
| changeApplicationManager | applicationId → ApplicationInfo.topUnit |

### ModuleController（2个方法）
| 方法 | topUnit 获取路径 |
|------|-----------------|
| createModule | applicationId → ApplicationInfo.topUnit |
| updateModule | moduleId → checkModuleAndPower → ApplicationInfo.topUnit |

### TableDesignController（4+3个方法）
| 方法 | topUnit 获取路径 |
|------|-----------------|
| saveTableStruct | serviceId → MetaDataCache.getDataService → DataService.topUnit |
| updateViewSql | 同上 |
| updateTableStruct | 同上 |
| updateFromSql | 同上 |
| deleteTableStruct | 同上（补充 topUnit） |
| publishSingleTable | 同上（补充 topUnit） |
| publishDatabaseTables | databaseId → DataService.topUnit（补充 topUnit） |

### MetaDataController（7个方法）
| 方法 | topUnit 获取路径 |
|------|-----------------|
| syncTablesMateData | databaseId → DataService.topUnit |
| syncDatabaseMateData | 同上 |
| updateMetaTable | tableId → getTopUnitByTableId → DataService.topUnit |
| updateMetaColumns | 同上 |
| createTableRelation | parentTableId → getTopUnitByTableId → ... |
| updateTableRelation | 同上 |
| deleteTableRelation | 同上 |

### ImGroupController（1+2个方法）
| 方法 | topUnit 获取路径 |
|------|-----------------|
| addGroupMember | groupId → ImGroup.topUnit |
| deleteGroup | groupId → ImGroup.topUnit（补充 topUnit） |
| removeGroupMember | groupId → ImGroup.topUnit（补充 topUnit） |

## C类：平台级操作（使用 SYSTEM_TENANT_TOP_UNIT）

| 控制器 | 方法 | topUnit | 说明 |
|--------|------|---------|------|
| PersonalSettingController | registerUser | SYSTEM_TENANT_TOP_UNIT | 用户注册，无租户上下文 |
| PersonalSettingController | changePassword | SYSTEM_TENANT_TOP_UNIT | 个人修改密码 |
| PersonalSettingController | blankOut | SYSTEM_TENANT_TOP_UNIT | 用户注销账户 |
| TenantController | createTenant | SYSTEM_TENANT_TOP_UNIT | 平台管理员创建租户 |

## 已有编程式日志（topUnit 已正确）

| 控制器 | 方法 | topUnit 来源 |
|--------|------|-------------|
| FlowDefineController | publishFlow | FlowInfo.topUnit |
| ApplicationController | deleteApplication | ApplicationInfo.topUnit |
| ModuleController | deleteModule | 无（补充待定） |
| TableDesignController | publishModuleTables | ApplicationInfo.topUnit |

## 修改的文件清单

### 核心框架
- `RecordOperationLog.java` — 新增 `topUnit()` 属性
- `RecordOperationLogAspect.java` — 新增 `resolveTopUnit()` 三层解析

### A类控制器（15个文件）
- HelpDocController.java, PageController.java, FileController.java (A部分)
- OptApiInfoController.java, CalendarController.java, RolePowerController.java
- OrganizeController.java, GroupController.java, FlowDefineController.java (A部分)
- ImGroupController.java (A部分), ApplicationController.java (A部分)
- CheckRuleController.java, DictionaryController.java, RoleFormulaController.java

### B类控制器（11个文件）
- FlowModuleController.java — 12个方法转编程式
- FlowDefineController.java — 7个方法转编程式
- FileController.java — 3个注解转编程式 + 3个已有补充 topUnit
- OptScopeController.java — 2个注解转编程式 + 1个已有补充 topUnit
- ApplicationController.java — 2个方法转编程式
- ModuleController.java — 2个方法转编程式
- TableDesignController.java — 4个注解转编程式 + 3个已有补充 topUnit
- MetaDataController.java — 7个注解转编程式
- ImGroupController.java — 1个注解转编程式 + 2个已有补充 topUnit
- TenantController.java — 1个注解添加 topUnit

### C类控制器（2个文件）
- PersonalSettingController.java — 3个注解添加 SYSTEM_TENANT_TOP_UNIT
- TenantController.java — 1个注解添加 SYSTEM_TENANT_TOP_UNIT

## 编译状态
✅ `mvn clean compile` 通过

---

## 第二轮：注解属性必填校验

### 变更
将 `RecordOperationLog` 注解的 `module()`、`method()`、`topUnit()` 去掉 default 值，设为必填。

### 编译发现的缺失及修复

| 文件 | 方法 | 缺失属性 | 修复内容 |
|------|------|----------|----------|
| CalendarController.java:46 | deleteWorkDay | topUnit | 添加 `topUnit = "topUnit"` |
| OptLogController.java:93 | deleteByTime | module, method, topUnit | 添加 `module = "optLog"`, `method = "delete"`, `topUnit = "topUnit"` |
| RolePowerController.java:146 | saveRolePower | topUnit | 添加 `topUnit = "topUnit"` |
| TenantController.java:115 | deleteTenantAdmin | topUnit | 添加 `topUnit = "topUnit"` |
| UserManagerController.java:76 | updateUserInfo | topUnit | 添加 `topUnit = "topUnit"` |
| UserManagerController.java:96 | changeUserPassword | topUnit | 添加 `topUnit = "topUnit"` |
| UserManagerController.java:117 | changeUserStatus | topUnit | 添加 `topUnit = "topUnit"` |
| UserManagerController.java:191 | removeUserFromTenant | topUnit | 添加 `topUnit = "topUnit"` |

### 最终校验结果
全量搜索 48 个 `@RecordOperationLog` 注解，**全部** 含有 `module`、`method`、`topUnit` 三个必填属性，无遗漏。

### 编译状态
✅ `mvn clean compile` 通过（必填校验后）

---

## 第三轮：FlowEngineController / FlowManagerController 操作日志

### 变更
为 FlowEngineController 和 FlowManagerController 的所有写操作方法添加操作日志。

### 新增 FlowOptAuthUtil 辅助方法

| 方法 | 返回类型 | 说明 |
|------|----------|------|
| `assertAndLogFlowInstance` | `FlowInstance` | 校验流程实例权限 + 记录日志，返回 FlowInstance |
| `assertAndLogFlowInstanceByNode` | `FlowInstance` | 通过节点实例ID校验流程实例权限 + 记录日志 |
| `assertAndLogFlow` | `FlowInfo` | 改为返回 FlowInfo（原为 void） |

### FlowDefineController（1个方法补充）
| 方法 | topUnit 获取路径 |
|------|-----------------|
| saveDraftFlowDefJson | assertAndLogFlow → FlowInfo.topUnit |

### FlowEngineController（20个方法）
| 方法 | topUnit 获取路径 |
|------|-----------------|
| createFlowInstance | assertAndLogFlow → FlowInfo.topUnit |
| submitOpt | assertAndLogFlowInstanceByNode → FlowInstance.topUnit |
| rollBackNode | assertAndLogFlowInstanceByNode → FlowInstance.topUnit |
| reclaimNode | assertAndLogFlowInstanceByNode → FlowInstance.topUnit |
| createIsolatedNodeInst | assertAndLogFlowInstance → FlowInstance.topUnit |
| duplicateMultiNodeInst | assertAndLogFlowInstance → FlowInstance.topUnit |
| createPrepNodeInst | assertAndLogFlowInstance → FlowInstance.topUnit |
| updateNodeInstanceParam | assertAndLogFlowInstanceByNode → FlowInstance.topUnit |
| lockNodeTask | assertAndLogFlowInstanceByNode → FlowInstance.topUnit |
| updateFlowInstParentNode | assertAndLogFlowInstance → FlowInstance.topUnit |
| disableOtherBranchNodes | assertAndLogFlowInstanceByNode → FlowInstance.topUnit |
| saveFlowVariable | assertAndLogFlowInstance → FlowInstance.topUnit |
| saveFlowNodeVariable | assertAndLogFlowInstanceByNode → FlowInstance.topUnit |
| deleteFlowVariable | assertAndLogFlowInstance → FlowInstance.topUnit |
| assignFlowWorkTeam | assertAndLogFlowInstance → FlowInstance.topUnit |
| addFlowWorkTeam | assertAndLogFlowInstance → FlowInstance.topUnit |
| deleteFlowWorkTeam | assertAndLogFlowInstance → FlowInstance.topUnit |
| deleteFlowWorkTeamUser | assertAndLogFlowInstance → FlowInstance.topUnit |
| assignFlowOrganize | assertAndLogFlowInstance → FlowInstance.topUnit |
| addFlowOrganize | assertAndLogFlowInstance → FlowInstance.topUnit |
| deleteFlowOrganize | assertAndLogFlowInstance → FlowInstance.topUnit |
| deleteFlowOrganizeUnit | assertAndLogFlowInstance → FlowInstance.topUnit |

### FlowManagerController（19个方法）
| 方法 | topUnit 获取路径 |
|------|-----------------|
| updateFlowInst | assertAndLogFlowInstance → FlowInstance.topUnit |
| updateFlowInstUnit | assertAndLogFlowInstance → FlowInstance.topUnit |
| suspendInstance | assertAndLogFlowInstance → FlowInstance.topUnit |
| activateInstance | assertAndLogFlowInstance → FlowInstance.topUnit |
| stopInstance | assertAndLogFlowInstance → FlowInstance.topUnit |
| updateFlowState (单个) | assertAndLogFlowInstance → FlowInstance.topUnit |
| updateFlowState (批量) | assertAndLogFlowInstance × N → FlowInstance.topUnit |
| suspendNodeInstance | assertAndLogFlowInstanceByNode → FlowInstance.topUnit |
| activateNodeInstance | assertAndLogFlowInstanceByNode → FlowInstance.topUnit |
| updateNodeState | assertAndLogFlowInstanceByNode → FlowInstance.topUnit |
| forceCommit | assertAndLogFlowInstanceByNode → FlowInstance.topUnit |
| reStartFlow | assertAndLogFlowInstance → FlowInstance.topUnit |
| assignNodeTask | assertAndLogFlowInstanceByNode → FlowInstance.topUnit |
| deleteFlowInstById | assertAndLogFlowInstance → FlowInstance.topUnit |
| batchDeleteFlowInst | assertAndLogFlowInstance × N → FlowInstance.topUnit |
| suspendFlowInstTimer | assertAndLogFlowInstance → FlowInstance.topUnit |
| activizeFlowInstTimer | assertAndLogFlowInstance → FlowInstance.topUnit |
| suspendNodeInstTimer | assertAndLogFlowInstanceByNode → FlowInstance.topUnit |
| activizeNodeInstTimer | assertAndLogFlowInstanceByNode → FlowInstance.topUnit |
| upgradeFlowVersion | assertFlow + OperationLogCenter.log → FlowInfo.topUnit |

### 修改的文件清单
- `FlowOptAuthUtil.java` — 新增 assertAndLogFlowInstance / assertAndLogFlowInstanceByNode；assertAndLogFlow 改为返回 FlowInfo
- `FlowDefineController.java` — saveDraftFlowDefJson 补充日志
- `FlowEngineController.java` — 20个写方法全部添加操作日志
- `FlowManagerController.java` — 19个写方法全部添加操作日志

### 编译状态
✅ `mvn clean compile` 全项目通过
