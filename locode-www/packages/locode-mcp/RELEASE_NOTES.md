# @locode2/mcp 1.7.0

状态：本地候选，未执行 npm 发布；精确依赖 `@locode2/skills@1.3.0`。

- 对齐 Workspace V2：工件正文和目录节点原子提交，Commit 不再自动发布。
- 草稿 API 实测显式使用 `gateway_run mode: "draft"`；默认仍为 published。
- 菜单不创建隐藏权限 API，删除菜单不级联回收业务页面/API。
- 配套 11 个 Skills，包括应用地图与本体模型；doctor 校验名称集合、入口及摘要，不硬编码数量。
- 前端候选状态禁用配置生成、令牌创建并复制和所有手工复制；历史令牌管理继续可用。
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
