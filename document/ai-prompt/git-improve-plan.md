# Git 版本管理改进方案（最终版）

## 一、现状分析

### 1.1 当前四个独立的版本管理流程

#### 流程一：应用版本管理（ApplicationVersionManager）
- **触发时机**：发布版本、导入导出时
- **管理对象**：页面、API业务流、工作流、表结构等
- **存储位置**：数据库 + Git（可选）
- **特点**：整体快照式版本管理

#### 流程二：历史版本管理（HistoryManager）
- **触发时机**：用户在编辑界面手动创建版本
- **管理对象**：
  - 单个页面（PageDefine）
  - 单个 API（OptApiInfo）
  - 单个工作流（FlowInfo）
  - 模块的需求分析文档（requirement.md）
  - 数据库表结构关系描述（tableDesign.json）
- **存储位置**：仅数据库（f_history_version 表）
- **特点**：粒度细，用于编辑过程中的版本保存

#### 流程三：表结构版本管理（TableStructManager）
- **触发时机**：表结构设计变更时
- **管理对象**：模块相关的表结构关系图（JSON）
- **存储位置**：数据库（仅最新版本）
- **特点**：目前没有版本管理机制

#### 流程四：AI 生成流程（前端 AI API）
- **触发时机**：AI 生成页面、API、工作流时
- **流程**：生成文本 → 推送到 Git → 调用后台接口存入数据库
- **存储位置**：Git + 数据库
- **特点**：前端直接操作 Git，增加复杂性

### 1.2 存在的问题

1. **版本管理策略不统一**
   - 应用版本是"快照"式
   - 历史版本是"增量"式
   - 表结构没有版本管理
   - AI 生成是"混合"式

2. **数据一致性问题**
   - 历史版本只在数据库，无法通过 Git 追溯
   - 应用版本和历史版本可能不同步
   - AI 生成的内容与应用版本的关系不清楚

3. **Git 使用不充分**
   - 历史版本完全绕过 Git
   - 没有充分利用 Git 的分支、标签、diff 等功能

4. **用户体验混乱**
   - 版本信息分散在数据库和 Git 中
   - 无法统一查看版本历史

5. **AI 生成流程的特殊性**
   - 前端直接推送到 Git，后端再存入数据库
   - 增加了复杂性和出错风险

---

## 二、改进步骤

### 2.1 步骤关系说明

**这是递进式的实施步骤，有明确的依赖关系，必须按顺序实施**

```
步骤一（基础）
    ↓
步骤二（Git 同步服务）
    ↓
步骤三（改造 AI 生成流程）
```

**关键点**：
- 步骤一是基础，必须实施
- 步骤二依赖步骤一
- 步骤三依赖步骤二
- 三个步骤都必须实施，且有明确的顺序依赖

### 2.2 三个步骤对比表

| 步骤 | 名称 | 目标 | 改动范围 | 难度 | 风险 | 前端改动 | 依赖关系 | 优先级 |
|------|------|------|--------|------|------|--------|--------|------|
| 步骤一 | 扩展 HistoryVersion 表 | 统一版本记录，关联 Git | 小 | 低 | 低 | 无 | 独立 | P0 |
| 步骤二 | 统一的 Git 同步服务 | 统一 Git 操作入口 | 中 | 中 | 中 | 有 | 依赖步骤一 | P1 |
| 步骤三 | 改造 AI 生成流程 | 后端统一处理 AI 生成 | 中 | 中 | 中 | 有 | 依赖步骤二 | P0 |

---

## 三、步骤详解

### 3.1 步骤一：扩展 HistoryVersion 表（必须实施）

**目的**：统一所有对象类型的版本记录，关联 Git 提交

**核心改动**

扩展 HistoryVersion 表，新增字段：
```sql
ALTER TABLE f_history_version ADD COLUMN git_commit_id VARCHAR(255);
ALTER TABLE f_history_version ADD COLUMN git_file_path VARCHAR(500);
ALTER TABLE f_history_version ADD COLUMN change_type VARCHAR(50);
```

**新增字段说明**
- `git_commit_id`：关联的 Git commit ID
- `git_file_path`：Git 中的文件路径（如 modules/{moduleId}/pages/{pageId}.json）
- `change_type`：变更类型（MANUAL/AUTO/AI_GENERATED）

**支持的对象类型**
- P：页面（PageDefine）
- I：API（OptApiInfo）
- W：工作流（FlowInfo）
- D：文档（模块需求、表结构关系等）
- T：表结构关系（tableDesign.json）

**优点**
- 最小化改动
- 保持现有数据结构
- 支持所有对象类型的版本管理
- 历史版本继续在数据库中，便于快速查询
- 支持从 Git 恢复版本信息

**实施步骤**
1. 修改数据库 schema（新增 3 个字段）
2. 修改 HistoryVersion PO 类
3. 修改 HistoryManager 实现
4. 对现有数据进行迁移（可选）

**关键说明**
- **不需要新增 TableStructVersion 表**，因为步骤一已经支持所有对象类型
- 表结构关系描述（tableDesign.json）作为 type=T 的记录存储在 HistoryVersion 中

---

### 3.2 步骤二：统一的 Git 同步服务（依赖步骤一）

**目的**：提供统一的 Git 操作入口，支持版本同步和查询

**新增服务接口**

```java
public interface GitVersionSyncManager {

  // 同步历史版本到 Git
  String syncHistoryVersionToGit(
    HistoryVersion historyVersion,
    ApplicationInfo app
  );

  // 从 Git 获取单个对象的历史版本
  List<HistoryVersion> getObjectVersionHistoryFromGit(
    String appId,
    String objectType,
    String objectId
  );

  // 从 Git 获取单个文件的历史版本
  List<GitCommit> getFileHistoryFromGit(
    String appId,
    String filePath
  );

  // 版本对比
  String diffVersions(
    String appId,
    String commitId1,
    String commitId2,
    String filePath
  );

  // 回滚版本
  void rollbackVersion(
    String appId,
    String commitId
  );
}
```

**优点**
- 统一的 Git 操作入口
- 便于维护和扩展
- 支持完整的版本追溯
- 支持版本对比和回滚

**实施步骤**
1. 创建 GitVersionSyncManager 接口
2. 实现 GitVersionSyncManager
3. 修改 HistoryManager，集成 GitVersionSyncManager
4. 修改 ApplicationVersionManager，集成 GitVersionSyncManager
5. 新增后端接口供前端调用

**前端改动**
- 编辑界面新增"从 Git 查看历史"功能
- 版本对比界面支持 Git diff
- 版本管理界面统一显示各类版本

---

### 3.3 步骤三：改造 AI 生成流程（依赖步骤二）

**目的**：后端统一处理 AI 生成，不再前端直接操作 Git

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

**优点**
- 后端统一处理，保证一致性
- 降低前端复杂性
- 支持批量生成
- 便于维护和扩展

**实施步骤**
1. 新增 AiGenerationManager 后端服务
2. 新增后端接口
3. 修改前端 AI API，改为调用后端接口
4. 移除前端直接操作 Git 的代码

**前端改动**
- AI 生成界面改为调用后端接口
- 移除 GitLab API 的直接调用
- 显示生成结果和版本信息

---

## 四、实施步骤

### 4.1 实施顺序（必须按顺序）

**第一阶段：步骤一（基础）**
1. 修改数据库 schema
2. 修改 HistoryVersion PO 类
3. 修改 HistoryManager 实现
4. 数据迁移（可选）
5. 测试验证

**第二阶段：步骤二（Git 同步）**
1. 创建 GitVersionSyncManager 接口和实现
2. 修改 HistoryManager，集成 GitVersionSyncManager
3. 修改 ApplicationVersionManager，集成 GitVersionSyncManager
4. 新增后端接口
5. 前端新增"从 Git 查看历史"功能
6. 测试验证

**第三阶段：步骤三（AI 改造）**
1. 新增 AiGenerationManager 后端服务
2. 新增后端接口
3. 修改前端 AI API
4. 移除前端直接操作 Git 的代码
5. 测试验证

### 4.2 时间规划

- 步骤一：1-2 周（低风险，可快速推进）
- 步骤二：2-3 周（中等风险，需要充分测试）
- 步骤三：2-3 周（中等风险，需要前端配合）

### 4.3 风险控制

- 每个步骤独立实施，降低风险
- 充分的单元测试和集成测试
- 灰度发布，逐步推进
- 保持现有功能，不削弱能力

---

## 五、关键设计决策

### 5.1 为什么不需要 TableStructVersion 表？

**答**：因为步骤一的扩展 HistoryVersion 表已经完全支持所有对象类型的版本管理。

- 表结构关系描述（tableDesign.json）作为 type=T 的记录存储
- 与其他对象的历史版本统一管理
- 无需单独的表

### 5.2 为什么是递进式而不是选择式？

**答**：因为三个步骤有明确的依赖关系。

- 步骤一是基础，提供统一的版本记录
- 步骤二基于步骤一，提供统一的 Git 操作
- 步骤三基于步骤二，改造 AI 生成流程

三个步骤都必须实施，且有明确的顺序。

### 5.3 双向同步策略

**决策**：数据库为主，Git 为备份和追溯

- 版本记录主要存储在数据库
- 同时同步到 Git 作为备份
- 支持从 Git 恢复版本信息
- 支持通过 Git 查看完整的版本历史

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
| 前端改造复杂度 | 中 | 分阶段改造、充分测试 |
| 远程 Git 服务不可用 | 中 | 本地 Git 备份、离线支持、重试机制 |

---

## 八、重要澄清

### 8.1 HistoryVersion 的管理对象

HistoryVersion 不仅管理页面、API、工作流，还包括：
- 模块的需求分析文档（requirement.md）
- 数据库表结构关系描述（tableDesign.json）

这些都是重要的版本管理目标。

### 8.2 表结构版本管理的现状

- TableStructManager 目前只管理模块相关的表结构关系图（JSON）
- 这个关系图是对表结构的描述，每次获取时以数据库中为准
- 表结构本身保存在 F_TABLE_STRUCT 表中，仅保存最新版本
- 方案一补充了表结构关系的版本管理功能

### 8.3 前端后端文件结构一致性

- 前端后端的文件结构完全一致
- 文件结构由后端定义和生成
- 前端只负责调用后端接口
- 前端 AI API 直接调用 GitLab API，不定义自己的文件结构

---

## 十、前端 AI API 文件结构分析

### 10.1 前端 AI API 当前架构

**位置**：`locode-www/apps/ai-api/`

**核心文件**：
- `src/adapters/gitlab-api.ts` - GitLab API 适配器
- `src/routes/gitlab.ts` - GitLab OAuth 路由
- `src/routes/run.ts` - AI 生成请求路由
- `src/runtime/agent-runtime.ts` - Agent 运行时实现
- `src/runtime/types.ts` - 运行时接口定义

### 10.2 当前 AI 生成流程

**前端 AI 生成流程**：
```
前端 AI 界面
    ↓
调用 RunRequest（包含 prompt、context、intent）
    ↓
Agent 生成 PagePlan（包含 pageTitle、pageType、blocks）
    ↓
生成 PageSchema 和 SchemaNode
    ↓
直接调用 GitLab API（gitlab-api.ts）
    ↓
createCommit() 方法推送到 Git
    ↓
调用后端接口存入数据库
```

### 10.3 GitLab API 直接调用

**gitlab-api.ts 中的 createCommit 方法**：
```typescript
async createCommit(opts, projectId, branch, commitMessage, actions)
```

**支持的操作**：
- create：创建新文件
- update：更新现有文件
- delete：删除文件

**当前使用场景**：
- 生成页面 JSON 文件到 `modules/{moduleId}/pages/` 目录
- 生成 API 定义到 `modules/{moduleId}/apis/` 目录
- 生成工作流定义到 `modules/{moduleId}/flows/` 目录

### 10.4 前后端文件结构一致性

**确认结果**：✓ 完全一致

前端 AI API 不定义自己的文件结构，而是：
1. 调用后端接口获取应用信息
2. 根据后端定义的文件结构生成文件
3. 直接推送到 Git（当前方式）

**后端定义的文件结构**（ApplicationVersionManagerImpl）：
```
application.json
modules.json
modules/{moduleId}/
  ├── module.json
  ├── requirement.md
  ├── tableDesign.json
  ├── flowContext.json
  ├── apis/
  ├── pages/
  ├── flows/
  ├── services.json
  ├── checkRules.json
  ├── roleFormulas.json
  ├── dictionaries/
  ├── tableStructs/
  └── files/
```

### 10.5 改造后的流程（步骤三实施后）

**改造后的 AI 生成流程**：
```
前端 AI 界面
    ↓
调用后端 AiGenerationManager 接口
    ↓
后端生成 PageSchema 和 SchemaNode
    ↓
后端调用 GitVersionSyncManager 推送到 Git
    ↓
后端创建 HistoryVersion 记录
    ↓
返回生成结果和版本信息给前端
```

**优势**：
- 后端统一处理，保证一致性
- 前端不再直接操作 Git
- 支持完整的版本追溯
- 便于维护和扩展

### 10.6 前端改动清单（步骤三）

**需要移除的代码**：
- `src/adapters/gitlab-api.ts` 中的 createCommit 直接调用
- `src/routes/run.ts` 中的 Git 推送逻辑
- GitLab OAuth 相关的直接操作

**需要新增的代码**：
- 调用后端 AiGenerationManager 接口
- 处理后端返回的生成结果和版本信息
- 显示 Git commit ID 和版本信息

**前端 API 调用示例**（改造后）：
```typescript
// 调用后端接口
POST /api/ai/generateObjects
{
  applicationId: string;
  objectType: 'page' | 'api' | 'workflow';
  generatedContents: string[];
  description: string;
}

// 返回结果
{
  objectIds: string[];
  gitCommitId: string;
  versionInfo: {
    versionId: string;
    versionTag: string;
    createTime: string;
  };
}
```

### 核心改进

1. **步骤一**：扩展 HistoryVersion 表
   - 统一所有对象类型的版本记录
   - 关联 Git 提交
   - 最小化改动，低风险

2. **步骤二**：统一的 Git 同步服务
   - 提供统一的 Git 操作入口
   - 支持完整的版本追溯
   - 支持版本对比和回滚

3. **步骤三**：改造 AI 生成流程
   - 后端统一处理 AI 生成
   - 不再前端直接操作 Git
   - 支持批量生成

### 实施建议

- **必须按顺序实施**：步骤一 → 步骤二 → 步骤三
- **不需要新增 TableStructVersion 表**
- **三个步骤都必须实施**，不是选择题
- **保持现有功能**，不削弱能力

---

## 十一、代码改动清单

### 11.1 后端代码改动

| 文件路径 | 操作 | 步骤 | 改动内容 |
|---------|------|------|--------|
| `locode-platform-core/src/main/java/net/locode/platform/application/po/HistoryVersion.java` | 修改 | 步骤一 | 新增字段：gitCommitId、gitFilePath、changeType |
| `locode-platform-core/src/main/java/net/locode/platform/application/dao/HistoryVersionDao.java` | 修改 | 步骤一 | 新增查询方法：按 gitCommitId 查询、按 changeType 查询 |
| `locode-platform-core/src/main/java/net/locode/platform/application/service/HistoryManager.java` | 修改 | 步骤一 | 新增方法签名：saveHistoryVersionWithGit()、getHistoryByGitCommit() |
| `locode-platform-core/src/main/java/net/locode/platform/application/service/impl/HistoryManagerImpl.java` | 修改 | 步骤一 | 实现新增方法，保存版本时同时记录 Git 信息 |
| `locode-platform-core/src/main/java/net/locode/platform/application/service/GitVersionSyncManager.java` | 新增 | 步骤二 | 新增接口：syncHistoryVersionToGit()、getObjectVersionHistoryFromGit()、getFileHistoryFromGit()、diffVersions()、rollbackVersion() |
| `locode-platform-core/src/main/java/net/locode/platform/application/service/impl/GitVersionSyncManagerImpl.java` | 新增 | 步骤二 | 实现 GitVersionSyncManager 接口，调用 GitRepoManager 进行 Git 操作 |
| `locode-platform-core/src/main/java/net/locode/platform/application/service/impl/HistoryManagerImpl.java` | 修改 | 步骤二 | 集成 GitVersionSyncManager，新增方法：getVersionHistoryFromGit()、diffVersions()、rollbackVersion() |
| `locode-platform-core/src/main/java/net/locode/platform/application/service/impl/ApplicationVersionManagerImpl.java` | 修改 | 步骤二 | 集成 GitVersionSyncManager，新增方法：syncApplicationVersionToGit() |
| `locode-background-apis/src/main/java/net/locode/platform/application/controller/HistoryVersionController.java` | 修改 | 步骤二 | 新增接口：GET /history/git-history、GET /history/diff、POST /history/rollback |
| `locode-platform-core/src/main/java/net/locode/platform/ai/service/AiGenerationManager.java` | 新增 | 步骤三 | 新增接口：generatePages()、generateApis()、generateWorkflows()、generateObjects() |
| `locode-platform-core/src/main/java/net/locode/platform/ai/service/impl/AiGenerationManagerImpl.java` | 新增 | 步骤三 | 实现 AiGenerationManager 接口，调用 GitVersionSyncManager 和 HistoryManager |
| `locode-background-apis/src/main/java/net/locode/platform/ai/controller/AiGenerationController.java` | 新增 | 步骤三 | 新增接口：POST /ai/generatePages、POST /ai/generateApis、POST /ai/generateWorkflows、POST /ai/generateObjects |
| `locode-platform-core/src/main/java/net/locode/platform/application/dto/AiGenerationResult.java` | 新增 | 步骤三 | 新增 DTO：包含 objectIds、gitCommitId、versionInfo |
| `locode-platform-core/src/main/java/net/locode/platform/application/service/impl/GitRepoManagerImpl.java` | 修改 | 步骤二、三 | 优化 Git 操作方法，支持批量提交、版本对比、回滚等 |

### 11.2 前端代码改动

| 文件路径 | 操作 | 步骤 | 改动内容 |
|---------|------|------|--------|
| `locode-www/apps/ai-api/src/adapters/gitlab-api.ts` | 删除 | 步骤三 | 删除 createCommit() 方法的直接调用（改为调用后端接口） |
| `locode-www/apps/ai-api/src/routes/run.ts` | 修改 | 步骤三 | 移除 Git 推送逻辑，改为调用后端 AiGenerationManager 接口 |
| `locode-www/apps/ai-api/src/routes/gitlab.ts` | 修改 | 步骤三 | 保留 OAuth 路由，但不再直接推送到 Git |
| `locode-www/apps/ai-api/src/runtime/agent-runtime.ts` | 修改 | 步骤三 | 修改 run() 和 runStream() 方法，调用后端接口而非直接 Git 操作 |
| `locode-www/packages/base_vue/src/pages/app/setting/operation/exportApp.vue` | 修改 | 步骤二 | 新增"从 Git 查看历史"功能，调用后端接口获取 Git 历史 |
| `locode-www/packages/base_vue/src/pages/app/setting/operation/importApp.vue` | 修改 | 步骤二 | 新增版本对比功能，调用后端接口进行 Git diff |
| `locode-www/packages/base_vue/src/pages/app/editor/HistoryVersionPanel.vue` | 新增 | 步骤二 | 新增组件：显示 Git 历史版本、版本对比、回滚功能 |
| `locode-www/packages/ai-contracts/src/index.ts` | 修改 | 步骤三 | 新增接口定义：AiGenerationRequest、AiGenerationResponse |
| `locode-www/apps/ai-api/src/services/ai-generation.ts` | 新增 | 步骤三 | 新增服务：调用后端 AiGenerationManager 接口 |

### 11.3 数据库脚本

| 脚本名称 | 操作 | 步骤 | 改动内容 |
|---------|------|------|--------|
| `add-git-fields-to-history-version.sql` | 新增 | 步骤一 | 为 f_history_version 表新增三个字段：git_commit_id、git_file_path、change_type |
| `add-indexes-to-history-version.sql` | 新增 | 步骤一 | 为新增字段添加索引，提高查询性能 |
| `migrate-existing-history-versions.sql` | 新增 | 步骤一 | 迁移现有历史版本数据（可选），填充 git_commit_id 和 git_file_path |

### 11.4 配置文件改动

| 文件路径 | 操作 | 步骤 | 改动内容 |
|---------|------|------|--------|
| `locode-background-apis/src/main/resources/application.yaml` | 修改 | 步骤二 | 新增配置项：git.sync.enabled、git.sync.batch-size、git.sync.timeout |
| `locode-www/apps/ai-api/.env` | 修改 | 步骤三 | 新增配置项：VITE_AI_GENERATION_API_URL（后端 AI 生成接口地址） |

### 11.5 测试代码改动

| 文件路径 | 操作 | 步骤 | 改动内容 |
|---------|------|------|--------|
| `locode-platform-core/src/test/java/net/locode/platform/application/service/HistoryVersionTest.java` | 修改 | 步骤一 | 新增测试：验证 gitCommitId、gitFilePath、changeType 字段的保存和查询 |
| `locode-platform-core/src/test/java/net/locode/platform/application/service/GitVersionSyncManagerTest.java` | 新增 | 步骤二 | 新增测试：验证 Git 同步、版本对比、回滚等功能 |
| `locode-background-apis/src/test/java/net/locode/platform/application/controller/HistoryVersionControllerTest.java` | 修改 | 步骤二 | 新增测试：验证新增的 Git 历史、版本对比、回滚接口 |
| `locode-platform-core/src/test/java/net/locode/platform/ai/service/AiGenerationManagerTest.java` | 新增 | 步骤三 | 新增测试：验证 AI 生成、Git 提交、版本记录等功能 |
| `locode-background-apis/src/test/java/net/locode/platform/ai/controller/AiGenerationControllerTest.java` | 新增 | 步骤三 | 新增测试：验证 AI 生成接口的请求和响应 |
| `locode-www/apps/ai-api/src/__tests__/ai-generation.test.ts` | 新增 | 步骤三 | 新增测试：验证前端调用后端 AI 生成接口 |

### 11.6 文档改动

| 文件路径 | 操作 | 步骤 | 改动内容 |
|---------|------|------|--------|
| `document/platform/GitVersionManagement.md` | 新增 | 步骤一、二、三 | 新增文档：Git 版本管理设计文档，包括 API 说明、使用示例、最佳实践 |
| `document/platform/AiGenerationApi.md` | 新增 | 步骤三 | 新增文档：AI 生成 API 文档，包括接口说明、请求示例、响应示例 |
| `document/platform/MigrationGuide.md` | 新增 | 步骤一、二、三 | 新增文档：迁移指南，说明如何从旧版本升级到新版本 |

### 11.7 代码改动统计

| 类别 | 步骤一 | 步骤二 | 步骤三 | 合计 |
|------|-------|-------|-------|------|
| 后端 Java 文件 | 3 修改 | 6 修改 + 2 新增 | 4 新增 + 1 修改 | 8 修改 + 7 新增 |
| 前端 TypeScript 文件 | 0 | 2 修改 + 1 新增 | 5 修改 + 2 新增 | 7 修改 + 3 新增 |
| 数据库脚本 | 3 新增 | 0 | 0 | 3 新增 |
| 配置文件 | 0 | 1 修改 | 1 修改 | 2 修改 |
| 测试代码 | 1 修改 | 2 修改 + 1 新增 | 2 新增 + 1 修改 | 3 修改 + 3 新增 |
| 文档 | 0 | 1 新增 | 2 新增 | 3 新增 |
| **总计** | **6 个改动** | **12 个改动** | **15 个改动** | **33 个改动** |
