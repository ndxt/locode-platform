# Git 版本管理改进方案（优化版）

## 一、现状分析

### 1.1 当前四个独立的版本管理流程

#### 流程一：应用版本管理（ApplicationVersionManager）
- **触发时机**：发布版本、导入导出时
- **管理对象**：页面、API业务流、工作流、表结构等
- **存储位置**：数据库 + Git（可选）
- **特点**：
  - 将整个应用的设计导出为结构化文件（JSON + Markdown）
  - 支持本地 Git 或远程 Git 服务
  - **目录结构经过多次讨论，是合理性和可理解性的平衡**
  - 文件和数据库记录不是一一对应（故意为之，便于理解和 AI 生成）
  - 是一个"快照"式的版本管理

#### 流程二：历史版本管理（HistoryManager）
- **触发时机**：用户在编辑界面手动创建版本
- **管理对象**：单个页面、API、工作流
- **存储位置**：仅数据库（f_history_version 表）
- **特点**：
  - 粒度细（单个对象级别）
  - 不同步到 Git
  - 用于编辑过程中的版本保存和对比
  - **设计目的**：在编辑界面方便查看历史版本列表，便于对比和回滚
  - 包含内容、版本标签、备注、创建时间、创建人等信息

#### 流程三：表结构版本管理（TableStructManager）
- **触发时机**：表结构设计变更时
- **管理对象**：表结构设计（TableStruct）
- **存储位置**：数据库
- **特点**：
  - 目前没有版本管理机制
  - 需要补充版本管理功能

#### 流程四：AI 生成流程（前端 AI API）
- **触发时机**：AI 生成页面、API、工作流时
- **流程**：生成文本 → 推送到 Git → 调用后台接口存入数据库
- **存储位置**：Git + 数据库
- **特点**：
  - 先 Git 后数据库
  - 使用 GitLab OAuth 认证
  - 与应用配置的 Git 服务一致
  - 前端直接操作 Git，增加复杂性

### 1.2 存在的问题

1. **版本管理策略不统一**
   - 应用版本是"快照"式（整体导出）
   - 历史版本是"增量"式（单个对象）
   - 表结构没有版本管理
   - AI 生成是"混合"式（Git 优先）
   - 三者没有统一的版本号、时间戳、作者信息

2. **数据一致性问题**
   - 历史版本只在数据库，无法通过 Git 追溯
   - 应用版本和历史版本可能不同步
   - AI 生成的内容与应用版本的关系不清楚
   - 表结构变更无法追溯

3. **Git 使用不充分**
   - 历史版本完全绕过 Git
   - 没有充分利用 Git 的分支、标签、diff 等功能
   - 本地 Git 和远程 Git 的同步策略不清晰

4. **用户体验混乱**
   - 用户不清楚何时应该使用哪个版本管理功能
   - 版本信息分散在数据库和 Git 中
   - 无法统一查看版本历史
   - 无法便捷查看单个文件的历史版本

5. **AI 生成流程的特殊性**
   - 前端直接推送到 Git，后端再存入数据库
   - 增加了复杂性和出错风险
   - 与应用版本管理的流程不一致

6. **批量生成的支持不足**
   - 现有设计主要针对单个对象编辑
   - AI 批量生成需要更好的支持

---

## 二、改进目标

1. **保持现有能力，不削弱功能**
   - 保留 HistoryVersion 表和相关功能
   - 保持编辑界面的历史版本列表功能
   - 支持便捷查看单个文件的历史版本

2. **统一版本管理策略**
   - 所有版本变更都同步到 Git
   - 保持简单清晰的流程
   - 保持现有的 Git 目录结构（经过多次讨论的平衡结果）

3. **完整的版本追溯**
   - 支持查看完整的版本历史
   - 支持版本对比、回滚等操作
   - 支持通过 Git 查看单个文件的历史

4. **充分利用 Git 功能**
   - 使用分支管理不同的开发阶段
   - 使用标签标记重要版本
   - 使用 commit message 记录变更信息

5. **简化用户操作**
   - 减少用户的选择和配置
   - 自动化版本管理流程
   - 支持 AI 批量生成

---

## 三、改进方案

### 3.1 核心设计原则

1. **保持现有 Git 目录结构**
   - 不改变已有的目录结构（application.json、modules/、apis/、pages/、flows/ 等）
   - 保持文件和数据库记录的非一一对应关系（这是故意为之）
   - 继续支持 AI 生成

2. **保留 HistoryVersion 表和功能**
   - 继续使用 f_history_version 表存储单个对象的历史版本
   - 保持编辑界面的历史版本列表功能
   - 扩展 HistoryVersion 以支持 Git 关联

3. **双向同步策略**
   - 数据库版本记录 ↔ Git 提交
   - 历史版本保存在数据库，同时同步到 Git
   - 支持从 Git 恢复版本信息到数据库

4. **分层版本管理**
   - **应用级版本**：整体快照（ApplicationVersion）
   - **对象级版本**：单个对象历史（HistoryVersion）
   - **表结构版本**：表设计历史（新增）
   - 三层版本各自独立，但都同步到 Git

### 3.2 改进方案详解

#### 方案一：扩展 HistoryVersion 表

**新增字段**
```
HistoryVersion {
  // 现有字段
  versionId: String              // 版本ID
  relationId: String             // 关联对象ID
  applicationId: String          // 应用ID
  type: String                   // 类型：W/P/I/D/T（新增T表示表结构）
  content: String                // 内容
  versionTag: String             // 标签
  versionMemo: String            // 备注
  createTime: DateTime           // 创建时间
  creator: String                // 创建人

  // 新增字段
  gitCommitId: String            // 关联的 Git commit ID
  gitFilePath: String            // Git 中的文件路径
  changeType: String             // 变更类型：MANUAL/AUTO/AI_GENERATED
  versionSha: String             // 版本内容的 SHA 校验码（用于去重）
}
```

**优点**
- 最小化改动，保持现有数据结构
- 历史版本继续在数据库中，便于快速查询
- 通过 gitCommitId 关联 Git 提交

#### 方案二：新增 TableStructVersion 表

**用于表结构版本管理**
```
TableStructVersion {
  versionId: String              // 版本ID
  tableId: String                // 表ID
  applicationId: String          // 应用ID
  content: String                // 表结构 JSON
  gitCommitId: String            // 关联的 Git commit ID
  gitFilePath: String            // Git 中的文件路径
  versionMemo: String            // 备注
  createTime: DateTime           // 创建时间
  creator: String                // 创建人
}
```

#### 方案三：统一的 Git 同步服务

**新增 GitVersionSyncManager 服务**

```java
public interface GitVersionSyncManager {

  // 同步历史版本到 Git
  String syncHistoryVersionToGit(
    HistoryVersion historyVersion,
    ApplicationInfo app
  );

  // 同步表结构版本到 Git
  String syncTableStructVersionToGit(
    TableStructVersion tableStructVersion,
    ApplicationInfo app
  );

  // 从 Git 获取单个对象的历史版本
  List<HistoryVersion> getObjectVersionHistoryFromGit(
    String applicationId,
    String objectType,
    String objectId
  );

  // 从 Git 获取单个文件的历史版本
  List<GitCommit> getFileHistoryFromGit(
    String applicationId,
    String filePath
  );

  // 版本对比（支持 Git diff）
  String diffVersions(
    String applicationId,
    String commitId1,
    String commitId2,
    String filePath
  );

  // 回滚版本
  void rollbackVersion(
    String applicationId,
    String commitId
  );
}
```

#### 方案四：改造 AI 生成流程

**改造前**
```
前端 AI API → 推送到 Git → 调用后端接口 → 存入数据库
```

**改造后**
```
前端 AI API → 调用后端接口 → 后端统一处理 → Git 提交 + 数据库保存
```

**新增后端接口**
```java
public interface AiGenerationManager {

  // 批量生成页面/API/工作流
  AiGenerationResult generateObjects(
    String applicationId,
    String objectType,
    List<String> generatedContents,
    String description
  );

  // 返回结果包含：
  // - 生成的对象ID列表
  // - Git commit ID
  // - 版本信息
}
```

### 3.3 流程改造

#### 流程一：用户编辑单个对象

```
用户保存
  ↓
检测变更（与上一版本对比）
  ↓
创建 HistoryVersion 记录
  ↓
调用 GitVersionSyncManager.syncHistoryVersionToGit()
  ↓
Git 提交 + 数据库保存
  ↓
返回版本信息
```

**关键点**
- 自动创建版本，无需用户干预
- 编辑界面继续显示历史版本列表
- 支持从历史版本对比和回滚

#### 流程二：用户发布应用版本

```
用户点击"发布"
  ↓
调用 ApplicationVersionManager.publishVersion()
  ↓
导出应用所有设计到 Git 目录
  ↓
Git 提交（整体快照）
  ↓
创建 Git 标签（v1.0.0）
  ↓
创建 ApplicationVersion 记录
  ↓
完成
```

**关键点**
- 保持现有的应用版本快照机制
- 继续使用现有的 Git 目录结构
- 支持版本回滚

#### 流程三：AI 批量生成

```
前端调用后端 AI 生成接口
  ↓
后端调用 AI 服务生成内容
  ↓
后端调用 AiGenerationManager.generateObjects()
  ↓
  ├─ 保存生成的对象到数据库
  ├─ 为每个对象创建 HistoryVersion 记录
  ├─ 调用 GitVersionSyncManager 同步到 Git
  └─ Git 提交（标记为 AI_GENERATED）
  ↓
返回生成结果
```

**关键点**
- 前端不直接操作 Git
- 后端统一处理，保证一致性
- 支持批量生成

#### 流程四：表结构版本管理

```
用户修改表结构
  ↓
调用 TableStructManager.updateTableStruct()
  ↓
创建 TableStructVersion 记录
  ↓
调用 GitVersionSyncManager.syncTableStructVersionToGit()
  ↓
Git 提交 + 数据库保存
  ↓
完成
```

**关键点**
- 新增表结构版本管理
- 与现有的页面/API/工作流版本管理一致

### 3.4 前端改造

**需要调整的地方**

1. **编辑界面**
   - 继续显示历史版本列表（来自 HistoryVersion 表）
   - 新增"从 Git 查看历史"功能（调用 GitVersionSyncManager.getFileHistoryFromGit()）
   - 支持版本对比（调用 GitVersionSyncManager.diffVersions()）

2. **AI 生成界面**
   - 移除直接操作 Git 的代码
   - 改为调用后端 AiGenerationManager 接口
   - 显示生成结果和版本信息

3. **版本管理界面**
   - 统一显示应用版本、对象版本、表结构版本
   - 支持版本对比和回滚
   - 显示 Git 提交信息

**不需要调整的地方**
- 编辑界面的基本功能
- 历史版本列表的显示
- 应用发布流程

### 3.5 Git 目录结构（保持不变）

```
repo/
├── application.json              # 应用元数据
├── modules.json                  # 模块信息
├── modules/
│   ├── {moduleId}/
│   │   ├── module.json           # 模块信息
│   │   ├── requirement.md        # 模块需求文档
│   │   ├── tableDesign.json      # 表结构设计
│   │   ├── flowContext.json      # 流程上下文
│   │   ├── apis/
│   │   │   └── {apiId}.json
│   │   ├── pages/
│   │   │   └── {pageId}.json
│   │   └── flows/
│   │       └── {flowId}.json
├── services.json                 # 数据与服务定义
├── checkRules.json               # 校验规则
├── roleFormulas.json             # 权限表达式
├── dictionaries/
│   └── {dictId}.json
├── tableStructs/                 # 新增：表结构版本
│   └── {tableId}.json
├── files/
│   ├── fileFolders.json
│   ├── fileList.json
│   └── folder/
├── .git/                         # Git 仓库
└── .gitignore
```

**说明**
- 保持现有的目录结构
- 新增 tableStructs/ 目录用于表结构版本
- 文件和数据库记录继续保持非一一对应关系

---

## 四、实施步骤

### 第一阶段：基础设施建设
1. 扩展 HistoryVersion 表，新增 gitCommitId、gitFilePath、changeType 字段
2. 创建 TableStructVersion 表
3. 创建 GitVersionSyncManager 服务接口和实现
4. 扩展 GitRepoManager 支持新的操作（获取文件历史、diff 等）

### 第二阶段：迁移现有功能
1. 修改 HistoryManager，集成 GitVersionSyncManager
2. 修改 ApplicationVersionManager，集成 GitVersionSyncManager
3. 新增 TableStructManager 的版本管理功能
4. 更新相关 Controller 接口

### 第三阶段：AI 生成流程改造
1. 新增 AiGenerationManager 后端服务
2. 修改前端 AI API，改为调用后端统一接口
3. 后端统一处理 Git 提交和数据库保存
4. 移除前端直接操作 Git 的代码

### 第四阶段：前端界面改造
1. 编辑界面新增"从 Git 查看历史"功能
2. 版本对比界面支持 Git diff
3. AI 生成界面改为调用后端接口
4. 版本管理界面统一显示各类版本

### 第五阶段：测试和优化
1. 单元测试
2. 集成测试
3. 性能优化
4. 文档完善

---

## 五、关键设计决策

### 5.1 保留 HistoryVersion 表

**决策：保留并扩展**
- 继续使用 f_history_version 表存储单个对象的历史版本
- 新增字段关联 Git 提交
- 保持编辑界面的历史版本列表功能
- 支持从 Git 恢复版本信息

**理由**
- 最小化改动，降低风险
- 历史版本在数据库中，便于快速查询
- 编辑界面继续显示历史版本列表
- 支持离线访问

### 5.2 保持 Git 目录结构

**决策：保持现有结构，新增 tableStructs/ 目录**
- 不改变已有的目录结构
- 保持文件和数据库记录的非一一对应关系
- 新增 tableStructs/ 目录用于表结构版本
- 继续支持 AI 生成

**理由**
- 现有结构是经过多次讨论的平衡结果
- 便于理解和 AI 生成
- 最小化改动

### 5.3 双向同步策略

**决策：数据库为主，Git 为备份和追溯**
- 版本记录主要存储在数据库
- 同时同步到 Git 作为备份
- 支持从 Git 恢复版本信息
- 支持通过 Git 查看完整的版本历史

**理由**
- 数据库查询快速
- Git 提供完整的历史追溯
- 支持离线访问
- 支持版本对比和回滚

### 5.4 分层版本管理

**决策：三层独立，但都同步到 Git**
- 应用级版本：整体快照（ApplicationVersion）
- 对象级版本：单个对象历史（HistoryVersion）
- 表结构版本：表设计历史（TableStructVersion）
- 三层版本各自独立，但都同步到 Git

**理由**
- 满足不同的使用场景
- 保持现有的功能
- 便于理解和维护

### 5.5 AI 生成流程改造

**决策：后端统一处理**
- 前端不直接操作 Git
- 后端统一处理 Git 提交和数据库保存
- 支持批量生成

**理由**
- 降低复杂性
- 保证一致性
- 便于维护和扩展

---

## 六、预期收益

1. **保持现有能力**
   - 编辑界面继续显示历史版本列表
   - 支持便捷查看单个文件的历史版本
   - 支持版本对比和回滚

2. **提高数据可靠性**
   - 所有版本都有 Git 备份
   - 支持完整的版本回滚
   - 支持版本对比和审计

3. **简化用户操作**
   - 统一的版本管理界面
   - 自动化的版本创建
   - 清晰的版本历史

4. **便于团队协作**
   - Git 分支支持并行开发
   - 清晰的提交历史
   - 便于代码审查

5. **支持 AI 批量生成**
   - 后端统一处理
   - 支持批量生成
   - 保证一致性

6. **降低维护成本**
   - 统一的版本管理逻辑
   - 减少代码重复
   - 便于问题排查

---

## 七、风险和缓解措施

| 风险 | 影响 | 缓解措施 |
|------|------|--------|
| 迁移过程中数据丢失 | 高 | 完整备份、灰度迁移、回滚方案 |
| Git 操作性能下降 | 中 | 异步提交、批量操作、缓存优化 |
| 用户习惯改变 | 低 | 编辑界面保持不变，无需改变习惯 |
| 远程 Git 服务不可用 | 中 | 本地 Git 备份、离线支持、重试机制 |
| 前端改造复杂度 | 中 | 分阶段改造、充分测试 |

---

## 八、对用户疑问的回答

### 8.1 重构后如何迁移 HistoryManager？

**答**：保留 HistoryVersion 表和类，不需要删除。

- 继续使用 f_history_version 表存储单个对象的历史版本
- 扩展 HistoryVersion 类，新增 gitCommitId、gitFilePath、changeType 字段
- 修改 HistoryManager，集成 GitVersionSyncManager
- 当创建历史版本时，自动同步到 Git

**迁移步骤**
1. 添加新字段到 f_history_version 表
2. 修改 HistoryVersion 类
3. 修改 HistoryManager 实现
4. 对现有数据进行迁移（可选，如果需要关联 Git 提交）

### 8.2 改造方案和前端的关系？

**答**：前端需要做调整，但改动不大。

**需要调整的地方**
1. 编辑界面新增"从 Git 查看历史"功能
2. 版本对比界面支持 Git diff
3. AI 生成界面改为调用后端接口（移除直接操作 Git 的代码）
4. 版本管理界面统一显示各类版本

**不需要调整的地方**
- 编辑界面的基本功能
- 历史版本列表的显示
- 应用发布流程

**前端改造的优先级**
- P0：AI 生成界面改造（移除直接操作 Git 的代码）
- P1：编辑界面新增"从 Git 查看历史"功能
- P2：版本对比界面支持 Git diff
- P3：版本管理界面统一显示

### 8.3 改造后如何便捷查看单个文件的历史版本？

**答**：通过新增的 GitVersionSyncManager 服务提供接口。

**新增接口**
```java
// 从 Git 获取单个文件的历史版本
List<GitCommit> getFileHistoryFromGit(
  String applicationId,
  String filePath
);

// 版本对比（支持 Git diff）
String diffVersions(
  String applicationId,
  String commitId1,
  String commitId2,
  String filePath
);
```

**前端调用**
1. 编辑界面新增"从 Git 查看历史"按钮
2. 点击后调用 getFileHistoryFromGit() 接口
3. 显示 Git 提交历史
4. 支持选择两个版本进行对比

**优点**
- 充分利用 Git 的版本追溯功能
- 支持完整的版本历史
- 支持版本对比

### 8.4 Git 目录结构是否需要改变？

**答**：不需要改变，保持现有结构。

**理由**
- 现有结构是经过多次讨论的平衡结果
- 介于合理性和可理解性之间
- 便于 AI 生成
- 文件和数据库记录的非一一对应关系是故意为之

**新增内容**
- 新增 tableStructs/ 目录用于表结构版本
- 这是唯一的改动

**保持不变**
- application.json、modules.json 等
- modules/ 目录结构
- apis/、pages/、flows/ 等
- 文件和数据库记录的非一一对应关系

---

## 九、后续工作

1. **详细设计文档**
   - 数据库 schema 设计
   - API 接口设计
   - Git 操作流程设计

2. **原型实现**
   - 实现 GitVersionSyncManager 服务
   - 实现 TableStructVersion 表和相关功能
   - 实现 AiGenerationManager 服务
   - 进行可行性验证

3. **性能评估**
   - Git 操作性能测试
   - 数据库查询性能测试
   - 并发场景测试

4. **用户文档**
   - 版本管理使用指南
   - 最佳实践
   - 故障排查指南

5. **前端改造计划**
   - 详细的前端改造方案
   - 分阶段改造计划
   - 充分的测试
