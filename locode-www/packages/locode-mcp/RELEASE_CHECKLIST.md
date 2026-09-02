# Locode MCP 1.6.1 发布检查清单

本清单用于 `@locode2/mcp@1.6.1` 发布。源码、插件清单、安装提示和
`@locode2/skills@1.2.1` 精确依赖必须对齐，并完成候选包、registry 回读和客户端连接验证。

发布状态：候选包已发布并完成 registry 回读。Skills 已提升为 `latest`；MCP
当前为 `next`，待 npm 安全密钥确认后提升 `latest`。前端配置使用精确版本，不依赖
`latest` 标签。

- `@locode2/skills@1.2.1`：`latest` / `next`。
  - shasum：`bc68b814da9e8b4f2253f41c4389e755d90310ac`
  - integrity：`sha512-3x8MKSMj4iWtOMpnCPtfZAPTinv9M3zcy/rqcyPMjWZ4Fwj8HVU4DBRzwFJGSIl6YpEKP1jHJUWah2t/MGrIFQ==`
- `@locode2/mcp@1.6.1`：`next`（`latest` 仍为 `1.6.0`）。
  - shasum：`d41f4bfdca088443c01644b6b664a48a6dedb2f5`
  - integrity：`sha512-yj6dCvMfWX0bnZ7JOk6UKuWDaTWS2wVizyz2lYxRCDvxBgyESiF4XMB80ReFtfFu7AyjsaX1lKrYSPp2HO8+jg==`

公开 registry 安装冒烟已完成：在隔离目录重新安装正式包，确认 MCP 精确依赖
`@locode2/skills@1.2.1`，stdio initialize 返回 `1.6.1`，`tools/list` 返回 50 个工具并包含
`mcp__locode_dictionary__create` / `mcp__locode_dictionary__update`，`locode` Skill 读取成功。

回退 `latest`：

```bash
npm dist-tag add @locode2/skills@1.2.0 latest
npm dist-tag add @locode2/mcp@1.6.0 latest
npm dist-tag add @locode2/skills@1.2.0 next
npm dist-tag add @locode2/mcp@1.6.0 next
```

## 构建与自动化

- 在 Git 根目录运行 Core 定向测试：

  ```bash
  mvn -pl locode-platform-core -DskipTests=false "-Dtest=OptionsControllerTest,DictionaryControllerTest,OptionQueryManagerImplTest,McpAccessTokenAuthenticationFilterTest,ApplicationResourcesManagerImplTest" test
  ```

- 在 `locode-www` 运行 MCP、Bridge、Dictionary、Preview、Skills 和公开包检查：

  ```bash
  pnpm --dir vendor/claude-lib --filter @local/claude-code-agent-locode-mcp type-check
  pnpm --dir vendor/claude-lib --filter @local/claude-code-agent-locode-mcp test
  pnpm --dir vendor/claude-lib --filter @local/claude-code-agent-locode-bridge type-check
  pnpm --filter @shenbi/editor-plugin-dictionary type-check
  pnpm --filter @shenbi/editor-plugin-dictionary test
  pnpm --filter @shenbi/preview type-check
  pnpm --filter @shenbi/preview test
  pnpm skills:check
  node skills/locode/scripts/validate-skill-content.mjs skills
  pnpm --filter @locode2/skills type-check
  pnpm --filter @locode2/skills test
  pnpm --filter @locode2/skills build
  pnpm --filter @locode2/mcp type-check
  pnpm --filter @locode2/mcp test
  pnpm --filter @locode2/mcp build
  pnpm --filter @locode2/mcp test:stdio-built
  pnpm lint
  ```

- 对两个公开包执行 `pnpm pack` 并检查 tarball；确认产物只含允许发布文件，且 MCP
  tarball 的 `package.json` 将 `@locode2/skills` 解析为精确 `1.2.1`，不含 `workspace:`。
- 从最终 tarball 启动 stdio MCP，确认 initialize 返回的 `serverInfo.version` 与待发布版本一致。
- 运行 `pnpm --dir packages/locode-mcp test:stdio-built`，验证构建产物能完整接收大于 64 KiB 的 Validate、Diff 和 Stage 参数。
- 验证 `tools/list` 精确保留 `mcp__locode_dictionary__list`、
  `mcp__locode_dictionary__read`、`mcp__locode_dictionary__create`、
  `mcp__locode_dictionary__update`、`mcp__locode_db__update_metadata_columns`，其他 1.x 工具名兼容。
- 验证 dictionary create/update 默认预览零写入；确认写需要权限和 `locode` Skill gate，
  创建后关联当前应用，更新保留未传条目，部分关联失败可恢复。
- 验证 PAT 只额外放行精确的 `POST /app/info/resources`，并由服务端按目标应用真实租户校验
  资源管理员权限；不得信任请求体中的 `topUnit`。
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

1. 先发布并回读 `@locode2/skills@1.2.1` 候选，再验证 MCP 的精确依赖可解析：

   ```bash
   pnpm --filter @locode2/skills publish --tag next --access public
   npm view @locode2/skills@1.2.1 dist.shasum dist.integrity dist-tags --json
   ```

2. 由发布负责人统一更新公开包、插件清单、README 和版本断言；不要单独修改 vendor 私有包版本。
3. 发布 MCP 候选并从 registry 重新下载，核对精确依赖、tarball 完整性和 `--version`：

   ```bash
   pnpm --filter @locode2/mcp publish --tag next --access public
   npm view @locode2/mcp@1.6.1 dependencies dist.shasum dist.integrity dist-tags --json
   ```

4. 完成 OpenCode、Codex、Claude Code 冒烟测试后再更新安装器推荐版本。
5. 最后更新 npm `latest` 并回读两个 dist-tag；保留上一版本的 `latest` / `next` 回退命令、
   tarball shasum、integrity 和 MCP 精确依赖：

   ```bash
   npm dist-tag add @locode2/skills@1.2.1 latest
   npm dist-tag add @locode2/mcp@1.6.1 latest
   npm dist-tag ls @locode2/skills
   npm dist-tag ls @locode2/mcp
   ```
