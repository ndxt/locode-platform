# ShenBi Agent 验证 与 复核

以下为 2026 年 10 月复核使用的原始需求。实际调查与采纳结果见[改进方案](README.md)和[按目标验收记录](progress.md)。

## 验证和整理 ShenBi 文档和代码的一致性
文档： document/shenbi
代码： locode-www/skills 、 locode-www/vendor

目标： 
整理文档，描述清楚 ShenBi Agent 引擎的 架构、能力 和 代码结构
明确 ShenBi Max 和 ShenBi Mini 两个Agent的结构（共用代码和特有代码）

## 验证 这段时间陆续添加的能力是否完善

验证我们近期做的相关工作是否都已经在ShenBi Agent中有明确的体现，下面是列举的我记忆中的比较总要的几件事

### 数据集成能力

目录 locode-platform-core/src/test/resources/dde/governance 中的诊断数据集成的测试用例 相关的能力是否 添加到相关的技能中

### 工作流引擎

1. 工作流中待办同步最佳实践 能力， 参见目录 locode-platform-core/src/test/resources/workflow/business-integration
2. 工作流中任务分配策略：只和当前流程相关的任务用办件角色，比如：申请人、发起人 一般就是新建流程的人员，责任人、负责人一般也会在新建流程是给出。审批权限一般根据流程所在机构和在机构中的（行政）职务确定，尽量不要用系统角色。这个应该需要ShenBi Agent具备设置流程模块上下文的能力，能够设置数据字典中 行政职务和岗位 字典的能力。
3. 审批业务专用 宏节点 document/workflow/Description/approval.md

### 接口生成约束

1. 接口中的算子在locode低代码平台中运行，所以接口逻辑编排中，不需要考虑 安全、幂等键 相关的非功能问题，也不需要考虑参数格式和合法性校验问题，这些都有平台和具体的组件负责，生成的接口要保持精简。
2. 和工作流引擎相关的接口，需要考虑这个业务中是否同步待办，如果需要同步待办可以将同步待办设计成一个子模块，在调用流程提交和创建时统一调用这个子模块， 
3. 和工作流引擎相关的接口  、  数据集成业务相关接口 等等典型场景 是否可以设置 相应的专门技能

## ShenBi Agent 架构的梳理和验证
用互联网工具检索 Harness工程（Harness Engineering）相关的概念，对比我们ShenBi Agent 架构，分析我们和Harness 工程的结构是否有相同的地方？
我们可以从 Harness工程中吸收、借鉴哪些内容？ 

## 目标
如果使得 ShenBi Agent 结构清晰、简洁，并且能够 高效的 执行在低代码平台下的开发工作。
另外如何在 ShenBi Agent引擎中避免 无效的空跑，这个也是前面经常发现是的开发人员非常烦恼的问题。

通过上面的分析，生成一份改进建议，将改进的内容 按照 必要性、收益 和 代价 综合排序。 并将方案写入到 document/shenbi/process/promote 目录中
我们根据方案决定实施内容。
