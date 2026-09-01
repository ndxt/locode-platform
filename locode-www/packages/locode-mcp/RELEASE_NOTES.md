# @locode2/mcp 1.6.0

状态：已发布；npm `latest` / `next` 均指向 `1.6.0`。

## 发布验证

- 公开 registry 包 SHA-1：`01561acf113b2da6e3a7211b4e794ed6fc24b1b8`。
- 公开 registry 包 integrity：
  `sha512-zCl8iz3K/VRXrFWRgZs4SJk50OgLiGUkVvaDoprHfV7+gh4bi5dAsWjG46NS+TpyI2C14/Qsaz9H5lqkSOhxXw==`。
- 从公开 registry 隔离安装后，确认精确依赖 `@locode2/skills@1.2.0`，stdio initialize
  返回 `1.6.0`，`tools/list` 返回 50 个工具并包含字典 create/update，`locode` Skill 读取成功。

## 新增工具

- `mcp__locode_dictionary__create`
- `mcp__locode_dictionary__update`

两个工具在 stdio MCP、Agent Max 和 Agent Mini 中共享同一实现。默认只返回预览；
`confirmWrite: true` 才请求权限并写入。创建会把租户字典关联到当前应用，更新按
`dataCode` 增量合并且不会删除未传条目。

## 修复与安全

- 修复多租户 PAT 读取应用字典时被 `/res/options/query` 误判为不可访问的问题，并保留
  系统字典的应用租户边界。
- 字典读取补充父节点、状态和描述；合法空目录稳定返回空条目。
- 创建后的应用关联失败返回可恢复的部分写入信息，不自动删除已经创建的目录。
- 内置 Agent 在确认写入前复用现有权限卡片和真实会话 `locode` Skill gate；Design 模式
  继续只读。
- 外部 MCP 与内置 Agent 成功写入后刷新数据字典工作台，不改变 MCP Activity V1 协议。

## 依赖与兼容性

- 精确依赖 `@locode2/skills@1.2.0`。
- PAT 确认创建需要 Core 放行精确的 `POST /app/info/resources` 关联接口；旧 Core 可能先创建
  字典再拒绝关联。升级 Core 后应使用原参数幂等重试，不要删除目录或改编码。
- 现有短工具名、legacy 1.x aliases、字典 list/read 和元数据更新接口保持兼容。
