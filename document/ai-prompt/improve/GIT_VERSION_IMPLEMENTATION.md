# Git 版本管理重构实现文档

## 概述

按照 `document/ai-prompt/git-improve2-plan.md` 中的方案二，用 Git 替代 `HistoryVersion` 数据库表作为版本历史的唯一来源。本次实现完成了方案二后端工作量的全部内容。

## 实现范围

### 新增文件（4个）

#### 1. GitObjectVersion.java（核心 VO）
位置：`locode-platform-core/src/main/java/net/locode/platform/application/vo/`

**职责**：
- 作为请求参数：携带 applicationId、moduleId、objectType、objectId
- 作为响应体：携带 commitId、author、time、content 等版本信息
- 内部路径映射：通过 `resolveFilePath()` 方法将对象信息转换为 Git 文件路径

**关键方法**：
```java
public String resolveFilePath()  // 推导 Git 文件路径
```

**支持的对象类型**：
- P = 页面 (pages/{pageId}.json)
- I = 接口 (apis/{optApiId}.json)
- W = 工作流 (flows/{flowCode}.json)
- D = 需求文档 (requirement.md)
- T = 表结构设计 (tableDesign.json)

#### 2. GitVersionService.java（服务接口）
位置：`locode-platform-core/src/main/java/net/locode/platform/application/service/`

**5个核心方法**：
```java
List<GitObjectVersion> getObjectHistory(GitObjectVersion query, int maxCount)
GitObjectVersion getObjectContentAtVersion(GitObjectVersion query)
String diffObjectVersions(GitObjectVersion query, String commitId1, String commitId2)
GitObjectVersion rollbackObjectToVersion(GitObjectVersion query)
GitObjectVersion commitObjectVersion(GitObjectVersion query)
```

#### 3. GitVersionServiceImpl.java（服务实现）
位置：`locode-platform-core/src/main/java/net/locode/platform/application/service/impl/`

**核心特性**：
- 自动补全 moduleId（查数据库）
- 调用 GitRepoManager 的 4 个新方法
- 从数据库导出对象内容并提交到 Git

**私有方法**：
```java
void resolveModuleId(GitObjectVersion query)  // 补全缺失的 moduleId
ApplicationInfo getApplicationInfo(String applicationId)
List<GitObjectVersion> toVersionList(JSONArray commits, GitObjectVersion query)
GitObjectVersion copyQueryFields(GitObjectVersion query)
String exportObjectContent(GitObjectVersion query)  // 从数据库导出内容
```

#### 4. GitVersionController.java（REST 控制器）
位置：`locode-platform-core/src/main/java/net/locode/platform/application/controller/`

**5个 REST 接口**：
```
GET  /app/git/history    - 获取对象版本历史（不含内容）
GET  /app/git/content    - 获取指定版本内容（含 content 字段）
GET  /app/git/diff       - 对比两个版本差异（unified diff 格式）
POST /app/git/rollback   - 回滚到指定版本（前进式回滚）
POST /app/git/commit     - 手动提交当前版本
```

### 修改文件（4个）

#### 1. GitRepoManager.java（接口扩展）
新增 4 个方法签名：
```java
JSONArray getFileHistory(ApplicationInfo app, String filePath, int maxCount)
String getFileContentAtCommit(ApplicationInfo app, String commitId, String filePath)
String getFileDiff(ApplicationInfo app, String commitId1, String commitId2, String filePath)
JSONObject rollbackFile(ApplicationInfo app, String commitId, String filePath, String commitMessage)
```

#### 2. GitRepoManagerImpl.java（实现扩展）
实现 4 个新方法：

**getFileHistory**：
- 使用 `git.log().addPath(filePath).setMaxCount(maxCount).call()`
- 仓库不存在时返回空数组（优雅降级）
- 返回字段：commitId, shortCommitId, message, author, authorEmail, time

**getFileContentAtCommit**：
- 使用 `TreeWalk.forPath()` 获取文件内容
- 文件不存在时返回 null
- 支持短 SHA 解析

**getFileDiff**：
- 使用 `DiffFormatter` 生成 unified diff 格式
- 两版本相同时返回空字符串
- 包含 3 行上下文

**rollbackFile**：
- 前进式回滚：读旧内容 → 写回工作目录 → git add → git commit
- 并发写入 Git 锁冲突处理
- 返回新提交的 commitId、time 等信息

#### 3. messages.properties（英文错误消息）
新增 4 条：
```properties
error.git.repo_not_exist=Git repository does not exist for this application.
error.git.commit_not_found=Git commit not found: {0}.
error.git.file_not_in_commit=File does not exist in commit {0}: {1}.
error.git.lock_conflict=Another Git operation is in progress, please try again later.
```

#### 4. messages_zh_CN.properties（中文错误消息）
新增 4 条对应的中文翻译。

### 删除文件（5个）

已删除 HistoryVersion 相关的所有类（数据库表需手动删除）：
1. `HistoryVersionDao.java`
2. `HistoryVersionController.java`
3. `HistoryVersion.java`
4. `HistoryManagerImpl.java`
5. `HistoryManager.java`

## 关键设计决策

### 1. GitObjectVersion 统一参数模式
**优势**：
- 简化接口参数（从多个零散参数 → 单个 VO）
- 支持请求和响应复用
- 易于扩展新字段

**示例**：
```java
// 请求
GET /app/git/history?applicationId=xxx&objectType=P&objectId=yyy&moduleId=zzz&maxCount=50

// 响应
[
  {
    "commitId": "abc123...",
    "shortCommitId": "abc123",
    "objectType": "P",
    "objectId": "yyy",
    "versionMemo": "Update page layout",
    "creator": "user001",
    "createTime": "2026-04-17 10:30:00"
  }
]
```

### 2. 自动补全 moduleId
**场景**：前端只知道 pageId/optApiId/flowCode，不知道 moduleId

**解决**：
```java
private void resolveModuleId(GitObjectVersion query) {
    if (StringUtils.isNotBlank(query.getModuleId())) return;
    if ("D".equals(query.getObjectType()) || "T".equals(query.getObjectType())) return;

    String moduleId = switch (query.getObjectType()) {
        case "P" -> pageDraftDao.getObjectById(query.getObjectId()).getModuleId();
        case "I" -> optApiDraftDao.getObjectById(query.getObjectId()).getModuleId();
        case "W" -> flowInfoDao.getFlowDefineById(query.getObjectId(), 0).getModuleId();
        default -> throw new IllegalArgumentException(...);
    };
    query.setModuleId(moduleId);
}
```

### 3. 文件路径推导规范
与 `ApplicationVersionManagerImpl.exportModuleData()` 保持一致：
```
modules/{moduleId}/pages/{pageId}.json
modules/{moduleId}/apis/{optApiId}.json
modules/{moduleId}/flows/{flowCode}.json
modules/{moduleId}/requirement.md
modules/{moduleId}/tableDesign.json
```

### 4. 前进式回滚
**原理**：不修改 Git 历史，而是创建新提交
```
旧版本 (commit A)
    ↓
读取 A 中的文件内容
    ↓
写回工作目录
    ↓
git add + git commit
    ↓
新版本 (commit B)
```

**优势**：
- 保留完整的 Git 历史
- 支持多次回滚
- 易于追踪变更

### 5. 并发写入处理
**问题**：多用户同时对同一应用的不同对象执行 rollback/commit

**解决**：
```java
catch (Exception e) {
    if (e.getClass().getSimpleName().contains("LockFailed")) {
        throw new RuntimeException("当前有其他Git操作正在进行，请稍后重试", e);
    }
    // ...
}
```

## 权限模型

所有接口使用 `SecurityMetadata.assertAdminOrDeveloper()` 进行权限检查：
```java
SecurityMetadata.assertAdminOrDeveloper(
    query.getTopUnit(),           // 租户ID
    query.getApplicationId(),     // 应用ID
    user.getUserCode()            // 用户代码
);
```

## 编译验证

✅ 所有代码已编译通过（`mvn clean compile`）

## 后续工作

### 数据库清理（手动）
需要删除以下表：
- `f_history_version` - HistoryVersion 表

### 前端集成
需要前端实现对应的 API 调用：
- 获取版本历史列表
- 查看指定版本内容
- 对比版本差异
- 执行版本回滚
- 手动提交版本

### 测试
建议编写单元测试覆盖：
- 各对象类型的路径推导
- moduleId 自动补全
- Git 操作（history、content、diff、rollback、commit）
- 权限检查
- 错误处理

## 参考文档

- 计划文档：`document/ai-prompt/git-improve2-plan.md`
- 版本管理：`ApplicationVersionManagerImpl.java`
- 权限模型：`HistoryVersionController.java`（已删除）
