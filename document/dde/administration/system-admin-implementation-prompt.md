# 系统管理算子增强 — 实施提示词

> 本文档是一份**可直接粘贴到新 session** 的实施提示词，用于执行《系统管理算子完备性验证报告》（同目录 `system-admin-completeness-report.md`）中的**阶段一 + 阶段二**研发计划。
> 背景：locode 平台需要为前台用户（无平台开发权限、只能调用 DDE 编排接口）提供系统管理能力。经验证，现有算子覆盖了部门/用户/用户-部门/用户-角色管理，但**用户状态与凭证生命周期**有 3 个缺口，需增强现有 2 个算子（`userManager`、`sessionData`），不新建组件。

---

## 粘贴用提示词（以下内容复制到新 session）

---

你是一名 locode 平台后端工程师。请按以下规格，在现有 DDE 系统管理算子上做**增量增强**，闭合"用户状态与凭证生命周期"的 3 个缺口。**只增强现有算子，不要新建任何组件。** 完整分析见 `document/dde/administration/system-admin-completeness-report.md`，请先读它。

### 项目规范（必须遵守）
- 用**中文**沟通。
- Java 编译/测试一律用**标准 JDK17**（`/Library/Java/JavaVirtualMachines/jdk-17.0.8.jdk`），不要用 GraalVM21。
- 改 Java 方法签名时**同步更新** javadoc / `@param` / `@return`。
- 后端 REST/DTO 契约变更必须**同一变更集同步前端**（项目未上线，不留兼容）。
- **不要自动 commit**；改完先告知，等明确说"提交"再 git commit。无冲突变更直接提交 master。
- 算子层改动需四源同步：后端算子实现 + 前端 `nodes/*.ts` 契约 + `fixtures/nodeCallParams/*.json` 描述 + `document/ai-prompt/template/optNodeList.json` 摘要。

### 关键背景事实（已核实，直接采信）
- 用户状态字段：`UserInfo.userStatus`（列 `USER_STATUS`，`T`=正常 / `F`=禁用），PO 在 `locode-platform-adaptor/.../system/po/UserInfo.java:48-50`。
- 密码字段：`UserInfo.userPin`（列 `USER_PIN`），加密后存储；加密由 `DefaultPasswordEncoder` 完成（SM3/SM3_SALT/BCrypt/Sha1_SALT 可配置）。
- 底层方法（已存在，直接调用）：
  - `UserInfoManager.changeUserStatus(String userCode, String userStatus)` — `locode-platform-core/.../system/service/UserInfoManager.java:35`
  - `UserInfoManager.changeUserPassword(LoginDto loginDto, int changType)` — `:33`；`changType`：1=用户自改(验旧密)、2=后台重置(置 `pwdExpiredTime` 为昨天)、3=找回。
  - `SessionDataManager.kickOtherSessionByName(String userCode, String exceptSessionId)` — `locode-platform-core/.../framework/session/SessionDataManager.java:25`；`exceptSessionId` 传一个不存在的值 = 踢该用户全部会话。
- 现有算子实现入口：`locode-platform-core/src/main/java/net/locode/platform/dde/engine/bizopt/system/`，分发统一用 `optType` 配置参数 + switch。

---

### 阶段一：`userManager` 增强（P0）

文件：`locode-platform-core/.../dde/engine/bizopt/system/UserManagerOperation.java`
（现有 `optType` 分发点在 `:74`，create/update/delete 分别在 `:106/:118/:129`。）

1. **新增 `optType=changeStatus`**（启用/禁用用户）
   - 入参：`userInfo.userCode`（必填）、`userInfo.userStatus`（必填，`T`/`F`）。
   - 实现：从 `userInfo` JSON 取 `userCode`、`userStatus`，调用 `userInfoManager.changeUserStatus(userCode, userStatus)`。
   - 目的：走底层方法，保留对自助注册用户的合法性保护（不要直接写字段绕过）。

2. **新增 `optType=resetPassword`**（管理员重置密码）
   - 入参：`userInfo.userCode`（必填）、`userInfo.userPin`（必填，新密码明文）。
   - 实现：构造 `LoginDto`（设 `userCode`、`password`），调用 `userInfoManager.changeUserPassword(loginDto, 2)`（changType=2，后台重置，强制用户首登改密）。**明文由底层负责哈希，不要在算子层做哈希。**
   - 安全：明文密码只用于传入底层，不要回写结果、不要日志打印。

3. **（可选）新增 `optType=changePassword`**（用户自改密码）
   - 入参：`userInfo.userCode`、旧密码、新密码。
   - 实现：构造 `LoginDto`，`changeUserPassword(loginDto, 1)`。

4. **安全修复（必做）**：`update` 分支剥离 `userPin`
   - 在 `optType=update` 处理前，从 `userInfo` JSON 中移除 `userPin` 字段（`JSON.removeField` 或等价），防止 `updateUserInfo` 把明文密码落库。密码变更只能走 `resetPassword`/`changePassword`。

**前端同步**（`locode-www/packages/schema/contracts/gateway/`）：
- `nodes/user-manager.ts`：`optType` 枚举新增 `changeStatus`、`resetPassword`（可选 `changePassword`），用 `dependsOn` 控制各 `optType` 下显隐的入参项。
- `fixtures/nodeCallParams/userManager.json`：更新 `optType` 取值说明与各操作必填字段。
- `document/ai-prompt/template/optNodeList.json` 的 `userManager.describe`：补充新 `optType`。

**验证**：
- `cd locode-platform-core && mvn clean compile -DskipTests`（用 JDK17）。
- 为 `UserManagerOperation` 补/扩单测，覆盖 `changeStatus`、`resetPassword`、以及 `update` 剥离 `userPin`（断言传入含 `userPin` 的 update 不会改密码字段）。
- `cd locode-www && pnpm lint` 确认前端契约无错。

---

### 阶段二：`sessionData` 增强（P1）

文件：`locode-platform-core/.../dde/engine/bizopt/system/SessionDataOperation.java`
（现有 `kickOthers` 在 `:103-109`，写死当前用户。）

1. **`kickOthers` 支持可选 `targetUserCode`**
   - 读取节点配置/参数中的可选 `targetUserCode`（也可由上游数据集传入）。
   - **缺省**：保持原行为，`kickOtherSessionByName(当前用户userCode, 当前sessionId)`（向后兼容，语义=踢自己其他设备）。
   - **提供**：`kickOtherSessionByName(targetUserCode, "<不存在的占位sessionId>")`，踢该用户全部会话（管理员强制下线）。
   - 权限提示：`targetUserCode` 分支是管理员能力，建议在编排层（DDE API 权限）控制谁能调用，算子层不做角色判断。

**前端同步**：
- `nodes/session-data.ts`：新增可选配置项 `targetUser`，仅当 `optType=kickOthers` 时显示。
- `fixtures/nodeCallParams/sessionData.json`：`kickOthers` 描述补充 `targetUser`。
- `optNodeList.json` 的 `sessionData.describe`：补充。

**验证**：
- `mvn clean compile`（JDK17）。
- 单测覆盖两种 `kickOthers` 语义（无 `targetUserCode` / 有 `targetUserCode`），可用 mock `SessionDataManager` 断言调用参数。

---

### 交付清单（DoD）
- [ ] `UserManagerOperation` 新增 `changeStatus`、`resetPassword`（可选 `changePassword`），`update` 剥离 `userPin`。
- [ ] `SessionDataOperation.kickOthers` 支持可选 `targetUserCode`。
- [ ] 前端 `nodes/*.ts` + `fixtures/*.json` + `optNodeList.json` 四源同步。
- [ ] JDK17 编译通过；相关单测通过。
- [ ] 不新建任何算子组件；不改 5 项需求之外的边界（不开放角色定义/注册/租户）。
- [ ] 改完汇总变更，等待用户确认后再 commit。

执行顺序建议：先读报告与目标算子源码确认行号（代码可能已变动，以实际为准）→ 阶段一后端 → 阶段一前端同步 → 阶段二后端 → 阶段二前端同步 → 编译+测试 → 汇报。

---

## 备注

- 若执行中发现上述行号与实际代码不符（代码已演进），以实际代码为准，并回填修正本文档与报告。
- 阶段三（可选，初始密码 + 其他体验项）不在此提示词范围。其中 `roleFormula` `isBlank` Bug 已于 2026-08-12 单独修复（`UserFilterOperation`/`UnitFilterOperation` 的 `isBlank`→`isNotBlank` + private 字段 `foleFormulaDao`→`roleFormulaDao`，`locode-platform-core` JDK17 编译通过）。阶段三剩余项可在阶段一、二交付后另起 session，参考报告第五节"阶段三"。
