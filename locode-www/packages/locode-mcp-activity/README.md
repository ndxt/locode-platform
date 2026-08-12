# Locode MCP Activity

`@shenbi/locode-mcp-activity` is the shared wire contract for MCP write activity. It is consumed by
the stdio MCP server, realtime status hub, Locode shell, preview host, and editor renderers.

Only the closed target and focus unions exported from `src/index.ts` are accepted. Events cannot
carry URLs or arbitrary editor commands. Call `parseMcpActivityEventV1()` at every network boundary
and pass the expected `applicationId` and `statusScope` when they are known.

The producer emits `started`, `succeeded`, and `failed` phases. Only `succeeded` is a navigation
intent. The hub adds `sequence`, `detectedAt`, and `expiresAt` to create `McpActivityUpdateV1`.
