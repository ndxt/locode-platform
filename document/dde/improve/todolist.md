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
