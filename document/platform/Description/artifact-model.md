# 工件模型与业务语义

四类核心工件各有可编辑结构：ER V2来源/布局+TableStruct共享草稿；PageSchema/React/移动页面+PageDraft；DDE图+extProps/schemaProps；FlowInfo节点/边/上下文+定义版本。它们共同携带稳定身份、应用/资源/模块作用域、描述内容、声明引用、校验/发布结果，但不共用一个JSON schema或版本号。

| 语义 | 当前事实来源 |
| --- | --- |
| 对象身份/目录 | application workspace与原生工件ID，名称/路径不替代身份 |
| 结构/属性 | resource共享草稿/元数据、page组件Schema、DDE节点合同、flow上下文 |
| 行为/动作 | DDE/ActionChain/审批操作各自执行引擎 |
| 约束/授权 | 资源规则、系统角色、DDE范围、工作流角色/状态、发布与CAS |
| 业务语义与来源 | 可选本体模型记录对象、动作与声明引用。编辑器可按需诊断，开发助手可读取草稿；本体评审与业务工件授权、发布分别处理。[本体合同](../../ontology/Description/contracts.md) |

旧ModuleInfo.tableDesignJson、按模块导出目录、applicationMap与旧T-node/polyline示例不是当前生成依据。当前机器真源位于代码的Schema/contracts与Skills；阅读示例只解释现行格式。

共同语义可以为统一对象/动作/关系索引提供候选，但跨所有工件的统一语义图和独立本体运行时不能由字段相似推断已存在。现有本体采用是可选的，收益与试点证据见 [ontology](../../ontology/README.md)、[SOP](../../app-development/sop/README.md)。
