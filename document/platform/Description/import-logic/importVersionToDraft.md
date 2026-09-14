# importVersionToDraft 导入版本到开发环境 - 处理逻辑说明

## 方法签名

```java
public void importVersionToDraft(String applicationId, String versionId, JSONArray resourceMapping, String optUser)
```

## 功能概述

将指定版本（或本地 Git 仓库当前状态）的数据导入到开发环境（草稿），包括应用信息、模块、页面、接口、流程、数据字典、表结构、校验规则、权限表达式、文件等全量数据。导入过程分两轮：第一轮导入数据并收集主键映射，第二轮根据映射关系更新各对象内部的 ID 引用。

主方法本身只做流程编排，各步骤均委托给独立的私有方法实现。

---

## 处理流程

### 第 0 步：参数校验

- 根据 `applicationId` 查询 `ApplicationInfo`，不存在则抛出异常。

---

### 第 1 步：Git Checkout（`checkoutVersionIfNeeded`）

- 若 `versionId` 为空：直接使用本地仓库当前状态，不执行任何操作。
- 若 `versionId` 不为空：
  - 查询 `ApplicationVersion`，不存在或与应用不匹配则抛出异常。
  - 若版本有 `gitCommitId`，调用 `gitRepoManager.checkoutCommit()` 检出对应提交。

---

### 第 2 步：构建资源ID映射（`buildResourceIdMap`）

- 若 `resourceMapping` 为空，记录 warn 日志，返回空映射，不中断流程。
- 遍历 `resourceMapping`，构建 `resourceIdMap`（旧资源ID → 新资源ID）。
- 读取 `resources.json`，检查其中所有有 `resourceId` 的资源是否都在 `resourceIdMap` 中有覆盖；未覆盖的记录 warn 日志（不抛异常，不中断流程）。

> 注意：不再做数量比较，只验证有效资源ID的覆盖完整性。

---

### 第 3 步：导入应用信息与模块（`importApplicationAndModules`）

- 读取 `application.json` + `modules.json`，调用 `exchangeManager.importApplicationInfo()`。
- 返回 `moduleIdMap`（旧模块ID → 新模块ID）。
- 若 `application.json` 不存在，记录 warn 日志，返回空映射。

---

### 第 4 步：导入数据字典（`importDictionaries`）

- 遍历 `dictionaries/` 目录下所有 `.json` 文件，批量调用 `exchangeManager.importDataDictionaries()`。
- 返回 `catalogCodeMap`（旧字典代码 → 新字典代码）。
- 目录不存在或无文件时返回空映射。

---

### 第 5 步：导入表结构并发布（`importAndPublishTableStructs`）

一次读取文件，完成导入、映射收集、关联关系更新、发布、元数据更新全流程：

**阶段一：逐文件导入**

对 `tableStructs/` 下每个 `.json` 文件：
1. 替换 `resourceId`（使用 `resourceIdMap`）。
2. 替换列（columns）中 `referenceData` 字段的字典代码（使用 `catalogCodeMap`，精确匹配）。
3. 调用 `exchangeManager.importTableStruct()` 导入，收集 `tableIdMap`（旧表ID → 新表ID）。
4. 将已处理的 JSON（含新 `tableId`）缓存到 `processedTableJsonMap`，供后续发布使用，**不再重复读文件**。

**阶段二：更新关联关系**

所有表导入完成后（`tableIdMap` 已完整），遍历 `processedTableJsonMap`，更新每张表 `relations` 中的 `parentTableId` / `childTableId`，并清空 `relationId`（让系统重新生成）。

**阶段三：发布并更新元数据**

对 `tableIdMap` 中每个新表ID：
- 调用 `tableStructManager.publishTable()` 发布表结构到数据库。
- 调用 `exchangeManager.importMetaData()` 更新 ORM 配置（使用缓存的已处理 JSON）。
- 单个表失败不中断整体流程，记录 error 日志后继续。

---

### 第 6 步：导入校验规则

读取 `checkRules.json`：
1. 对每条规则的 `ruleFormula` 字段，使用 `replaceExact()` 精确替换字典代码（使用 `catalogCodeMap`）。
2. 调用 `exchangeManager.importDataCheckRules()` 导入，返回 `ruleIdMap`（旧规则ID → 新规则ID）。

---

### 第 7 步：导入权限表达式

读取 `roleFormulas.json`，调用 `exchangeManager.importRoleFormulas()`：
- 返回 `formulaCodeMap`（旧公式代码 → 新公式代码）。

---

### 第 8 步：导入模块数据（`importModuleData`）

遍历 `modules/` 目录下每个模块子目录，分别调用三个私有方法：

#### 8.1 页面（`importModulePages`）
- 读取 `pages/` 下所有 `.json`，替换 `moduleId`（使用 `moduleIdMap`）。
- 批量调用 `exchangeManager.importPageDrafts()`，收集 `pageIdMap`。

#### 8.2 接口（`importModuleApis`）
- 读取 `apis/` 下所有 `.json`，替换 `moduleId`（使用 `moduleIdMap`）。
- 批量调用 `exchangeManager.importOptApiDrafts()`，收集 `apiIdMap`。

#### 8.3 流程（`importModuleFlows`）
- 读取 `flows/` 下所有 `.json`，替换 `moduleId`（使用 `moduleIdMap`）。
- 批量调用 `exchangeManager.importFlowDefines()`，收集 `flowCodeMap`。

> 此轮不替换页面/接口/流程之间的相互引用，映射关系尚未全部收集完毕。

---

### 第 9 步：导入文件夹（`importFileFolders`）

读取 `files/fileFolders.json`：
1. 对文件夹列表做**拓扑排序**（`topologicalSortFolders` + `visitFolder` 递归），保证父文件夹先于子文件夹导入，支持任意深度嵌套。
2. 按序调用 `importFileFolder()`，替换 `parentFolder` 字段（使用已处理的 `folderIdMap`），调用 `fileFolderInfoDao.saveNewObject()` 持久化。
3. 收集 `folderIdMap`（旧文件夹ID → 新文件夹ID）。

---

### 第 10 步：导入文件（`importFiles`）

读取 `files/fileList.json`：
- 替换 `folderId`（使用 `folderIdMap`）。
- 根据 `libraryId + fileMd5` 查重（不含旧 `fileId`）：
  - 已存在：直接复用已有文件ID。
  - 不存在：从 `files/folder/{fileMd5}.dat` 读取内容，调用 `fileInfoOpt.saveFile()` 上传。
- 收集 `fileIdMap`（旧文件ID → 新文件ID）。

---

### 第 11 步：更新 JSON 内部引用（第二轮）

所有映射关系收集完毕后，调用 `updateJsonFieldsWithIdMapping()`，分别更新：

| 对象类型 | 更新字段 | 调用方法 |
|---------|---------|---------|
| 页面草稿（PageDraft） | `pageDefinition`、`dataStructure`、`appPageDefinition` | `updatePageJsonFields()` |
| 接口草稿（OptApiDraft） | `dataOptDescJson` | `updateApiJsonFields()` |
| 流程草稿（FlowInfo，flowVersion=0） | `flowJsonDesc`、`expireCallApi` | `updateFlowJsonFields()` |

替换策略：使用 `replaceExact()` 精确匹配替换（字符串值与旧ID完全相等才替换），覆盖以下映射：
`moduleIdMap`、`pageIdMap`、`apiIdMap`、`flowCodeMap`、`catalogCodeMap`、`tableIdMap`、`ruleIdMap`、`formulaCodeMap`、`resourceIdMap`、`fileIdMap`。

三个子方法异常相互隔离，任一失败不影响其他两个执行。

---

## 映射关系汇总

| 映射变量 | 含义 | 来源步骤 |
|---------|------|---------|
| `resourceIdMap` | 资源ID映射 | 步骤 2（入参） |
| `moduleIdMap` | 模块ID映射 | 步骤 3 |
| `catalogCodeMap` | 数据字典代码映射 | 步骤 4 |
| `tableIdMap` | 表结构ID映射 | 步骤 5 |
| `ruleIdMap` | 校验规则ID映射 | 步骤 6 |
| `formulaCodeMap` | 权限表达式代码映射 | 步骤 7 |
| `pageIdMap` | 页面ID映射 | 步骤 8.1 |
| `apiIdMap` | 接口ID映射 | 步骤 8.2 |
| `flowCodeMap` | 流程代码映射 | 步骤 8.3 |
| `folderIdMap` | 文件夹ID映射 | 步骤 9 |
| `fileIdMap` | 文件ID映射 | 步骤 10 |

---

## 私有方法一览

| 方法 | 职责 |
|------|------|
| `checkoutVersionIfNeeded` | Git checkout |
| `buildResourceIdMap` | 构建资源ID映射并验证完整性 |
| `importApplicationAndModules` | 导入应用信息与模块 |
| `importDictionaries` | 导入数据字典 |
| `importAndPublishTableStructs` | 导入表结构、更新关联关系、发布、更新元数据 |
| `importModuleData` | 编排模块下页面/接口/流程的导入 |
| `importModulePages` | 导入单模块页面 |
| `importModuleApis` | 导入单模块接口 |
| `importModuleFlows` | 导入单模块流程 |
| `importFileFolders` | 导入文件夹（拓扑排序） |
| `topologicalSortFolders` / `visitFolder` | 文件夹拓扑排序 |
| `importFiles` | 导入文件 |
| `importFileFolder` | 持久化单个文件夹 |
| `importFile` | 持久化单个文件（含去重） |

---

## 异常处理

- 整体方法捕获所有异常，统一包装为 `ObjectException` 抛出。
- 表结构发布/元数据更新单个失败不中断整体流程（catch 后 continue）。
- 第二轮三个更新子方法（页面/接口/流程）异常相互隔离，各自 catch，互不影响。
- 文件夹/文件导入失败返回 null，记录 error 日志，不中断整体流程。
