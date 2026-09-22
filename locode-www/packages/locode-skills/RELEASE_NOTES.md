# @locode2/skills 2.0.0

本版与 `@locode2/mcp@2.0.0` 配套发布。

- 移除 `locode-application-map` 技能：应用地图功能已从平台整体删除（前端 UI、后端 API、MCP 工具链同步移除）。
- 技能集合从 11 个缩减为 10 个，是破坏性变更，故升级主版本。
- `locode` 主技能的生成工作流改写为直接依据 modules/pages 需求上下文，不再依赖地图基线与 `applicationMapNodeId` 传参。
- 其余技能内容与 Workspace V2 原子草稿提交语义保持不变。

---

# @locode2/skills 1.3.0

本版与 `@locode2/mcp@1.7.0` 配套发布。

- 技能集合从 9 个扩为 11 个，增加 `locode-application-map` 和 `locode-ontology`。
- 统一 Workspace V2 草稿提交后置条件，取消要求 artifact_commit 自动发布的旧指导。
- API 提交后显式草稿调试，发布和三角色运行权限验证仍是独立步骤。
- 保留客户端安装目录、原子安装、已知旧副本备份和已有公共 manifest API。
- 本体模型校验器与参考文档使用迁移后的后端标准 schema 资源路径。

---

# @locode2/skills 1.2.1

状态：已发布到 npm `latest` / `next`，registry 安装与 Skill 读取验证通过。

## React Page 正式发布

- `locode-react-page` 明确 MCP `artifact_commit` 会保存草稿、发布正式运行版本并更新共享文件树。
- `locode` 渐进工作流要求 React Page 与 Page、Mobile、API、Flow 一样回读
  `published: true`，不再接受“仅草稿”作为成功后置条件。

## 兼容性

- 仍包含九个 Skill，安装目录、CLI、manifest schema、自动发现策略和工具路由保持不变。
- 数据字典、元数据字段行为、只读 `*Desc` 响应和系统 Picker 规则保持兼容。
