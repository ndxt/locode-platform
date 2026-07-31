# AgentBubble

Source: `packages/schema/contracts/page`

- category: `other`
- runtimeType: `locode.AgentBubble`
- description: 面向应用最终用户的 AI 聊天气泡，连接后端 Agent Profile。

## Props

- `agentProfileId`: string; required; expression - 后端 Agent Profile 标识。Prompt、知识库、MCP 与工具权限均由后端 Profile 管理。
- `modelSelection`: string; expression - 当前组件使用的模型。为空时跟随后端 Agent Profile 或运行时默认模型。
- `knowledgeBaseId`: string; expression - 当前组件绑定的应用知识库。为空时只使用 Agent Profile 默认知识。
- `knowledgeFileIds`: array; expression - 可选的知识文档 fileId 白名单。为空时使用知识库内全部文档。
- `toolSetId`: string; expression - 当前组件允许调用的业务工具集。为空时不开放业务接口调用。
- `title`: string; expression; default=AI 助手 - 聊天窗口标题。
- `welcomeMessage`: string; expression; default=您好，请问有什么可以帮您？ - 首次打开时展示的欢迎语。
- `placeholder`: string; expression; default=输入问题，Shift + Enter 换行 - 输入框占位提示。
- `displayMode`: enum; expression; default=floating; enum=floating | inline - 展示形态：悬浮气泡或内嵌聊天面板。
- `defaultOpen`: boolean; expression; default=false - 悬浮模式下是否默认打开聊天窗口。
- `position`: enum; expression; default=right-bottom; enum=right-bottom | right-top | left-bottom | left-top - 悬浮气泡位置。
- `width`: number; expression; default=420 - 聊天窗口宽度。
- `height`: number; expression; default=620 - 聊天窗口高度。
- `allowUpload`: boolean; expression; default=true - 是否允许最终用户上传文件参与问答。
- `maxFiles`: number; expression; default=5 - 单次会话最多上传文件数量。
- `accept`: string; expression; default=.txt,.md,.json,.csv,.pdf,.doc,.docx - 允许上传的文件类型。
- `uploadTitle`: string; expression; default=上传文件 - 上传区域标题。
- `uploadDescription`: string; expression; default=支持文档、PDF 和文本文件 - 上传区域说明。
- `showSources`: boolean; expression; default=true - 回答后是否展示知识来源。
- `showConversationList`: boolean; expression; default=true - 是否展示历史会话列表。

## Events

- `onToolSuccess`: 业务工具调用成功后触发，可用于刷新列表或提示用户。 Params: toolId:string, success:boolean, result:object, message:string, sessionId:string.

## Children

- type: `none`
