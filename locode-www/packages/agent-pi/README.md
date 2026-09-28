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

Repeated `ReadSkillResource` calls always invoke the resource provider, including
after a previous failure or content update. The per-role limit counts distinct
resources; repeated calls still count as reads and remain subject to the existing
turn/stall limits. There is no execution-skipping deduplication switch or resource
cache-hit metric. Pi does not yet deduplicate repeated Skill/reference bodies in
the model context; budget-clipped text must not count as retained full content.

See [UPSTREAM.md](./UPSTREAM.md) for the pinned Pi source provenance and local
adaptation boundary.
