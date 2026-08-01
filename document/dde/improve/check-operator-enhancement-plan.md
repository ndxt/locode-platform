# Check 组件增强方案

> 状态：正式上线前的契约重设计评审稿，未实施代码改动
> 日期：2026-07-31
> 依据：data-governance-operators-plan.md、phase1-batch-operator-enhancement-plan.md
> 范围：DDE check 算子及其 Java、Gateway、fixture、帮助文档和测试契约
> 产品边界：Locode 仍是用于研发数据治理工具的智能低代码平台，不在平台库内建设数据治理业务模块

## 0. 方案结论

check 从“根据平台 ruleId 执行校验并返回失败记录数组”，改为：

~~~text
项目/平台/元数据规则输入
          +
     targetData
          ↓
       check
          ↓
与输入保持同形、追加校验标记的数据集
          +
独立的执行摘要（ResponseData）
~~~

改造后的 check 仍然是一个无领域状态的通用数据标注算子。它不创建质量任务、质量问题、资产或标准等治理对象；项目需要保存规则、运行批次和问题明细时，显式使用 query/sqlQuery、filter、map、sqlWrite 或工作流完成。

由于项目尚未正式上线，本方案不开发旧参数转换器，也不增加运行时兼容分支。Java、Gateway、fixture 和帮助文档一次性切换到新契约。

## 1. 改进的目标

### 1.1 规则从“平台引用”扩展为“运行时输入”

同一个算子应能消费三类规则：

| 规则来源 | 说明 | 典型使用场景 |
| --- | --- | --- |
| 平台规则 | 通过 ruleId 引用当前租户或 system 公共规则 | 复用平台通用邮箱、身份证号、手机号等规则 |
| 元数据字段规则 | 从 metadataTableIds 指定的表及字段读取 checkRuleId、checkRuleParams | 按项目数据模型自动执行字段约束 |
| 完整输入规则 | 由 query/sqlQuery/http/file 或内联参数提供规则数组 | 项目自定义的数据标准、质量规则、版本化规则 |

规则的保存、版本、审批、发布和停用由项目决定，check 只解析和执行，不把业务规则强制保存为平台规则。

### 1.2 保留数据标注语义，固定可组合输出

check 的职责是给原记录追加校验结果，供 filter、branch、desensitize、sqlWrite 等后续节点使用：

~~~text
原始数据
  → check：追加通过/失败和可选消息
  → filter：筛选通过或不通过子集
  → 项目自定义处理：入库、告警、整改、审批或统计
~~~

算子不删除记录，不把数据包装成 OperationResult，也不因为“只关心失败项”而改变节点数据集的顶层类型。输入是对象就输出对象，输入是数组或列表就输出同形数组或列表。

### 1.3 在修改数据前发现配置错误，并提供确定的失败策略

执行分为“解析/校验、计算、应用”三个阶段：

1. 解析三类规则来源，形成中性的 CheckRuleSpec；
2. 一次性校验租户范围、字段、规则 key、参数和受限公式；
3. 对全部记录先计算结果和安全消息，计算完成后再统一写入目标数据。

errorPolicy=stop 时，规则配置错误或规则执行异常立即失败，目标数据尚未被修改；errorPolicy=markFailed 时，仅将发生执行异常的记录标记为失败并继续处理。业务数据不符合规则属于正常的 false 结果，不应被当作系统异常。

### 1.4 让结果可解释、可审计但不泄露原始值

每条记录可获得布尔结果和消息；执行状态单独通过 ResponseData 返回输入数、通过数、失败数、规则级统计和错误状态。错误消息不得包含完整的 checkValue、身份证号、手机号等敏感原值。

需要形成质量问题、整改任务或审计记录时，由项目将失败子集和摘要写入自己的业务表；算子不直接创建任何治理领域对象。

### 1.5 强化租户和表达式安全

- 平台规则执行范围固定为当前租户和 system 公共租户；
- 普通租户可以执行 system 规则，但不能管理 system 规则；
- 不允许通过规则 ID 访问其他普通租户规则；
- topUnit 从 DataOptContext 获取，节点参数不能覆盖；
- 规则公式继续使用受限 VariableFormula，禁止 Java、文件、网络、反射、进程和平台密钥访问；
- 日志、异常、ResponseData 和可选追踪信息不得序列化完整目标数据。

### 1.6 明确处理边界

check 只处理调用方通过 targetData 传入的数据，不负责查询数据库、分页或提交事务。大数据量由上游 sqlQuery(isPaging=true) 或离线文件分批提供，批次边界由流程编排决定。

## 2. 改进后的好处及对数据治理的提升

### 2.1 直接收益

| 改进点 | 改进后的好处 | 对数据治理能力的提升 |
| --- | --- | --- |
| 规则可由数据集输入 | 项目可以从自己的规则表、接口或文件读取规则，不必把业务标准迁入平台规则表 | 规则可按项目模型版本化、审批和发布，避免平台规则仓库成为隐含治理中心 |
| 记录与输入同形输出 | 后续节点直接引用 checkNode，不需要从错误 envelope 中重新取原记录 | 通过/失败数据能自然进入质量结果、问题单、整改流程和统计看板 |
| 规则消息和执行摘要分离 | 业务数据保持干净，运行统计可独立读取 | 可按规则统计命中率、失败率和处理量，支持质量趋势和责任闭环 |
| 全量预检查和失败关闭 | 配置错误不会先修改一部分记录；异常行可选择停止或标失败 | 质量规则变更更可控，避免产生无法解释的部分结果 |
| 规则级可解释性 | 每条记录保留结果和安全原因，失败记录可由 filter 得到 | 业务人员能定位字段和规则，支持整改、复核和审计 |
| current/system 租户隔离 | 公共规则可复用，其他租户规则不可越权读取 | 既支持跨项目复用通用质量规则，又满足多租户数据隔离 |
| 规则公式受限 | 规则作者不能借公式执行任意代码或访问外部资源 | 降低质量检查链路中的代码执行、数据外泄和越权风险 |
| 上游负责批处理 | check 不隐式加载大表，能与 SQL 分页和离线文件组合 | 支持百万级数据质量检查，控制 JVM 内存和单次运行成本 |
| 不写平台治理表 | 算子可以服务质量、标准、目录、迁移和一般业务 | Locode 保持低代码研发平台定位，项目可以自由设计治理数据模型 |

### 2.2 对典型治理闭环的支持

#### 数据质量检查与整改

~~~text
[query 项目质量规则]
             ┐
[sqlQuery 待检数据，按页读取] → [check]
                                  ├─ 通过/失败标记
                                  └─ 安全失败消息
                                      ↓
                                [filter 失败数据]
                                      ↓
                         [sqlWrite 项目质量结果/问题表]
                                      ↓
                              [createFlow 整改流程]
~~~

项目可以自定义 dg_quality_rule、dg_quality_run、dg_quality_issue 等表，check 不依赖这些表名。

#### 数据标准落地

项目将标准、码值和规则作为数据读取后传给 check，可以在导入、交换、迁移和接口适配流程中复用同一套校验逻辑；规则变更不需要修改算子实现。

#### 元数据驱动检查

指定 metadataTableIds 后，算子读取字段上配置的规则，能够随着项目表结构发布自动覆盖新增字段；结果仍回到原始记录，不把元数据表转换成平台质量报告。

#### 非治理场景复用

相同算子也可用于接口入参校验、订单导入校验、迁移前置校验和名单核验。若算子只能处理某个 dg_* 表或固定的治理术语，即视为抽象失败。

## 3. 和现在对比有哪些差异

### 3.1 当前实现事实

当前 CheckRuleOperation 的主要行为如下：

1. 从 checkRules 读取 {checkField, ruleId, params}；
2. 从 ruleRefTableMate 读取元数据表字段规则并追加到 checkRules；
3. 通过 listRulesByIds 查询平台 DataCheckRule；
4. 对 targetData 中的对象逐条执行规则；
5. 可选地把布尔值和错误消息写回原对象；
6. 无论是否追加字段，节点数据集都保存 errorDataList，即失败规则与记录组合的包装数组。一个记录违反多个规则时会产生多项；每项包含 data、ruleId、ruleName、checkField、checkValue、errorMsg；
7. ResponseData 以 errorDataList 的数量作为返回计数，这个数量实际是失败规则-记录组合数，不能表达输入数、通过数和按规则统计；
8. 历史版本类注释中的参数名曾写作 data；当前运行代码通过 getLeftValue(..., "targetData") 读取目标数据，Gateway 契约也使用 targetData，类注释已按此统一。正式契约保持 targetData，不再引入 data 别名。

这会造成：通过记录从节点输出中消失、后续节点需要解包 data、输入规则无法直接来自项目数据库、错误结果可能携带敏感原值，以及通过规则 ID 读取其他租户规则的越权风险。

### 3.2 差异总表

| 对比项 | 当前版本 | 改进后 |
| --- | --- | --- |
| 算子定位 | 平台规则引用 + 失败记录提取 | 通用规则驱动的数据标注 |
| 规则参数 | checkRules，每项必须有平台 ruleId；元数据规则用 ruleRefTableMate | platformRules、metadataTableIds、rules 三种来源，规则可由运行时数据集提供 |
| 规则模型 | 以 DataCheckRule 平台 PO 为中心 | 统一为中性 CheckRuleSpec；DataCheckRule 只是平台 Provider 的一种存储实现 |
| 项目自定义规则 | 不能直接把项目规则表结果作为完整规则输入 | rules 可引用 query/sqlQuery/http/file 的规则数组或少量内联规则 |
| 租户校验 | listRulesByIds 按 ID 查询，算子层没有 current/system 执行范围约束 | 普通租户只可执行本租户和 system 规则；system 只能执行自身规则；重复 key 直接报错 |
| 目标数据 | 注释曾写 data/variable；当前实际运行参数为 targetData，输出会脱离目标数据形态 | 保留 targetData 及其 leftValue 数据引用语义，并保持对象、JSONArray、List 的顶层形态 |
| 默认追加结果 | appendResult 默认 false | appendResult 默认 true，仍可显式关闭 |
| 失败记录 | 失败记录被包装为 [{data, ruleId, ...}]，通过记录不在输出中 | 原记录全部保留；通过/失败通过结果字段区分，失败子集由 filter 获取 |
| 错误明细 | 每条规则失败都输出 checkValue，可能暴露敏感值 | 记录上追加安全消息；摘要放在 ResponseData，不输出原始 checkValue |
| 执行异常 | 缺少规则、重复定义或公式错误可能在遍历中才暴露，且没有统一策略 | 全量预检查；stop 或 markFailed 明确区分系统错误与业务不通过 |
| 空值语义 | 调用固定 nullAsTrue=false，无法逐规则表达 | 每条 CheckRuleSpec 支持 nullAsPass，默认 false |
| 规则类型 | 主要依赖平台公式和少量扩展函数 | 支持必填、长度、范围、正则、枚举、表达式、跨字段等通用规则；跨记录上下文必须由输入显式提供 |
| 输出数据集 | 始终为失败包装数组，和输入类型无关 | 与 targetData 同形的标注数据集 |
| 执行状态 | 只有粗粒度成功计数 | ResponseData 可包含输入数、输出数、通过数、失败数、规则级统计和异常状态 |
| 持久化 | 平台规则是主要规则存储，算子没有项目规则输入边界 | 规则、质量运行和问题明细由项目显式持久化，算子无治理领域状态 |
| 大数据处理 | check 自身没有分页协议，容易被误用为大表读取工具 | 不增加分页；与上游 SQL 分批、离线文件组合，单批内存边界可控 |
| 安全日志 | 错误输出含原始 checkValue | 错误、日志、追踪和摘要均不得含完整目标数据或敏感原值 |
| Gateway 输出类型 | 固定声明 array，不能反映对象输入 | 输出声明为“与 targetData 同形”，Setter 明确 leftValue 和覆盖语义 |

## 4. 改造后输入（配置）和输出与原版的差异

### 4.1 原版输入

原版典型配置如下：

~~~json
{
  "targetData": {
    "__type__": "leftValue",
    "value": "sqlQueryNode"
  },
  "appendResult": false,
  "resultFieldName": "__check_rule_result",
  "appendMsg": true,
  "msgFieldName": "__check_rule_result_msg",
  "ruleRefTableMate": ["meta-table-id"],
  "checkRules": [
    {
      "checkField": "email",
      "ruleId": "RULE_EMAIL",
      "params": {}
    }
  ]
}
~~~

原版的 checkRules 可以由常量、模板或变量传入，但其每项本质上仍是平台规则 ID 的引用；ruleRefTableMate 是按元数据字段规则补充规则的旧参数名。

### 4.2 新版输入契约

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

参数定义如下：

| 参数 | 必填 | 默认值 | 说明 |
| --- | --- | --- | --- |
| targetData | 是 | 无 | 待标注对象或集合，必须是 leftValue；支持 JSONObject/Map、JSONArray、List |
| platformRules | 否 | 空数组 | 平台规则引用数组；每项为 checkField、ruleId、params |
| metadataTableIds | 否 | 空数组 | 元数据表 ID 数组；从字段上的 checkRuleId、checkRuleParams 生成规则 |
| rules | 否 | 无 | 完整规则数组，可为内联值或 variable/template 等 typed value，通常来自项目数据库查询结果 |
| appendResult | 否 | true | 是否在每条原记录上追加布尔结果 |
| resultFieldName | 否 | __check_rule_result | 结果字段名；appendResult=true 时必须是非空合法字段名 |
| appendMsg | 否 | false | 是否追加规则失败消息 |
| msgFieldName | 否 | __check_rule_result_msg | 消息字段名；appendMsg=true 时必须是非空合法字段名 |
| errorPolicy | 否 | stop | 规则执行异常策略：stop 或 markFailed |

至少配置一种非空规则来源，appendResult 和 appendMsg 不能同时为 false。新版正式契约不再使用 checkRules、ruleRefTableMate、额外的 ruleSource 或 continue 参数；由于项目尚未上线，不开发旧参数兼容分支。

### 4.3 完整输入规则模型

rules 解析后的最小中性模型为 CheckRuleSpec：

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

模型字段：

| 字段 | 说明 |
| --- | --- |
| ruleKey | 规则稳定标识；同一次执行中重复出现时直接失败，不隐式覆盖 |
| ruleName | 展示和统计名称 |
| checkField | 当前记录待检查字段；跨字段规则可通过受限公式读取多个字段 |
| ruleFormula | 受限 VariableFormula；不得包含 Java、网络、文件、反射或进程调用 |
| params | 规则参数；值可为常量，字段引用使用既定表达式约定 |
| faultMessage | 不通过时的安全消息模板，不应插入完整原始值 |
| severity | 规则级严重程度，供项目统计和整改分流使用，不由平台解释治理等级 |
| nullAsPass | 当前字段为 null 时是否视为通过，默认 false |

规则可以表达必填、长度、范围、正则、枚举、表达式和跨字段校验。跨记录规则如需历史基线、聚合值或参考集合，必须作为上游输入或 params 显式提供，check 不进行隐式数据库查询。

### 4.4 规则解析与校验

执行前按以下顺序处理：

1. 解析 targetData，确认是可标注对象或集合且为 leftValue；
2. 读取 platformRules，按 ID 查询当前租户和 system 规则；
3. 读取 metadataTableIds，检查表访问权限，并从字段元数据生成规则引用；
4. 解析 rules typed value，确认结果是完整规则数组；
5. 将三类来源转换为 CheckRuleSpec，记录 source 和 sourceTenant 供摘要使用；
6. 检查规则 ID/key、字段名、公式、参数类型、结果字段冲突和规则数量上限；
7. 同一 ruleKey 出现多个定义时失败，不按来源顺序覆盖；
8. 所有检查通过后才开始遍历记录。

平台规则的执行租户范围固定如下：

| 当前租户 | 允许执行 |
| --- | --- |
| 普通租户 T1 | T1 和 system |
| system | 仅 system |

需要新增 listRulesByIdsForExecution(ruleIds, currentTopUnit)，不能继续直接使用不带租户条件的 listRulesByIds。system 规则可被普通租户复用，但规则管理权仍属于 system。

### 4.5 新版输出

#### 节点数据集输出

节点数据集不再包装成错误数组，而是与 targetData 保持同形：

| targetData 输入 | check 节点输出 |
| --- | --- |
| 一个 JSONObject/Map | 同一个对象，追加结果字段 |
| JSONArray | 同一个数组，数组内每条对象追加结果字段 |
| List | 同一个列表，列表内每条对象追加结果字段 |

示例：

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

check 不删除不通过记录。需要失败子集时显式连接 filter：

~~~json
{
  "data": {
    "__type__": "variable",
    "value": "checkNode"
  },
  "filters": [
    {
      "filter": "__check_rule_result == false",
      "description": "保留校验失败记录"
    }
  ]
}
~~~

#### 执行状态输出

节点数据集和执行状态分离。ResponseData 建议提供以下摘要（不改变业务数据集形态）：

~~~json
{
  "inputCount": 100,
  "outputCount": 100,
  "passedCount": 92,
  "failedCount": 8,
  "errorCount": 0,
  "ruleSummary": [
    {
      "ruleKey": "email-format-v1",
      "checkedCount": 100,
      "failedCount": 7
    }
  ]
}
~~~

流程可通过 __last_return.data 读取摘要；业务记录仍直接通过 checkNode 引用。运行摘要不写入 Locode 平台治理表。若项目需要逐规则问题明细，应利用标记后的记录、规则 key/消息字段及 filter 结果写入项目自定义表。

### 4.6 原版与新版输入输出示例对照

| 项目 | 原版 | 新版 |
| --- | --- | --- |
| 规则 | checkRules[].ruleId，规则定义在平台 | platformRules 可引用平台规则，或 rules 直接传项目完整规则 |
| 元数据引用 | ruleRefTableMate | metadataTableIds |
| 目标数据 | targetData（当前运行参数；旧注释曾写 data） | targetData（保留当前参数名和 leftValue 数据引用语义） |
| 执行结果 | 失败记录包装数组；通过记录丢失 | 全量原记录，追加布尔结果/消息 |
| 失败详情 | {data, ruleId, ruleName, checkField, checkValue, errorMsg} | 记录上的安全消息 + ResponseData 规则级摘要；不输出原始 checkValue |
| 后续筛选 | 直接消费错误数组，需解包 data | filter(checkNode) 按结果字段筛选 |
| 运行统计 | 无法区分处理、通过和失败数量 | inputCount/passedCount/failedCount/errorCount/ruleSummary |

## 5. 执行、安全与边界设计

### 5.1 计算后统一应用

对每条记录暂存“结果、消息、规则统计增量”，不得边计算边修改目标对象。stop 模式下任何规则解析或执行异常都不发布节点数据集；markFailed 模式只把对应记录计算为 false，消息使用固定安全文本，例如“规则执行失败”，不拼接原值和堆栈。

数据不通过是业务结果：

~~~text
规则返回 false  → 记录标记失败，可由 filter 分流
规则执行异常    → 按 errorPolicy stop/markFailed 处理
配置不合法       → 在修改目标数据前直接失败
~~~

### 5.2 可变目标和字段覆盖

targetData 继续作为数据集引用参数，并使用 leftValue 表达显式标注目标数据。check 只修改 appendResult、appendMsg 明确指定的字段，不创建原值副本；实现层应在 targetData 解析后对目标记录进行标注。Gateway 必须提示该节点会覆盖目标对象字段；并行分支若需要原值，流程作者须显式深复制。

### 5.3 规则公式和消息安全

- 公式只能访问当前记录、显式参数和受限扩展函数；
- 禁止通过公式读取任意 Bean、环境变量、文件、网络和数据库；
- faultMessage 模板只允许安全参数，不自动插入 checkValue；
- 规则错误、节点日志、ResponseData、__run_info 和 __node_trace 不序列化目标数据；
- 对规则数量、单批记录数量和消息长度设置平台上限，避免资源耗尽。

### 5.4 数据治理存储边界

check 不写入平台的 DataQualityRun、DataQualityIssue、DataStandard 等表。项目可按自己的模型显式持久化：

~~~text
[checkNode] → [filter 失败记录] → [map 装配项目字段] → [sqlWrite 项目质量问题表]
[__last_return.data] → [sqlWrite 项目质量运行摘要表]
~~~

规则输入也可以来自项目规则表，形成“项目管理规则、平台负责执行”的边界。

## 6. 后端、Gateway 和数据契约改造

### 6.1 后端实现

建议在现有中性包中拆分以下职责，不建立治理领域 PO：

~~~text
dde/engine/bizopt/logic/check/
├── CheckRuleSpec.java
├── CheckRuleResolver.java
├── PlatformRuleProvider.java
├── MetadataRuleProvider.java
├── InputRuleProvider.java
└── CheckAnnotator.java
~~~

CheckRuleOperation 只负责取参、上下文校验、调用 Provider 和 Annotator、写入 BizModel 及返回 ResponseData。DataCheckResult 的公式计算能力可以复用，但不得让它承担规则存储或租户决策。

### 6.2 Gateway 和文档

同步修改：

~~~text
packages/schema/contracts/gateway/nodes/check.ts
packages/schema/contracts/gateway/nodes/index.ts
packages/schema/contracts/gateway/fixtures/nodeCallParams/check.json
document/ai-prompt/template/optNodeList.json
document/help-doc/chapter1-resource/1.3-check-rule.md
document/help-doc/chapter4-optflow/4.6-transform-nodes.md
~~~

Gateway 契约要求：

- targetData 为必填 leftValue，明确提示“会在目标数据上追加字段”；
- platformRules、metadataTableIds 为结构化列表；
- rules 为 typed value，可选常量、模板或变量；
- errorPolicy 为 stop/markFailed 枚举；
- 输出类型描述为“与 targetData 同形”，不能固定成只含失败项的 array；
- 删除 checkRules、ruleRefTableMate 的正式 Setter，不生成旧契约 fixture。

### 6.3 不引入的改动

- 不新增统一 OperationResult envelope；
- 不给 check 增加分页、数据库查询、事务或批次提交参数；
- 不在 Locode 平台库增加数据治理业务 PO；
- 不把某一项目的质量等级、问题单字段或标准术语写死在算子中；
- 不通过 script 规避公式安全和租户权限。

## 7. 测试与验收标准

### 7.1 规则来源和权限

| 场景 | 验收标准 |
| --- | --- |
| 当前租户平台规则 | 可执行当前租户规则 |
| system 公共规则 | 普通租户可执行，不能增删改 |
| 其他普通租户规则 | 即使知道规则 ID 也必须拒绝 |
| 元数据规则 | 能从 metadataTableIds 解析字段规则 |
| 项目输入规则 | query/sqlQuery 输出可直接作为 rules |
| 规则重复 | 同一 ruleKey 多定义时执行前失败 |
| 规则缺失/公式非法 | 不修改任何目标记录即失败 |

### 7.2 输出和流程衔接

| 场景 | 验收标准 |
| --- | --- |
| 单对象输入 | 输出仍为对象，结果字段正确 |
| 数组/列表输入 | 输出完整数组/列表，每条记录都被标注 |
| 全部通过 | 输出仍包含全部记录，失败数为 0 |
| 部分失败 | 通过和失败记录都保留，可由 filter 分流 |
| appendResult=false | 不写结果字段，但 appendMsg=true 时仍可输出消息 |
| appendMsg=false | 不写消息字段 |
| stop 执行异常 | 不发布部分修改后的节点数据集 |
| markFailed 执行异常 | 异常行标记 false，流程继续 |
| 摘要 | ResponseData 能区分输入、通过、失败和执行错误数量 |

### 7.3 安全和性能

- 错误消息、日志、ResponseData 和追踪信息不出现完整 checkValue；
- 公式无法访问文件、网络、反射、进程或平台密钥；
- 跨租户 metadataTableIds 访问被拒绝；
- 空数据、空规则、null 值和缺失字段有明确结果；
- 规则数量、记录数量和消息长度达到上限时可控失败；
- 与 sqlQuery 分页串联处理 10 万及以上记录时，check 不额外读取全量源表；
- git diff --check、JSON fixture 解析、Gateway 契约和 Java 编译全部通过。

## 8. 第一阶段完成定义（check）

1. check 支持平台、元数据和项目输入三类规则，且完成 current/system 租户隔离。
2. 规则统一解析为 CheckRuleSpec，配置错误在目标数据修改前被发现。
3. 节点数据集与 targetData 保持同形，默认追加 __check_rule_result，不再返回失败包装数组。
4. 通过 filter 可以稳定取得通过或失败子集，能够继续连接脱敏、写入和工作流。
5. ResponseData 提供独立执行摘要，且不把治理业务数据写入 Locode 平台库。
6. stop/markFailed、null 语义、规则级消息和敏感值保护均有测试覆盖。
7. Java、Gateway、fixture、AI 算子摘要和帮助文档使用同一套新参数及输出说明。
