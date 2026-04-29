# Git 版本管理改进方案二：删除 HistoryVersion，完全依赖 Git

## 一、核心思路

HistoryVersion 表的本质是一个"简陋版 Git"——它用数据库行来模拟 Git commit 的功能：保存内容快照、记录提交人和时间、支持版本标签。既然系统已经有了真正的 Git 仓库（JGit），为什么还要在数据库里维护一个功能更弱的副本？

**方案二的核心主张**：删除 `f_history_version` 表，将版本历史管理完全交给 Git。数据库只负责运行时数据（已发布的页面、API、工作流），Git 负责所有版本历史。

**一句话总结**：Git 管版本历史，数据库管运行时。

---

## 二、现状分析

### 2.1 HistoryVersion 的现状

**后端**：5 个文件构成完整的 CRUD 链路

| 文件 | 作用 |
|------|------|
| `HistoryVersion.java` | PO，映射 `f_history_version` 表 |
| `HistoryVersionDao.java` | DAO，基础 CRUD |
| `HistoryManager.java` | Service 接口 |
| `HistoryManagerImpl.java` | Service 实现 |
| `HistoryVersionController.java` | REST API（`/app/history`） |

**前端**：尚未开发。搜索整个 `locode-www` 目录，没有任何 `.ts`、`.vue`、`.tsx` 文件调用 `/app/history` 接口。项目尚未上线，前端版本历史功能属于待开发状态。

**结论**：后端已就绪，前端待开发。这意味着两个方案在前端侧的起点相同——都需要从零开发版本历史的前端界面。

### 2.2 HistoryVersion 表字段与 Git commit 的对应关系

| HistoryVersion 字段 | Git 等价物 | 说明 |
|---------------------|-----------|------|
| `versionId` (UUID) | commit SHA | 唯一标识一个版本 |
| `content` (TEXT) | 文件内容 | `git show <sha>:<path>` 获取 |
| `versionSha` | commit SHA | 校验码 |
| `versionTag` | Git tag | `git tag <name> <sha>` |
| `versionMemo` | commit message | 提交信息 |
| `createTime` | commit time | 提交时间 |
| `creator` | commit author | 提交人 |
| `relationId` | 文件路径 | `modules/{moduleId}/pages/{pageId}.json` |
| `type` (P/I/W/D) | 文件路径前缀 | pages/ apis/ flows/ 等目录 |

**每一个 HistoryVersion 字段都能在 Git 中找到天然的对应物。**

### 2.3 GitRepoManager 已有的能力

| 方法 | 功能 | 能否替代 HistoryVersion |
|------|------|----------------------|
| `createCommit()` | 创建提交 | ✅ 替代 saveHistoryVersion |
| `getLocalRepositoryInfo()` | 获取提交历史 | ⚠️ 只有全局历史，缺少按文件过滤 |
| `getDiff()` | 两个提交间的差异 | ⚠️ 只有文件名级别，缺少内容级别 diff |
| `rollbackToVersion()` | 回滚到指定版本 | ⚠️ 全局回滚，缺少单文件回滚 |
| `checkoutCommit()` | 检出指定提交 | ⚠️ 切换 HEAD，不能读取单文件内容 |

### 2.4 GitRepoManager 缺失的能力（需要新增）

| 缺失功能 | 对应 Git 命令 | 优先级 | 用途 |
|---------|-------------|--------|------|
| 获取单文件提交历史 | `git log -- <path>` | P0 | 替代 listHistoryVersions |
| 读取指定提交的文件内容 | `git show <sha>:<path>` | P0 | 替代 getHistoryVersion |
| 单文件内容级 diff | `git diff <sha1> <sha2> -- <path>` | P1 | 版本对比 |
| 单文件回滚 | `git show <sha>:<path>` + 写回 + 新提交 | P1 | 版本回滚 |
| 标签管理 | `git tag` | P2 | 替代 versionTag |

---

## 三、方案二详细设计

### 3.1 新架构

```
编辑保存                                    发布
  │                                         │
  ▼                                         ▼
┌──────────────────────────┐    ┌─────────────────────┐
│      Git 仓库（JGit）     │    │   数据库（运行时）     │
│                          │    │                     │
│ modules/{moduleId}/      │    │ f_page_define       │
│   pages/{pageId}.json    │──→ │ F_OPT_API_INFO      │
│   apis/{apiId}.json      │──→ │ f_flow_define(v>0)  │
│   flows/{flowCode}.json  │──→ │                     │
│   requirement.md         │    │                     │
│   tableDesign.json       │    │                     │
│                          │    │                     │
│ ← git log  = 版本历史    │    │                     │
│ ← git show = 版本内容    │    │                     │
│ ← git diff = 版本对比    │    │                     │
│ ← git tag  = 版本标签    │    │                     │
└──────────────────────────┘    └─────────────────────┘
      版本历史的唯一来源              运行时数据
```

### 3.2 核心流程变化

#### 保存版本（替代 saveHistoryVersion）

**现在**：前端 POST `/app/history/` → 数据库插入一行

**方案二**：
```
前端调用后端接口
  → 后端将对象内容写入 Git 仓库对应文件
  → 后端执行 git commit（commit message = 用户备注）
  → 返回 commit SHA 给前端
```

#### 查看版本历史（替代 listHistoryVersions）

**现在**：前端 GET `/app/history/list/{relationId}` → 数据库分页查询

**方案二**：
```
前端调用后端接口，传入 objectType + objectId
  → 后端根据类型和ID计算文件路径
    （如 type=P, id=xxx → modules/{moduleId}/pages/xxx.json）
  → 后端执行 git log -- <filePath>
  → 返回提交列表（SHA、message、author、time）
```

#### 查看版本内容（替代 getHistoryVersion）

**现在**：前端 GET `/app/history/{versionId}` → 数据库读取 content 字段

**方案二**：
```
前端调用后端接口，传入 commitSha + filePath
  → 后端执行 git show <sha>:<filePath>
  → 返回该版本的文件内容
```

#### 版本对比（新增能力）

**现在**：HistoryVersion 不支持版本对比

**方案二**：
```
前端调用后端接口，传入 sha1 + sha2 + filePath
  → 后端执行 git diff <sha1> <sha2> -- <filePath>
  → 返回内容级别的差异
```

#### 版本回滚

**现在**：前端手动从 HistoryVersion 读取 content，再写回草稿

**方案二**：
```
前端调用后端接口，传入 commitSha + filePath
  → 后端执行 git show <sha>:<filePath> 获取旧内容
  → 后端将旧内容写回文件
  → 后端执行 git commit（message = "Rollback to <sha>"）
  → 返回新的 commit SHA
```

### 3.3 需要扩展的 GitRepoManager 接口

```java
public interface GitRepoManager {

    // === 已有方法（保持不变） ===
    JSONObject createCommit(ApplicationInfo app, List<String> filePath, String commitMessage) throws Exception;
    JSONArray getLocalRepositoryInfo(ApplicationInfo app, int count) throws Exception;
    JSONArray getDiff(ApplicationInfo app, String commitOldId, String commitNewId) throws Exception;
    String rollbackToVersion(ApplicationInfo app, String commitId) throws Exception;
    // ... 其他已有方法

    // === 新增方法 ===

    /**
     * 获取单个文件的提交历史
     * 等价于: git log -- <filePath>
     */
    JSONArray getFileHistory(ApplicationInfo app, String filePath, int maxCount) throws Exception;

    /**
     * 获取指定提交中某个文件的内容
     * 等价于: git show <commitId>:<filePath>
     */
    String getFileContentAtCommit(ApplicationInfo app, String commitId, String filePath) throws Exception;

    /**
     * 获取单个文件在两个提交之间的内容差异
     * 等价于: git diff <commitId1> <commitId2> -- <filePath>
     */
    String getFileDiff(ApplicationInfo app, String commitId1, String commitId2, String filePath) throws Exception;

    /**
     * 将单个文件回滚到指定版本（读取旧内容 → 写回 → 新提交）
     */
    JSONObject rollbackFile(ApplicationInfo app, String commitId, String filePath, String commitMessage) throws Exception;
}
```

### 3.4 新增后端接口

替代 HistoryVersionController 的新接口：

```java
@Tag(name = "Git 版本管理", description = "基于 Git 的对象版本历史管理")
@Controller
@RequestMapping("/app/git-version")
public class GitVersionController extends BaseController {

    /**
     * 保存版本（提交到 Git）
     * 替代原 POST /app/history/
     */
    @PostMapping("/commit")
    public JSONObject commitVersion(
        @RequestParam String applicationId,
        @RequestParam String objectType,   // P/I/W/D/T
        @RequestParam String objectId,
        @RequestParam String commitMessage,
        @RequestBody String content
    );

    /**
     * 获取对象的版本历史
     * 替代原 GET /app/history/list/{relationId}
     */
    @GetMapping("/history")
    public JSONArray getVersionHistory(
        @RequestParam String applicationId,
        @RequestParam String objectType,
        @RequestParam String objectId,
        @RequestParam(defaultValue = "50") int maxCount
    );

    /**
     * 获取指定版本的内容
     * 替代原 GET /app/history/{versionId}
     */
    @GetMapping("/content")
    public String getVersionContent(
        @RequestParam String applicationId,
        @RequestParam String commitId,
        @RequestParam String objectType,
        @RequestParam String objectId
    );

    /**
     * 版本对比（HistoryVersion 不具备的能力）
     */
    @GetMapping("/diff")
    public String diffVersions(
        @RequestParam String applicationId,
        @RequestParam String commitId1,
        @RequestParam String commitId2,
        @RequestParam String objectType,
        @RequestParam String objectId
    );

    /**
     * 回滚到指定版本
     */
    @PostMapping("/rollback")
    public JSONObject rollbackVersion(
        @RequestParam String applicationId,
        @RequestParam String commitId,
        @RequestParam String objectType,
        @RequestParam String objectId
    );
}
```

### 3.5 对象类型到文件路径的映射

```java
/**
 * 根据对象类型和ID计算 Git 仓库中的文件路径
 */
public static String resolveGitFilePath(String moduleId, String objectType, String objectId) {
    return switch (objectType) {
        case "P" -> "modules/" + moduleId + "/pages/" + objectId + ".json";
        case "I" -> "modules/" + moduleId + "/apis/" + objectId + ".json";
        case "W" -> "modules/" + moduleId + "/flows/" + objectId + ".json";
        case "D" -> "modules/" + moduleId + "/requirement.md";
        case "T" -> "modules/" + moduleId + "/tableDesign.json";
        default -> throw new IllegalArgumentException("Unknown object type: " + objectType);
    };
}
```

### 3.6 JGit 实现要点

新增的三个核心方法在 JGit 中的实现方式：

```java
// 1. 获取单文件历史：git log -- <path>
public JSONArray getFileHistory(ApplicationInfo app, String filePath, int maxCount) {
    try (Git git = Git.open(new File(buildLocalRepoPath(app)))) {
        Iterable<RevCommit> commits = git.log()
            .addPath(filePath)
            .setMaxCount(maxCount)
            .call();
        // 转换为 JSONArray 返回
    }
}

// 2. 读取指定提交的文件内容：git show <sha>:<path>
public String getFileContentAtCommit(ApplicationInfo app, String commitId, String filePath) {
    try (Repository repo = Git.open(new File(buildLocalRepoPath(app))).getRepository()) {
        ObjectId commitObjId = repo.resolve(commitId);
        try (RevWalk revWalk = new RevWalk(repo)) {
            RevCommit commit = revWalk.parseCommit(commitObjId);
            RevTree tree = commit.getTree();
            try (TreeWalk treeWalk = TreeWalk.forPath(repo, filePath, tree)) {
                if (treeWalk != null) {
                    ObjectId blobId = treeWalk.getObjectId(0);
                    ObjectLoader loader = repo.open(blobId);
                    return new String(loader.getBytes(), StandardCharsets.UTF_8);
                }
            }
        }
    }
}

// 3. 单文件 diff：git diff <sha1> <sha2> -- <path>
public String getFileDiff(ApplicationInfo app, String commitId1, String commitId2, String filePath) {
    // 读取两个版本的文件内容
    String content1 = getFileContentAtCommit(app, commitId1, filePath);
    String content2 = getFileContentAtCommit(app, commitId2, filePath);
    // 使用 JGit DiffFormatter 或文本 diff 算法生成差异
}
```

---

## 四、可以删除的代码

| 文件 | 操作 | 说明 |
|------|------|------|
| `HistoryVersion.java` | 删除 | PO 类 |
| `HistoryVersionDao.java` | 删除 | DAO 类 |
| `HistoryManager.java` | 删除 | Service 接口 |
| `HistoryManagerImpl.java` | 删除 | Service 实现 |
| `HistoryVersionController.java` | 删除 | Controller |
| `f_history_version` 表 | 删除 | 数据库表 |

共删除 5 个 Java 文件 + 1 张数据库表。

---

## 五、需要新增和修改的代码

### 5.1 后端代码

| 文件 | 操作 | 说明 |
|------|------|------|
| `GitRepoManager.java` | 修改 | 新增 4 个方法签名 |
| `GitRepoManagerImpl.java` | 修改 | 实现 4 个新方法（约 150 行） |
| `GitVersionController.java` | 新增 | 新的版本管理 REST API（约 120 行） |
| `GitVersionService.java` | 新增 | 版本管理业务逻辑（对象类型→文件路径映射等） |
| `GitVersionServiceImpl.java` | 新增 | 实现类 |

### 5.2 前端代码

| 文件 | 操作 | 说明 |
|------|------|------|
| 编辑器版本历史面板 | 新增 | 调用新的 `/app/git-version/history` 接口 |
| 版本对比组件 | 新增 | 调用 `/app/git-version/diff` 接口，展示 diff |
| 版本回滚确认 | 新增 | 调用 `/app/git-version/rollback` 接口 |

### 5.3 代码改动统计

| 类别 | 删除 | 新增 | 修改 |
|------|------|------|------|
| 后端 Java | 5 个文件 | 3 个文件 | 2 个文件 |
| 数据库 | 1 张表 | 0 | 0 |
| 前端 | 0 | 3 个组件 | 0 |

---

## 六、风险分析

### 6.1 性能风险

| 操作 | 数据库（HistoryVersion） | Git（JGit） | 差异 |
|------|------------------------|------------|------|
| 查询版本列表 | ~5ms（索引查询） | ~50-200ms（git log） | Git 慢 10-40 倍 |
| 读取版本内容 | ~10ms（主键查询） | ~20-50ms（git show） | Git 慢 2-5 倍 |
| 保存新版本 | ~5ms（INSERT） | ~100-500ms（git commit） | Git 慢 20-100 倍 |
| 版本对比 | 不支持 | ~50-100ms（git diff） | Git 独有能力 |

**评估**：
- 版本历史操作不是高频操作（用户偶尔查看，不是每秒调用）
- 几百毫秒的延迟在用户交互场景中完全可接受
- Git 提供了数据库无法实现的 diff 能力
- **结论：性能差异在可接受范围内**

### 6.2 数据安全风险

| 风险 | 影响 | 缓解措施 |
|------|------|---------|
| Git 仓库损坏 | 版本历史丢失 | 定期推送到远程仓库（GitLab/GitHub） |
| 磁盘故障 | 本地仓库丢失 | 远程仓库作为备份 |
| 并发写入冲突 | 提交失败 | JGit 的文件锁机制 + 应用层串行化 |

**评估**：
- 远程仓库（已有 GitLab 集成）天然提供异地备份
- 比数据库单点存储更安全（数据库也需要备份）
- **结论：风险可控，且比纯数据库方案更安全**

### 6.3 功能风险

| 风险 | 说明 | 缓解措施 |
|------|------|---------|
| 复杂查询能力弱 | Git 不支持 SQL 式查询 | 版本历史场景不需要复杂查询 |
| 分页效率低 | git log 的 skip 效率不如 DB offset | 限制最大返回数量，前端虚拟滚动 |
| 多租户隔离 | 每个应用已有独立 Git 仓库 | 无额外风险 |

---

## 七、实施步骤

### 第一步：扩展 GitRepoManager（1 周）
1. 在 GitRepoManager 接口新增 4 个方法
2. 在 GitRepoManagerImpl 中实现（JGit API）
3. 编写单元测试验证

### 第二步：新增 GitVersionController（1 周）
1. 创建 GitVersionService 接口和实现
2. 创建 GitVersionController
3. 实现对象类型→文件路径映射
4. 编写接口测试

### 第三步：前端对接（1-2 周）
1. 开发版本历史面板组件
2. 开发版本对比组件
3. 开发版本回滚功能
4. 集成到编辑器界面

### 第四步：清理旧代码（0.5 周）
1. 删除 HistoryVersion 相关的 5 个 Java 文件
2. 删除 f_history_version 数据库表
3. 更新相关文档

---

## 八、方案一 vs 方案二 对比

> **前提说明**：项目尚未上线，前端版本历史功能两个方案都需要从零开发。因此对比的重点是：后端工作量差异 + 前端工作量差异 + 长期维护成本。

### 8.1 方案概述

| | 方案一（扩展 HistoryVersion + Git 同步） | 方案二（删除 HistoryVersion，完全依赖 Git） |
|---|---|---|
| **核心思路** | 保留 HistoryVersion 表，新增 Git 关联字段，双写同步 | 删除 HistoryVersion 表，Git 作为唯一版本源 |
| **数据存储** | 数据库 + Git 双份存储 | 仅 Git 存储版本历史 |
| **版本查询** | 查数据库（快） | 查 Git（稍慢但够用） |
| **版本对比** | 需要额外实现（从 Git 或 DB 两份内容中取） | Git diff 天然支持 |
| **数据一致性** | 需要同步机制保证 DB 和 Git 一致 | 单一数据源，无一致性问题 |

### 8.2 研发工作量详细对比

#### 8.2.1 方案一：后端工作量

| 阶段 | 任务 | 工作量 | 说明 |
|------|------|--------|------|
| **步骤一** | 修改 HistoryVersion PO（+3 字段） | 0.5 天 | gitCommitId, gitFilePath, changeType |
| | 修改 HistoryVersionDao（+2 查询方法） | 0.5 天 | 按 commitId 查询、按 changeType 查询 |
| | 修改 HistoryManager 接口和实现 | 1 天 | 新增方法签名和实现 |
| | 数据库 schema 变更 + 索引 | 0.5 天 | ALTER TABLE + 索引脚本 |
| | 单元测试 | 1 天 | |
| | **步骤一小计** | **3.5 天** | |
| **步骤二** | 设计 GitVersionSyncManager 接口 | 1 天 | 5 个方法的接口设计 |
| | 实现 GitVersionSyncManager | 3 天 | 同步逻辑、错误处理、重试机制 |
| | 修改 HistoryManagerImpl 集成同步 | 2 天 | 每次保存版本时同步到 Git |
| | 修改 ApplicationVersionManagerImpl | 1 天 | 集成同步服务 |
| | 新增后端 REST 接口（Git 历史/diff/回滚） | 2 天 | GitVersionController |
| | **DB↔Git 同步异常处理** | 2 天 | 同步失败重试、数据修复、一致性校验 |
| | 单元测试 + 集成测试 | 2 天 | |
| | **步骤二小计** | **13 天** | |
| **步骤三** | AiGenerationManager 接口和实现 | 3 天 | 批量生成 + Git 提交 + DB 保存 |
| | AiGenerationController | 1 天 | REST 接口 |
| | 单元测试 | 1 天 | |
| | **步骤三小计** | **5 天** | |
| | **后端总计** | **21.5 天（约 4.5 周）** | |

#### 8.2.2 方案一：前端工作量

| 任务 | 工作量 | 说明 |
|------|--------|------|
| 版本历史面板组件 | 3 天 | 调用 DB 接口列表 + 调用 Git 接口查看详情 |
| 版本对比组件 | 3 天 | 需要从两个数据源（DB/Git）获取内容做对比 |
| 版本回滚功能 | 1 天 | 确认弹窗 + 调用回滚接口 |
| Git 历史查看功能 | 2 天 | 新增"从 Git 查看历史"入口 |
| AI 生成流程改造 | 3 天 | 改为调用后端接口，移除直接 GitLab 调用 |
| **前端总计** | **12 天（约 2.5 周）** | |

#### 8.2.3 方案二：后端工作量

| 任务 | 工作量 | 说明 |
|------|--------|------|
| GitRepoManager 新增 4 个方法签名 | 0.5 天 | getFileHistory, getFileContentAtCommit, getFileDiff, rollbackFile |
| GitRepoManagerImpl 实现 4 个方法 | 3 天 | JGit API 调用，约 150 行代码 |
| GitVersionService 接口和实现 | 2 天 | 对象类型→文件路径映射、业务逻辑封装 |
| GitVersionController | 1.5 天 | 5 个 REST 接口 |
| 删除 HistoryVersion 相关代码 | 0.5 天 | 5 个 Java 文件 + 数据库表 |
| 单元测试 + 集成测试 | 2 天 | |
| **后端总计** | **9.5 天（约 2 周）** | |

#### 8.2.4 方案二：前端工作量

| 任务 | 工作量 | 说明 |
|------|--------|------|
| 版本历史面板组件 | 3 天 | 调用 Git 接口，统一数据源 |
| 版本对比组件 | 2 天 | 直接用 Git diff 结果渲染，数据源单一更简单 |
| 版本回滚功能 | 1 天 | 确认弹窗 + 调用回滚接口 |
| **前端总计** | **6 天（约 1.5 周）** | |

#### 8.2.5 工作量汇总对比

| | 方案一 | 方案二 | 差异 |
|---|---|---|---|
| **后端开发** | 21.5 天（4.5 周） | 9.5 天（2 周） | 方案二少 12 天 |
| **前端开发** | 12 天（2.5 周） | 6 天（1.5 周） | 方案二少 6 天 |
| **总开发量** | 33.5 天（约 7 周） | 15.5 天（约 3.5 周） | 方案二少 18 天（节省 54%） |
| **后端新增文件** | 7 个 | 3 个 | 方案二少 4 个 |
| **后端修改文件** | 8 个 | 2 个 | 方案二少 6 个 |
| **后端删除文件** | 0 | 5 个 | 方案二净减少代码 |
| **新增代码行（估算）** | ~1200 行 | ~400 行 | 方案二少 800 行 |

### 8.3 工作量差异的根本原因

方案一比方案二多出 18 天的工作量，主要来自三个方面：

**1. DB↔Git 双写同步（方案一独有，约 +7 天）**
- 设计和实现 GitVersionSyncManager 同步服务
- 处理同步异常（Git 提交成功但 DB 写入失败怎么办？反过来呢？）
- 一致性校验和数据修复机制
- 方案二完全不需要这些，因为只有一个数据源

**2. 三步递进实施的额外开销（方案一独有，约 +5 天）**
- 步骤一扩展表结构 + 步骤二集成同步 + 步骤三改造 AI 流程
- 每个步骤都需要独立测试和验证
- 步骤之间有依赖关系，增加了协调成本
- 方案二是扁平的，不需要分步骤

**3. 前端需要对接两个数据源（方案一独有，约 +6 天）**
- 版本列表从 DB 查询，版本内容可能从 DB 或 Git 获取
- 版本对比需要判断数据来源
- 前端逻辑更复杂
- 方案二前端只对接 Git 一个数据源，逻辑更简单

### 8.4 详细维度对比

| 维度 | 方案一 | 方案二 | 评价 |
|------|--------|--------|------|
| **架构复杂度** | 高：DB + Git 双数据源 + 同步层 | 低：Git 单数据源 | 方案二更简洁 |
| **数据一致性** | 风险高：DB 和 Git 可能不同步 | 无风险：只有一份数据 | 方案二更可靠 |
| **查询性能** | 快（数据库索引） | 稍慢（Git 文件操作） | 方案一略优，但版本查询非高频操作 |
| **版本对比** | 需要额外开发 | Git diff 天然支持 | 方案二更强 |
| **开发工作量** | 33.5 天 | 15.5 天 | 方案二节省 54% |
| **长期维护成本** | 高：两套系统需要同步维护 | 低：只维护 Git 操作 | 方案二更低 |
| **迁移风险** | 低：保留现有表 | 低：现有表未被前端使用 | 相当（项目未上线） |
| **前端复杂度** | 高：两个数据源 | 低：单一数据源 | 方案二更简单 |
| **功能完备性** | 中：DB 查询 + 有限的 Git 能力 | 高：完整的 Git 能力（log/diff/tag/blame） | 方案二更强 |
| **团队协作支持** | 弱：DB 版本不支持协作 | 强：Git 天然支持分支/合并 | 方案二更强 |
| **代码净增量** | +15 个文件，~1200 行 | 净减少 2 个文件，~400 行 | 方案二更精简 |

### 8.5 关键决策因素

**选方案一的理由**：
- 团队对 JGit 不熟悉，担心 Git 文件操作的稳定性和性能
- 未来可能需要对版本历史做复杂的数据库查询（如按时间范围、按创建人、按类型组合筛选）
- 偏好渐进式改造的工作方式

**选方案二的理由**：
- 项目未上线，没有历史数据迁移负担，是最佳的架构选择窗口
- 开发工作量节省 54%（少 18 天）
- 不需要维护 DB↔Git 双写同步——这是分布式系统中最容易出 bug 的地方
- Git 的版本管理能力远超数据库表（diff、blame、tag、branch）
- 系统已有成熟的 JGit 集成（GitRepoManagerImpl 1782 行），只需新增约 150 行
- 架构更简洁，长期维护成本更低

### 8.6 推荐

**推荐方案二**，核心理由：

1. **项目未上线 = 最佳架构窗口**——现在选择更简洁的架构，比上线后再重构成本低得多
2. **节省 54% 开发工作量**——15.5 天 vs 33.5 天，差距显著
3. **消除同步复杂性**——双写同步是方案一最大的技术风险和维护负担，方案二从根本上避免了这个问题
4. **Git 能力天然更强**——diff、blame、tag 都是 HistoryVersion 表需要额外开发才能勉强实现的功能
5. **代码更少 = bug 更少**——400 行新代码 vs 1200 行新代码

唯一需要确保的是：Git 仓库定期推送到远程（GitLab），作为数据安全保障。这个能力已经存在（`pushToRemote()` 方法）。
