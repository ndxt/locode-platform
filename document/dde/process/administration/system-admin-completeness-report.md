# 系统管理算子完备性验证报告

> 范围：`locode-platform-core/.../dde/engine/bizopt/system` 下与"前台系统管理"相关的算子。
> 目标：判断现有 DDE 算子能否支撑一套**面向前台用户**（无平台开发权限、只能调用 DDE 编排接口）的系统管理页面。
> 结论先行：**5 项业务需求中 4 项已完备；第 5 项（用户状态/密码）存在 3 个缺口，均可通过增强现有 2 个算子解决，无需新建组件。**
> 核实方式：算子源码（`bizopt/system/*`）+ 底层 Manager 源码（`system/service/*`）+ 前端契约（`gateway/nodes`、`fixtures/nodeCallParams`）+ 算子清单（`optNodeList.json`、`dde-operator-manifest.json`）四方交叉核对。

---

## 一、验证目标与边界

### 1.1 需要的能力（前台系统管理页面）
1. 新增部门
2. 新增用户
3. 修改用户与部门的归属关系
4. 修改用户权限（配置用户—角色对应关系）
5. 修改用户状态（启用 / 禁用）与修改密码

### 1.2 明确排除的能力（平台有但不开放给前台）
- 定义角色、修改角色—权限对应关系
- 用户自行注册
- 用户申请加入租户
- 用户创建租户

> 排除项与底层能力无关——底层 `RolePowerManager`、`UserInfoManager.registerUser`、`TenantManager` 均有实现，但**不应在 DDE 算子层暴露**。本次验证确认这些能力在算子层本就未开放，符合边界要求。

---

## 二、现有系统管理算子清单

`ASystemOperationRegister`（`bizopt/system/ASystemOperationRegister.java:67-84`）注册了 16 个算子，其中与本次直接相关的 9 个（`dde-operator-manifest.json` 确认前后端契约齐全、无 drift）：

| 算子 key | 类 | 类别 | 用途 |
|---|---|---|---|
| `unitManager` | `UnitManagerOperation` | 维护 | 部门 增/改/删 |
| `userManager` | `UserManagerOperation` | 维护 | 用户 增/改/删 |
| `userUnitM` | `UserUnitManagerOperation` | 维护 | 用户—部门关系 增/改/删 |
| `userRoleM` | `UserRoleManagerOperation` | 维护 | 用户—角色关系 增/删 |
| `unitFilter` | `UnitFilterOperation` | 查询 | 部门过滤（属性/表达式/角色公式，含子机构、树形、带用户） |
| `userFilter` | `UserFilterOperation` | 查询 | 用户过滤（属性/表达式/角色公式） |
| `userUnitQ` | `UserUnitQueryOperation` | 查询 | 用户—部门双向查询 |
| `userRoleQ` | `UserRoleQueryOperation` | 查询 | 用户角色查询（租户/应用范围） |
| `sessionData` | `SessionDataOperation` | 会话 | 登录/登出/踢人/改会话 |

辅助算子（与本主题间接相关）：`dictionary`、`logWrite`、`logQuery`、`notice`、`serialNumber`、`workCalendar`。

---

## 三、完备性分析（逐需求）

### 需求 ① 新增部门 —— ✅ 完备
`unitManager` 支持 `optType=create/update/delete`（`UnitManagerOperation.java:67/82/93/104`），分别调用 `OrganizeManager.saveUnit/updateUnit/deleteUnit`（`OrganizeManager.java:17/19/21`）。`topUnit` 自动从上下文获取。可写字段含 `unitName/parentUnit/unitType/unitStatus/unitOrder/unitGrade/depNo`。
配合 `unitFilter`（`asTree`/`includeSubUnits`）可渲染部门树。
**结论：完备，无需改动。**

### 需求 ② 新增用户 —— ⚠️ 基本可用，一处瑕疵
`userManager` 支持 `optType=create/update/delete`（`UserManagerOperation.java:74/106/118/129`）。`create` 调用 `UserInfoManager.createUser(userInfo, userUnit)`（`UserInfoManager.java:17` / Impl `:123`），同时写入用户与主部门关系。
**瑕疵：`createUser` 强制把 `userPin` 覆盖为占位串**（"用户通过 email/phone 找回密码"，Impl `:125`），新建用户没有可用初始密码，必须走找回密码流程。对前台管理员体验不友好，但因"重置密码"缺口（需求⑤）修复后可由"建用户→立即重置密码"组合弥补。
**结论：功能可用；体验依赖需求⑤的密码能力补齐。**

### 需求 ③ 修改用户—部门关系 —— ✅ 完备
`userUnitM` 支持 `optType=create/update/delete`（`UserUnitManagerOperation.java:67/88/98/108`），调用 `OrganizeManager.saveUserUnit/updateUserUnit/deleteUserUnit`（`OrganizeManager.java:40/42/44`）。
关键点：
- **一人可属多个部门**（`UserUnit.java:22` 表注释明确）。
- **主部门标识存在**：`UserUnit.relType`（列 `REL_TYPE`，`UserUnit.java:61-64`），`T`=主、`F`=兼职、另有 `I`/`O`。create/update 通过整体 JSON 转换，`relType` 可写。
- 底层有保护：删除关系时若为用户在租户内的最后一条会拒绝（`OrganizeManagerImpl` 抛 `error.703.cannot_delete_userunit`）。
配合 `userUnitQ`（`queryType=userUnit/unitUser`）双向查询。
**结论：完备，无需改动。**

### 需求 ④ 配置用户角色 —— ✅ 完备
`userRoleM` 支持 `optType=create/delete`（`UserRoleManagerOperation.java:65/86/101`），调用 `RolePowerManager.saveUserRole/deleteUserRole`（`RolePowerManager.java:35/39`）。`saveUserRole` 内部 `mergeObject`（存在即更新）并 `evictUserPowerInfo` 清权限缓存。
**没有 `update` 属正常**：`UserRole` 是 `userCode+roleCode` 联合主键（`UserRole.java:20-29`），改关系=删后重建，语义上无需 update。
配合 `userRoleQ`（`queryType=topUnit/application`）查询。
**结论：完备，无需改动。**（角色本身的定义/权限维护按边界要求不开放，符合预期。）

### 需求 ⑤ 修改用户状态 / 修改密码 —— ❌ 关键缺口
这是唯一不达标的需求，有 3 个具体缺口：

#### 缺口 ⑤-1：修改 / 重置密码（P0，阻塞）
- **现象**：`userManager` 无密码相关 `optType`。走 `update` 写 `userPin` 时，`updateUserInfo`（`UserInfoManager.java:21`）**不做密码哈希**，落库为明文，用户无法登录，且属安全隐患。
- **底层已有**：`UserInfoManager.changeUserPassword(LoginDto loginDto, int changType)`（`UserInfoManager.java:33` / Impl `:213`），内部 `passwordEncoder.encodePassword(...)` 哈希 + `isWeakPassword` 弱口令校验，支持 3 种场景（`changType` 1=用户自改验旧密 / 2=后台重置并置 `pwdExpiredTime` 为昨天强制首登改密 / 3=找回）。加密算法可配置（`DefaultPasswordEncoder`：SM3 / SM3_SALT / BCrypt / Sha1_SALT）。
- **判定**：底层能力完备，算子层未对接。**前台管理员重置用户密码是刚需，必须补。**

#### 缺口 ⑤-2：启用 / 禁用用户（P1）
- **现象**：`userManager` 无独立状态切换 `optType`，只能借 `update` 写 `userStatus`（`UserInfo.userStatus`，`T` 正常 / `F` 禁用，`UserInfo.java:48-50`）。这**绕过**了底层 `changeUserStatus` 的合法性保护（Impl `:253-268`：校验状态值合法、对自助注册用户的限制等）。
- **底层已有**：`UserInfoManager.changeUserStatus(String userCode, String userStatus)`（`UserInfoManager.java:35`）。
- **判定**：当前能用但绕过保护，应补独立入口。

#### 缺口 ⑤-3：管理员强制指定用户下线（P1，配合禁用）
- **现象**：`sessionData` 的 `kickOthers` 调用 `sessionDataManager.kickOtherSessionByName(当前用户userCode, 当前sessionId)`（`SessionDataOperation.java:106`），语义是**踢当前操作者自己的其他设备会话**，**无法**按任意 `userCode` 踢别人。
- **影响**：管理员"禁用用户"后，该用户已建立的会话不会立即失效，需配合踢人。
- **底层已有**：`SessionDataManager.kickOtherSessionByName(String userCode, String exceptSessionId)`（`SessionDataManager.java:25` / Impl `:51`）可按任意 `userCode` 枚举并删除其全部 session（传一个不存在的 `exceptSessionId` 即踢全部）。
- **判定**：底层支持，算子层需扩展。

---

## 四、缺口研发建议：增强现有组件，不新建

遵循"组件不要太多、相似功能通过配置参数收敛"的原则，**3 个缺口全部通过对现有 2 个算子增量增强即可闭合，无需新建任何组件**：

| 缺口 | 增强对象 | 方案 | 优先级 |
|---|---|---|---|
| ⑤-1 改/重置密码 | `userManager` | 新增 `optType=resetPassword`（管理员重置，changType=2）；可选 `changePassword`（自改验旧密，changType=1）。对接 `changeUserPassword`，走哈希 | P0 |
| ⑤-2 启用/禁用 | `userManager` | 新增 `optType=changeStatus`，对接 `changeUserStatus`，保留底层保护 | P1 |
| ⑤-3 踢指定用户 | `sessionData` | `kickOthers` 增加可选 `targetUserCode`：无参=原行为（踢自己其他设备）；有参=管理员踢该用户全部会话 | P1 |

### 配套安全修复（与 ⑤-1 同步，必做）
`userManager` 的 `update` 分支应**屏蔽 `userPin` 字段**（剥离或拒绝），杜绝明文密码落库——密码变更只能走 `resetPassword`/`changePassword`。

### 可选增强（P2，体验优化）
- `userManager.create` 支持可选初始密码：提供则建用户后立即 `changeUserPassword(changType=2)` 哈希写入；不提供则保持原"找回密码"行为。闭合需求②的瑕疵。

### 附带发现的既有 Bug —— ✅ 已修复（2026-08-12）
- `UserFilterOperation` 与 `UnitFilterOperation` 的角色公式分支 `StringUtils.isBlank(formulaCode)` 判断写反，导致 `filterType=roleFormula` 永远走不通。已改为 `isNotBlank`；同时顺带将 private 字段拼写 `foleFormulaDao` 更正为 `roleFormulaDao`（两文件各声明 + 引用）。`locode-platform-core` JDK17 编译通过。

### 明确不做的（与边界一致）
不新增角色管理、角色权限、用户注册、租户申请/创建相关算子——底层虽有，但按需求边界不对前台开放。

---

## 五、分阶段研发计划

> 每个阶段都包含：后端算子改造 + 前端 `nodes/*.ts` 契约 + `fixtures/nodeCallParams/*.json` 描述 + `optNodeList.json`/`dde-operator-manifest.json` 摘要同步。遵循项目规范（JDK17 编译、改签名同步改 javadoc、后端契约变更同步前端、不自动 commit）。

### 阶段一（P0，必做）—— 用户密码与状态生命周期
闭合需求⑤的核心阻塞项，让前台管理员能安全地重置密码、启停用户。

1. **`UserManagerOperation` 增强**
   - 新增 `optType=changeStatus`：入参 `userInfo.userCode` + `userInfo.userStatus`(`T`/`F`) → `userInfoManager.changeUserStatus(...)`。
   - 新增 `optType=resetPassword`：入参 `userInfo.userCode` + `userInfo.userPin`(新密码明文) → 构造 `LoginDto` 调 `changeUserPassword(loginDto, 2)`。
   - （可选）新增 `optType=changePassword`：入参 `userCode` + 旧密码 + 新密码 → `changeUserPassword(loginDto, 1)`。
   - **安全修复**：`update` 分支剥离 `userPin`。
2. **前端同步**：`nodes/user-manager.ts` 的 `optType` 枚举新增对应项并配 `dependsOn`；`fixtures/nodeCallParams/userManager.json` 更新描述；`optNodeList.json` 的 `userManager` 描述补充新 `optType`。
3. **验证**：`mvn clean compile`（JDK17）；为 `UserManagerOperation` 补单测覆盖新 `optType` 与 `update` 剥离 `userPin`。

### 阶段二（P1，推荐）—— 管理员强制下线
让"禁用用户"即时生效。

1. **`SessionDataOperation` 增强**：`kickOthers` 读取可选 `targetUserCode`：
   - 缺省 → 原行为（踢当前用户其他会话，向后兼容）。
   - 提供 → `sessionDataManager.kickOtherSessionByName(targetUserCode, <不存在的sessionId>)` 踢该用户全部会话。
2. **前端同步**：`nodes/session-data.ts` 增加可选 `targetUser` 配置项（仅 `optType=kickOthers` 时显示）；`fixtures/sessionData.json` 更新；`optNodeList.json` 的 `sessionData` 描述补充。
3. **验证**：编译 + 单测；手动验证"禁用+踢人"组合。

### 阶段三（P2，可选）—— 体验与既有问题
1. `userManager.create` 支持可选初始密码（建用户后 `changeUserPassword(2)` 哈希写入）。
2. ~~顺手修复 `UserFilterOperation`/`UnitFilterOperation` 的 `roleFormula` `isBlank` Bug。~~ **✅ 已于 2026-08-12 单独修复**（见第六节）。
3. 视情况补 `userManager` 的 `update` 对 `userStatus` 也引导走 `changeStatus`（保留底层保护）。

### 工作量预估
- 阶段一：约 1.5 人日（含前端契约、单测）。
- 阶段二：约 0.5 人日。
- 阶段三：约 0.5 人日。
- 合计：约 2.5 人日；建议阶段一、二合并为一个交付。

---

## 六、结论

| 需求 | 现状 | 动作 |
|---|---|---|
| ① 新增部门 | ✅ 完备 | 无 |
| ② 新增用户 | ⚠️ 基本可用（无初始密码） | 阶段三（可选）补初始密码 |
| ③ 改用户—部门关系 | ✅ 完备（含主部门 `relType`） | 无 |
| ④ 配置用户角色 | ✅ 完备 | 无 |
| ⑤ 改状态 / 改密码 | ❌ 3 缺口 | 阶段一（密码+状态）、阶段二（踢人） |

**总判断**：现有系统管理算子**已覆盖前台系统管理页面约 80% 的能力**，剩余 3 个缺口全部集中在"用户状态与凭证生命周期"，且**底层能力齐备**，只需在 `userManager`、`sessionData` 两个现有算子上增量增强即可闭合，**不需要新建任何组件**，完全符合"组件精简、配置收敛"的要求。

实施提示词见同目录 [`system-admin-implementation-prompt.md`](./system-admin-implementation-prompt.md)，可直接用于新开 session 执行阶段一、二。
