# @locode2/mcp 2.0.0

本版精确依赖 `@locode2/skills@2.0.0`，两者配套发布。

- 移除应用地图（application map）工具链：9 个 `mcp__locode_application_map__*` 工具（get/validate/stage/commit 及 5 个 plan 工具）全部删除。
- **对外契约破坏**：`context_get` 返回不再包含 `applicationMap` 摘要字段；artifact/menu 操作不再接受 `applicationMapNodeId`/`applicationMapResourceId`/`applicationMapMenuItemId` 传参（存量数据中这些条件透传字段自然丢弃，无迁移需求）。
- 技能集合配套从 11 个缩减为 10 个（移除 `locode-application-map`）。
- 基线校验（validateArtifactsAgainstApplicationMap / validateMenusAgainstApplicationMap）与生成后回写绑定逻辑整体移除；菜单/工件的 validate 与 commit 行为其余不变。
- 保留 1.x 其余工具别名、认证与 localFiles 环境变量语义。
- 租户发现和 doctor 改用 `/sys/auth/userTenants`；升级客户端前需部署配套后端，旧 `/sys/user/listTenant` 不再使用。

---

# @locode2/mcp 1.7.0

本版精确依赖 `@locode2/skills@1.3.0`，两者配套发布。

- 对齐 Workspace V2：工件正文和目录节点原子提交，Commit 不再自动发布。
- 草稿 API 实测显式使用 `gateway_run mode: "draft"`；默认仍为 published。
- 菜单不创建隐藏权限 API，删除菜单不级联回收业务页面/API。
- 配套 11 个 Skills，包括应用地图与本体模型；doctor 校验名称集合、入口及摘要，不硬编码数量。
- 前端依据配套版本的发布验证状态开放配置生成、令牌创建并复制和手工复制；历史令牌管理始终可用。
- 保留 1.x 旧工具别名与认证/localFiles 环境变量。当前后端要求有效 Workspace V2，旧工作区先迁移。
- 升级后重新读取目标应用并重新暂存待提交工件。公开 1.6.1 的自动发布行为和调试契约与本版不同。

前端门禁由未打入 tarball 的 `release.json` 控制，匹配版本且状态为 published 才开放。
CLI serve/doctor/setup 不依赖此状态；registry 验证后解除前端门禁不改变已验收 tarball。

---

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
