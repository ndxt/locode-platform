# 10 · 第二阶段执行记录：机构表达式接驳 → 保存时编译校验 → 预设快捷模板

> 状态：**三项全部完成（2026-08-17～18）**——步骤 1-6 机构表达式接驳（2026-08-17，locode `7a4d3037e` + centit-persistence `b0d459e`）；保存时编译校验 + 预设快捷模板（2026-08-18，locode `966266b36`）；校验消息国际化（locode `5c2a31862`）。本文档转为执行记录存档：第 0-2 节的断点核实与语法契约仍有效（语法权威见 08 规范 §3.3），第 3 节两项已完成。
> 前置：第一阶段已完成并提交（locode `c42dfd86e` + centit-persistence jdk21 `674c266`），权威规范见 [08-data-scope-config-spec.md](08-data-scope-config-spec.md)。

## 0. 背景：为什么要做机构表达式接驳

第一阶段交付的 FILTER_CONDITION 表达式中，**机构/人员表达式（如"本机构及下级"）实际不可用**。08 文档 3.3/6.2 的示例 `[dde_orders.unit_code] in {D(userUnits++)}` 按当前代码链路推演无法工作（错误示例，第 5 步修正）。测试盲区证实：`DataPowerFilterStrictTest` 9 个用例全部只用单值变量（`{topUnitCode}`），集合 `in` 与机构表达式路径零覆盖。

### 已核实的三个断点（接力时不必重查）

链路：`{...}` 占位符 → `parseParameter`（拆解）→ `mapParamFormula`（判定表达式/变量）→ `SysUnitFilterEngine`（求值）

| # | 断点 | 位置 | 行为 |
| --- | --- | --- | --- |
| 1 | `parseParameter` 剥壳 | centit-persistence `ParamsDrivenSQL.java:578-592` | `{D(userUnits++)}` 裸写（无 `:别名`）被按老式 `xxx(pretreat)` 语法拆解：`mapParamFormula` 收到 `"D"`，`userUnits++` 丢失 |
| 2 | `contains("(")` 门槛 | locode `DataPowerFilter.java` `mapParamFormula` | 机构表达式的正确形式是**不带 D() 包装**的 `userUnits++`（D 是权限表达式层语法），但无括号过不了表达式判定 → 被当普通变量名 → 取值 null → strict 编译失败 |
| 3 | ~~D() 语法域错位~~ **已证伪** | locode `SysUnitFilterEngine.java:406-407` | 立项时误判"引擎 D 分支被注释、D() 不可用"。**实况相反**：`calcSystemUnitsByExp` 的公式**必须以 `D(...)` 开头**（解析在 `InnerUserUnitFilterCompileEngine.makeUserUnitFilter`；`calcItemExp` 里被注释的 D 分支是遗留）。因此正确做法是给无括号简写自动**补** D 包装，而非剥壳（曾实现剥壳后回滚） |
| 4 | 集合参数不展开 | `ParamsDrivenSQL.translateQueryFilter` 普通分支（:711-722） | 求值成功返回 `Set<String>` 后单参数绑定（`in (:x)` 绑整个 HashSet）→ JDBC 执行失败。集合展开需 `CREEPFORIN` 预处理标记，而标记写法又被断点 1 拆碎 |

### 已确认的现成能力（增强的地基）

- 语法引擎成熟：`SysUnitFilterEngine` 的 `userUnits++` / `+N` / `--` / `**` DSL 是 RoleFormula 生产语法；`D(...)` 全 DSL 归 `SysUserFilterEngine`（`*` 前缀走此引擎）。
- 变量回调已通：`DataPowerFilter implements UserUnitVariableTranslate`，`userUnits`（`Set<String>`）已在 `DataScopePowerManagerImpl.createUserDataPowerFilter` 装载（:95-98）。
- 求值入口已写好：`mapParamFormula` 的 `calcSystemUnitsByExp` 调用分支存在，只是判定条件把它锁死。
- **legacy 复用确认**：`ParamsDrivenSQL.translateQuery`（legacy 路径 :1322-1371）内部调 `translateQueryFilter(filters, Translate, isUnion)`（:1361-1363）→ 集合展开只改 `translateQueryFilter` 一处，strict + legacy 同时受益。
- 语法校验入口现成：`SysUnitFilterEngine.validateUnitsExp`（:564-571）返回错误信息或 "T"，后续保存时校验直接复用。

## 1. 目标语法契约（定稿）

FILTER_CONDITION 中 `{...}` 占位符的最终语义（增强后）：

| 写法 | 语义 | 走哪条路径 |
| --- | --- | --- |
| `{userUnits}` | 普通集合变量（本机构集合，不含下级） | `getVarValue` → B2 自动展开 in |
| `{userUnits++}` | 本机构**及全部下级**（机构表达式，**推荐写法**） | `calcSystemUnitsByExp` → B2 自动展开 |
| `{userUnits+2}` / `{userUnits--}` / `{userUnits**}` | 下级 2 层 / 全部上级 / 同系列 | 同上 |
| `{D(userUnits++):别名}` | 与 `{userUnits++}` 等价（兼容 08 已发布形式，**须带别名**，裸写被断点 1 拆碎救不回） | 引擎本体（公式要求 D 开头），无需剥壳 |
| `{*U(C)}` | 用户表达式（权限表达式层） | **须带别名** `{*U(C):x}`（同断点 1 原因），`SysUserFilterEngine.calcSystemOperators` |
| `{currentUser.userCode}` / `{topUnitCode}` | 普通变量 | 现状不变 |

设计原则：**变量含 `(`/层级后缀 → 表达式；普通变量（含点号属性路径）→ 取值**。机构表达式判定收紧为"变量前缀能在 sourceData 取到集合值"，避免误伤业务参数键名含 `-` 的普通变量（fail-close 拒绝而非静默错）。

## 2. 实施步骤（按序执行，勾选跟踪）

### 步骤 1：`mapParamFormula` 机构表达式识别分支 ✅

文件：locode `locode-platform-core/src/main/java/net/locode/platform/dde/model/DataPowerFilter.java`（`mapParamFormula`，约 :148-167）

- [x] 新增判定方法 `isPowerFilterFormula(paramName)`：`contains("(")`（原有）**或** 匹配"标识符 + 层级后缀"且前缀变量 `getVarValue` 可取到 Collection/Object[] 值（防误伤 `my-key` 类普通变量名）
- [x] ~~新增 `D(...)` 包装剥离~~ **执行中反转为自动补包装**：无括号简写 `userUnits++` → `"D(" + formula + ")"` 后交引擎（引擎要求公式以 D 开头；曾按原计划实现剥壳，测试证明方向错误后回滚）
- [x] 更新 `mapParamFormula` javadoc（行为变更说明）
- [x] 空集合语义：机构表达式求值返回空 Set → `translateParam` 现有非 null 判断放行；strict 路径 `isEmptyMultiValue` 拦截注入 `0=1`，legacy 路径展开处替换 `null` 字面量（两路恒不匹配 = 查空，对齐 08 文档 3.2 节语义）

### 步骤 2：B2 — `translateQueryFilter` 集合自动展开 ✅

文件：centit-persistence jdk21 `centit-database/src/main/java/com/centit/support/database/utils/ParamsDrivenSQL.java`（`translateQueryFilter(String, IFilterTranslate)` 的参数分支，约 :711-722）

- [x] `CREEPFORIN`/`INPLACE` 分支之前，新增：`realParam instanceof Collection || instanceof Object[]` → `buildInStatement(paramAlias, realParam)` 展开（strict 与 legacy 两处同步）
- [x] 空集合保护：strict 路径已有 `isEmptyMultiValue` → `0=1`；legacy 路径展开结果为空 → 拼 `null` 字面量（`in (null)` 合法且恒不匹配 = 空集语义）
- [x] 更新方法 javadoc（集合值默认展开为 in 列表参数）
- [x] 约束：不改 `parseParameter`（老 HQL 参数语法公共解析，影响面大）；不改 `buildInStatement` 本体签名

### 步骤 3：`checkObjectFilter` 的 `in` 集合比对 ✅

文件：locode `DataPowerFilter.java`（`checkObjectFilter`）

背景：写保护/单对象校验路径把值拼字符串交 `VariableFormula` 求布尔，`[字段] in {集合}` 无法求值（现状同样不可用）。

- [x] `trailingInKeywordPosition` 定位尾部 in 关键字（忽略大小写，兼容 `in (` 形式）；`[` 分支记录 `lastOperandStart`
- [x] `{` 分支值为 Collection → `appendInCollectionCheck` 生成 `(左值=='v1'||左值=='v2'||…)`；空集合生成 `false`；改写后吸收包裹占位符的右括号
- [x] 值为单值或非 in 场景：维持现状（`buildObjectStringForQuery`）
- [x] 边界：只支持 `[字段] in ({集合})` 简单形式（左值为单个字段值），复杂左值不支持（文档约束）

### 步骤 4：测试基准补齐 ✅

- [x] centit-persistence：`collectionValueWithoutPretreatmentExpandsToInParameterList`（strict）+ `legacyTranslateQueryExpandsCollectionAndEmptyCollectionBindsNull`（legacy 全路径 + 空集合 null）；CREEPFORIN 对照为既有 `emptyCollectionAndObjectArrayCompileToSafeFalse`——**17/17 全绿**
- [x] locode `DataPowerFilterStrictTest` 补 11 个：`{userUnits}` 集合展开、`{userUnits++}`、`{D(userUnits,userUnits++):myUnits}`、`{D(userUnits++):myUnits}` 兼容形式、空集合 0=1、`my-key` 误伤保护——**19/19 全绿**
- [x] locode `checkObject` 路径：in 集合命中/不命中/空集合三态 + 机构表达式集合
- [x] 端到端：`withUnitTree` 临时替换 `CodeRepositoryCache.cachedDataSupplier`，真实走 `CodeRepositoryUtil.fetchSubUnits` 求下级机构（机构树 U001→{U101,U102}、U101→U201）。**坑**：测试机构必须设 `unitStatus="T"`（`DATA_VALID_STATUS_TRUE`），否则全被 fetchSubUnits 过滤；机构列表须可变（缓存装载 `sortAsTree` 原地重排，用 `CollectionsOpt.createList`）

### 步骤 5：文档修正 ✅

- [x] 08 文档 3.3 节重写：两类写法（推荐简写 `{userUnits++}` / 完整 DSL `{D(...):别名}` 须带别名）、层级后缀语义表（`++` 不含自身）、集合展开约定（占位符写在 in 圆括号内、空集合 0=1）
- [x] 08 文档 6.2 示例改为 `in ({D(userUnits,userUnits++):myUnits})`、6.4 改为 `in ({userUnits})`；3.2 变量表 userUnits 行补展开说明
- [x] 本目录 README.md 索引加 10 号文档行

### 步骤 6：编译与验证 ✅

- [x] JDK17（`/Library/Java/JavaVirtualMachines/jdk-17.0.8.jdk`）编译两仓：locode 全模块 `mvn compile` 通过；centit-persistence 随测试编译通过
- [x] centit-persistence `centit-database` 测试：17/17 全绿（复核）
- [x] locode `DataScope*` / `DataPowerFilter*` / `WriteSql*OperationTest` / `Metadata*Test`：37 测试 0 失败
- [x] 手册式核对：08 文档语法表与实现逐条对码（后缀清单对 `InnerUserUnitFilterCompileEngine` :234-239 核实）

## 3. 后续两项工作（✅ 均已完成，2026-08-18）

| 项 | 内容 | 状态 |
| --- | --- | --- |
| 保存时编译校验 ✅ | `OptDataScopeManagerImpl` create/update 首行挂 `DataScopeExpressionValidator`（四层规则：基础检查/`[表.字段]` 格式+元数据字段存在性/变量与机构表达式语法（复用 `validateUnitsExp`/`validateRolesExp`，`找不到对应的机构：`等数据性错误放行）/整体 dry-run 走 `translateQueryStrict`），失败抛 `DATA_VALIDATE_ERROR`，错误消息国际化（`dde.611.datascope_*`，中/英）。测试：`DataScopeExpressionValidatorTest`（25 用例）+ `OptDataScopeManagerImplTest`（2 用例） | 完成 |
| 预设快捷模板 ✅ | permission 插件新增"数据范围"视图（`permission.dataScope`，order 40）：左模块树 + 右定义列表，新建/修改/删除走 `/dde/optScope` 直连；编辑弹窗配"表名+字段名+本人/本机构/本机构及下级/仅下级"四预设生成草稿（`data-scope-presets.ts`），产物即推荐语法。后端按上述保存校验兜底 | 完成 |

边界提醒（已落实）：变量**取值**依赖运行时主体，保存校验只到"变量名已知+语法合法"（内置清单硬校验，未知变量如 `F_USER_APP_SET_UP` 动态键放行），不承诺"运行必过"；元数据外的物理表放行（SQL 直写场景）。

## 4. 红线约束

- 不执行 git commit（用户明确后才提交）；两仓提交顺序按 09 文档：centit-persistence 先、locode 后
- 不动 document/ 下用户自己的文档改动（提示词.md、task_history.md）
- Java 编译/测试一律 JDK17；改方法签名/行为同步 javadoc
- centit-persistence 改动保持纯 SQL 工具属性（无权限/角色语义），遵守 [09-cross-repo-boundary.md](09-cross-repo-boundary.md)
