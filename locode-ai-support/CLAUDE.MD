# CLAUDE.md
项目的需求描述 在 readme.MD 文件中。 
locode-ai-support是乐扣低代码平台的一部分，它用阿里云的（灵积）平台接口来解决低代码平台中的页面、接口和工作流的生产问题。
，低代码平台的后端接口启动工程为locode-background-apis。

# TODOLIST
第一步工作：引spring-ai-alibaba-starter-dashscope，做一个有记忆的聊天记录，具体工作如下：
1. 用spring-ai-alibaba-starter-dashscope对接阿里云的DashScope（灵积）平台；
2. 在 net.locode.platform.ai.service创建调用一个 AiChatManager 接口 在 net.locode.platform.ai.service.impl中AiChatManagerImpl中做对应的实现，实现的内容包括：
   a）聊天方法，
   b）记录聊天上下文
3. 在 net.locode.platform.ai.controller中创建一个 AiChatController 创建一个 chat 接口

