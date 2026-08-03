# Locode Agent Plugin

Engine-neutral facade for the right-side Locode AI Agent panel.

New application code should import `createLocodeAgentPlugin` from
`@shenbi/editor-plugin-agent`. The historical
`@local/claude-code-agent-locode-bridge` package remains available as a
compatibility implementation path, and the persisted plugin id stays
`local.claude-code-agent.locode` so existing layouts are retained.

`CreateLocodeAgentPluginOptions.enabledAgentEngines` controls rollout and
rollback. Both engines are enabled when omitted, while
`defaultAgentEngineId` defaults to `claude`.
