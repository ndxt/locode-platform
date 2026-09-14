# 09 · centit-persistence 与 locode 的职责边界（StrictSql 定位论证）

> 状态：**v1.0，2026-08-17 第一阶段定稿**
> 结论先行：**StrictSql 留在 centit-database 是正确位置，全部保留**。本文记录论证过程与边界契约，供后续维护两个仓库的人共同遵守。

## 1. 两仓的角色

| 仓库 | 定位 | 在数据范围能力中的职责 |
| --- | --- | --- |
| `centit-persistence`（centit-database 模块） | 通用持久化工具库，被多个产品复用 | 纯 SQL 技术：解析、锚点、谓词注入、参数命名空间、诊断码。**不含任何权限/角色/业务概念** |
| `locode` | 低代码研发平台 | 权限语义决策：主体、角色、范围、all/空语义、何时启用、写保护策略 |

依赖方向单向：`locode → centit-persistence`。centit-persistence 对 locode 的数据范围功能一无所知，也不应该知道。

## 2. StrictSql 是什么、不是什么

`centit-database` 新增（jdk17 分支）的并行严格 API：

```java
ParamsDrivenSQL.translateQueryStrict(sql, StrictSqlAccess access,
    List<StrictSqlFilter> filters, boolean isUnion, IFilterTranslate translate)
    → StrictSqlResult
```

配套类型：`StrictSqlAccess`（FULL/FILTERED/DENY）、`StrictSqlFilter`、`StrictSqlResult`（status/reasonCode/query/anchors/filters 诊断）、`StrictSqlReasonCode`、`StrictSqlFilterDiagnostic`、`StrictSqlAnchorDiagnostic`。

**是**：

- 锚点解析与谓词注入的严格化封装——这些本来就是 `ParamsDrivenSQL` 的既有能力（`{table:alias}` 锚点、`[表.字段]` 列翻译、`{变量}` 参数替换），strict 只是补上失败语义与逐 filter 诊断；
- fail-close：编译失败返回 INVALID + reasonCode，不产出可执行的半成品 SQL；
- 参数命名空间（`__rs_` 前缀）与同名冲突检测、空 IN 集合 → `0=1`、同表多别名支持。

**不是**：

- 不是权限引擎。它不知道"角色""数据范围""租户"，`StrictSqlAccess.FULL/FILTERED/DENY` 是由**调用方**（locode）传入的决定，strict 只负责执行注入技术；
- 不读任何数据库表、不依赖 Spring/locode 类。

## 3. 为什么放库侧而不是 locode 侧

1. **注入点在 SQL 文本层**：锚点识别、列名限定、别名替换、参数改名都是 SQL 语法层操作，与 `ParamsDrivenSQL` 现有的宽松翻译共享同一套词法/锚点模型。拆到 locode 会复制一套解析器，或者被迫暴露库的内部结构。
2. **其他产品可复用**：任何需要"外置谓词安全注入"的场景（审计过滤、多租户注入）都能消费 strict API，而无需引入 locode 的权限模型。
3. **旧路径零扰动**：strict 是并行新方法，legacy `translateQuery/translateQueryFilter` 一行未动；centit-database 大量非安全用途（报表参数拼装等）不受 fail-close 影响。
4. **测试独立**：库侧 15 个 JUnit 用例覆盖纯 SQL 语义（锚点缺失/列不适用/参数冲突/空集合/自连接别名），不依赖 locode 的角色/机构数据。

## 4. 边界契约（谁负责什么）

| 关注点 | 归属 | 落点 |
| --- | --- | --- |
| 锚点语法 `{required 表:别名}`、`[表.字段]`、`{变量}` 的解析与替换 | centit-database | `ParamsDrivenSQL` / `SqlStatementAnalyzer` |
| 语句类型识别（SELECT/INSERT/UPDATE/DELETE/MERGE/WITH） | centit-database | `SqlStatementAnalyzer.analyze` |
| FULL / FILTERED / DENY 的**决定** | locode | `DataPowerFilter.translateQuery` 固定传 `FILTERED`； filters 为空时 locode 自己不调 strict |
| 变量清单与取值（currentUser/userUnits/…） | locode | `DataScopePowerManagerImpl.createUserDataPowerFilter` |
| 表不匹配跳过 vs 编译失败拒绝的语义组合 | locode（消费 strict 诊断） | `DataPowerFilter.translateQuery` 检查 `result.isReady()` |
| 主体（用户/匿名/API Client/任务）与角色解析 | locode | `DataScopePowerUtil.resolveDataScopeFilter`、`DataOptContext.dataScopeRoleCodes` |
| all / 空 = 放开的授权语义 | locode | `DataScopePowerManagerImpl.listRoleDataFiltersByApiId` |
| 写保护（旧行/新行校验） | locode | `WriteSqlOperation` / `MetadataUpdateOperation` |
| GET 缓存禁用 | locode | `RunOptApiImpl.notNeedBuf` |

**措辞约定**：centit-database 侧的 javadoc/注释使用中性技术措辞（"外置过滤表达式""过滤决定"），不出现"行权限/数据范围/角色"等业务词汇——这不是装饰，而是防止库侧未来"顺手"长出权限概念的哨兵。

## 5. 变更联动要求

1. centit-database 的 strict API 签名/语义变更 → locode `DataPowerFilter.translateQuery` 是唯一调用点，同步修改并跑 `DataPowerFilterStrictTest`（9 用例）。
2. locode 改变注入策略（如允许 MERGE、锚点变为可选）→ 只改 locode 侧分派逻辑（`RunSqlOperation.isRowScopeStatement` 等），不要求库侧变更。
3. 两仓必须**同版本发布**：locode 编译依赖对方工作区/仓库中尚未发布的 strict API 时，升级 centit-persistence 先行。
