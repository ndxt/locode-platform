# AgentBubble

Source: `packages/schema/contracts/page`

- category: `other`
- runtimeType: `locode.AgentBubble`
- usageScenario: 页面添加业务助手或知识问答时，显式设置 agentProfileId 为 default，无需查找或创建 Agent Profile 文件。编辑已有组件时保留原有 Profile 标识。
- description: 面向应用最终用户的 AI 聊天气泡，默认连接当前应用的内置 default Agent Profile。

## Props

- `agentProfileId`: string; required; expression; default=default - 后端 Agent Profile 标识。新建普通助手使用内置 default，后端按当前应用解析，不需要应用文件或用户提供 ID。已有组件保留原值；自定义 Profile 仅使用后端已配置的真实标识。业务能力与权限由运行时和后端控制。
- `modelSelection`: string; expression - 当前组件使用的模型。为空时跟随后端 Agent Profile 或运行时默认模型。
- `knowledgeBaseId`: string; expression - 当前组件绑定的应用知识库。为空时只使用 Agent Profile 默认知识。
- `knowledgeFileIds`: array; expression - 可选的知识文档 fileId 白名单。为空时使用知识库内全部文档。
- `title`: string; expression; default=AI 助手 - 聊天窗口标题。
- `welcomeMessage`: string; expression; default=您好，请问有什么可以帮您？ - 首次打开时展示的欢迎语。
- `placeholder`: string; expression - 输入框占位提示，留空时随发送快捷键自动生成。
- `displayMode`: enum; expression; default=floating; enum=floating | inline - 展示形态：悬浮气泡或内嵌聊天面板。
- `fillContainer`: boolean; expression; default=false - 内嵌模式下撑满父容器宽高，忽略窗口宽高及视口高度限制。父容器需设置明确高度或由 flex/grid 布局分配高度。
- `defaultOpen`: boolean; expression; default=false - 悬浮模式下是否默认打开聊天窗口。
- `position`: enum; expression; default=right-bottom; enum=right-bottom | right-top | left-bottom | left-top - 悬浮气泡位置。
- `width`: number; expression; default=420 - 聊天窗口期望宽度；可随父容器缩小，不设置最小宽度。
- `height`: number; expression; default=620 - 聊天窗口高度。
- `allowUpload`: boolean; expression; default=true - 是否允许最终用户上传文件参与问答。
- `maxFiles`: number; expression; default=5 - 单次会话最多上传文件数量。
- `accept`: string; expression; default=.txt,.md,.json,.csv,.pdf,.doc,.docx - 允许上传的文件类型。
- `uploadTitle`: string; expression; default=上传文件 - 上传区域标题。
- `uploadDescription`: string; expression; default=支持文档、PDF 和文本文件 - 上传区域说明。
- `showSources`: boolean; expression; default=true - 回答后是否展示知识来源。
- `showConversationList`: boolean; expression; default=true - 是否展示会话侧栏；应用运行时按当前应用、用户与 Profile 加载已有会话。
- `showHeader`: boolean; expression; default=true - 显示聊天面板标题栏。
- `attachmentDisplay`: enum; expression; default=compact; enum=compact | dropzone - 附件布局：紧凑按钮或常驻上传区。
- `allowDragUpload`: boolean; expression; default=true - 允许将文件拖入聊天面板。
- `allowPasteUpload`: boolean; expression; default=true - 允许在输入框内粘贴文件。
- `conversationListWidth`: number; expression; default=200 - 会话侧栏宽度，120–360px。
- `conversationListCollapsible`: boolean; expression; default=true - 允许手动折叠侧栏；窄于600px时始终以抽屉展示。
- `defaultConversationListCollapsed`: boolean; expression; default=false - 侧栏初始是否收起。
- `showAvatar`: boolean; expression; default=false - 显示用户与助手头像。
- `userBubbleVariant`: enum; expression; default=filled; enum=filled | outlined | shadow | borderless - 用户消息气泡样式。
- `assistantBubbleVariant`: enum; expression; default=outlined; enum=filled | outlined | shadow | borderless - 助手消息气泡样式。
- `submitType`: enum; expression; default=enter; enum=enter | shiftEnter - 发送快捷键，另一个组合用于换行。
- `inputMinRows`: number; expression; default=1 - 输入框最小行数，1–12。
- `inputMaxRows`: number; expression; default=4 - 输入框最大行数，1–12，不能小于最小行数。
- `disabled`: boolean; expression; default=false - 禁用消息输入、发送及附件操作。

## Events

- `onToolSuccess`: 业务工具调用成功后触发，可用于刷新列表或提示用户。 Params: toolId:string, success:boolean, result:object, message:string, sessionId:string.

## Children

- type: `none`
