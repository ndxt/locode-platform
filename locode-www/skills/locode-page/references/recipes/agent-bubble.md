# AgentBubble 页面助手

添加页面业务助手、AI 聊天或知识问答时，先读
`../components/other/agent-bubble.md`，再按本节生成组件。

## Profile 选择

- 新建普通助手显式填写 `agentProfileId: "default"`。它是 Node Agent Runtime 内置的
  Profile 标识，由后端按当前应用解析，不是 Page/API/Flow 文件 ID。
- `agentProfileId` 必填表示页面需要绑定标识，不表示必须由用户手工提供。
  应用文件树没有 Agent Profile 文件是正常情况；无需搜索或创建这类文件，也无需因此询问用户。
- 编辑已有组件时保留原 `agentProfileId`，避免切换已有会话和配置。
  只有用户明确要求自定义 Profile、且没有可验证的后台配置时，才确认对应的真实标识；不要编造 ID。
- 应用、租户与用户来自运行时宿主和登录身份，不要向组件塞入 `applicationId`、`topUnit`
  或用户凭据。默认 Profile 不扩大用户权限，业务调用继续由后端鉴权。
- `modelSelection`、`knowledgeBaseId`、`knowledgeFileIds` 可省略。有明确需求时再绑定真实模型
  或知识库。不要生成已删除的 `toolSetId`，也不要将系统提示词、MCP 配置或密钥写入页面属性。

## 悬浮助手

将以下节点加入现有页面的容器 `children`，保留原有页面内容。组件自身没有 `children`。

```json
{
  "id": "page-assistant",
  "component": "AgentBubble",
  "props": {
    "agentProfileId": "default",
    "title": "业务助手",
    "displayMode": "floating",
    "position": "right-bottom"
  }
}
```

节点 `id` 应在当前页面内唯一；不要覆盖已有同名节点。

## 内嵌助手

内嵌模式设 `displayMode: "inline"`。需要撑满区域时加 `fillContainer: true`，并给父容器
明确高度或通过 flex/grid 分配高度；此时无需额外设置窗口 `width`/`height`。

## 验证

按页面工作流验证并保存草稿；草稿保存不等于发布。组件预览成功不等于真实模型或业务 API
已验证。运行验证在已登录的应用门户进行，并区分 Profile 不可用、Agent Runtime 不可达、
模型配置错误和业务权限不足；遇到错误检查真实接口结果，不要随意换一个 Profile ID。
