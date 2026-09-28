# MetaTable 逻辑删除标志与乐观锁版本字段格式规范

> 适用范围：`locode-platform-core` 元数据驱动的数据操作链路（`MetaObjectService` / DDE 数据更新算子）。
> 分析基准日期：2026-09-28（基于当时代码行号，后续重构请以方法名为准）。
> 面向读者：表结构设计者、DDE 算子配置者、平台维护者（人 + AI 双读者）。

## 1. 概述

`F_META_TABLE` 表中有两个"配置 DSL"字段，值本身是表达式字符串，分别控制**逻辑删除**和**乐观锁并发控制**两个横切机制：

| 字段 | DDL 列 | 用途 | 解析方法 | 消费入口 |
|---|---|---|---|---|
| `deleteTagField` | `DELETE_TAG_FIELD varchar(100)` | 逻辑删除打标 | `MetaTable.extraDeleteTag()` | DDE 更新算子 `updateType="softDelete"` |
| `checkVersionField` | `CHECK_VERSION_FIELD varchar(100)` | 更新前版本校验（乐观锁） | `MetaTable.extraVersionFields()` | DDE 更新算子 `updateType="updateWithVersion"` |

定义位置：`locode-platform-core/src/main/java/net/locode/platform/resource/po/MetaTable.java`

配置入口：
- 前端：编辑器管理视图 `locode-www/packages/editor-plugins/admin/src/components/AdminDatabaseView.tsx`（单表编辑"逻辑删除标识/更新版本标识"输入框、批量修改表属性弹窗——批量接口至少填一项才能提交）
- 后端：`MetaDataController#batchUpdateTableAttrs`（批量修改表属性接口）

两字段相互独立，可同时配置。

## 2. deleteTagField —— 逻辑删除标志

### 2.1 格式语法

```
列名[=值] { ,或& 列名[=值] }...
```

| 语法要素 | 规则 | 代码依据 |
|---|---|---|
| 分隔符 | `,` 与 `&` 完全等价 | `MetaTable.extraDeleteTag()` 中 `equalsAny(aWord, ",","&")` |
| 默认值 | 省略 `=值` 时标记值为字符串 `"1"` | 解析器中 `defaultValue = "1"` |
| 值的书写 | 可用单引号/双引号/反引号包裹字符串常量（`'D'` → `D`）；无引号原样使用；首尾空白被 trim | `StringRegularOpt.trimString`（trim 空白 + 去首尾配对引号） |
| 字段名解析 | **列名（忽略大小写）优先匹配，其次 Java 属性名**；命中后统一转换为属性名 | `MetaTable.findFieldByColumn()`：先 `columnName.equalsIgnoreCase`，后 `propertyName.equals` |

**解析结果**：`Map<属性名, String 标记值>`。值恒为字符串，由 JDBC 按 SQL 列类型隐式转换。

### 2.2 合法示例

| deleteTagField 值 | 解析结果 |
|-------------------|----------|
| `IS_VALID` | `{ isValid: "1" }` |
| `IS_VALID=0` | `{ isValid: "0" }` |
| `IS_VALID=0,REC_STATUS='D'` | `{ isValid: "0", recStatus: "D" }` |
| `IS_VALID&DEL_FLAG` | `{ isValid: "1", delFlag: "1" }` |

**空白与引号均可省（等价形式）**：解析基于词法器（`Lexer.getARawWord` 显式跳过空格/Tab/换行），等号两侧、逗号之后的空白全部无影响；值的引号（单/双/反引号）会被 `trimString` 去除。以下写法与简写**完全等价**：

| 人类写法 | 等价简写（规范形式） |
|---|---|
| `isValid= "1", delFlag= "1"` | `isValid=1,delFlag=1` |
| `IS_VALID = 0 , REC_STATUS = 'D'` | `IS_VALID=0,REC_STATUS='D'` |

引号仅在值本身**包含逗号/`&`等分隔字符**时必须；纯数字、字母值直接写。

### 2.3 消费链路（仅写路径）

```
DDE 数据更新算子 updateType="softDelete"（MetadataUpdateOperation）
  → MetaObjectServiceImpl.softDeleteObjectWithChildren
     ├─ deleteTagField 为空 → 抛 ObjectException error.613（SYSTEM_CONFIG_ERROR，表未配置逻辑删除）
     └─ innerSoftDeleteObject
        ├─ 主表：getObjectById → 合入标记值 → updateObject(仅更新标记列)
        └─ 子表（表类型 T）：
           ├─ 递归层：逐行递归打标
           └─ 最末层：按外键 updateObjectsByProperties 批量打标
```

另有 `softDeleteObjectWithRelations`（按 relationPaths 精确控制子表范围的变体），打标逻辑相同。

### 2.4 语义边界与已知坑（配置前必读）

1. **查询端不会自动过滤已删除行。** `extraDeleteTag()` 的消费只存在于 softDelete 写路径；`MetadataQueryOperation` 等所有查询链路零引用。逻辑删除后查询**不会自动排除**已删行——业务查询条件必须自行追加（如 `IS_VALID = '1'`）。
2. **拼错字段名静默忽略。** `findFieldByColumn` 未命中时不报错、直接跳过该字段。配置了不存在的列名，softDelete 会"成功"但实际什么都没打标。配置后务必实测一次。
3. **标记值不参与主键/条件匹配**，只出现在 UPDATE 的 SET 子句中。
4. 建表时平台不会依据该配置自动创建列——`TableStructManagerImpl` 不消费此字段，标记列需在表结构中手工定义。

## 3. checkVersionField —— 乐观锁版本字段

### 3.1 格式语法

```
属性名1[,属性名2]...
```

| 语法要素 | 规则 | 代码依据 |
|---|---|---|
| 分隔符 | 仅逗号（不支持 `&`） | `StringUtils.split(this.checkVersionField, ",")` |
| 空白 | 每段自动 trim；空白段跳过 | 解析循环 |
| 字段名形态 | **属性名与列名（忽略大小写）均可**，统一规范化为属性名后取值（与 deleteTagField 行为一致） | 解析处经 `findFieldByName` 归一化，见 §3.3 |

**解析结果**：`List<String> 属性名列表>`（配置为空返回 null）。

逗号两侧空白会被逐段 trim：`lastUpdateDate, versionId` 与 `lastUpdateDate,versionId` 完全等价；规范形式不带空格。

### 3.2 消费链路（乐观锁更新）

```
DDE 数据更新算子 updateType="updateWithVersion"（MetadataUpdateOperation）
  → MetaObjectServiceImpl.updateObjectWithChildrenCheckVersion
     ├─ 未配置 checkVersionField → 抛 error.613（SYSTEM_CONFIG_ERROR，表未配置版本字段）
     ├─ buildExpectedVersionValues(tableInfo, object)
     |    字段名规范化为属性名（属性名/列名均可）→ 从提交数据取旧值
     |    字段不存在 → error.613 / 未携带旧值 → error.611（fail-fast，见 §3.3）
     └─ innerSaveObject(带 expectedVersionValues 分支)
        filter = 主键字段 + 版本字段期望值
        UPDATE ... SET(数据对象中出现的字段) WHERE 主键=? AND 版本字段=旧值
        影响行数 == 0 → 抛 error.611（DATA_VALIDATE_ERROR，版本校验失败）
```

### 3.3 字段名双向兼容与 fail-fast 校验（2026-09-28 起统一）

历史上 checkVersionField 只认属性名（填列名会因取不到旧值导致校验异常），与 deleteTagField（列名/属性名均可）行为不一致。现已统一：`MetaObjectServiceImpl.buildExpectedVersionValues` 解析时经 `findFieldByName`（属性名精确优先、列名忽略大小写兜底）将每个字段规范化为属性名后，再从提交数据取旧值——两种写法完全等价。

| | deleteTagField | checkVersionField（统一后） |
|---|---|---|
| 接受列名（如 `IS_VALID`） | ✅（忽略大小写优先匹配） | ✅（忽略大小写兜底匹配） |
| 接受属性名（如 `isValid`） | ✅（兜底匹配） | ✅（精确优先匹配） |
| 字段名拼错时 | **静默忽略**（softDelete 空打标，无报错） | **抛 error.613.version_field_not_exist** |
| 旧值缺失时 | 不适用 | **抛 error.611.version_value_missing** |

**fail-fast 的原因**：底层过滤逻辑（`GeneralJsonObjectDao.buildFilterSqlPieces`）对 null 值条件是**直接丢弃**的——旧机制下"填列名 / 拼错字段 / 漏带旧值"都会让版本条件静默消失、乐观锁静默失效（更新照常成功，无任何告警）。统一改造后在进入 SQL 前显式报错，消除这一静默失效路径。

### 3.4 隐含契约与已知坑

1. **更新请求必须携带版本字段的旧值**（如列表页回显的 `lastUpdateDate` 原样随编辑数据提交）。缺带 → 进入 SQL 前即抛 `error.611.version_value_missing`（fail-fast，不会静默跳过校验）。
2. **版本字段若同时出现在本次提交数据中，也会被 SET 更新**（updateFields 收集数据对象中出现的所有属性）。典型用法是配合取值生成器或数据库侧维护的 `LAST_UPDATE_DATE`/`DATA_VERSION`，先比对旧值再刷新新值。
3. 版本比对是**值相等**判断（拼 SQL WHERE），非版本号递增检查；任意可比较字段均可充当版本字段。
4. 配置多个字段时是 AND 关系，全部匹配才能更新。

## 4. 标准书写格式（AI 生成配置时必须遵循）

AI / 代码生成器（含提示词、Skill、模板）产出这两个配置时，一律使用**无空格、最小引号**的规范形式：

| 配置 | 规范格式 | 正确示例 | 禁止输出 |
|---|---|---|---|
| `deleteTagField` | `列名=值` 多段用 `,` 连接，无空格；纯数字/字母值不加引号 | `IS_VALID=0,REC_STATUS=D` | `isValid= "1", delFlag= "1"`（多余空格+引号）、`REC_STATUS='D'`（纯字母值多余引号） |
| `checkVersionField` | `属性名` 多个用 `,` 连接，无空格 | `lastUpdateDate,versionId` | `lastUpdateDate, versionId`（逗号后空格） |

字段名形态规则（两字段 2026-09-28 起已统一）：
- 两者均接受**列名（忽略大小写）与属性名**，统一规范化为属性名处理
- 生成时统一**优先写列名**（如 `IS_VALID`、`LAST_UPDATE_DATE`），与 DDL 一致、可读性最好
- 行为差异仅在错误处理：deleteTagField 拼错静默忽略；checkVersionField 拼错或漏带旧值显式报错（§3.3）

注：规范形式与人类宽松写法解析结果完全一致（见 §2.2 等价形式表）；"禁止输出"列的写法解析层虽容忍，但生成物必须统一为规范形式。

配置示例（假设业务表列 `IS_VALID char(1)`、`LAST_UPDATE_DATE datetime`，属性名 `isValid`、`lastUpdateDate`）：

```
deleteTagField    = IS_VALID=0          -- 软删时置 0；查询记得过滤 IS_VALID='1'
checkVersionField = LAST_UPDATE_DATE    -- 列名/属性名均可，统一规范为属性名取值
```

前端"批量修改表属性"弹窗要求两字段至少填一项才允许提交（无批量清空入口）；单表编辑弹窗可清空保存。

## 5. 相关代码索引

| 职责 | 位置 |
|---|---|
| 字段定义 | `resource/po/MetaTable.java`（`deleteTagField` / `checkVersionField`） |
| deleteTagField 解析 | `MetaTable.extraDeleteTag()` |
| checkVersionField 解析 | `MetaTable.extraVersionFields()` |
| 列名/属性名查找（deleteTag 用） | `MetaTable.findFieldByColumn()`：列名忽略大小写优先，属性名兜底 |
| 属性名/列名查找（框架 DAO 用） | `MetaTable.findFieldByName()`：属性名优先，列名兜底 |
| 乐观锁更新实现 | `MetaObjectServiceImpl.innerSaveObject(…, expectedVersionValues)` |
| 版本字段期望值解析（含属性名/列名归一化与 fail-fast） | `MetaObjectServiceImpl.buildExpectedVersionValues` |
| 逻辑删除实现 | `MetaObjectServiceImpl.innerSoftDeleteObject` / `softDeleteObjectWithRelations` |
| DDE 入口分支 | `dde/engine/bizopt/data/MetadataUpdateOperation`（`softDelete` / `updateWithVersion`） |
| 批量配置接口 | `MetaDataController#batchUpdateTableAttrs` |
| 前端配置界面 | `locode-www/packages/editor-plugins/admin/src/components/AdminDatabaseView.tsx` |
| 字段级帮助文档 | `document/help-doc/chapter2-database/2.2-metadata.md` §2.4 / §2.5 |

> 注：`centit-persistence` 框架的 `EntityWithDeleteTag` / `EntityWithVersionTag` 是 PO 接口层（BaseDaoImpl）的另一套机制，
> 与本文所述元数据驱动（MetaTable 配置）机制无关，勿混淆。

## 6. 与帮助文档的已知出入

`document/help-doc/chapter2-database/2.2-metadata.md` §2.5 称"字段值为一个或多个**列名**"——2026-09-28 统一改造后该说法与代码行为一致（列名/属性名均可）；改造前仅属性名可用。§2.4 的 deleteTagField 说明与代码一致。后续修订帮助文档时请以本文为准。
