# @locode2/mcp 1.6.1

状态：已发布到 npm `next`，registry 安装与 stdio 冒烟验证通过；`latest` 待 npm
安全密钥确认后提升。

## React Page 正式发布

- `artifact_commit` 提交 React Page 草稿后调用 `/page/info/publish/{fileId}`，生成正式运行版本。
- React Page 提交结果返回 `published: true` 和后端 `publishResult`，与 Page、Mobile、API、Flow
  的发布语义保持一致。
- 发布失败时保留原 Stage，允许使用相同 `stageId` 修复后重试。

## 依赖与兼容性

- 精确依赖 `@locode2/skills@1.2.1`。
- 现有工具名、输入结构、Workspace 文件树、MCP Activity V1 和草稿读取接口保持兼容。
