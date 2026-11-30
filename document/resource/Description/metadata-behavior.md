# 元数据行为与系统选择器合同

## 1. 目标与边界

本文定义“已有数据库表纳入元数据以后”的字段行为配置，以及该配置如何贯通元数据查询、
Gateway API、页面组件、Skill 和 MCP。它不替代各包 README，而是固定跨包所有权、数据形状、
更新顺序和验收基线。

范围包括：字段生成规则、数据字典/用户/机构引用、查询派生显示字段、API 映射/派生表达式、
页面四类系统选择器，以及 Agent/MCP 的安全读写链路。物理字段增删、类型/长度/主键结构调整仍走
ER 草稿和发布流程，不属于元数据字段行为更新工具。

## 2. 统一字段契约

元数据行为字段允许更新：

- 生成：`autoCreateRule`、`autoCreateCondition`、`autoCreateParam`。
- 引用：`referenceType`、`referenceData`。
- 校验/脱敏：`checkRuleId`、`checkRuleParams`、`sensitiveType`。
- 运行/展示：`lazyFetch`、`mandatory`、`columnComment`、`fieldLabelName`。

禁止通过行为更新修改 `tableId`、`columnName`、物理类型、长度、精度、主键标识和字段顺序。

生成规则的主要约束：`C/F/S` 必须有参数；`U` 用于长度至少 32 的字符串字段；`A` 只能用于
真实物理自增主键；`O` 用于复合主键中的子表顺序字段。写入前端和 MCP 都应尽可能在本地预检，
后端是最终一致性校验者。

标准化 `reference.kind` 只有：

`none | dictionary | user | unit | json | sql | compound-dictionary`

- type 1 简单字典以及系统目录 `userCode`、`unitCode`：保留 code，并派生只读
  `reference.displayPropertyName`，默认 `${propertyName}Desc`。
- type 1/type 4 JSON 对象映射：响应使用映射键，不额外杜撰 `Desc`。
- type 2 JSON、type 3 SQL：默认派生 `${propertyName}Desc`，显式
  `reference.displayPropertyName` 优先。
- type 4 非 JSON `catalogCode`（包括 `Y`、`M` 等复合目录）仍保持
  `compound-dictionary`，并派生 `${propertyName}Desc`；页面不会因此自动推断成普通
  `DictionaryPicker`。

派生字段只属于响应。Swagger 将其标记为 `readOnly: true`，请求 schema、插入必填集合、页面
表单提交和 metadata update 数据都只使用 code。若派生名称与真实物理属性冲突，配置必须被拒绝。

## 3. 字典与表达式

字典目录按认证租户读取：目录 `GET /res/dict`，明细
`GET /res/dict/details/{catalogCode}`。客户端不能把 `topUnit` 当成切换租户的参数；普通字典在
预览阶段必须验证为当前租户可见。由于租户目录列表不枚举平台级系统字典，精确存在性校验使用
`POST /res/options/query` 的 `source: "dictionary"`；该认证接口允许当前租户或系统目录，且能
区分合法空目录与不存在/越权目录。`userCode`、`unitCode` 是系统目录。

Gateway 映射节点和添加派生字段节点使用二元基线表达式：

```text
dict("orderStatus", status)
dict("userCode", creatorCode)
dict("unitCode", unitCode)
```

第一个参数是目录编码，第二个参数是当前行 code。可选第三、四参数用于选择字典字段和空值策略，
但前两个参数不能省略。租户和语言由认证运行上下文提供。

## 4. 页面契约

组件真源是 `packages/schema/contracts/page/data-entry/system-pickers.ts`：

| 组件               | 必要配置                              | 值                        |
| ------------------ | ------------------------------------- | ------------------------- |
| `DictionaryPicker` | `catalogCode` 必填                    | `dataCode` / `dataCode[]` |
| `UserPicker`       | 普通用户引用                          | `userCode` / `userCode[]` |
| `UnitPicker`       | 普通机构引用                          | `unitCode` / `unitCode[]` |
| `UnitUserPicker`   | 仅显式“机构人员”场景，`unitCode` 可选 | `userCode` / `userCode[]` |

四个 Picker 都支持 `keyword`、`pageNo`、`pageSize`。`unitCode`、`includeSubUnits`、
`formula`、`formulaCode`、`calcParams` 只属于 `UserPicker`、`UnitPicker`、
`UnitUserPicker`，不能配置在 `DictionaryPicker` 上。权限表达式属性名是 `formula`，不是
`permissionExpression`。在应用页面，宿主提供目标应用上下文。租户管理页面使用当前所选租户。

表单与搜索的 `Form.Item.name` 使用 code 属性；列表/详情优先显示
`reference.displayPropertyName`。列表列可以 `dataIndex: "statusDesc"`，但必须保留
`key: "status"`，并用 `sorter.columnKey || sorter.field` 回传后端排序字段。

```json
{
  "component": "Container",
  "children": [
    {
      "component": "Form.Item",
      "props": { "name": "status", "label": "状态" },
      "children": [
        {
          "component": "DictionaryPicker",
          "props": { "catalogCode": "orderStatus", "allowClear": true }
        }
      ]
    },
    {
      "component": "Form.Item",
      "props": { "name": "handlerCode", "label": "机构人员" },
      "children": [
        {
          "component": "UnitUserPicker",
          "props": { "unitCode": "{{ state.unitCode }}", "includeSubUnits": true }
        }
      ]
    },
    {
      "component": "Table",
      "props": {
        "columns": [{ "title": "状态", "dataIndex": "statusDesc", "key": "status" }]
      }
    }
  ]
}
```

上例保存 `status` code 和 `handlerCode` 的 `userCode`；`statusDesc` 只用于展示。

## 5. 统一选项查询

四类 Picker 统一调用 `POST /res/options/query`（`OptionsController`），`source` 只能是
`dictionary`、`unit`、`user`、`unitUser`。应用请求传 `applicationId`，服务端由应用确定所属租户。
没有应用的管理页面传当前选中的 `topUnit`，服务端验证调用者在目标租户的权限。

### 5.1 为什么不复用管理接口

`DictionaryController`（`/res/dict`）、`OrganizeController`（`/sys/org`）、
`UserManagerController`（`/sys/user`）是管理域接口，继续承担字典与组织用户的维护
（增删改、导入导出、邀请审批），返回完整领域对象；运行时选项查询不复用它们，原因有四：

1. **租户上下文来源**。管理接口的 `topUnit` 由请求参数传入（`@CertificateFilter` 做
   结果过滤），适合管理员跨租户操作；运行时页面的使用者是租户普通业务用户，租户必须
   由服务端从应用归属确定。服务端无法确定目标租户时会拒绝请求。旧
   字典查询还无法区分"合法空目录"与"不存在或越权目录"，存在性校验也因此改走本接口。
2. **最小暴露**。管理接口返回 `DataCatalog`、`UserInfo`、`UnitInfo` 完整对象；选项
   查询只投影 `OptionItem`，不向最终用户页面泄露用户、机构编制细节与权限计算内部对象。
3. **调用方分层鉴权**。登录会话只需是应用租户用户（无需开发者身份）、MCP PAT 须为
   应用开发者、M2M 须签名应用与租户完全匹配。让 Picker 直调管理接口等于给最终用户开
   管理读权限，属过度授权；管理接口也不应叠加运行时语义。
4. **选项语义**。keyword 归一搜索、分页（默认 50、上限 200）、机构子树展开
   `includeSubUnits`、RoleFormula 权限表达式交集过滤、`unitUser` 级联视图，管理接口
   没有对应能力；收口后四类 Picker 共用一个前端客户端（`LocodeOptionsClient`）与
   schema 契约（`packages/schema/contracts/page/data-entry/system-pickers.ts`），
   编辑器侧原先各自维护的目录分发逻辑已随之删除。

两者是职责分离而非替代：管理接口回答"把这张表的数据给我"（管理员视角），选项查询
回答"以我当前身份，这个租户里我能选哪些选项"（最终用户与 Agent 视角）。

### 5.2 请求与响应契约

应用运行页会传入 `applicationId`，服务端先检查应用有效，再解析该应用的租户。当前用户
须是该租户的成员。四类 Picker 均无需开发者身份；这只允许读取选项投影，不授予人员或机构管理权限。
PAT 仍校验应用开发权限，M2M 仍校验签名中的应用与租户范围。业务接口的角色授权独立于选项查询。

```json
{
  "source": "unitUser",
  "keyword": "张",
  "unitCode": "U100",
  "includeSubUnits": true,
  "formula": "<人员权限表达式>",
  "calcParams": { "projectCode": "P01" },
  "pageNo": 1,
  "pageSize": 50
}
```

机构范围与 `formula`（或互斥的 `formulaCode`）结果取交集；用户/机构还会过滤非当前租户、
停用或无有效归属的数据。`dictionary` 额外要求 `catalogCode`，且不接受机构/权限表达式过滤。
接口在省略 `pageSize` 时默认 50、最大 200；四个 Picker 的组件契约默认传 200。响应经统一包装后，
业务数据形状为：

```json
{
  "objList": [
    { "value": "user001", "label": "张三", "group": "U100", "selected": false, "disabled": false }
  ],
  "pageDesc": { "pageNo": 1, "pageSize": 50, "totalRows": 1 }
}
```

只投影 `OptionItem` 的 `value`、`label`、`group`、`selected`、`disabled`，不得向页面泄露
`UserInfo`、`UnitInfo`、`UserUnit` 或权限计算内部对象。

## 6. Agent/MCP 暴露链

公开工具名必须完整保留：

- `mcp__locode_dictionary__list`
- `mcp__locode_dictionary__read`
- `mcp__locode_db__update_metadata_columns`

更新工具使用一个表选择器和扁平 `updates[]`：

```json
{
  "tableId": "metadata-table-id",
  "updates": [
    { "columnName": "ID", "autoCreateRule": "U" },
    {
      "columnName": "STATUS",
      "referenceType": "1",
      "referenceData": "orderStatus"
    }
  ]
}
```

默认预览逐字段读取当前元数据、合并允许更新的字段并计算 diff，同时记录目标资源涉及的应用代际。传 `confirmWrite: true` 时以先前读到的资源代际提交，仅对确有变化的列发送 PUT。发生部分失败，工具清除元数据缓存并逐列回读，返回 `completedCount`、`failureTarget` 和可读到的当前状态；成功后也回读实际列值。[共享数据库服务](../../../locode-www/vendor/claude-lib/packages/locode-mcp/src/databaseService.ts)

内置助手的确认写经过宿主许可通道，并在派发前复核本次会话选中的数据库资源。外部 stdio 调用与内置工具都使用同一元数据更新服务。相关 Skills 提供字段语义和操作指引；调用权限与资源代际检查由实际工具和后台执行。[内置工具许可](../../../locode-www/vendor/claude-lib/packages/locode-mcp/src/runtimeTools.ts) · [目标复核](../../../locode-www/vendor/claude-lib/packages/locode-bridge/src/locodeDatabaseMcpTools.ts) · [stdio 入口](../../../locode-www/vendor/claude-lib/packages/locode-mcp/src/server.ts)

## 7. 文档与 Skill 真源

- 组件/标准化类型：`packages/schema`。
- stdio MCP 服务、工具 schema、Swagger 推导：
  `vendor/claude-lib/packages/locode-mcp`。
- 内置 Agent 工具桥：`vendor/claude-lib/packages/locode-bridge`。
- Agent 指令唯一真源：`locode-www/skills/` 下的 `locode`、`locode-db`、`locode-api`、
  `locode-page`。
- 通用表达式见 [DDE 表达式](../../dde/Description/expressions.md)，人员和机构筛选见[权限表达式](permission-expressions.md)。
- 发行镜像：`packages/locode-skills` 从 `locode-www/skills/` 构建，`packages/locode-mcp` 的发行依赖见[包清单](../../../locode-www/packages/locode-mcp/package.json)。

## 8. 更新顺序与规划

以后新增生成规则、引用类型或系统选择器属性时，按以下顺序更新：

1. 后端持久化、查询转换、租户/权限约束及单元测试。
2. `packages/schema` 类型和组件契约；确认请求/响应字段边界。
3. 前端配置界面与运行时组件。
4. MCP 输入白名单、预览/确认写、回读恢复、Swagger 推导与工具测试。
5. `locode-www/skills/` 的 DB → API → Page 路由、生成器、验证器及联合用例。
6. 跨栈文档、表达式文档、包 README 和 release notes。
7. 同步发行版本与精确依赖，最后执行目标测试和包内容校验。

写入使用原生 code 字段，显示名称使用只读派生属性。
不将 `Desc` 放入写请求，不允许客户端切租户，不把普通用户引用隐式升级为 `UnitUserPicker`。

## 9. 验收与发行基线

- 后端：生成/引用合法性、字典/用户/机构派生、映射/append 二元 `dict`。
- Schema/runtime：四个 Picker 的单选/多选、过滤、租户隔离、错误状态。
- Page：表单/搜索提交 code，列表/详情显示 Desc，排序仍提交 code，验证器拒绝错误 props。
- MCP：完整工具名、preview 无 PUT、确认写授权与资源代际、多字段合并、null diff、字典租户
  校验、部分失败回读、成功后工作区刷新。
- Swagger：simple/type2/type3 Desc、显式 displayPropertyName、JSON 映射键、响应只读、请求排除。
- 历史发行：2026-08/09该专项的Skills/MCP首发及补发属于当时窗口；当前代码和后续发行口径见ShenBi/MCP testing。本文不证明现在npm registry标签或所有环境部署版本。
