# @locode2/skills

Locode 的 9 个官方 Agent Skills，支持 Codex、OpenCode 和 Claude Code。

```powershell
npx --yes @locode2/skills@1.0.1 install --client codex --migrate-known-legacy
npx --yes @locode2/skills@1.0.1 doctor --client codex --strict
```

Codex 和 OpenCode 使用 `~/.agents/skills`，Claude Code 使用 `~/.claude/skills`。安装器会记录所有权、原子更新，并在迁移已知旧副本前创建备份。`serve` 不会自动修改本地文件。

`@locode2/mcp` 使用同一份包提供 MCP resources 和 `skill_read` 后备能力。
