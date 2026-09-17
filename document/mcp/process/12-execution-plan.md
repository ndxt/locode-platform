# 12 · 执行计划

> **状态（2026-09-16 核实）：未实施**——P0–P5 全部任务未启动（checkbox 均未勾选，后端无对应端点落地）。
> 文末**附录中的规范（`__type__` 信封语法、JSONTransformer 模板规则、assignment 参数规范、OperationSpec
> 建议枚举）与当前代码无冲突，独立于实施状态、长期有效**，仍值得参考；P5.1 引用的
> `POST /dde/run/testFormula` 仍存在。

> 配合 [10-生成能力提升方案](../Description/10-generation-capability-proposal.md) 与 [11-知识架构现状](../Description/11-knowledge-architecture.md)。
>
> 原则：**只读/校验接口优先，不动运行时执行路径；后端做真相源，MCP 与技能库做消费；每阶段可独立交付、独立验证收益。**
>
> 细化时间：2026-06-29。在完整阅读 BizOptFlowImpl / 5 个 Register 文件 / OptNodeParamUtil / JSONTransformer / FlowDefineImpl / checkFlowDef / SysUserFilterEngine.validateRolesExp / SysUnitFilterEngine.validateUnitsExp / EmbedFunc.functionsList / DataSetOptUtil.extendFuncs 后完成。

## 阶段总览

| 阶段 | 主题 | 产出 | 依赖 |
|---|---|---|---|
| P0 | 摸底与对账基线 | 算子/节点/字段真相清单 + 漂移报告 | 无 |
| P1 | 后端元数据查询接口 | 算子/节点/表/函数/权限/变量的可查询 schema | P0 |
| P2 | 后端定义级校验接口 | 编排/流程/权限表达式的提交前校验 | P1 |
| P3 | MCP 工具消费元数据+校验 | 新增 meta/validate 工具，升级 artifact.validate | P1、P2 |
| P4 | 技能库对账与瘦身 | references 从后端生成，CI 对账，Hard Rules 下沉 | P1、P3 |
| P5 | 表达式/权限生成专项 | 函数目录、权限表达式校验闭环、上下文变量 | P1、P2、P3 |

---

## P0 · 摸底与对账基线（1 个里程碑，低风险）

**目标**：先把"四份真相"对齐，量化漂移，避免在错的基线上盖楼。

### 已知 Java 端算子清单（静态扫描 Register 文件所得）

通过阅读 5 个 `A*Register.java`，当前注册的算子共 **64 个**（含 `start`），分 5 组：

**数据/服务类（11 个）** — `ADataOperationRegister`
`query` / `update` / `sqlQuery` / `sqlRun` / `sqlWrite` / `commit` / `http` / `esQuery` / `esWrite` / `redisRead` / `redisWrite`

**逻辑/转换类（24 个）** — `ALogicOperationRegister`
`map` / `filter` / `append` / `desensitize` / `assignment` / `check` / `stat` / `interLine` / `crossTable` / `sort` / `sortAsTree` / `toTree` / `join` / `union` / `intersect` / `minus` / `compare` / `defineData` / `script` / `encrypt` / `decipher` / `signature` / `htmlParse`
（`assignment` 直接 `new`，非 Spring bean；`check` / `signature` / `htmlParse` 为 Spring bean）

**文件类（22 个）** — `AFileOperationRegister`
`excelIn` / `excelOut` / `zip` / `report` / `markShade` / `qrCode` / `fileLoad` / `fileSave` / `fileDelete` / `fileAuth` / `chartImage` / `toPdf` / `ftpUpload` / `ftpDownload` / `fileCheck` / `fileMerge` / `csvRead` / `csvWrite` / `objRead` / `objWrite` / `sqliteOut` / `sqliteIn`
（`chartImage` / `csvWrite` / `objWrite` 直接 `new`，非 Spring bean）

**系统/框架类（15 个）** — `ASystemOperationRegister`
`unitFilter` / `userFilter` / `userManager` / `unitManager` / `userRoleM` / `userUnitM` / `userRoleQ` / `userUnitQ` / `dictionary` / `notice` / `logWrite` / `logQuery` / `serialNumber` / `sessionData` / `workCalendar`

**工作流类（9 个）** — `AWorkflowOperationRegister`
`createFlow` / `submitFlow` / `flowRuntime` / `flowScript` / `flowDispatch` / `taskList` / `flowStatus` / `taskManager` / `viewFlow`

**内置控制节点（注册在 BizOptFlowImpl.init）**
`start`（lambda 直接注册）

**注意**：`callModule` / `branch` / `cycle` / `finishCycle` / `jumpCycle` / `results` 为引擎内置控制节点，在 `runStep()` 里单独 if/else 处理，不走 `allOperations`，但需要作为特殊节点类型在 schema 中说明。

### 对账任务

- [ ] 导出 Java 算子键集（以上清单），与前端 `GatewayComponentType` / fixtures 对比，产出三张差异表：
  - **Java 有 / 前端无**
  - **前端有 / Java 无**
  - **`callParams` 参数名不一致**（抽取 `OptNodeParamUtil.getXxxParam(node, varTrans, "paramName", ...)` 中的 `paramName`）
- [ ] 工作流：确认 `NodeInfo.nodeType` 实际枚举（A=起始/C=业务/D=自动/E=同步/F=结束/R=路由/S=子流程），与技能库文档对账。
- [ ] 产出 `document/mcp/reports/drift-report.md`。

**验证**：差异表可复核；作为 P1 的 schema 设计输入。

---

## P1 · 后端元数据查询接口（核心，决定上限）

**目标**：让"算子/节点/字段/函数/权限/变量"成为可查询的机器可读真相。全部只读，对外按租户/应用鉴权。

### P1.1 DDE 算子目录

**接口**：`GET /dde/meta/operations`

**返回结构**（每个算子）：
```json
{
  "nodeType": "join",
  "category": "logic",
  "label": "数据连接",
  "description": "...",
  "params": [
    {
      "name": "primaryDataSet",
      "type": "dataRef",
      "required": true,
      "valueTypes": ["variable", "template"],
      "description": "主表数据集变量名"
    },
    {
      "name": "joinType",
      "type": "string",
      "required": false,
      "enumValues": ["inner", "leftJ", "right", "outer", "append"],
      "default": "inner"
    }
  ],
  "ports": {
    "in": [{"id": "data", "label": "输入数据集"}],
    "out": [{"id": "output", "label": "输出数据集"}]
  }
}
```

**实现策略**：推荐策略 A——在 `BizOperation` 接口增加 `default OperationSpec describe()` 方法，再在 `BizOptFlow` 增加 `Map<String, OperationSpec> listOperations()`，`BizOptFlowImpl` 遍历 `allOperations` 调 `describe()`。

- `OperationSpec` 新建 VO 类（位置：`locode-platform-adaptor`），包含 `nodeType/category/label/description/params[]/ports`。
- `ParamSpec` 包含 `name/type/required/enumValues/default/valueTypes`（`valueTypes` 对应 `OptNodeParamUtil.fetchValue()` 支持的 `__type__` 集合）。
- 各 `*Operation.java` 实现 `describe()` 逐步补充；未实现的返回只有 `nodeType` 的最小 spec（保证接口不报错）。

**`valueTypes` 补充说明（来自 `OptNodeParamUtil.fetchValue()`）**

`__type__` 当前支持的类型：
| `__type__` 值 | 含义 |
|---|---|
| `template` | 模板字符串，递归调用 `JSONTransformer.transformer()` 展开 |
| `variable` | 变量引用，调用 `attainExpressionValue(value)` |
| `variable-template` | 先取变量值再做模板展开 |
| `json-string` | JSON 字符串，调用 `JSON.parse(value)` |
| `json-string-template` | JSON 字符串先解析再模板展开 |
| `list-as-map` | 键值对数组 `[{key, value/{template}}]` 转 Map |
| `fileId` | 文件 ID 引用（不展开，直接透传） |
| `filePath` | 文件路径引用（`fetchFileDataSet` 处理） |
| `leftValue` | 赋值目标（仅 `getLeftValue()` 方法解析） |
| `raw`（默认） | 无 `__type__` 时，将 JSONObject 每个字段递归 fetchValue |

**`GET /dde/meta/valueTypes`**：将上表结构化输出，让 AI 知道每种 `__type__` 的语义、`value` 字段含义、适用场景。

**控制节点（不走 `allOperations`，需单独描述）**：
| nodeType | 描述 |
|---|---|
| `start` | 起始节点，无 callParams |
| `results` | 返回节点，`callParams` 含 `returnData`（`__type__` 信封） |
| `branch` | 分支节点，出边带 `expression` 或 `else` |
| `cycle` | 循环节点，`callParams` 含 `cycleType`（range/forEach/traverseTree）和对应参数 |
| `finishCycle` | 结束循环，与 `cycle` 配对 |
| `jumpCycle` | 跳出循环，`callParams` 含 `jumpType`（continue/break） |
| `callModule` | 模块调用，`callParams` 含 `optApiId` 和参数映射 |

- [ ] 新增 `OperationSpec` / `ParamSpec` VO（`locode-platform-adaptor`）。
- [ ] `BizOperation` 增加 `default OperationSpec describe()`（返回仅含 nodeType 的骨架）。
- [ ] `BizOptFlow` 增加 `Map<String, OperationSpec> listOperations()`；`BizOptFlowImpl` 实现。
- [ ] 新增 `DdeMetaController`，`GET /dde/meta/operations` 和 `GET /dde/meta/valueTypes`。
- [ ] 优先为高频算子补充 `describe()`：`query`/`update`/`map`/`filter`/`assignment`/`join`/`http`/`sqlQuery`/`script`/`defineData`。

### P1.2 表结构契约

**接口**：`GET /res/meta/tableDesignSchema`

**返回结构**（把 `tableDesignJson.md` 的规则机器可读化）：
```json
{
  "fieldTypes": [
    {"value": "string",    "label": "字符串", "needLength": true,  "needScale": false},
    {"value": "integer",   "label": "整数",   "needLength": false, "needScale": false},
    {"value": "long",      "label": "长整数", "needLength": false, "needScale": false},
    {"value": "float",     "label": "浮点数", "needLength": true,  "needScale": true},
    {"value": "double",    "label": "双精度", "needLength": true,  "needScale": true},
    {"value": "money",     "label": "金额",   "needLength": true,  "needScale": true},
    {"value": "number",    "label": "数字",   "needLength": true,  "needScale": true},
    {"value": "date",      "label": "日期",   "needLength": false, "needScale": false},
    {"value": "datetime",  "label": "日期时间","needLength": false,"needScale": false},
    {"value": "timestamp", "label": "时间戳", "needLength": false, "needScale": false},
    {"value": "boolean",   "label": "布尔",   "needLength": false, "needScale": false},
    {"value": "text",      "label": "长文本", "needLength": false, "needScale": false},
    {"value": "byte_array","label": "字节数组","needLength": false,"needScale": false},
    {"value": "file",      "label": "文件",   "needLength": false, "needScale": false},
    {"value": "enum",      "label": "枚举",   "needLength": false, "needScale": false,
     "note": "需配合 DataDictionary 使用，dictId 必填"}
  ],
  "namingRules": {
    "tableName": "大写字母+数字+下划线，建议前缀区分模块",
    "columnName": "大写字母+数字+下划线",
    "primaryKey": "推荐 TABLE_PREFIX + _ID，字符串类型，UUID 格式"
  },
  "constraintRules": {
    "primaryKey": "每表必须有 primary key",
    "foreignKey": "通过 relation 配置，syncToMetadata=true 时生成 MetaRelation",
    "defaultValue": "字符串用单引号包裹常量，支持 @序列号名 形式调用序列号生成器"
  }
}
```

来源：从 `MetaColumn.java` 的 `FieldType.*` 枚举常量、`TableStruct.java`、`tableDesignJson.md` 整理。

- [ ] 新增 `TableDesignSchemaController`，`GET /res/meta/tableDesignSchema`，硬编码（或从 `FieldType` 枚举反射）上述结构。

### P1.3 工作流节点 schema

**接口**：`GET /flow/meta/nodeSchemas`

**返回结构**（每种 nodeType 的字段约束）：

```json
[
  {
    "nodeType": "A",
    "label": "起始节点",
    "requiredFields": [],
    "optionalFields": [],
    "notes": "每个流程只能有一个起始节点，无入边"
  },
  {
    "nodeType": "C",
    "label": "业务节点",
    "requiredFields": [
      {"name": "optCode",  "desc": "操作编码，绑定业务操作"},
      {"name": "roleType", "desc": "分配角色类型：GW/XZ/BJ/RO/EN/SF/NO"},
      {"name": "roleCode", "desc": "角色代码（roleType 非 EN/NO 时必填）"}
    ],
    "optionalFields": [
      {"name": "unitExp",   "desc": "机构范围表达式，为空时取创建人主机构"},
      {"name": "powerExp",  "desc": "分配权限表达式（roleType=EN 时必填）"},
      {"name": "nodeDesc",  "desc": "节点描述"},
      {"name": "timerDef",  "desc": "超时配置"}
    ],
    "notes": "roleType=NO 时 roleCode 可为空，提交时指定 workUserCode"
  },
  {
    "nodeType": "D",
    "label": "自动节点",
    "requiredFields": [
      {"name": "optType", "desc": "自动节点操作类型：A(赋值)/B(脚本)/C(调用API)/D(子流程)/S(同步)"}
    ],
    "optionalFields": [
      {"name": "optCode",   "desc": "optType=C/D 时必填，API ID 或子流程编码"},
      {"name": "optParam",  "desc": "optType=B(脚本)时必填，脚本内容"},
      {"name": "unitExp",   "desc": "缺省值 D(P)"},
      {"name": "roleType",  "desc": "缺省值 EN"},
      {"name": "powerExp",  "desc": "缺省值 U(P)"}
    ],
    "notes": "checkFlowDef 会对 optType=C/D/B 做必填校验"
  },
  {
    "nodeType": "R",
    "label": "路由节点",
    "requiredFields": [
      {"name": "optType", "desc": "路由子类型：branch(分支)/parallel(并行)/join(汇聚)/loop(循环)"}
    ],
    "optionalFields": [],
    "notes": "branch/parallel 的每条出边必须有 transCondition 或 else"
  },
  {
    "nodeType": "F",
    "label": "结束节点",
    "requiredFields": [],
    "optionalFields": [{"name": "flowState", "desc": "流程结束状态，缺省为正常结束"}],
    "notes": "可以有多个结束节点"
  },
  {
    "nodeType": "S",
    "label": "子流程节点",
    "requiredFields": [
      {"name": "subFlowCode", "desc": "子流程编码，必须是已发布的流程"}
    ],
    "optionalFields": [],
    "notes": "checkFlowDef 验证 subFlowCode 不为空"
  },
  {
    "nodeType": "E",
    "label": "同步节点",
    "requiredFields": [],
    "optionalFields": [],
    "notes": "汇聚节点，等待所有并行分支完成"
  }
]
```

来源：`NodeInfo.java`（字段定义）、`FlowDefineImpl.checkFlowDef()`（校验逻辑）、`FlowEngineImpl.java`（运行时行为）。

**同步增强** `GET /flow/define/roles`：取消 `RO`（系统角色）和 `BJ`（办件角色）在 `FlowDefineImpl.listAllRole()` 中的注释，让 AI 能枚举全部合法 `roleCode`。

- [ ] 新增 `FlowMetaController`（或在 `FlowDefineController` 增加），`GET /flow/meta/nodeSchemas`，硬编码（来自 `checkFlowDef` 逻辑整理）上述结构。
- [ ] 修改 `FlowDefineImpl.listAllRole()`，取消 `ROLE_TYPE_ITEM`（BJ）和 `ROLE_TYPE_SYSTEM`（RO）注释，补充对应的 DAO 查询。

### P1.4 表达式/函数/权限/变量目录（跨领域）

#### `GET /dde/meta/functions`

从以下来源**反射/静态收集**函数目录：

**1. `EmbedFunc.functionsList`（83 个内置函数）**

反射获取 `FunctionInfo[]`（字段：`sName`, `nPrmSum`（-1=不定参）, `nFuncID`, `nFuncType`）。

完整函数列表（已从源码提取）：
`getat / byte / capital / if / nvl / case / match / regexmatch / regexmatchvalue / regexmatchgroups / max / min / ave / count / countnotnull / countnull / sum / stddev / distinct / round / floor / ceil / strlen / concat / strcat / isempty / isnotempty / log / ln / sin / cos / tan / ctan / exp / sqrt / upcase / lowcase / substr / lpad / rpad / find / frequence / split / replace / int / integer / frac / today / currentDate / currentDatetime / currentTimestamp / day / month / year / week / weekday / formatdate / dateinfo / dayspan / timespan / addtime / adddays / addmonths / addyears / truncdate / lastofmonth / toDate / toString / toJsonString / toUrlString / toObject / toNumber / toByteArray / attr / setAttr / getpy / random / hash / eval / encode / decode / nextValue / prevValue`

**2. `DataSetOptUtil.extendFuncs`（6 个扩展函数）**

`uuid` / `sha256` / `dict` / `dictTrans` / `size` / `fileToText`

**3. `BizOptFlowImpl.init()` 注册的函数**

`loadFile`

**4. `FlowOptUtils.extendFuncs`（8 个工作流专用函数）**（需查看具体注册的名称）

返回格式：
```json
[
  {
    "name": "if",
    "paramCount": 2,
    "paramCountDesc": "2~3 个参数（条件, 真值[, 假值]）",
    "returnType": "any",
    "description": "条件函数：if(条件, 真值, 假值)",
    "example": "if(age>18, '成年', '未成年')",
    "category": "逻辑"
  }
]
```

- [ ] 在 `DdeMetaController` 增加 `GET /dde/meta/functions`，通过反射读取 `EmbedFunc.functionsList` + `DataSetOptUtil.extendFuncs.keySet()` 拼装返回。

#### `GET /flow/meta/roleExpressionSpec`

**权限表达式语法**（来自 `InnerUserUnitFilterCompileEngine.java` 常量和各 parse 方法）：

```json
{
  "userAtomOps": [
    {"op": "D",   "args": "机构表达式",         "desc": "机构过滤人员，参数为机构筛选子表达式"},
    {"op": "GW",  "args": "岗位代码常量+",       "desc": "按岗位角色过滤，GW('岗位代码')"},
    {"op": "XZ",  "args": "行政级别代码常量+",   "desc": "按行政角色过滤，XZ('级别代码')"},
    {"op": "R",   "args": "rank±N",              "desc": "按排名过滤，R(rank+1) 取上级"},
    {"op": "RO",  "args": "系统角色代码常量+",   "desc": "按系统角色过滤"},
    {"op": "UT",  "args": "用户类型常量+",       "desc": "按用户类型过滤"},
    {"op": "UL",  "args": "用户标签常量+",       "desc": "按用户标签过滤"},
    {"op": "UW",  "args": "用户编码常量+",       "desc": "按用户编码直接指定"},
    {"op": "U",   "args": "用户变量|用户编码常量+","desc": "用户集合，U(P)=发起人，U(F)=当前处理人"},
    {"op": "rel", "args": "relation类型",        "desc": "按关系过滤"}
  ],
  "unitAtomOps": [
    {"op": "D",   "args": "机构过滤子表达式",    "desc": "机构深度过滤"},
    {"op": "DT",  "args": "机构类别常量+",       "desc": "按机构类型 DT('类型代码')"},
    {"op": "DL",  "args": "机构标签常量+",       "desc": "按机构标签 DL('标签')"},
    {"op": "DW",  "args": "机构编码常量+",       "desc": "按机构编码直接指定 DW('编码')"},
    {"op": "DN",  "args": "机构层级",            "desc": "按机构深度 DN(2)=第2层"}
  ],
  "compositeOps": [
    {"op": "||", "desc": "并集（多个表达式取并集）"},
    {"op": "&&", "desc": "交集"},
    {"op": "!",  "desc": "取反/排除"},
    {"op": "S(expr1, expr2)", "desc": "交集：S(D(L),D(U))=本地本部门人员"}
  ],
  "unitModifiers": [
    {"modifier": "--", "desc": "递归向上，D(unit--)=unit的所有上级机构"},
    {"modifier": "++", "desc": "递归向下，D(unit++)=unit的所有下级机构"}
  ],
  "contextVars": {
    "P": "发起人 primaryUnit",
    "F": "当前处理人所在机构",
    "C": "当前节点机构",
    "L": "本地机构（登录机构）",
    "U": "当前用户"
  },
  "validationApi": "GET /flow/define/checkRoleFormula?formula=&type=user|unit",
  "examples": [
    {"expr": "D(P)",         "desc": "发起人所在机构的人"},
    {"expr": "D(F)",         "desc": "当前处理人所在机构的人"},
    {"expr": "D(C)",         "desc": "当前节点关联机构的人"},
    {"expr": "D(cursor)",    "desc": "循环变量机构的人"},
    {"expr": "S(D(L),D(U))", "desc": "本地且本部门人员（交集）"},
    {"expr": "GW('部门经理')", "desc": "岗位为部门经理的人"},
    {"expr": "R(rank--)",    "desc": "递归向上的上级领导"},
    {"expr": "U(P)",         "desc": "发起人本人"},
    {"expr": "D(P)||D(F)",   "desc": "发起人所在机构或当前处理人所在机构的人"}
  ]
}
```

- [ ] 在 `FlowMetaController` 增加 `GET /flow/meta/roleExpressionSpec`，硬编码上述结构（来自对 `InnerUserUnitFilterCompileEngine` 所有常量和 parse 方法的整理）。

#### `GET /flow/meta/contextVariables`

**上下文变量字典**（来自 `FlowEngineImpl.calcNodeOptUserAndUnit()`、任务分配逻辑）：

```json
[
  {"name": "N",      "type": "unit",   "desc": "节点配置的静态机构代码（nodeInfo.unitCode）"},
  {"name": "P",      "type": "user",   "desc": "流程发起人用户代码"},
  {"name": "F",      "type": "user",   "desc": "当前处理人用户代码（上一个提交人）"},
  {"name": "L",      "type": "unit",   "desc": "当前用户登录机构"},
  {"name": "C",      "type": "unit",   "desc": "当前节点关联机构（nodeInfo.unitCode）"},
  {"name": "U",      "type": "user",   "desc": "任意用户占位符（随上下文变化）"},
  {"name": "cursor", "type": "unit",   "desc": "循环遍历当前机构变量"},
  {"name": "rank",   "type": "number", "desc": "当前用户在机构中的行政级别数值"}
]
```

- [ ] 在 `FlowMetaController` 增加 `GET /flow/meta/contextVariables`，硬编码上述结构（替代目前仅有 5 个 hardcode 示例的 `listInsideUnitExp`）。

**验证**：每个接口有契约测试；与 P0 差异表交叉核对；接口返回能完整重建一个 fixture 的参数结构。

---

## P2 · 后端定义级校验接口（生成闭环的关键）

**目标**：AI 生成的定义在 stage/commit 前能被后端"按真相"校验，且不执行副作用。

### P2.1 编排校验（兑现 `BizOptFlow.java:17` TODO）

**接口**：`POST /dde/draft/validate`

**入参**：OptFlow 图 JSON（与 stage/commit 相同的 `optFlowJson` 结构）

**返回**：`{ errors: [{nodeId, field, code, message}], warnings: [...] }`

**校验内容**（按优先级）：

1. **图结构校验**（复用 `DataOptStep.mapData()` 解析）
   - 唯一 `start` 节点（无入边）
   - 存在至少一个 `results` 节点
   - `cycle` 与 `finishCycle` 必须配对（利用 `DataOptStep.seekToCycleEnd()` 逻辑）
   - `branch` 节点的每条出边必须有 `expression` 或标记为 `else`（检查 `LinkEdge.expression` + `ConstantValue.ELSE`）
   - `P` 型依赖边（`LinkEdge.edgeType == "P"`）引用的目标节点必须存在
   - 无孤立节点（每个节点可从 `start` 到达，或能到达 `results`）

2. **节点类型校验**
   - 每个节点的 `type` 必须存在于 `allOperations` 或内置控制节点集
   - 未知 `type` 当前运行时抛 `dde.613`，校验接口改为提前报错

3. **参数校验**（逐节点按 P1.1 的 `OperationSpec.params` 校验）
   - `required=true` 的参数不能为 null/空
   - `enumValues` 不为空时，值必须在枚举中（仅 `raw` 类型值才校验，`variable/template` 跳过）
   - 参数结构检查：有 `__type__` 时，对应 `value` 字段不能为空
   - `callModule.optApiId` 可解析（查 `OptApiInfoDao` 是否存在）

4. **注意**：**不调用任何 `*Operation.runOpt()`**，纯静态图分析 + 参数结构检查。

**实现位置**：
- `BizOptFlow` 接口增加 `List<ValidationError> validate(JSONObject optFlowJson, DataOptContext context)`
- `BizOptFlowImpl` 实现（共用 `DataOptStep` 解析，但不 `run`）
- 新增 `DdeDraftController`，`POST /dde/draft/validate`

### P2.2 流程定义校验

**接口**：`POST /flow/define/validate`

**入参**：flowJson（与 publishFlowDef 相同的流程定义 JSON）

**返回**：`{ errors: [{nodeId, field, code, message}], warnings: [...] }`

**校验内容**（以 `FlowDefineImpl.checkFlowDef()` 为基础，扩展为返回错误列表而非抛异常）：

`checkFlowDef()` 当前已有的校验（改为收集错误而不 throw）：
- 子流程节点（`S`）：`subFlowCode` 不为空
- 业务节点（`C`）：`optCode` 不为空，`roleType` 不为空，`roleCode` 不为空（roleType 非 EN/NO）
- 自动节点（`D`）：optType=C/D 时 `optCode` 不为空，optType=B 时 `optParam` 不为空
- 路由节点（`R`）：`optType` 不为空
- 流转条件：`branch`/`parallel` 路由的出边必须有 `transCondition`

**新增校验**：
- 整图可达性：所有节点均可从 `A`（起始节点）到达
- 存在至少一个 `F`（结束节点）
- 权限表达式语法：`powerExp` 非空时调用 `SysUserFilterEngine.validateRolesExp()`，`unitExp` 非空时调用 `SysUnitFilterEngine.validateUnitsExp()`
- `subFlowCode` 存在于已发布流程（查 `FlowInfoDao`）
- 转移条件 `transCondition` 语法：调用 `VariableFormula.checkFormula()`

**实现位置**：
- `FlowDefine` 接口增加 `List<ValidationError> validate(JSONObject flowJson, String applicationId)`
- `FlowDefineImpl` 实现（提取 `checkFlowDef()` 逻辑改为收集模式）
- `FlowDefineController` 增加 `POST /flow/define/validate`

### P2.3 权限表达式校验

**接口**：`GET /flow/define/checkRoleFormula?formula=&type=user|unit`

**与现有 `checkFormula` 的区别**：
- 现有 `checkFormula`（`/flow/define/checkFormula`）：调用 `VariableFormula.checkFormula()`，只验证通用变量表达式语法
- 新接口：`type=user` 调用 `SysUserFilterEngine.validateRolesExp()`，`type=unit` 调用 `SysUnitFilterEngine.validateUnitsExp()`
  - 返回 `"T"` 表示语法合法（注意：用 system topUnit 做空跑，可能返回 T 但实际运行时数据库为空）
  - 返回错误消息字符串表示语法非法

**返回格式**：`{ valid: boolean, message: string }`

**实现位置**：`FlowDefineController` 增加 `GET /flow/define/checkRoleFormula`，调用 `SysUserFilterEngine.validateRolesExp()` / `SysUnitFilterEngine.validateUnitsExp()`。

**验证**：用 fixtures 与已知错误样例做正反测试；确保校验只读、无副作用（与 `/dde/runDraft` 区分，runDraft 会执行草稿）。

---

## P3 · MCP 工具消费元数据 + 校验

**目标**：把 P1/P2 接口接入 AI 回路。在 `locode-mcp`（外部 CLI）与 `locode-bridge`（应用内）同步新增。

- [ ] 新增只读元数据工具：
  - `mcp__locode_meta__list_operations` / `mcp__locode_meta__get_node_schema`
  - `mcp__locode_meta__list_functions` / `mcp__locode_meta__role_expression_spec` / `mcp__locode_meta__context_variables`
  - `mcp__locode_meta__table_design_schema`
- [ ] 升级 `mcp__locode_artifact__validate`：从"前端 schema 校验"改为**调用后端 `POST /dde/draft/validate`**，让 validate 反映执行真相。
- [ ] 新增 `mcp__locode_flow_def__validate`（流程定义）与 `mcp__locode_role__check_formula`（权限表达式）。
- [ ] 工具定义同步进 `toolDefinitions.ts`（被 stdio server 与 runtime 适配器共用）。

**验证**：在一个示例应用上跑"生成→validate→stage→commit→run"全链路，确认 validate 能拦截 P2 覆盖的错误类别。

> 注意：`locode-mcp` / `core` 位于 `vendor/claude-lib/` 下，疑似 vendored 上游库。新增工具前先确认该目录的维护/同步策略（见 [03-improvements.md](./03-improvements.md) 末尾），避免与上游冲突。

---

## P4 · 技能库对账与瘦身

**目标**：让 references 与后端真相自动对齐，把"用文字打补丁"的 Hard Rules 下沉为接口契约/校验。

- [ ] 给 `generate-api-node-refs.mjs` 增加"从 `GET /dde/meta/operations` 生成"的路径（或构建期对账 Java 与前端 TS）。
- [ ] CI 增加对账门禁：Java 算子集 == 前端契约集 == 技能库 nodes 文档集，漂移即失败。
- [ ] 评估 SKILL.md 中可下沉的 Hard Rules（如 api skill 的端口 id 表、`output` vs `result`、`__type__` 约束），改为依赖 P2 校验返回的结构化错误，缩短提示词。
- [ ] `funcDesc.md` / `functionUsage.md` 改由 `GET /dde/meta/functions` 生成。

**验证**：故意改一个 Java 算子参数，CI 对账应失败；技能库 references 重新生成后与后端一致。

---

## P5 · 表达式与权限生成专项

**目标**：针对"表达式生成、流程任务分配（权限表达式/权限引擎）"这两个最易错环节做闭环增强。

### P5.1 表达式生成闭环

**现有资产**：
- `POST /dde/run/testFormula`（已存在）：接受 `{formula, params}` JSON，调用 `VariableFormula.calcFormula()` 返回求值结果
- `GET /dde/meta/functions`（P1.4 新增）：完整函数目录

**增强措施**：
- [ ] 在 MCP 工具层新增 `mcp__locode_meta__test_formula`，包装 `POST /dde/run/testFormula`，让 AI 生成表达式后能即时验证求值。
- [ ] 在技能库 `funcDesc.md` / `functionUsage.md` 中增加"从 `GET /dde/meta/functions` 拉取最新目录"的说明，停止手动维护函数列表。

**已知 EmbedFunc 函数的补充文档**（`funcDesc.md` 难以覆盖的细节）：
- `if(cond, trueVal[, falseVal])`：参数数为 2（无 falseVal 时返回 null）或 3
- `getat(index, val1, val2, ...)`：第一个参数是下标（0-based），取后续参数的第 index 个
- `case(key, v1, r1[, v2, r2, ...][, default])`：类 switch，找不到匹配返回最后一个奇数位参数（如有）
- `eval(expr, var1=val1[, ...])`：在新作用域内计算表达式，与外层隔离
- `encode(data, encoding)`：支持 HEX/base64/base64UrlSafe
- `R(rank±N)`：在权限表达式中，`rank` 是当前用户在机构中的行政级别，`R(rank+1)` 表示比当前用户高 1 级

### P5.2 权限分配闭环

**现有资产**：
- `GET /flow/meta/roleExpressionSpec`（P1.4 新增）：权限表达式完整语法
- `GET /flow/meta/contextVariables`（P1.4 新增）：上下文变量字典
- `GET /flow/define/checkRoleFormula`（P2.3 新增）：语法校验
- `GET /res/roleFormula/calcUsers`（已存在）：用样例数据预览解析人群
- `GET /res/roleFormula/calcUnits`（已存在）：用样例数据预览机构

**增强措施**：
- [ ] 在 MCP 工具层新增 `mcp__locode_role__check_formula`（见 P3），调用 `checkRoleFormula`。
- [ ] 在 `roleFormula.md` 与 flow 技能库中更新：从接口拿语法/变量，而非硬背；增加常见分配模式 recipe：

**常见分配模式 recipe**（基于代码分析整理）：

| 场景 | unitExp | roleType | roleCode/powerExp |
|---|---|---|---|
| 发起人本人 | `D(P)` | `EN` | `U(P)` |
| 发起人机构的部门经理 | `D(P)` | `GW` | `部门经理岗位代码` |
| 创建人直属上级 | `D(P)` | `EN` | `R(rank+1)` |
| 节点关联机构负责人 | `D(C)` | `GW` | `负责人岗位代码` |
| 本地机构+本部门交集 | `S(D(L),D(U))` | `EN` | `U(P)` |
| 指定系统角色 | `D(P)` | `RO` | `系统角色代码` |
| 审批公式（自定义） | `D(P)` | `SF` | `角色公式代码` |
| 提交时指定人 | `D(P)` | `NO` | — |

- [ ] `viewNextNodeOperator`（已存在的流程实例接口）接入 MCP，作为"生成的分配在真实流程实例上会落到谁"的验证手段。

**验证**：权限表达式生成准确率专项评测；表达式生成跑 `testFormula` 通过率专项评测。

---

## 风险与边界

- **vendored 代码**：`vendor/claude-lib/**` 改动需先定维护策略。
- **鉴权**：所有 meta 接口虽只读，仍须按租户/应用隔离，避免泄露算子/字段/角色清单给越权用户。
- **校验 ≠ 执行**：P2 校验必须无副作用，明确与 `/dde/runDraft`（会执行草稿）区分。
- **范围控制**：未实现的 `ApproveFlowEngine`/`RuleFlowEngine` 重构不纳入本方案，本方案针对当前 `F_FLOW_*` 引擎与 DDE 引擎。

## 建议起步顺序

先做 **P0 + P1.1（算子目录）+ P2.1（编排校验）+ P3 中对应的两个工具**，打通"编排领域"的完整闭环作为样板（编排是最复杂、收益最大的领域），验证收益后再向表结构、工作流横向复制。

---

## 附录：JSON 格式转换规范（`JSONTransformer` + `OptNodeParamUtil`）

> 本节分析 `callParams` 参数值的编码规范，供 AI 生成 OptFlow 节点时参考，也是 P2.1 参数校验的实现基础。

### 一、`callParams` 参数值的 `__type__` 信封语法

所有 `callParams` 参数值通过 `OptNodeParamUtil.fetchValue()` 解析，支持两种形式：

**形式 1：原始值（无 `__type__`）**
直接写字符串、数字、布尔、数组、对象，逐层递归 fetchValue。

```json
{"paramName": "常量字符串"}
{"paramName": 42}
{"paramName": true}
```

**形式 2：信封对象（有 `__type__`）**

| `__type__` | `value` 含义 | 求值结果 | 适用场景 |
|---|---|---|---|
| `variable` | 变量表达式，如 `"datasetName.fieldName"` | `attainExpressionValue(value)` | 引用数据集中的值 |
| `template` | 模板对象（任意 JSON 结构） | 递归调用 `JSONTransformer.transformer()` 展开 | 构造复杂对象/数组 |
| `variable-template` | 变量表达式，取值后再做模板展开 | 先取值再 transformer | 变量值本身是模板 |
| `json-string` | JSON 字符串 | `JSON.parse(value)` | 配置中存 JSON 字符串 |
| `json-string-template` | JSON 字符串，解析后再模板展开 | parse + transformer | 动态 JSON 字符串 |
| `list-as-map` | `[{key, value?, template?}]` 数组 | 转为 `{key: val}` 的 Map | 可视化键值对编辑器输出 |
| `fileId` | 文件 ID（字符串或表达式） | 透传（不做展开，由 `fetchFileDataSet` 处理） | 文件参数 |
| `filePath` | 文件路径（字符串或表达式） | 透传（由 `fetchFileDataSet` 处理） | 文件路径参数 |
| `leftValue` | 赋值目标变量路径，如 `"datasetName.field"` | `(path, currentValue)` Pair | 仅 `getLeftValue()` 使用，赋值组件的 `targetData` |

**`raw` 默认行为**（无 `__type__` 的 JSONObject）：每个字段递归 fetchValue，相当于递归模板展开。

**`list-as-map` 详细格式**：
```json
{
  "__type__": "list-as-map",
  "value": [
    {"key": "fieldA", "value": {"__type__": "variable", "value": "ds.fieldA"}},
    {"key": "constB", "template": "@constantValue"},
    {"key": "calcC", "template": "=expression"}
  ]
}
```
每个 item 优先取 `template`（走 transformer），没有 `template` 则递归 fetchValue `value`。

### 二、`JSONTransformer.transformer()` 模板引擎规则

当 `__type__=template` 时，`value` 字段是传给 `transformer()` 的模板对象，规则如下：

#### 字符串值（value 的前缀约定）

| 前缀 | 含义 | 示例 | 结果 |
|---|---|---|---|
| `@` | 常量字符串（取 `@` 后面内容） | `"@hello"` | `"hello"` |
| `=` | 表达式（调 `attainExpressionValue`） | `"=concat(ds.a, ds.b)"` | 表达式求值结果 |
| `#` | JSONPath（调 `extractJSONPathValue`） | `"#$.list[0].name"` | JSONPath 提取值 |
| 其他 | 变量模板字符串（调 `mapTemplateString`） | `"hello ${ds.name}"` | 变量替换后字符串 |

注意：空字符串返回 `null`。

#### Map 对象的 key 前缀约定

| key 前缀 | 含义 | 用法 |
|---|---|---|
| `=属性名` | 动态 key：用表达式结果作为 key 名 | 结合 `$` 循环将列表转 Map |
| `@名称` | 展开合并：value 若为 Map 则合并到当前对象（类似 `...spread`） | `"@extra": "=extraMap"` |
| `#表达式` | 循环迭代：计算表达式得到集合，每次迭代的转换结果收集为**数组** | 返回值替换整个 entry，变为数组 |
| `$表达式` | 循环合并：类似 `#`，但每次迭代结果（若为 Map）合并到当前对象 | 将列表展开为对象属性 |
| 普通字符串 | 静态 key | 正常递归展开 value |

**`#` 与 `$` 循环中，value 为空白或 `"."` 时直接使用迭代元素本身**（不递归转换）。

**Collection/数组模板**：逐元素递归转换，若非集合元素经转换后变成集合则自动展开（扁平化）。

#### 实际场景示例

**示例 1：构造查询参数 Map**
```json
{
  "__type__": "template",
  "value": {
    "userId": "=__session_user.userCode",
    "status": "@active",
    "name": "用户名：${userForm.name}"
  }
}
```

**示例 2：从列表构造 Map（`$` 循环合并 + `=` 动态 key）**
```json
{
  "__type__": "template",
  "value": {
    "$dataList": {
      "=item.code": "=item.value"
    }
  }
}
```
结果：`{code1: value1, code2: value2, ...}`

**示例 3：列表转换（`#` 循环迭代）**
```json
{
  "__type__": "template",
  "value": {
    "#records": {
      "id": "=id",
      "name": "=name"
    }
  }
}
```
结果：`[{id: ..., name: ...}, ...]`

### 三、`assignment` 赋值组件的完整参数规范

`assignType` 枚举：

| 值 | 含义 | 其他必填参数 |
|---|---|---|
| `assign`（默认） | 直接赋值，`targetData = data` | `targetData`, `data` |
| `append` | 追加（两个值合并为数组，调 `CollectionsOpt.objectToList` 展开） | `targetData`, `data` |
| `merge` | 合并属性（JSONObject 合并 `putAll`；JSONArray 按位合并） | `targetData`, `data` |
| `property` | 设置/删除属性，对 Map 或集合中每个元素操作 | `targetData`, `property` |
| `delete` | 删除变量或属性 | `targetData`；若 `property` 有值则删属性，否则删整个变量 |

`targetData` 必须是 `__type__: leftValue`（赋值目标，不能指向 `__` 开头的系统变量）。

`data`（`assign/append/merge` 时必填）：任意 `__type__` 信封，表示数据来源。

`merge` 的规则：
- `JSONObject + JSONObject`：`target.putAll(append)`
- `JSONArray + JSONObject`：对数组每个元素递归 merge
- `JSONArray + JSONArray`：两数组等长时按位 merge，否则抛错

### 四、P1 `OperationSpec.params[].type` 与 `valueTypes` 的建议枚举

| `type` 值 | 含义 | 适合的 `valueTypes` |
|---|---|---|
| `string` | 字符串参数 | `variable`, `template`, `raw` |
| `number` | 数值参数 | `variable`, `template`, `raw` |
| `boolean` | 布尔参数 | `variable`, `template`, `raw` |
| `dataRef` | 数据集引用（变量路径） | `variable` |
| `expression` | 表达式字符串 | `raw` （直接写表达式字符串） |
| `template` | 模板对象（支持完整 transformer） | `template`, `variable-template` |
| `mapObject` | 键值对 Map | `list-as-map`, `template`, `variable` |
| `array` | 数组 | `template`, `variable`, `raw` |
| `fileRef` | 文件引用 | `fileId`, `filePath` |
| `leftValue` | 赋值目标（左值） | `leftValue` |
| `enum` | 枚举字符串（配合 `enumValues`） | `raw` |
