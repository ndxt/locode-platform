# CLAUDE.md
项目的需求描述 在 readme.MD 文件中。 
locode-ai-support是乐扣低代码平台的一部分，它用阿里云的（灵积）平台接口来解决低代码平台中的页面、接口和工作流的生产问题。
，低代码平台的后端接口启动工程为locode-background-apis。

# TODOLIST
第二步工作：用 spring-ai-alibaba-starter-dashscope，做一个生成工作流描述文件的接口。
1. 工作流描述文件是一个json，描述一个业务流程，json的描述文件格式参见 template/workflowSpecification.json
2. 以员工请假为例，员工请假需要人事和部门领导审批，都同意后才可以通过，如果没有全部通过，员工可以放弃也可以修改请假单再次申请，这个流程描述文件参见 template/workflowExample.json

请在 AiChatController 中添加一个 生成流程图的接口，输入为 流程的文字描述，输出为 一个符合格式要求的工作流描述 json， 具体的实现 放在AiChatManagerImpl 类中。
