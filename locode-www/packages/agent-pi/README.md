# ShenBi Mini

Browser-safe, lightweight Pi-derived Agent runtime for Locode.

It reuses Locode's model proxy, VFS, permissions, attachments, LSP, WebFetch,
Skills, and RuntimeTools. External MCP adapters and ordinary multi-agent
orchestration are intentionally unavailable. Locode business tools registered
as browser RuntimeTools remain supported through `ToolSearch`.

The initial tool profile is deliberately small. Specialized tools are activated
for one user turn, with at most eight matches. Context compaction starts at 70%
of the configured input window, and Fork Skills run in isolated internal Pi
sessions linked to their parent.

See [UPSTREAM.md](./UPSTREAM.md) for the pinned Pi source provenance and local
adaptation boundary.
