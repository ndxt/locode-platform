# 适应数据治理业务拓展增强组件（算子）
locode 智能低代码研发平台，是我们公司的一个重要产品， 产品的现场参见 document/ai-prompt/model-design/architecture.md 文档。
我们的业务主要集中在企业和政府的办公、生成、审批等领域， 根据我们在这个领域多年的经验，我们终结并整理了API的组件（约80个），
这80个组件的列表参见 document/ai-prompt/template/optNodeList.json
每个组件的的描述文件参见 locode-www/packages/schema/contracts/gateway/fixtures/nodeCallParams 目录
组件的后代代码在 locode-platform-core/src/main/java/net/locode/platform/dde/engine/bizopt 目录中。
组件前端定义文件在 locode-www/packages/schema/contracts/gateway/nodes 目录中

现在我们计划拓展 数据治理 业务，现在想分析我们需要添加哪些和数据治理相关的组件。

# 事实澄清
有一个重要的事实需要澄清，就是我不希望在 locode 智能低代码研发平台 中添加数据治理能力，而是添加能够研发数据治理工具的能力。
所以组件必须高度抽象化，数据治理相关的数据可以存放在被研发的项目数据库中。

# 第一步工作
我想第一步做下面关于现有组件的增强工作：
6.1 check：从平台规则扩展为输入规则
6.2 desensitize：策略由输入决定
6.3 query/sqlQuery/sqlWrite：适配批处理研发
请制定详细的研发方案和计划

另外update组件（MetadataUpdateOperation.java）是否也应该添加适配批处理研发

————
需要说明一下，DataCheckRule 中，system租户下的规则是公用的，system是一个特殊的租户，任何租户都可以复用system租户的规则

两个疑问：
第一个疑问：
————
2.2 统一结果 envelope
所有批处理节点返回：

{
"data": [],
"rejected": [],
"errors": [],
"summary": {
"runTag": "project-run-001",
"inputCount": 10000,
"processedCount": 10000,
"successCount": 9970,
"rejectedCount": 20,
"errorCount": 10,
"skippedCount": 0,
"chunkCount": 10,
"committedChunkCount": 10,
"truncated": false,
"durationMs": 1200
}
}

5.2 结果

{
"rows": [],
"page": {
"mode": "page",
"pageNo": 1,
"pageSize": 1000,
"returnedCount": 1000,
"hasMore": true,
"nextCursor": null,
"totalRows": null
},
"summary": {
"truncated": false,
"durationMs": 80
}
}


mode=one 仍返回 rows，长度只能是 0 或 1，避免单条返回 Map、列表返回 Array 的类型分裂。

这两个地方数据 一个是rows 一个 data， 是不是不一致，统一用data是不是更合理
————
第二个疑问：
query update 和 sqlQuery sqlWrite 的核心区别是 前者支持级联查询，后者不支持； 现在是通过元数据查询和修改的，理论上不需要进行大数据查询和修改，
所以如果只给sqlQuery sqlWrite添加 批处理 能力，同时保持它们输入输出数据（参数）格式尽量一致，是不是更合理
——————

还有个需要修改的地方是 ： withChildrenDeep 作为 query和 update级联操作的一个便捷设置参数，不能删除，可以和 新增relations=[] 一起作为两种可选的级联操作配置方式

——————
还有一个问题：

check、desensitize 和 query、update、sqlQuery、sqlWrite 是不同类型的组件，后四个是一致的它们应该有统一的输出格式
前面两个不应该和他们混在一起。
desensitize 应该 保持和输入的数据格式一致
check 原来是在元数据的基础添加字段，是为了后面使用 filter 组件进行过滤
——————
所以这个方案应该分两个：
query、update、sqlQuery、sqlWrite 一组
和 check、desensitize 一组
check、desensitize 要重点考虑一下以前的设计的目标，desensitize 的目标是防止泄露信息、check的目标是为了筛选数据，所以考虑一下以前 leftValue（原地修改）是否是合理的

------
# 针对数据治理能力提升进行改进
现在我们重新整理一下，check、desensitize 、 query、update、sqlQuery、sqlWrite 这个六个组件的整理目标

1. 我们修改这结果组件的目标是为了适应后面的 开发 据治理业务系统 的能力需求
2. 这个六个组件，我觉得应该分以下情况单独来考虑，而不是放在一起，考虑的问题也应该更有针对性
   a： check 和 desensitize 改进的是 规则的设置的灵活性， 这个我完全采纳
   b:  sqlQuery、sqlWrite 增加批处理能力 我也觉得非常有必要，完全接受
   c：  统一 OperationResult 我有两个不同意见：一、data 和 page 建议和 PageQueryResult 对象一致用 objList 和 pageDesc 、二 查询 保留只返回一个对象 和只返回 对象数据（不需要其他额外信息，包括分页查询我也可以选择只返回数据列表，现有的 isPaging 和 isReturnPageInfo 就是这样用的） 的选项
   d： update 是基于元数据的更新，它可能会同步获取数据库中自动生成的主键（自增长字段）
——————
基于上面的考虑，我想进一步优化这几个组件的修改方案，需要认真分析现有组件的能力和思路的基础上 增强数据治理相关的能力提升；
请再次修改详细方案和计划


---
后续拆分为六个独立方案文档：

1. check-operator-enhancement-plan.md
2. desensitize-operator-enhancement-plan.md
3. query-operator-enhancement-plan.md
4. update-operator-enhancement-plan.md
5. sql-query-operator-enhancement-plan.md
6. sql-write-operator-enhancement-plan.md
7. document/ai-prompt/model-design/architecture.md

每个文档单独分析：

- 现有实现和真实能力；
- 组件目标与边界；
- 参数和输出契约；
- 数据格式与变量传递；
- 事务、权限和错误处理；
- Java、Gateway、fixture 改造点；
- 测试验收和研发计划。

——————

阅读 document/dde/improve/data-governance-operators-plan.md 和 document/dde/improve/phase1-batch-operator-enhancement-plan.md
我们现在来生成 check 组件的方案
方案中要明确
1. 改进的目标
2. 改进后有什么好处； 针对数据治理有哪些提升
3. 和现在对比有哪些差异
4. 改造后输入（配置）和输出与原版的差异
——————

方案写入到 document/dde/improve/check-operator-enhancement-plan.md文件中


——————————
阅读 document/dde/improve/data-governance-operators-plan.md 和 document/dde/improve/phase1-batch-operator-enhancement-plan.md
这个是我们前面讨论的将DDE中的算子进行针对开发 数据治理 应用能力增强，现在我想深入研究一下这个工程，并分步进行：

1. 分析现有的85个算子的能力，和现有的开发约束，比如：
- 现有 DDE 已经把两个概念分开： 节点数据集：通过 bizModel.putDataSet(nodeId, data) 供后续节点使用； 节点执行状态：通过 ResponseData 记录成功数、错误数和错误信息。
- 算子执行的 ResponseData 会统一放在 DataOptResult.__last_return 如果是错误信息会统一放大 __last_error 中，并且可以用于 分支branch
- 现有的DDE 日志的记录规则等等

2. 深入分析现有85个算子的能力和实现的细节，对比data-governance-operators-plan需要新增的内容，
- 哪些可以合并到现有的算子中， 或者哪些可以有现有的多个算子组合代替
- 避免生成太多的算子，增加ai生成api流程图的难度

3. 重新给出数据治理能力提升的方案，并给出详细计划，然后我们再逐步设施

————————————
这可能是一个比较大的工程，请耐心的按上面的步骤分步完成，每一步都给出一个详细的文档，便于我们后面逐步设施。另外生成计划时要充分考虑现有代码和文档中的规范与约束，不要受data-governance-operators-plan方案的影响


———20260801—————
这份报告比较符合我的预期，实施的步骤也和我的想法一致，
现在我们来进行 document/dde/improve/data-governance-operators-revised-implementation-plan.md 文件中 阶段 0：建立可复核基线 的工作
做这个工作时，我想请你再次深入分析，现有的 数据模型和执行契约 是否能够满足后面的 增强需求，如果不满足请务必说明，并给出解决方案；
然后我们在进行 建立可复核基线 的工作

——————
```java
// OptApiInfo/OptApiDraft
    @Column(name = "schema_props")
    @Schema(title = "模式信息")
    @Basic(fetch = FetchType.LAZY)
    private JSONObject schemaProps;
```
OptApiInfo/OptApiDraft类的schemaProps，设计的目标就是描述api运行过程中的bizData中各个数据的元数据，
不知道这个是不是和文档中说的 “增加不改变业务数据形态的旁路 descriptor” 是一个作用，如果是的，如何在现有的基础上增强
---

现在我们来实施P0相关的开发工作：
内容包括 

- 补齐flowQuery/flowStats/viewFlow这三个算子的差异
- DatasetDescriptor；
- NodeOutcome/NodeExecutionMetrics；
- 执行限额、deadline、取消；
- 计算后原子发布/copy-on-write；
- 日志敏感字段遮蔽及 SQL 参数保护；
- 增量 checkpoint/ack 和流式消费协议；
- 完整的节点计数与 API 日志计数观测契约。

请先做好实施计划，然后按步骤实施


阅读 document/dde/improve/data-governance-operators-revised-implementation-plan.md，
document/dde/improve/dde-governance-capability-gap-analysis.md，
document/dde/improve/dde-operator-current-state-analysis.md，
和 document/dde/improve/phase0-contract-readiness-analysis.md

前面已经完成了P0的工作，现在我们需要深入反省一下是否过渡设计了：
------
我看了P0的代码更新，请仔细考虑以下问题：
- 在功能增强的同时需要保持性能不受影响，因为DDE中的api大多数情况下是需要同步实时返回的。
- locode-platform-adaptor/src/main/java/net/locode/platform/dde/model 中的新增很多类是否有必要
- 从保持简洁的角度 NodeOutcome 这个类是否可以替换 ResponseData，修改BizOperation的runOpt返回NodeOutcome （这个不是必须修改，是考虑是否会简化代码），或者是否可以将NodeOutcome中信息写入到ResponseData的data字段中
- 执行过程中 DatasetDescriptor 动态的模型具体有什么作用，CallApiLog和CallApiLogDetail不能起到跟踪和 作用吗？
- 项目实现的检查点存储边界 具体会有什么样的作用，是否必须在开始就做好这个工作
------
总之，我需要在增强能力的同时保持简洁，不要和现有的代码有重复的内容导致性能低下和占用太多内存和cpu资源； 
请深入研究并做出在不降低能力的情况下的简化方案，并给出详细计划

----------------
在进入下一阶段工作前，我们分析一下前面提到阶段0的收尾工作（进入阶段 1 前的剩余条件）：
---
1. 各具体算子补齐真实 inputCount、truncated、algorithmVersion 和输入/候选限额调用；
2. 将 deadline 映射到底层数据库、HTTP、文件资源的实际 timeout；
3. 为高风险原地节点增加更完整的失败不发布、输出超限回滚测试；
4. 项目实现真正的增量/流式消费器、checkpoint 持久化、幂等、重放、背压和死信；
5. 高可靠审计使用项目表或审计服务，不依赖可能丢弃的异步 CallApiLog 队列。

因此，P0 的可复核基线和通用契约基础已完成；阶段 1 可以在上述明确前置条件下开始。
-----
请分析上面的工作，并制定P0收尾工作计划，将计划保存到 document/dde/improve目录中，以便于我确认后，新起动一个session来执行这个计划；
所以计划文档中需要提供启动新session执行这个计划的提示词


----
开始前请阅读：
1. /Users/codefan/projects/centit/locode/AGENTS.md
2. document/ai-prompt/model-design/architecture.md
3. document/dde/improve/data-governance-operators-revised-implementation-plan.md
4. document/dde/improve/dde-operator-current-state-analysis.md

在进入下一阶段（P1）工作前，我们再做一下事情：划分 locode-platform-adaptor 和 locode-platform-core 的职责

locode-platform-adaptor ： 这个jar包目的只有一个，用于第三方扩展算子，所以它的核心就是 BizOperation 和 BizOptFlow， 前者用于设计接口，后者用registerOperation注册算子，其他locode-platform-adaptor/src/main/java/net/locode/platform/dde中的类，都是这两个接口依赖的类
locode-platform-core ： 这个是所有的算法核心类，所有的业务逻辑都应该在这个jar中
----
现在的问题就是要尽量减少locode-platform-adaptor包的大小，尽量将业务逻辑放到locode-platform-core中； 比如下面的代码就是不合理的：
locode-platform-adaptor/src/main/java/net/locode/platform/dde/model/DataOptContext.java 中的
```java
    public static long countRows(Object value) {
        if (value == null) {
            return 0;
        }
        if (value instanceof java.util.Collection<?> collection) {
            return collection.size();
        }
        if (value.getClass().isArray()) {
            return java.lang.reflect.Array.getLength(value);
        }
        return 1;
    }
```
这个代码和 locode-platform-core/src/main/java/net/locode/platform/dde/utils/DataSetOptUtil.java 中的
```java
    public static int fetchDataSize(Object data){
        if (data == null) {
            return 0;
        }
        if (data instanceof Collection<?> collection) {
            return collection.size();
        }

        Class<?> clazz = data.getClass();
        if (clazz.isArray() && !(data instanceof byte[])
                && !(data instanceof char[])) {
            return Array.getLength(data);
        }
        return 1;
    }
```
应该是重复的。

再比如：locode-platform-adaptor/src/main/java/net/locode/platform/dde/utils/SensitiveDataRedactor.java 类应该也可以迁移到 locode-platform-core/src/main/java/net/locode/platform/dde/utils中
----
现在要做的工作是，将这个设计原则（代码规范）写入到 document/dde/improve/dde-operator-current-state-analysis.md 中作为设计原则
然后对 locode-platform-adaptor/src/main/java/net/locode/platform/dde 的代码，看看哪些代码和
locode-platform-core/src/main/java/net/locode/platform/dde中的代码重复，或者可以迁移到locode-platform-core/src/main/java/net/locode/platform/dde中


_____
下面我们进入P1（阶段1）的开发工作，先阅读下面的文档：
1. /Users/codefan/projects/centit/locode/AGENTS.md
2. document/ai-prompt/model-design/architecture.md
3. document/dde/improve/data-governance-operators-revised-implementation-plan.md
4. document/dde/improve/dde-operator-current-state-analysis.md
5. document/dde/improve/phase1-batch-operator-enhancement-plan.md
——————
我们来看一段关于desensitize的增强方案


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

——————
增强方案将 desensitize 的组件的参数 desensitizeFields 更改为 policies 这个是否有充分的必要性。
对现有的组件进行增强没有充分的理由不要更改前面的规则，因为前面的规则是从老系统导入进来的。老系统是经过多年的运行验证过的，是经济实用的。

阶段1（phase1-batch-operator-enhancement-plan.md）文档我看过了，感觉还是非常好的，和我的思路基本一致，除了这个一条其他没有什么异议。
现在请用这个原则再次审视阶段一的所有的工作，整理一个新的更合理的方案，然后我们开始具体的研发工作。


————————————
是不是矫枉过正了，对原来的方案我基本上是认可的，只是在 desensitizeFields 更改为 policies 有点异议；现在我们确认一下以下三件事：

1. 最为重要的 sqlQuery/sqlWrite 要增强批处理能力，这个是数据治理中最为重要的特性
2. 原方案（data-governance-operators-revised-implementation-plan.md）中的修复六个高频节点 同时增强 compare/stat/map/toTree 这4个组件的能力也是认可的，现在好像没有了
3. query/update组件保留withChildrenDeep的同时添加 relations 这个参数的支持（互斥），我也是认可的，算合理的增强

————
请认真分析员方案内容， 方案中明确的问题（包括错误和缺陷）必须优先解决，方案中的增强能力，合理的（不破坏现有结构，不减弱现有能力，代价不高，性能不减）也都要执行的


5.5 现有逻辑增强



节点
增强内容
替代的新节点




compare
支持单对象兼容模式和集合 keyFields/compareFields/tolerance/maxDetails，输出 summary/missing/extra/changed

datasetCompare、schemaCompare



stat
增加可选 profile 计算：count/null/blank/distinct/min/max/mean/quantile/length/value sample；仍输出普通数据集
首期 dataProfile



map
增加受限 normalize 函数和规则数据集，记录转换失败字段
valueNormalize


toTree/sortAsTree
固定父子 key、深度/环警告和最大节点数；先支持森林/层级
首期 graphTraverse



filter
只增强错误消息和上限，不改变 AND 语义

policyEvaluate 的简单条件部分


——————————
2.2 规则来源
check 同时支持三类规则来源：



来源
参数
使用场景

----
检查一下 document/dde/improve/data-governance-operators-revised-implementation-plan.md 阶段1的工作是否全部完成，
是否可以进入下一个阶段（P2/阶段2）的工作；

注意：组件的修改，需要同步更新组件的描述文件和前端配置文件，以及组件的runOpt函数上的注释中的参数说明
比如：check 组件有 增加同名 checkRules 的运行时完整规 对应的参数的格式是什么形式的
完成上面的检查工作后，用git提交本次所有的变更的文件和代码


关于check的规则，我想实现 document/dde/improve/data-governance-operators-revised-implementation-plan.md 上一个版本中关于
完整输入规则 的增强， 来描述项目数据库、HTTP、文件或内联数据中的规则
————————————
就是新增一个临时的规则，不需要维护系统的规则库

----

下面我们进入P2/P3（阶段2/阶段3）的开发与验证工作，先阅读下面的文档：
1. /Users/codefan/projects/centit/locode/AGENTS.md
2. document/ai-prompt/model-design/architecture.md
3. document/dde/improve/data-governance-operators-revised-implementation-plan.md
4. document/dde/improve/dde-operator-current-state-analysis.md
5. document/dde/improve/phase1-batch-operator-enhancement-plan.md

如果全部完成我们现在开始 document/dde/improve/data-governance-operators-revised-implementation-plan.md 中的阶段2的开发工作和阶段3的验证工作
阶段2中的 sqlAnalyze 需要支持 参数驱动sql的扩展（增强语法）， 参数驱动sql是本项目的一个核心功能，
相关的文档可以参见 https://cloud.centit.com/locode/doc/#/PageKnowedgeBase/zp_Qn5R5ROSo4sf-eovoWA/b4d70f9dd16a4a02a3824679aa2ac68f
相关的代码参见 /Users/codefan/projects/centit/centit-persistence/centit-database/src/main/java/com/centit/support/database/utils
中的 QueryUtils.java 的1959行到2077行的 translateQuery 的函数
