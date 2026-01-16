# CLAUDE.md
项目的需求描述 在 readme.MD 文件中。

# TODOLIST
第一步工作：引spring-ai-alibaba-starter-dashscope，做一个有记忆的聊天记录，具体工作如下：
1. 用spring-ai-alibaba-starter-dashscope对接阿里云的DashScope（灵积）平台；
2. 在 net.locode.platform.ai.service创建调用一个 AiChatManager 接口 在 net.locode.platform.ai.service.impl中AiChatManagerImpl中做对应的实现，实现的内容包括：
   a）聊天方法，
   b）记录聊天上下文
3. 在 net.locode.platform.ai.controller中创建一个 AiChatController 创建一个 chat 接口

