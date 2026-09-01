# @locode2/mcp 1.5.0

状态：已于 2026-08-31 发布，npm `latest` 与 `next` 均指向 `1.5.0`。

## 新增工具

- `mcp__locode_dictionary__list`
- `mcp__locode_dictionary__read`
- `mcp__locode_db__update_metadata_columns`

三个工具在 stdio 和内置 bridge 中使用相同定义，并有意保留完整 `mcp__` 公共名称。
metadata update 默认预览，确认写需要 `confirmWrite: true`、写权限以及 `locode` +
`locode-db` Skill gate；它执行字段白名单、租户可见字典校验、逐字段 GET/合并/PUT、diff、
缓存清理、成功回读和部分失败恢复。

## Swagger 与 Agent

- metadata response 可推导只读 Desc/显式映射字段；请求和 insert-required 排除只读字段。
- 确认写成功后内置 Agent 刷新工作区上下文。
- 外部 stdio 必须在当前 MCP 会话通过 `skill_read` 加载所需 Skill；内置宿主按 Agent 会话记录
  真实 Skill provider 的成功加载。仅安装/列出 bundle 不放行，缺少会话状态时确认写失败关闭。

## 依赖与兼容性

- 精确依赖 `@locode2/skills@1.1.0`。
- 现有短工具名和 legacy 1.x aliases 保持兼容；仅新增三个工具按契约保留完整名称。
