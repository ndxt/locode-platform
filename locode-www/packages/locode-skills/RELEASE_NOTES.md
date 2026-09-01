# @locode2/skills 1.2.1

状态：已发布到 npm `latest` / `next`，registry 安装与 Skill 读取验证通过。

## React Page 正式发布

- `locode-react-page` 明确 MCP `artifact_commit` 会保存草稿、发布正式运行版本并更新共享文件树。
- `locode` 渐进工作流要求 React Page 与 Page、Mobile、API、Flow 一样回读
  `published: true`，不再接受“仅草稿”作为成功后置条件。

## 兼容性

- 仍包含九个 Skill，安装目录、CLI、manifest schema、自动发现策略和工具路由保持不变。
- 数据字典、元数据字段行为、只读 `*Desc` 响应和系统 Picker 规则保持兼容。
