# Git 仓库目录结构

> **状态（2026-09-16 代码核实）：本文描述的"模块制导出"结构已大部分失效，仅作历史格式参考**。
> ① `modules/[moduleId]/` per-module 目录（requirement.md、tableDesign.json、apis/、pages/、flows/）
> 在现行导出中**不写**——`flowContext` 已改为根目录单文件 `flowContexts.json`（按 moduleId 为 key，
> `ApplicationVersionManagerImpl.java:126,279-281`）；② `ModuleInfo` 的 `requirementDesc`/`tableDesignJson`
> 大字段已于 2026-09-08 删除（dc593cc9a），后端无代码写 requirement.md；③ 现行 workspace V2 保留根还有
> workspace.json、artifact-index.json、teststats.json、回收站 等本文未列（applicationmap.json 已随应用地图功能于 2026-09-22 移除）
> （`application/utils/WorkspaceFilePaths.java` RESERVED_ROOTS）。**现行业务交付结构见
> [../../process/quick-generation-test/快速生成测试文档.md](../../process/quick-generation-test/快速生成测试文档.md)**
> （workspace 业务目录 + `*.page.json`/`*.api.json`/`*.menu.json` 命名）。同目录
> `templates/modules.json`、`templates/tableStore-struct.json` 同属遗留模块格式样例。

## 概述
LoCode 平台应用在 Git 仓库中的目录结构设计，用于版本管理、导出导入和备份。

## 完整目录结构

```
[applicationId]/                  # 项目版本目录 ; 临时导入导出时的目录路径为 ： ver_[applicationId]_[datatime]/ 
├── application.json              # 应用信息文件
├── requirement.md                # 应用总体需求描述文档
├── modules.json                  # 模块信息文件 - 保存模块列表信息
├── services.json                 # 数据与服务定义文件
├── checkRules.json               # 校验规则文件
├── roleFormulas.json             # 权限表达式文件
│
├── modules/                      # 模块文件夹
│   └── [moduleId]/               # 具体模块相关文件，模块ID为目录名，每个模块一个文件夹
│       ├── requirement.md        # 模块功能需求描述文档
│       ├── tableDesign.json      # 表结构设计文件
│       ├── flowContext.json      # 流程上下文文件
│       ├── apis/                 # API相关文件夹，一个接口一个文件
│       │   └── [apiId].json
│       ├── pages/                # 页面相关文件夹，一个页面一个文件
│       │   └── [pageId].json
│       └── flows/                # 流程相关文件夹，一个流程一个文件
│           └── [flowCode].json
│
├── dictionaries/                 # 字典相关文件夹，一个数据字典一个文件
│   └── [catalogCode].json
│
├── tableStructs/                 # 表结构相关文件夹，一个表结构一个文件
│   └── [tableId].json
│
└── files/                        # 静态文件相关文件
    ├── fileFolders.json          # 文件夹信息列表
    ├── fileList.json             # 文件信息列表
    └── folder/                   # 文件夹（固定名称），用于存放文件
        └── [fileMd5].dat         # 文件内容，以 MD5 值命名
```

## 文件详细说明

### 根目录文件

#### application.json
- **用途**: 存储应用的基本信息
- **内容**: ApplicationInfo 对象序列化后的 JSON
- **包含字段**: 应用ID、应用名称、应用描述、顶级单位等

#### requirement.md
- **用途**: 应用的总体需求描述文档
- **格式**: Markdown 文本
- **来源**: ApplicationInfo.requirementDesc

#### modules.json
- **用途**: 保存应用下所有模块的列表信息
- **内容**: ModuleInfo 数组序列化后的 JSON
- **排除字段**: requirementDesc、tableDesignJson（这些在模块目录中单独存储）

#### services.json
- **用途**: 数据与服务定义文件
- **内容**: 应用的所有数据服务和资源定义
- **来源**: ExchangeManager.exportDataService()

#### checkRules.json
- **用途**: 数据校验规则文件
- **内容**: 所有数据校验规则的数组
- **来源**: ExchangeManager.exportDataCheckRules()

#### roleFormulas.json
- **用途**: 权限表达式文件
- **内容**: 所有权限表达式的数组
- **来源**: ExchangeManager.exportRoleFormulas()

### modules/ 目录

每个模块对应一个子目录，目录名为 moduleId。

#### modules/[moduleId]/requirement.md
- **用途**: 模块的功能需求描述文档
- **格式**: Markdown 文本
- **来源**: ModuleInfo.requirementDesc

#### modules/[moduleId]/tableDesign.json
- **用途**: 模块的表结构设计文件
- **内容**: 模块相关的表结构设计信息
- **来源**: ModuleInfo.tableDesignJson

#### modules/[moduleId]/flowContext.json
- **用途**: 流程上下文文件
- **内容**: 流程执行所需的上下文定义
- **来源**: ExchangeManager.exportFlowContextDefines()

#### modules/[moduleId]/apis/
- **用途**: 存放该模块的所有 API 接口定义
- **文件命名**: [apiId].json
- **内容**: 每个文件对应一个 OptApiDraft 对象

#### modules/[moduleId]/pages/
- **用途**: 存放该模块的所有页面定义
- **文件命名**: [pageId].json
- **内容**: 每个文件对应一个 PageDraft 对象

#### modules/[moduleId]/flows/
- **用途**: 存放该模块的所有流程定义
- **文件命名**: [flowCode].json
- **内容**: 每个文件对应一个 FlowInfo 对象

### dictionaries/ 目录

#### dictionaries/[catalogCode].json
- **用途**: 存放单个数据字典
- **文件命名**: 以字典代码（catalogCode）命名
- **内容**: 完整的数据字典对象，包含所有字典项

### tableStructs/ 目录

#### tableStructs/[tableId].json
- **用途**: 存放单个表结构定义
- **文件命名**: 以表ID（tableId）命名
- **内容**: 完整的表结构元数据，包括：
  - 表基本信息
  - 列定义
  - 关联关系
  - 索引信息

### files/ 目录

#### files/fileFolders.json
- **用途**: 文件夹信息列表
- **内容**: FileFolderInfo 数组序列化后的 JSON
- **包含信息**: 文件夹ID、名称、父文件夹等

#### files/fileList.json
- **用途**: 文件信息列表
- **内容**: FileInfo 数组序列化后的 JSON
- **包含信息**: 文件ID、文件名、MD5、所属文件夹等

#### files/folder/[fileMd5].dat
- **用途**: 存放实际的文件内容
- **文件命名**: 以文件的 MD5 值命名，扩展名为 .dat
- **用途**: 通过 MD5 值可以实现文件去重和完整性校验

## 导出导入流程

### 导出流程（创建版本）
1. 导出应用信息 → application.json
2. 导出应用需求 → requirement.md
3. 导出数据服务 → services.json
4. 导出数据字典 → dictionaries/[catalogCode].json
5. 导出校验规则 → checkRules.json
6. 导出权限表达式 → roleFormulas.json
7. 导出模块列表 → modules.json
8. 对每个模块：
   - 导出模块需求 → modules/[moduleId]/requirement.md
   - 导出表结构设计 → modules/[moduleId]/tableDesign.json
   - 导出流程上下文 → modules/[moduleId]/flowContext.json
   - 导出页面 → modules/[moduleId]/pages/[pageId].json
   - 导出接口 → modules/[moduleId]/apis/[apiId].json
   - 导出流程 → modules/[moduleId]/flows/[flowCode].json
9. 导出元数据 → tableStructs/[tableId].json
10. 导出文件夹 → files/fileFolders.json
11. 导出文件列表 → files/fileList.json
12. 复制文件内容 → files/folder/[fileMd5].dat
13. 提交到 Git 仓库

### 导入流程（导入版本）
1. 检出指定版本（如果提供了 versionId）
2. 导入应用信息和模块 → 获得模块ID映射
3. 导入数据字典 → 获得字典代码映射
4. 导入表结构并发布 → 获得表ID映射
5. 导入校验规则 → 获得规则ID映射
6. 导入权限表达式 → 获得公式代码映射
7. 导入模块数据（页面、接口、流程）→ 获得各类ID映射
8. 导入文件夹 → 获得文件夹ID映射
9. 导入文件 → 获得文件ID映射
10. 更新所有 JSON 字段中的 ID 引用（第二轮）
11. 发布页面、接口、流程到运行环境

## ID 映射机制

导入时需要维护多个 ID 映射关系：

| 映射类型 | 说明 | 用途 |
|---------|------|------|
| moduleIdMap | 模块ID映射（旧ID → 新ID） | 更新页面、接口、流程中的模块引用 |
| pageIdMap | 页面ID映射（旧ID → 新ID） | 更新页面间的相互引用 |
| apiIdMap | 接口ID映射（旧ID → 新ID） | 更新页面、流程中的接口调用 |
| flowCodeMap | 流程代码映射（旧代码 → 新代码） | 更新页面、接口中的流程调用 |
| catalogCodeMap | 字典代码映射（旧代码 → 新代码） | 更新表结构、校验规则中的字典引用 |
| tableIdMap | 表ID映射（旧ID → 新ID） | 更新页面、接口中的表引用 |
| ruleIdMap | 规则ID映射（旧ID → 新ID） | 更新页面、接口中的规则引用 |
| formulaCodeMap | 公式代码映射（旧代码 → 新代码） | 更新页面、接口中的公式引用 |
| resourceIdMap | 资源ID映射（旧ID → 新ID） | 更新表结构中的资源引用 |
| fileIdMap | 文件ID映射（旧ID → 新ID） | 更新页面、接口中的文件引用 |
| folderIdMap | 文件夹ID映射（旧ID → 新ID） | 更新文件中的文件夹引用 |

## 特殊处理

### UUID 和 UUID22 格式
- 在 ID 替换时，只对符合 UUID 或 UUID22 格式的 ID 执行子串替换
- UUID22 格式：22位 Base64 URL-safe 字符（A-Za-z0-9、-、_）
- 防止短码误替换

### 文件去重
- 文件通过 MD5 值进行去重
- 导入时检查是否已存在相同 MD5 的文件
- 如果存在，使用已有文件ID，避免重复存储

### 文件夹拓扑排序
- 导入文件夹时需要保证父文件夹先于子文件夹导入
- 使用拓扑排序算法处理文件夹依赖关系

### 表结构关联关系更新
- 导入表结构时，先导入所有表
- 然后更新关联关系中的 parentTableId 和 childTableId
- 确保所有表都已导入后再更新关联关系

## 版本备份

- 创建版本时，将整个目录结构压缩为 ZIP 文件
- ZIP 文件存储在文件系统中，路径记录在 ApplicationVersion.backupFilePath
- 支持版本下载和恢复
