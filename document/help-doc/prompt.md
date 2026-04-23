# 研发指南编写
这个项目是一个基于AI的低代码研发平台，现在我们需要更加项目中的代码和文档，编写一个研发指南（注意不是操作手册），
内容包括 ：

1. 数据资源配置 数据库与服务、数据字典、校验规则、权限表达式

校验规则中的校验表达式语法， 为一个四则运算表达式，内置的函数参见 locode-ai-support/src/main/resources/prompt/funcDesc.md
权限表达式的语法 参见 locode-ai-support/src/main/resources/prompt/roleFormula.md
相关的java代码在 locode-platform-core/src/main/java/net/locode/platform/resource
2. 数据库设计，表结构设计（字段类型）、元数据维护、表结构的发布
表结构设计的格式 参见 locode-ai-support/src/main/resources/prompt/tableDesignJson.md
相关的java代码在 locode-platform-core/src/main/java/net/locode/platform/resource 中的 
po/TableStruct.java 和 po/MetaTable.java 相关的维护代码
3. 页面配置（这部分内容暂缓）
4. API接口逻辑编排（optFlow）
optFlow的 格式参见 locode-ai-support/src/main/resources/template/optFlowExample.json 和 locode-ai-support/src/main/resources/template/optNodeSpecification.json
optFlow中的所有节点参见 locode-ai-support/src/main/resources/template/optNodeList.json
optFlow的节点参数参见 locode-ai-support/src/main/resources/template/nodeCallParams 中对应的文件，一个节点一个文件
optNode的参数提供方式 参见 locode-ai-support/src/main/resources/prompt/optNodeCallParams.md
————————————————————————————————————————————————————————————————————————————————————————————————————————————————————————————————————————————————————
API接口逻辑编排是文档的一个重点，其中有一些细节非常关键：
a）json数据格式转换规范 locode-ai-support/src/main/resources/prompt/optNodeCallParams.md
b) 动态sql语句规范 locode-ai-support/src/main/resources/prompt/ParamDriverSql.md
c）上面提到的optNode的参数提供方式
相关的java代码在 locode-platform-core/src/main/java/net/locode/platform/dde

5. 工作流引擎配置
工作流引擎的文件结构参见 locode-ai-support/src/main/resources/template/workflowSpecification.json
示例文件参见 locode-ai-support/src/main/resources/template/workflowExample.json
相关的java代码在 locode-platform-core/src/main/java/net/locode/platform/workflow

——————

# 操作步骤
请先给出给出一个操作手册的文件结构并记录在 index.md
然后根据目录逐个文件编写操作手册
所有文档编写在 document/help-doc 目录下
上面提到的规范文件都是给ai用来生成代码的提示文件，不能直接作为给研发人员阅读的研发指南，需要根据这些文档和代码结合编写详细的文档

请先根据需求编写一个研发指南的文件结构，执行一个详细的编写计划，在按照计划逐步编写文档，编写时请仔细阅读java源代码，希望研发指南中将代码中的一个关键细节描述清楚


# 关于工作流引擎在API接口逻辑编排（OptFlow）中的组件
检查一下 “第四章 API接口逻辑编排（OptFlow）” 是不是没有和工作流相关的组件说明？
如果没有请在 “第五章 工作流引擎” 添加 流程相关API组件 章节
相关的java代码在 locode-platform-core/src/main/java/net/locode/platform/dde/engine/bizopt/workflow
同时更新相关的目录
