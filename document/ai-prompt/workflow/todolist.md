# 工作流引擎优化

## 工作流引擎现在分析

locode-platform-core/src/main/java/net/locode/platform/workflow 中时locode平台内置的，自研的面向政府企业办公业务流程的工作流引擎。主要特点如下：
1.  流程引擎设计的目标是将业务和流程的逻辑分离，虽然流程大多数情况下用于审批流程，但是也有用于业务流的情况，所以没有针对审批流做优化。
比如：没有特定的会签、加签、并签、串签等等；而这些能力都是通过流程的分支和路由来实现，这样流程引擎功能强大了，但是用于常用的审批流反而不够方便（虽然都可以做到）。
2. locode-platform-core/src/main/java/net/locode/platform/workflow/controller 中的工作流接口，主要用于流程的定义、发布、实例的管理、监控与调试。
3. 流程引擎的运行是通过dde引擎（业务逻辑编排引擎）中的组件调用的，dde引擎中工作流组件位于locode-platform-core/src/main/java/net/locode/platform/dde/engine/bizopt/workflow目录中
4. 工作流相关的前端页面（主要是 流程的定义、发布、实例的管理、监控与调试）位于 locode-www/packages/editor-plugins/workflow 目录下

## 工作流引擎优化方向

1. 先分析工作流引擎，从产品的目标（用于企业政府的业务流程，不限于审批流程）出发，对流程引擎提出进行优化。
2. 分析前后端相关的程序，对后端接口进行匹配，并列举出哪些接口是无效的或者不需要（没有被使用的），哪些接口是重复冗余的（多个接口功能相同），哪些接口是必须的但是没有的。
3. 对后端接口现在分成 流程定义（flow/define）、流程与模块的数据交换定义（/flow/module）、执行（/flow/engine）、管理（/flow/manager）、任务管理（/flow/task）、查看统计（/flow/view）
分析现在这类中的接口划分是否合理，和 2 中的工作结合，分析哪些接口是不需要的重复的
4. 分析dde引擎工作流组件，分析现有的工作流组件是否完毕，还需要做哪些增强

## 工作开展步骤
请仔细分析上面提到的项目代码，必要时可以分析本项目的全部相关代码，整理出一个优化和改进的建议，存放到document/ai-prompt/workflow目录中，
文档以markdown的格式存储，需要包括详细的计划，等我确定后，再执行。
