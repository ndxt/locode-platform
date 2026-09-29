# MCP Activity editor plugin

`@shenbi/editor-plugin-mcp-activity` owns the local MCP activity history, smart-follow policy,
multi-window navigation ownership, conflict actions, and activity sidebar UI.

The controller keeps at most 100 operations for 24 hours per application and status scope. Every
window synchronizes workspace data; one elected live window opens tabs or displays the operation
toast. Visible and focused windows take ownership first; when every window is unfocused, the most
recently used owner still activates the latest resource inside Locode without focusing the browser
window. A focused page-canvas iframe is safe to follow. Automatic activation is suppressed only
while the user is typing in a host input, dragging, using a modal, or inside the short interaction
idle guard.

Automatic file targets share one clean MCP preview slot per controller: each later target replaces
the preceding clean preview instead of pinning every generated file. A preview that the user pins
or edits is never replaced. Opening a target manually from the activity panel always pins that
file. Database and menu navigation keep their renderer-specific behavior.

Workspace recovery captures the controller snapshot before confirmation and calls
`markFileConflictsResolved` only for files successfully recovered. This clears stale conflict
banners from both the activity action and the shared recovery panel. Newer activity events,
skipped files, cancelled recovery, and failed recovery retain their conflict state.

The `mcpActivity.ingestWorkspaceChange` command is an internal compatibility bridge for the
embedded Browser Agent. It must remain hidden from the command palette.

Factory option `showActivityPanel: false` hides the activity list and sidebar contributions. The command bridge, controller activation and conflict comparison workbench remain available.
