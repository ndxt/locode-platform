fieldType 类型列表
- string
- integer
- long
- datetime
- date
- text
- object
- bytes
- fileId
- money
- float
- double
- boolean
- timestamp
- enum

文件 document/resources/tableStruct.json  是一个数据库表结构设计的示例，请分析这个json的格式，并给出一个AI设计表结构的提示词，生成的表结构需要用这个json格式输出。 在提示词中要包括 fieldType 类型列表 和一个简洁的示例json格式，将提示词写入到
locode-ai-support/src/main/resources/prompt/tableStruct.md 文件中
 
------------
低代码平台的一个核心组件就是后台业务逻辑编排，它是一个业务操作流程图，每一个流程图类似于一个后台接口，完成一个具体的业务操作。流程图中有操作节点和边组成。
节点分两类，一类是操作节点，另一类控制节点。操作节点类似于一个内置的函数调用，控制节点，控制业务流程的分支和循环。
边有两个作用，一是表示业务节点之间的依赖关系，参数依赖和时序（顺序）依赖，还有一个作用就是在分支节点后面的边上有执行条件，只有满足条件的才会被执行。
业务流程图的描述文件为json格式，格式说明参见 template/optNodeSpecification.json
其中操作节点比较多，节点类型（type）和功能的对照表参见 template/optNodeList.json，每个节点的调用参数（callParams）格式参见
template/nodeCallParams 目录中的[type].json
一个操作流程的具体示例描述文件参见 template/optFlowExample.json
----------
请仔细阅读上面的内容，分析格式与功能说明，请帮我决策，如果我想用spring-ai做到输入一个业务逻辑描述，通过ai生成一个可以运行的业务操作流程如，如何做？是直接调用ai的生成接口，还是用agent，哪一个比较合适？提示词如何编写？

› 请忽略locode-platform-core/ddeComMap.json，我已经将它移动到其他目录，另外我前面已经整理了使用Spring-ai-alibaba-agent-framework的编程相关信息存储在locode-ai-support/alibaba-agent-framework.md 中，请在DdeAgentController中实现agent和前端的交互
接口， 在 DdeAgentManager 和 DdeAgentManagerImpl 中用Agent 方案 实现上面说得输入一个业务逻辑描述，通过ai生成一个可以运行的业务操作流程的工作。

我在编写 template/optNodeList.json 和 template/nodeCallParams/[type].json 忽略了 start/results/cycle/jumpCycle/finishCycle/branch/callModule 这几个节点，他们的实现代码在locode-platform-core/src/main/java/net/locode/platform/dde/engine/impl/BizOptFlowImpl.java
请根据template/optFlowExample.json中的示例和BizOptFlowImpl类中的代码，在template/optNodeList.json 和 template/nodeCallParams/[type].json中补全相关的内容 。

请在 AiDesignController 中添加 生成 权限表达式的 接口，接口名称为 generatePermissionExpression，参数为 prompt，返回值为 string， 权限表达式的 规则参见 locode-ai-support/src/main/resources/prompt/roleFormula.md
具体实现还是放在 AiDesignManager 和 AiDesignManagerImpl 类中

------- 生成参数驱动sql

实现 Text2SqlManagerImpl 类中的 generateParamsDriverSql 函数，这个函数的行为和参数 Text2SqlRequest 的值有关系，
如果 tableIds 不为空，直接用 metaTableDao.listMetaTableForAi 获取表结构信息，
如果 tableIds 为空，则用 metaTableDao.listTableSummary 获取数据库中所有的表的摘要信息，根据任务描述调用AI大模型接口获取相关的表id（tableIds），然后再调用metaTableDao.listMetaTableForAi 获取表结构信息，
根据任务描述调用AI大模型接口 生成参数驱动sql语句， 参数驱动sql语句格式参见 locode-ai-support/src/main/resources/prompt/ParamDriverSql.md
在 AiDesignController 中添加 对应的 rest服务接口
--
重构 AiChatManagerImpl 在 ChatRequest 添加了needHelpDoc 如果 needSearchHelpDoc为true则根据问题整理全文检索关键字调用helpDocManager.fullSearchHelp4Ai 函数获取帮助文档中相关的文档，然后根据文档回答问题
---
在AiDesignController 添加这个四则运算表达式生成接口 generateFormula ，根据用户的提示 生成一个 包含 +-*/ 四则运算>,>=,<,<=,<>等等比较运算、&& || !逻辑运算和 内置函数调用的 复杂表达式，内置函数在文档 prompt/funcDesc.md 中 ，具体的实现 放在
AiDesignManagerImpl 类的 generateFormula 函数中
