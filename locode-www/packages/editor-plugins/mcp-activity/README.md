# MCP Activity editor plugin

`@shenbi/editor-plugin-mcp-activity` owns the local MCP activity history, smart-follow policy,
multi-window navigation ownership, conflict actions, and activity sidebar UI.

The controller keeps at most 100 operations for 24 hours per application and status scope. Every
window synchronizes workspace data; one elected live window opens tabs or displays the operation
toast. Visible and focused windows take ownership first; when every window is unfocused, the most
recently used owner still opens targets in the background. Automatic activation is suppressed while
the user is typing, dragging, using a modal, the window is unfocused, or the user has interacted
since the operation started.

Automatic file targets share one clean MCP preview slot per controller: each later target replaces
the preceding clean preview instead of pinning every generated file. A preview that the user pins
or edits is never replaced. Opening a target manually from the activity panel always pins that
file. Database and menu navigation keep their renderer-specific behavior.

The `mcpActivity.ingestWorkspaceChange` command is an internal compatibility bridge for the
embedded Browser Agent. It must remain hidden from the command palette.
