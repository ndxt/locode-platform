# @locode2/skills

Locode 的 9 个官方 Agent Skills，支持 Codex、OpenCode 和 Claude Code。

```powershell
npx --yes @locode2/skills@1.0.1 install --client codex --migrate-known-legacy
npx --yes @locode2/skills@1.0.1 doctor --client codex --strict
```

Codex 和 OpenCode 使用 `~/.agents/skills`，Claude Code 使用 `~/.claude/skills`。安装器会记录所有权、原子更新，并在迁移已知旧副本前创建备份。`serve` 不会自动修改本地文件。

`@locode2/mcp` 使用同一份包提供 MCP resources 和 `skill_read` 后备能力。

## 开发与打包

仓库根目录的 `skills/` 是唯一内容真源；不要在本包内维护 Skill 镜像或清单。
`pnpm build` 读取该目录并仅生成被 Git 忽略的 `dist/skills/**`、
`dist/skills-manifest.json` 和运行时代码。文件选择、LF 归一化、固定字节序排序和
SHA-256 摘要共用同一实现，因此构建不会改写受版本控制的文件。

`pnpm skills:check` 是只读校验，可在提交或发布前验证九个 Skill、摘要确定性以及旧生成
目录已移除。Node 源码模式下 `loadManifest()` 直接从根 `skills/` 在内存中生成清单；
发布包运行时读取 `dist/skills-manifest.json`。`loadManifest`、`listSkills`、
`resolveBundledSkillsRoot`、CLI 和 `./manifest` export 均保持兼容。

浏览器构建应注册 `locodeSkillsManifestPlugin()`（从 `@locode2/skills/vite-plugin` 导入）；
插件只向 `virtual:locode-skills-manifest` 注入清单 JSON，并监听 canonical Skill 源文件，
不会把完整 Skill 内容打入浏览器产物。
