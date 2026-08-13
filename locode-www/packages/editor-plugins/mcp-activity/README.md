# MCP Activity editor plugin

`@shenbi/editor-plugin-mcp-activity` owns the local MCP activity history, smart-follow policy,
multi-window navigation ownership, conflict actions, and activity sidebar UI.

The controller keeps at most 100 operations for 24 hours per application and status scope. Every
window synchronizes workspace data; only the most recently used visible and focused window opens
tabs or displays the operation toast. Automatic activation is suppressed while the user is typing,
dragging, using a modal, or has interacted since the operation started.

The `mcpActivity.ingestWorkspaceChange` command is an internal compatibility bridge for the
embedded Browser Agent. It must remain hidden from the command palette.
