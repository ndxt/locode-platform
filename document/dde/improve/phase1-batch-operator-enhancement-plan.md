# 第一阶段：六个基础算子针对性增强方案

> 状态：正式上线前的契约重设计评审稿，未实施代码改动
> 日期：2026-07-31
> 范围：check、desensitize、query、update、sqlQuery、sqlWrite
> 目标：增强 Locode 研发数据治理业务系统的能力，而不是在 Locode 平台内建设数据治理业务模块。
> 前提：项目尚未正式上线，不开发旧契约迁移器或兼容分支，优先保证设计合理、职责清晰和实现简洁。
> 数据边界：数据标准、质量任务、脱敏策略、问题数据和运行结果等业务数据由被研发项目自己的数据库保存。

## 1. 重新整理后的总体结论

### 1.1 六个组件按三类目标分别设计

| 类别 | 组件 | 本阶段目标 | 不应引入的复杂度 |
| --- | --- | --- | --- |
| 规则驱动的数据转换 | check、desensitize | 规则和策略可以由运行时输入，保留原有标注和安全覆盖目标 | 不引入分页、数据库事务或统一查询 envelope |
| 元数据业务对象操作 | query、update | 保留对象、关系、级联和主键回填能力，整理输出模式 | 不承担大数据批读取和部分提交 |
| SQL 批数据操作 | sqlQuery、sqlWrite | 增加明确的分批读取和 JDBC batch 写入能力 | 不处理元数据对象关系和级联 |

这三类组件只共享资源权限、参数校验、日志安全等横切能力，不共享一套强制的数据输出结构。

### 1.2 不再把 OperationResult 作为六个节点的统一数据输出

现有 DDE 已经把两个概念分开：

- 节点数据集：通过 bizModel.putDataSet(nodeId, data) 供后续节点使用；
- 节点执行状态：通过 ResponseData 记录成功数、错误数和错误信息。

如果再把每个节点数据集都包成 OperationResult，会产生以下问题：

- query 的单对象结果需要从 data 中再次取值；
- 普通列表也被迫携带无用的 errors、page、summary；
- PageQueryResult 已经约定 objList 和 pageDesc，再增加 data 和 page 会形成两套分页语言；
- check、desensitize、filter 之间的原始数据传递会多一层无业务价值的路径；
- update 和 sqlWrite 回填主键后，调用方还要额外解包。

因此本方案采用：

| 节点 | 节点数据集输出 | 执行状态 |
| --- | --- | --- |
| query | 单对象、列表或 PageQueryResult | ResponseData |
| update | 与输入同形的数据，包含回填主键 | ResponseData |
| sqlQuery | 单对象、列表、PageQueryResult 或 FileDataSet | ResponseData |
| sqlWrite | 与输入同形的数据，包含回填主键和可选行状态 | ResponseData 批处理摘要 |
| check | 与输入同形、追加校验字段的数据 | ResponseData |
| desensitize | 与输入同形、敏感字段已覆盖的数据 | ResponseData |

OperationResult 如果后续仍有价值，只能作为 Java 内部执行 DTO，不应改变上述节点数据集契约。

### 1.3 分页字段遵循 PageQueryResult

PageQueryResult 的正式字段已经定义为：

~~~json
{
  "objList": [],
  "pageDesc": {
    "pageNo": 1,
    "pageSize": 20,
    "totalRows": 100
  }
}
~~~

query 和 sqlQuery 在返回分页信息时统一使用 objList 和 pageDesc，不使用 data、rows 和 page。

是否返回分页信息与是否执行分页是两个独立概念：

| isPaging | isReturnPageInfo | 查询行为 | 节点数据集 |
| --- | --- | --- | --- |
| false | false | 不分页查询 | 原始列表 |
| true | false | 按 pageNo、pageSize 查询 | 当前页原始列表 |
| true | true | 按 pageNo、pageSize 查询并计算分页信息 | PageQueryResult |
| false | true | 非法组合 | 参数校验失败 |

因此，分页查询仍可只返回当前页的数据列表，不被迫返回额外信息。

### 1.4 单对象和原始数据输出必须保留

- query 的 queryType=get 返回单个对象或 null；
- sqlQuery 的 firstRowAsObject=true 返回第一行对象或 null；
- 列表查询在 isReturnPageInfo=false 时直接返回列表；
- query 和 sqlQuery 不为这些结果增加额外 envelope；
- update、sqlWrite、check、desensitize 保持输入数据的对象或集合形态。

这里允许“对象”和“数组”两种结果，是节点配置明确决定的静态类型，不是运行时随机分裂。Gateway 可以根据配置展示正确输出类型。

### 1.5 批处理只增强 sqlQuery 和 sqlWrite

| 节点 | 批处理职责 |
| --- | --- |
| sqlQuery | 使用 isPaging、pageNo、pageSize 分批读取，或使用 offlineFile 流式输出 |
| sqlWrite | 使用 batchSize 分组执行 JDBC batch，并提供明确事务和错误策略 |
| query | 只保留普通管理分页，不作为大数据抽取工具 |
| update | 只处理一个或少量元数据业务对象，事务保持业务对象原子性 |
| check、desensitize | 只处理当前 targetData，批次边界由上游流程决定 |

推荐的数据治理批处理流程：

~~~text
sqlQuery(isPaging=true, isReturnPageInfo=false)
  │ 当前页原始列表
  ▼
check(targetData=sqlQueryNode)
  │ 追加校验字段
  ▼
filter(data=checkNode)
  │ 筛选通过或不通过的数据
  ▼
desensitize(targetData=filterNode)
  │ 覆盖敏感字段
  ▼
sqlWrite(data=desensitizeNode)
~~~

## 2. check：增强规则输入灵活性

### 2.1 保留原有设计目标

check 的目标不是生成统一质量报告 envelope，而是给原记录追加校验结果，供 filter 和 branch 使用：

~~~text
原数据
  → check 添加 __check_rule_result 和可选消息
  → filter 按结果字段筛选
  → 后续整改、入库、告警或统计
~~~

因此：

- 保留 targetData 的 leftValue 语义；
- 保留 appendResult、resultFieldName、appendMsg、msgFieldName；
- 节点本身不删除记录；
- 节点输出为标注后的 targetData，不再默认输出另一种 envelope；
- 需要不通过数据时，通过 filter 筛选 false；
- 需要通过数据时，通过 filter 筛选 true。

### 2.2 规则来源

check 同时支持三类规则来源：

| 来源 | 参数 | 使用场景 |
| --- | --- | --- |
| 平台规则引用 | platformRules | 复用当前租户或 system 公共 DataCheckRule |
| 元数据字段规则 | metadataTableIds | 使用 MetaColumn.checkRuleId 和 checkRuleParams |
| 完整输入规则 | rules | 项目数据库、HTTP、文件或内联数据中的规则 |

参数示例：

~~~json
{
  "targetData": {
    "__type__": "leftValue",
    "value": "sqlQueryNode"
  },
  "platformRules": [
    {
      "checkField": "email",
      "ruleId": "RULE_EMAIL",
      "params": {}
    }
  ],
  "metadataTableIds": ["meta-table-id"],
  "rules": {
    "__type__": "variable",
    "value": "projectRuleQuery"
  },
  "appendResult": true,
  "resultFieldName": "__check_rule_result",
  "appendMsg": true,
  "msgFieldName": "__check_rule_result_msg",
  "errorPolicy": "stop"
}
~~~

| 参数 | 必填 | 说明 |
| --- | --- | --- |
| targetData | 是 | 待标注对象或集合，必须为 leftValue |
| platformRules | 否 | checkField、ruleId、params 组成的平台规则引用 |
| metadataTableIds | 否 | 使用指定元数据表字段上绑定的规则 |
| rules | 否 | 完整输入规则数组 |
| appendResult | 否 | 是否追加布尔结果，默认 true |
| resultFieldName | 否 | 结果字段，默认 __check_rule_result |
| appendMsg | 否 | 是否追加消息，默认 false |
| msgFieldName | 否 | 消息字段，默认 __check_rule_result_msg |
| errorPolicy | 否 | stop 或 markFailed，默认 stop |

至少配置一种规则来源。appendResult 和 appendMsg 不能同时为 false。

### 2.3 输入规则模型

~~~json
{
  "ruleKey": "email-format-v1",
  "ruleName": "邮箱格式",
  "checkField": "email",
  "ruleFormula": "isEmpty(checkValue) or contains(checkValue, '@')",
  "params": {},
  "faultMessage": "邮箱格式不正确",
  "severity": "error",
  "nullAsPass": false
}
~~~

内部中性模型 CheckRuleSpec：

~~~text
ruleKey, ruleName, checkField, ruleFormula,
params, faultMessage, severity, nullAsPass,
source, sourceTenant
~~~

DataCheckRule 只是平台规则持久化对象，不再是唯一运行时规则模型。

规则公式继续使用受限 VariableFormula，不允许 Java、文件、网络、反射或进程调用。

### 2.4 system 公共规则

system 是特殊公共规则租户：

| 当前租户 | 可执行平台规则 |
| --- | --- |
| 普通租户 T1 | TOP_UNIT=T1 或 TOP_UNIT=system |
| 普通租户 T2 | TOP_UNIT=T2 或 TOP_UNIT=system |
| system | TOP_UNIT=system |

实现要求：

1. 新增 listRulesByIdsForExecution(ruleIds, currentTopUnit)；
2. 普通租户固定查询 current 和 system；
3. system 当前租户只查询 system；
4. 普通租户可执行 system 规则，但不能新增、修改或删除；
5. 不允许执行其他普通租户规则；
6. 同一 ruleKey 出现多个定义时直接报错，不隐式覆盖。

system 规则公共不意味着 system 的数据源、元数据表和其他资源也公共。

### 2.5 执行和原地修改

leftValue 对 check 是合理的，因为它是显式的数据标注操作。

执行采用计算、应用两阶段：

1. 解析三种规则来源；
2. 转换成 CheckRuleSpec；
3. 校验租户、规则字段、重复 key、公式和参数；
4. 遍历 targetData，先计算每行布尔结果和安全消息；
5. errorPolicy=stop 时任何规则执行异常立即终止，此时尚未修改 targetData；
6. errorPolicy=markFailed 时将异常行计算为 false，并使用不含敏感原值的消息；
7. 全部计算完成后统一写入结果字段和消息字段；
8. 把同一个 targetData 作为 check 节点数据集输出。

数据不符合规则是 false，不是系统执行错误。

### 2.6 输出和 filter 衔接

check 输出与输入保持同形：

~~~json
[
  {
    "id": "1",
    "email": "user@example.com",
    "__check_rule_result": true,
    "__check_rule_result_msg": ""
  },
  {
    "id": "2",
    "email": "bad-value",
    "__check_rule_result": false,
    "__check_rule_result_msg": "邮箱格式不正确"
  }
]
~~~

filter 示例：

~~~json
{
  "data": {
    "__type__": "variable",
    "value": "checkNode"
  },
  "filters": [
    {
      "filter": "__check_rule_result == true",
      "description": "只保留校验通过的数据"
    }
  ]
}
~~~

## 3. desensitize：增强策略输入灵活性

### 3.1 保留原有安全目标

desensitize 的目标是覆盖敏感信息，避免后续节点和 results 输出原始值。

因此：

- 保留 targetData leftValue；
- 策略完全由运行时 policies 输入决定；
- 输出与 targetData 类型一致；
- 不增加 data、errors、summary envelope；
- 不提供发生错误后携带原值继续执行的模式；
- 不在日志和异常中序列化 targetData。

### 3.2 参数

~~~json
{
  "targetData": {
    "__type__": "leftValue",
    "value": "filterNode"
  },
  "policies": {
    "__type__": "variable",
    "value": "policyQuery"
  }
}
~~~

策略数组：

~~~json
[
  { "field": "phone", "rule": "phone", "params": {} },
  { "field": "idCard", "rule": "id_card", "params": {} },
  { "field": "email", "rule": "email", "params": {} }
]
~~~

只保留两个业务参数：

| 参数 | 必填 | 说明 |
| --- | --- | --- |
| targetData | 是 | 需要覆盖敏感值的数据，必须为 leftValue |
| policies | 是 | 完整策略数组，可来自项目数据库或内联数据 |

不增加 policySource、copyMode 和 continue 策略。输入存在即启用。

### 3.3 策略模型

~~~text
DesensitizePolicy:
field, rule, params, version
~~~

第一阶段复用现有固定遮蔽规则：

~~~text
chinese_name, id_card, phone, address,
email, bank_card, account, password
~~~

hash、tokenize、encrypt 涉及密钥和可逆性，后续作为独立的数据保护策略设计。

### 3.4 预计算和失败关闭

第一阶段只校验并计算，不修改 targetData：

1. policies 必须是合法数组；
2. field、rule、params 必须符合规则定义；
3. 未知规则直接失败；
4. 策略字段在整个数据集中从未出现时视为配置错误；
5. 单条记录字段缺失或值为 null 时跳过；
6. 非空值类型无法处理时失败；
7. 为每个字段计算脱敏值，只暂存字段位置和脱敏值。

第二阶段才统一覆盖目标字段：

1. 只修改策略明确指定的字段；
2. 不增加辅助字段；
3. 不保留额外原值副本；
4. 输出同一个 targetData；
5. 不可预见错误立即终止流程，不发布部分脱敏节点结果。

### 3.5 输出形态和安全边界

| 输入 | 输出 |
| --- | --- |
| JSONObject 或 Map | 同一个 JSONObject 或 Map |
| JSONArray | 同一个 JSONArray |
| List | 同一个 List |

leftValue 能降低后续误用目标变量原值的风险，但不能保证物理内存擦除，也不能清除节点执行前已经创建的别名。

还需要：

- Gateway 明确提示“会覆盖目标数据”；
- results 节点检查已知敏感上游路径；
- 流程作者只输出 desensitize 之后的数据；
- 并行分支需要保留原值时必须显式深复制并限制该副本的输出权限。

## 4. query：整理元数据对象查询而非批处理

### 4.1 现有能力判断

MetadataQueryOperation 当前已经具备：

- queryType=get 返回一个 Map；
- queryType=list 返回 JSONArray；
- isReturnPageInfo=true 时返回 objList 和 pageDesc；
- withChildrenDeep 支持 get 模式级联；
- 元数据字段映射、数据权限和普通分页。

需要改进的是参数边界、关系选择和输出一致性，不是增加大数据批处理。

### 4.2 参数契约

~~~json
{
  "tableId": "meta-table-id",
  "queryType": "get",
  "queryParams": {
    "__type__": "list-as-map",
    "value": []
  },
  "withChildrenDeep": 1
}
~~~

列表模式：

~~~json
{
  "tableId": "meta-table-id",
  "queryType": "list",
  "queryParams": {
    "__type__": "list-as-map",
    "value": []
  },
  "sort": "updateTime",
  "order": "desc",
  "isPaging": true,
  "pageNo": 1,
  "pageSize": 20,
  "isReturnPageInfo": false
}
~~~

| 参数 | 说明 |
| --- | --- |
| tableId | 元数据表 ID |
| queryType | get 或 list |
| queryParams | 结构化查询条件，不混入排序和分页 |
| isAppendRequestParams | 是否追加请求参数；仅 get 模式允许作为主键参数便捷输入 |
| sort | list 模式排序字段，使用元数据 propertyName |
| order | list 模式排序方向，asc 或 desc |
| isPaging | list 是否执行普通分页 |
| pageNo、pageSize | isPaging=true 时有效 |
| isReturnPageInfo | 是否返回 PageQueryResult，仅分页列表有效，默认 false |
| withChildrenDeep | get 的深度级联模式，默认 1 |
| relations | get 的精确关系路径模式 |

删除 query 内置 desensitize。需要脱敏时显式连接 desensitize 节点。

isAppendRequestParams 保留为 get 详情查询的便捷参数来源；list 模式禁止开启，列表过滤必须通过 queryParams 明确映射，避免请求字段意外进入查询条件。

### 4.3 withChildrenDeep 和 relations

两种级联方式都保留：

- withChildrenDeep：便捷深度模式；
- relations：精确路径模式，例如 items、items.details；
- relations=[]：只查询根对象；
- 两者同时配置：返回 RELATION_CONFIG_CONFLICT；
- 两者都省略：query 使用 withChildrenDeep=1；
- queryType=list 不允许级联配置。

正式默认值分开定义：query 的 withChildrenDeep=1；update 的 withChildrenDeep=0。现有 update Java 默认值 1 必须改为 0，Gateway update 默认值 0 保持。

isReturnPageInfo 当前 Java 默认值为 false，而 Gateway query 契约出现过默认 true，正式契约统一为 false：默认只返回对象数据，需要分页信息时显式开启。

### 4.4 输出模式

#### get：直接返回对象

~~~json
{
  "userCode": "U001",
  "userName": "张三",
  "items": []
}
~~~

没有记录时返回 null，不增加 objList、pageDesc 或 OperationResult。

#### list，不返回分页信息：直接返回列表

isPaging=false 或 isPaging=true 且 isReturnPageInfo=false：

~~~json
[
  { "id": "1", "name": "数据标准A" },
  { "id": "2", "name": "数据标准B" }
]
~~~

#### list，返回分页信息：PageQueryResult

~~~json
{
  "objList": [
    { "id": "1", "name": "数据标准A" }
  ],
  "pageDesc": {
    "pageNo": 1,
    "pageSize": 20,
    "totalRows": 126
  }
}
~~~

isReturnPageInfo=false 时不执行 count 查询。

### 4.5 实现要求

1. 新增显式 isPaging，区分不分页和只返回当前页列表；
2. isPaging=false 使用 PageDesc.createNotPaging，并受平台普通查询最大行数限制；
3. isPaging=true 使用明确的 pageNo 和 pageSize；
4. 使用 PageQueryResult.OBJECT_LIST_LABEL 和 PAGE_INFO_LABEL，禁止硬编码另一套字段名；
5. queryType=get 保持 Map 或 null；
6. queryType=list 保持 JSONArray 或 PageQueryResult；
7. pageNo、pageSize、sort 和 order 不再从 queryParams 隐式读取；
8. isAppendRequestParams 只允许 get 使用；
9. 关系配置只在 get 生效；
10. DataResourceAccessGuard 在查询前检查资源和只读授权；
11. 不在节点数据集中追加统计和执行错误对象。

## 5. update：保留元数据语义并可靠回填主键

### 5.1 现有能力判断

MetadataUpdateOperation 和 MetaObjectServiceImpl 已经支持：

- new、update、delete、merge、softDelete、updateWithVersion；
- withChildrenDeep 级联；
- 元数据字段类型转换和自动字段；
- MetaTable.hasGeneratedKeys 检测自增长主键；
- saveNewObjectAndFetchGeneratedKeys 获取数据库生成主键；
- 将生成主键写回输入 Map 的元数据 propertyName。

当前真实问题包括：

- 多个根对象循环写入时反复 putDataSet，最终只保留最后一个对象；
- 输入单对象和输入数组的输出形态没有正式约定；
- 根对象和子对象生成主键的回填没有验收标准；
- 无当前用户时 extParams 构造需要空 Map；
- updateWithVersion 当前先查后改，不是数据库原子条件更新；
- relations 路径模式尚未实现。

### 5.2 参数

~~~json
{
  "tableId": "meta-table-id",
  "updateType": "new",
  "data": {
    "__type__": "variable",
    "value": "newObject"
  },
  "withChildrenDeep": 1,
  "validateOnly": false
}
~~~

精确关系模式：

~~~json
{
  "tableId": "meta-table-id",
  "updateType": "update",
  "data": {
    "__type__": "variable",
    "value": "businessObject"
  },
  "relations": ["items", "attachments"],
  "validateOnly": false
}
~~~

| 参数 | 说明 |
| --- | --- |
| tableId | 元数据表 ID |
| updateType | new、update、delete、merge、softDelete、updateWithVersion |
| data | 一个业务对象或少量对象数组 |
| withChildrenDeep | 深度级联模式，默认 0；需要级联更新时必须显式配置 |
| relations | 精确关系路径模式，空数组只处理根对象 |
| validateOnly | 只校验，不执行写入 |

不增加 batchSize、部分提交和 continue。大量扁平数据写入使用 sqlWrite。

### 5.3 输出和主键回填

update 节点输出与 data 输入保持同形：

| 输入 | 输出 |
| --- | --- |
| 一个 Map | 同一个 Map |
| JSONArray | 同一个 JSONArray |
| List | 同一个 List |

new 或 merge 走插入分支时：

1. UUID、序列、Snowflake、公式等元数据生成规则先写回对象；
2. 根据 MetaTable.hasGeneratedKeys 判断数据库自增长主键；
3. 使用 Statement.RETURN_GENERATED_KEYS 或现有 DAO 方法获取数据库主键；
4. 使用 MetaColumn.propertyName 写回原对象；
5. 级联子对象生成主键时写回对应子对象；
6. 节点输出完整输入对象或完整输入数组，不再只返回最后一条；
7. 数据库插入成功并取得主键后立即写回，后续节点可以在同一流程事务中引用；
8. 如果流程随后回滚，内存中的主键值不代表记录已经持久化，对外结果必须按流程失败处理；
9. 元数据声明有生成主键但 JDBC 未返回时，写入视为失败，不能静默返回无主键对象。

单对象示例：

~~~json
{
  "name": "新建质量任务",
  "taskId": 10241
}
~~~

数组示例：

~~~json
[
  { "name": "任务A", "taskId": 10241 },
  { "name": "任务B", "taskId": 10242 }
]
~~~

update、delete、softDelete 不生成新主键，输出仍保留输入对象，供后续节点使用其主键和业务字段。

### 5.4 事务和级联

- update 始终加入 DDE 流程事务；
- 任一根对象或关联对象失败，当前流程事务回滚；
- withChildrenDeep 和 relations 二选一；
- 两者都省略时 update 不处理子关系；
- 关系不存在、无权限或循环时在写入前失败；
- validateOnly 不通过执行后回滚模拟；
- updateWithVersion 使用 where pk and version=expectedVersion；
- 影响行数为 0 返回 VERSION_CONFLICT。

### 5.5 实现要求

1. 保留输入顶层形态，内部可以转换为 List 迭代，但不能用转换结果替换输出类型；
2. 处理全部对象后一次 putDataSet(nodeId, originalData)；
3. 增加根对象和子对象生成主键回填测试；
4. extParams 在无当前用户时使用空 Map；
5. 实现 relations 路径解析；
6. 修复原子版本更新；
7. 保持字段名使用 MetaColumn.propertyName；
8. ResponseData 记录成功对象数和错误状态，节点数据集只保存对象数据。

## 6. sqlQuery：在现有返回模式上增加批读取能力

### 6.1 现有能力判断

QuerySqlOperation 已经支持：

- firstRowAsObject 返回第一行对象；
- isPaging、pageNo、pageSize；
- isReturnPageInfo 控制 PageQueryResult；
- offlineFile 输出 CSV、JSON 或 Excel；
- 参数驱动 SQL、命名参数和数据权限；
- 不返回分页信息时直接返回 JSONArray。

本阶段重点是把现有分页能力正式定义为可编排的批读取协议，并修复安全和资源边界。

### 6.2 参数

~~~json
{
  "databaseId": "data-service-id",
  "querySql": "select ... where status=:status order by id",
  "queryParams": {
    "__type__": "list-as-map",
    "value": []
  },
  "isAppendRequestParams": false,
  "firstRowAsObject": false,
  "offlineFile": false,
  "isPaging": true,
  "pageNo": 1,
  "pageSize": 1000,
  "isReturnPageInfo": false,
  "fetchSize": 1000,
  "limit": 100000,
  "timeoutSeconds": 60,
  "runTag": "extract-001"
}
~~~

| 参数 | 说明 |
| --- | --- |
| databaseId | 数据源 ID |
| querySql | 单条参数化只读 SQL |
| queryParams | 唯一 SQL 参数 Map |
| isAppendRequestParams | 是否把请求参数追加到参数 Map，默认 false |
| firstRowAsObject | 只返回第一行对象 |
| offlineFile | 流式输出文件 |
| offlineFileFormat | csv、json、excel |
| isPaging | 是否按页读取 |
| pageNo、pageSize | 当前读取批次，pageSize 即读取批大小 |
| isReturnPageInfo | 是否返回 objList 和 pageDesc |
| fetchSize | JDBC ResultSet 提示 |
| limit | 单次节点允许读取的最大行数 |
| timeoutSeconds | JDBC 查询超时 |
| runTag | 运行批次标识，只写日志和 ResponseData |

互斥规则：

- firstRowAsObject 与 isPaging、offlineFile 互斥；
- offlineFile 与 isPaging 互斥；
- isReturnPageInfo=true 必须同时 isPaging=true；
- pageSize 必须在平台上限内。

### 6.3 批读取协议

sqlQuery 不新增 batchNo 和 batchSize，直接复用 PageDesc 语义：

~~~text
pageNo   = 当前批次序号
pageSize = 每批记录数
~~~

流程循环：

1. pageNo 从 1 开始；
2. 执行 sqlQuery；
3. 处理当前返回列表；
4. 返回数量等于 pageSize 时 pageNo 加 1；
5. 返回数量小于 pageSize 时结束。

如果 isReturnPageInfo=true，也可以根据 pageDesc.totalRows 计算是否结束。

分批 SQL 必须提供稳定 order by，最好包含唯一键。对数据持续变化或超大偏移量场景，项目 SQL 应显式使用唯一业务键游标，或者使用 offlineFile。

### 6.4 输出模式

#### 第一行对象

firstRowAsObject=true：

~~~json
{
  "id": "1",
  "name": "规则A"
}
~~~

无结果返回 null。

#### 原始列表

不分页，或分页但 isReturnPageInfo=false：

~~~json
[
  { "id": "1" },
  { "id": "2" }
]
~~~

#### PageQueryResult

isPaging=true 且 isReturnPageInfo=true：

~~~json
{
  "objList": [
    { "id": "1" },
    { "id": "2" }
  ],
  "pageDesc": {
    "pageNo": 1,
    "pageSize": 1000,
    "totalRows": 10000
  }
}
~~~

#### FileDataSet

offlineFile=true 时返回现有 FileDataSet，不再包一层 data。

### 6.5 SQL 安全和资源

1. 只允许单条 SELECT；
2. 拒绝 DML、DDL、多语句和注释绕过；
3. 所有值使用命名参数；
4. 删除 extraFilters 加 condition 的原始 SQL 拼接；
5. 数据范围使用明确权限锚点；
6. Statement、ResultSet 和文件使用 try-with-resources；
7. 设置 fetchSize 和 timeoutSeconds；
8. 达到 limit 时停止并在 ResponseData 或日志标记 truncated；
9. isReturnPageInfo=false 时不执行 count；
10. pageNo 和 pageSize 直接读取顶层参数，不要求在 queryParams 中重复配置；
11. isAppendRequestParams 只追加参数值，不能改变 SQL 结构；
12. Excel 超过格式上限时拒绝并提示 CSV。

## 7. sqlWrite：增加明确的 JDBC batch 能力

### 7.1 现有能力判断

WriteSqlOperation 已经具备：

- insert、update、merge、insertIgnore；
- fieldMap 字段映射和类型转换；
- saveAsWhole 批量路径和逐条路径；
- Statement.RETURN_GENERATED_KEYS；
- resultTag、resultMsgTag 行级状态；
- 写入后把 optData 保存为节点数据集。

需要改进：

- INT_BATCH_NUM=1000 是硬编码；
- saveAsWhole 同时混合批执行和错误语义；
- merge 批路径逐行 select count，存在 N+1；
- 批异常定位和生成键顺序需要明确；
- 输入单对象时当前输出会被统一转成 List；
- 事务边界和错误策略不够清晰。

### 7.2 参数

~~~json
{
  "tableId": "meta-table-id",
  "writeType": "insert",
  "data": {
    "__type__": "variable",
    "value": "desensitizeNode"
  },
  "fieldMap": {
    "__type__": "list-as-map",
    "value": []
  },
  "batchSize": 1000,
  "transactionMode": "flow",
  "errorPolicy": "stop",
  "resultTag": "__rmdb_writer_result",
  "resultMsgTag": "__rmdb_writer_result_msg",
  "validateOnly": false
}
~~~

| 参数 | 说明 |
| --- | --- |
| tableId | 目标元数据表 |
| writeType | insert、update、merge、insertIgnore |
| data | 一个对象或对象数组 |
| fieldMap | 目标元数据 propertyName 到输入表达式的映射 |
| batchSize | JDBC batch 大小，默认 1000 |
| transactionMode | flow 或 batch |
| errorPolicy | stop 或 continue |
| resultTag | continue 时的行级成功标记 |
| resultMsgTag | continue 时的安全错误消息 |
| validateOnly | 只校验，不执行 SQL |

不用 fieldMappings 再创造一个和现有 fieldMap 重复的参数名。

删除 saveAsWhole，用 batchSize、transactionMode 和 errorPolicy 分别表达批大小、提交边界和错误行为。

### 7.3 合法事务组合

| transactionMode | errorPolicy | 语义 |
| --- | --- | --- |
| flow | stop | 全部批次加入 DDE 流程事务，任一错误整体回滚 |
| batch | stop | 当前失败批回滚，已提交批保留，随后停止 |
| batch | continue | 当前失败批回滚并标记，继续后续批次 |

flow 与 continue 组合非法。需要逐条隔离时设置 batchSize=1。

### 7.4 输出和批处理状态

sqlWrite 节点数据集保持 data 输入形态：

| 输入 | 输出 |
| --- | --- |
| Map | 同一个 Map |
| JSONArray | 同一个 JSONArray |
| List | 同一个 List |

insert 或 merge 插入分支生成自增长主键时，主键写回原记录的元数据 propertyName。

errorPolicy=continue 时，在原记录上追加 resultTag 和 resultMsgTag，后续可用 filter 筛选成功或失败记录。

节点数据集不包 OperationResult。批处理统计放在 ResponseData.data 中：

~~~json
{
  "success": 980,
  "error": 20,
  "inputCount": 1000,
  "committedBatchCount": 1,
  "insertedCount": 900,
  "updatedCount": 80,
  "skippedCount": 0,
  "truncated": false
}
~~~

流程需要读取统计时使用 __last_return.data；业务数据仍直接引用 sqlWriteNode。

### 7.5 生成主键

1. MetaTable.hasGeneratedKeys=true 时使用 RETURN_GENERATED_KEYS；
2. 按 MetaColumn.propertyName 回填；
3. 生成键数量必须与成功插入记录数相同；
4. 驱动能保证生成键顺序时才能批量按序回填；
5. 驱动不能可靠返回批量生成键时，自动降级为逐条插入或使用数据库方言 returning；
6. 不允许成功写入但静默遗漏调用方需要的生成主键；
7. update 和 insertIgnore 跳过分支不生成新主键。

### 7.6 upsert 和错误定位

不保留逐行 select count：

- 优先使用数据库方言原生 upsert 或 merge；
- 不支持原生语法时，按当前批次主键集合一次查询；
- 将批次拆成 insert 和 update 两个 JDBC batch；
- insertIgnore 使用方言或批量已存在键集合；
- BatchUpdateException.updateCounts 只在驱动信息可靠时定位失败行；
- continue 时允许失败批最多降级一次为逐行定位，避免递归拆分。

### 7.7 实现要求

1. batchSize 替代 INT_BATCH_NUM；
2. 保留 originalData 作为节点输出，内部 List 只用于迭代；
3. fieldMap 目标字段必须属于 MetaTable；
4. 当前批次全部映射和类型校验成功后再执行；
5. validateOnly 不执行 SQL；
6. 错误消息不包含整行敏感数据；
7. 修复 executeBatchAndFetchIds 中重复调用 fetchObjectsId 的问题；
8. DataResourceAccessGuard 检查写权限；
9. ResponseData 返回批统计，节点数据集返回业务数据。

## 8. 公共实现和 Gateway 调整

### 8.1 公共能力而非公共输出

新增或整理：

~~~text
dde/engine/bizopt/support/
├── DataResourceAccessGuard.java
├── MutableDataTarget.java
├── BatchExecutionSummary.java
└── SafeOperationMessage.java
~~~

- DataResourceAccessGuard：query、update、sqlQuery、sqlWrite 共用资源权限；
- MutableDataTarget：check、desensitize 解析 leftValue 并发布同形输出；
- BatchExecutionSummary：sqlWrite 的 ResponseData 状态，不是节点数据 envelope；
- SafeOperationMessage：避免错误日志携带敏感原值。

不新增六节点公共 OperationResult。

### 8.2 check 支持类

~~~text
dde/engine/bizopt/logic/check/
├── CheckRuleSpec.java
├── CheckRuleResolver.java
├── PlatformRuleProvider.java
├── MetadataRuleProvider.java
├── InputRuleProvider.java
└── CheckAnnotator.java
~~~

### 8.3 desensitize 支持类

~~~text
dde/engine/bizopt/logic/desensitize/
├── DesensitizePolicy.java
├── DesensitizePolicyResolver.java
├── DesensitizePreflight.java
└── DesensitizeInPlaceExecutor.java
~~~

### 8.4 query 和 update 支持类

~~~text
dde/engine/bizopt/data/support/
├── QueryOutputResolver.java
├── RelationSelection.java
├── RelationSelectionResolver.java
└── GeneratedKeySynchronizer.java
~~~

QueryOutputResolver 只允许以下输出：

~~~text
Object | JSONArray | PageQueryResult | FileDataSet
~~~

GeneratedKeySynchronizer 统一根对象和级联子对象主键回填检查。

### 8.5 sqlQuery 和 sqlWrite 支持类

~~~text
dde/engine/bizopt/data/support/
├── SqlReadOptions.java
├── SqlReadExecutor.java
├── SqlBatchOptions.java
├── SqlBatchWriter.java
└── SqlDialectUpsert.java
~~~

### 8.6 Gateway 契约

同步修改：

~~~text
packages/schema/contracts/gateway/nodes/check.ts
packages/schema/contracts/gateway/nodes/desensitize.ts
packages/schema/contracts/gateway/nodes/query.ts
packages/schema/contracts/gateway/nodes/update.ts
packages/schema/contracts/gateway/nodes/sql-query.ts
packages/schema/contracts/gateway/nodes/sql-write.ts
packages/schema/contracts/gateway/fixtures/nodeCallParams/*.json
packages/schema/contracts/gateway/index.test.ts
document/ai-prompt/template/optNodeList.json
document/help-doc/chapter4-optflow/4.5-data-nodes.md
document/help-doc/chapter4-optflow/4.6-transform-nodes.md
document/help-doc/chapter1-resource/1.3-check-rule.md
~~~

Gateway 输出类型根据配置解析：

| 节点配置 | 输出类型 |
| --- | --- |
| queryType=get | object |
| queryType=list、isReturnPageInfo=false | array |
| queryType=list、isReturnPageInfo=true | PageQueryResult |
| sqlQuery、firstRowAsObject=true | object |
| sqlQuery、offlineFile=true | file |
| sqlQuery、isReturnPageInfo=false | array |
| sqlQuery、isReturnPageInfo=true | PageQueryResult |
| update、sqlWrite、check、desensitize | 与输入数据形态一致 |

Setter 约定：

| 参数 | Setter |
| --- | --- |
| targetData | leftValue，明确提示修改目标 |
| rules、policies、data | typed value |
| platformRules、relations | structured list |
| metadataTableIds、tableId、databaseId | command enum |
| queryParams、fieldMap | mapTable |
| isPaging、isReturnPageInfo、firstRowAsObject、offlineFile | boolean |
| pageNo、pageSize、batchSize、limit、fetchSize | number |
| queryType、updateType、writeType、transactionMode、errorPolicy | enum |

## 9. 详细实施计划

### 9.1 阶段 A：冻结六个独立契约

1. 不再定义公共 OperationResult JSON Schema；
2. 固定 query 和 sqlQuery 的四类输出；
3. 固定 PageQueryResult 的 objList、pageDesc 字段；
4. 固定 update、sqlWrite 的输入同形输出；
5. 固定 check、desensitize 的 leftValue 和同形输出；
6. 固定参数默认值、互斥规则和数量上限；
7. 检查 Java、TypeScript、fixture 和帮助文档字段一致性。

### 9.2 阶段 B：check 规则输入

1. 实现 CheckRuleSpec；
2. 实现平台、元数据和输入规则 Provider；
3. 实现 current 加 system 的规则查询；
4. 规则全量预检查；
5. 计算后统一追加结果字段；
6. 输出标注后的 targetData；
7. 增加 check 到 filter 联调测试。

### 9.3 阶段 C：desensitize 策略输入

1. 实现 policies typed value；
2. 策略和数据类型全量预检查；
3. 计算全部脱敏值；
4. 预计算成功后统一覆盖；
5. 输出同一个 targetData；
6. 增加日志和 results 敏感路径检查。

### 9.4 阶段 D：query 输出和关系

1. 保留 get 的对象输出；
2. 增加显式 isPaging；
3. 保留列表原始数组输出；
4. PageQueryResult 只使用 objList、pageDesc；
5. isReturnPageInfo=false 不执行 count；
6. 保留 withChildrenDeep；
7. 新增 relations；
8. 删除 query 内置脱敏和自动请求参数混入。

### 9.5 阶段 E：update 主键和事务

1. 保持输入输出形态；
2. 修复多对象只返回最后一条；
3. 验证根对象自增主键回填；
4. 验证级联子对象主键回填；
5. 无用户 extParams 使用空 Map；
6. 实现 relations；
7. updateWithVersion 改为原子条件更新；
8. validateOnly 不执行数据库写入。

### 9.6 阶段 F：sqlQuery 批读取

1. 将 isPaging、pageNo、pageSize 定义为批读取协议；
2. 保留 firstRowAsObject；
3. 保留 isReturnPageInfo 对原始列表和 PageQueryResult 的选择；
4. 保留 offlineFile 流式输出；
5. 增加只读 SQL 校验；
6. 增加 fetchSize、limit 和 timeoutSeconds；
7. 删除不安全的 extraFilters 拼接；
8. 验证稳定排序和资源释放。

### 9.7 阶段 G：sqlWrite JDBC batch

1. batchSize 参数化；
2. transactionMode 和 errorPolicy 解耦；
3. 实现 insert、update batch；
4. 实现方言 upsert 和 insertIgnore；
5. 修复生成主键批量回填；
6. 保持原始输入形态输出；
7. continue 模式追加行状态；
8. ResponseData 返回批统计；
9. 删除逐行存在性查询。

### 9.8 阶段 H：发布前清理

1. 删除或重建开发期旧 API 和 fixture；
2. 不开发旧参数转换器；
3. 更新 AI 组件描述；
4. 更新正式帮助文档；
5. 完成 H2 和目标数据库集成测试；
6. 完成 1 万、10 万、100 万行性能基线。

## 10. 测试与验收

### 10.1 check

| 场景 | 验收 |
| --- | --- |
| 当前租户规则 | 可执行 |
| system 公共规则 | 普通租户可执行但不能管理 |
| 其他普通租户规则 | 即使知道 ID 也拒绝 |
| 项目输入规则 | 可直接使用项目查询结果 |
| 配置错误 | 修改任何记录前失败 |
| 数据不通过 | 原记录结果字段为 false |
| filter 衔接 | 能筛选通过和不通过子集 |
| 输出类型 | 与 targetData 一致 |

### 10.2 desensitize

| 场景 | 验收 |
| --- | --- |
| 项目输入策略 | 可直接使用项目查询结果 |
| 八种现有规则 | 输出符合定义 |
| 未知规则 | 修改前失败 |
| 非法值类型 | 修改前失败 |
| 输出类型 | 与 targetData 一致 |
| 原地覆盖 | 目标敏感值被替换 |
| 日志和异常 | 不包含原始敏感值 |

### 10.3 query

| 场景 | 验收 |
| --- | --- |
| get 有数据 | 返回对象 |
| get 无数据 | 返回 null |
| list 不分页 | 返回数组 |
| list 分页、不返回页信息 | 返回当前页数组，不执行 count |
| list 分页、返回页信息 | 只有 objList 和 pageDesc |
| withChildrenDeep | 按深度级联 |
| relations | 只查询明确路径 |
| 两种级联同时出现 | 返回 RELATION_CONFIG_CONFLICT |

### 10.4 update

| 场景 | 验收 |
| --- | --- |
| 单对象 new | 输出对象并回填自增主键 |
| 多对象 new | 输出完整数组，每条主键正确 |
| 级联 new | 根对象和子对象主键都回填 |
| update 默认深度 | 未配置级联时只更新根对象 |
| update、delete、softDelete | 输出保持输入形态 |
| withChildrenDeep、relations | 两种模式均正确且互斥 |
| 版本更新 | 数据库原子判定冲突 |
| 任一对象失败 | 流程事务回滚 |

### 10.5 sqlQuery

| 场景 | 验收 |
| --- | --- |
| firstRowAsObject | 对象或 null |
| 普通查询 | 原始数组 |
| 分页无页信息 | 当前页数组，不执行 count |
| 分页有页信息 | objList 和 pageDesc |
| 多批循环 | 无重复、无漏行、资源释放 |
| offlineFile | 返回 FileDataSet |
| 非只读或多语句 | 拒绝 |
| limit、timeout | 生效并释放资源 |

### 10.6 sqlWrite

| 场景 | 验收 |
| --- | --- |
| 单对象输入 | 输出仍为对象 |
| 数组输入 | 输出仍为完整数组 |
| batch insert | 数量正确 |
| batch generated keys | 数量和记录映射正确 |
| flow、stop | 任一错误整体回滚 |
| batch、continue | 失败批标记并继续 |
| upsert | 无逐行 select count |
| ResponseData | 批统计准确 |
| 敏感错误 | 不序列化完整行 |

### 10.7 性能基线

- sqlQuery 使用 pageSize 1000 和 5000 的批读取吞吐；
- sqlQuery 10 万、100 万行的 offlineFile 内存曲线；
- check 规则数和记录数增长下的耗时；
- desensitize 预计算和原地覆盖耗时；
- sqlWrite 不同 batchSize 的 insert 和 upsert 吞吐；
- continue 模式少量错误和大量错误下的性能；
- 生成主键回填对批吞吐的影响。

## 11. 第一阶段完成定义

1. 六个节点不再被强制包装成公共 OperationResult；
2. query 和 sqlQuery 返回分页信息时统一使用 objList 和 pageDesc；
3. query 保留对象、原始列表和 PageQueryResult 三种明确输出；
4. sqlQuery 保留对象、原始列表、PageQueryResult 和 FileDataSet 输出；
5. isPaging 与 isReturnPageInfo 职责分离；
6. update 输出完整输入数据并可靠回填根对象和子对象生成主键；
7. sqlWrite 输出保持输入形态，并支持可靠 JDBC batch 和主键回填；
8. check 支持平台、元数据和项目输入规则，并继续为 filter 标注记录；
9. system 公共规则可以被所有普通租户执行但不能被其管理；
10. desensitize 完全由输入策略驱动并保持输入数据形态；
11. query、update 同时支持 withChildrenDeep 和 relations 两种互斥级联方式；
12. 只有 sqlQuery、sqlWrite 承担大数据批处理；
13. 所有治理业务数据由项目数据库保存，Locode 核心不增加治理业务表；
14. Gateway、Java、fixture、帮助文档和 AI 摘要字段一致。
