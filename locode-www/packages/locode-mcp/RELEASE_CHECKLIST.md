# Locode MCP 1.5.0 发布检查清单

本清单用于 `@locode2/mcp@1.5.0` 发布。源码、插件清单、安装提示和
`@locode2/skills@1.1.0` 精确依赖已对齐；完成候选包验证前不得修改 npm `latest`。

发布状态：候选准备中，尚未发布；不得执行 `npm publish` 或更新 dist-tag。

## 构建与自动化

- 运行 `pnpm --dir vendor/claude-lib --filter @local/claude-code-agent-locode-mcp type-check`。
- 运行 `pnpm --dir vendor/claude-lib --filter @local/claude-code-agent-locode-mcp test`。
- 运行公开包的 type-check、test 和 build，再通过临时目录执行 `npm pack --dry-run`；确认产物只包含允许发布的文件。
- 从最终 tarball 启动 stdio MCP，确认 initialize 返回的 `serverInfo.version` 与待发布版本一致。
- 运行 `pnpm --dir packages/locode-mcp test:stdio-built`，验证构建产物能完整接收大于 64 KiB 的 Validate、Diff 和 Stage 参数。
- 验证 `tools/list` 精确保留 `mcp__locode_dictionary__list`、
  `mcp__locode_dictionary__read`、`mcp__locode_db__update_metadata_columns`，其他 1.x 工具名兼容。
- 验证 metadata update 默认预览无 PUT；确认写有权限和双 Skill gate、多字段白名单、租户字典
  校验、null diff、逐字段回读、部分失败恢复和成功后的工作区刷新。
- 验证 Swagger 的简单 Desc、显式 displayPropertyName、type1/type4 JSON 映射键、type2/type3
  Desc 均只出现在 response，request/insertRequired 不包含只读字段。

## 外部客户端验收

- 使用同一份大于 64 KiB 的 API JSON，分别调用 Validate、Diff、Stage；三次服务端收到的内容哈希必须一致。
- 配置 `LOCODE_MCP_LOCAL_ARTIFACT_ROOT` 后，以同一 `.api.json` 的 `localFiles` 依次调用 Validate、Diff、Stage；Stage 后修改源文件，再 Commit；Commit 必须仍使用 Stage 时保存的内容快照。
- 使用 OpenCode 重复上述两种传输；不得出现 Stage 单独缺失 `content` 或 `_raw` 回退。
- 构造缺失、字符串化及非法 `content`，确认返回 `LOCODE_TOOL_INPUT_INVALID`，并且没有进度、Activity 或后端请求。

## 诊断与脱敏

- 输入错误必须返回实际 `serverVersion`、规范工具名、顶层键、artifact 总数、受限数量的每项 `fileType` 和 content 的存在性、类型、字节数与预算内 SHA-256，以及最多四条字段问题。
- `localFiles` 读取失败也必须返回相同的服务版本、工具名和脱敏输入形状；不得退化为纯文本异常。
- 错误文本和 `structuredContent` 均不得包含正文、完整路径、PAT、Session、提示词或 URL 查询参数。
- 使用旧版 1.3.7 复现样例验证升级提示：旧文案 `content must be a JSON object.` 不得被误判为 1.4.x 的 Stage 反序列化错误。

## 发布顺序

1. 先发布并回读 `@locode2/skills@1.1.0` 候选，再验证 MCP 的精确依赖可解析。
2. 由发布负责人统一更新公开包、插件清单、README 和版本断言；不要单独修改 vendor 私有包版本。
3. 发布 npm 候选并从 registry 重新下载，核对 tarball 完整性和 `--version`。
4. 完成 OpenCode、Codex、Claude Code 冒烟测试后再更新安装器推荐版本。
5. 最后更新 npm `latest`；保留上一版本的回退命令和 tarball integrity。
