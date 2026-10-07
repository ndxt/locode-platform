# Issues Editor Plugin

Issues owns issue navigation, filters, statistics, compose and detail views. Clicking its activity
entry opens the issue list; mounting the sidebar only loads data and never changes the active tab.

`createIssuesPlugin({ activityOrder, panelOrder })` contributes the task activity entry (default
order 90), its primary sidebar panel and task workbench views. The sidebar contains task navigation,
filters and statistics. Test Center contributes its own activity entry immediately below Tasks and
above Git; each plugin owns its sidebar, store and workbench views. Issues adds no `PluginContext`
services.

All four task workbench views declare `consolePolicy: 'close-on-enter'`. Selecting the Tasks
navigation entry, entering a task tab or opening a task page closes the console. The toolbar button
and Ctrl/Cmd+J remain available to reopen it; task pages show project resources in the console.
Switching to another task page closes it again without changing file editor console behavior.

Visible platform text uses the `pluginIssues` namespace registered by `src/i18n.ts`. Manifest
labels use getters so one plugin instance, its store and its save registry survive locale changes.
Fixed list/statistics/compose tabs opt into live contribution labels; issue detail tabs keep their
number and user supplied title. Components subscribe with `useTranslation('pluginIssues')`.

Locale changes only affect navigation, controls, template cards, validation labels, chart series,
resource hint chrome and date formatting. Issue titles/body/comments, resource names, member names,
user labels, backend errors, template Markdown scaffolds and saved markers (`@页面`, `@接口`,
`#locode-resource`, `#locode-file`) retain their original values. `templates.ts` defines canonical
business content; presentation translations must never be copied into template serialization.
English mode can therefore show Chinese headings/guidance or original Chinese issue content inside
the Markdown body. Those saved values are business content rather than untranslated platform controls.

The runtime imports `IssueFeedbackEditor` and `IssueSaveRegistry` from
`@shenbi/editor-plugin-issues/feedback`. This entry reuses the compose form without importing the
plugin, sidebar, statistics, store, editor UI or Monaco. It fixes the Bug template and system label,
shows “问题反馈” / “Problem feedback”, and disables assignee and free-label changes. Priority,
deadline, Markdown, required sections, resource references and image validation match IDE compose.
The IDE wrapper continues to supply its permissions, metadata, refresh and workbench navigation.

IDE compose and detail keep their main content and metadata sidebar side by side when the browser
viewport is at least 640px wide, and stack them below 640px. Runtime feedback carries the
`issues-editor-page--feedback` modifier and keeps its existing 1000px stacking threshold. Filters,
statistics charts and template cards retain their own responsive rules.

Runtime callers provide `context` with the current application/user backend request, persistence,
confirmation and notifications, plus `onCancel`, `onCreated`, and an authenticated `upload.uploadHandler`.
Optional `draftId`, `relatedResource` and `saveRegistry` control draft identity, the initial resource
marker and Ctrl/Cmd+S handling. Pass `theme` to match the runtime's content theme and use
`onSavingChange` to prevent closing the host dialog during submission. A completed older submission
only clears its own unchanged draft and does not close a newer feedback session. Resource hints use
the host's synchronous `filesystem.queryFileOptions`;
the runtime can project already loaded page menus without requesting editor metadata. Image uploads
must use a directory the current user can write; the component does not grant file permissions or
execute editor project-file commands. Drafts are scoped by application/user and a `feedback:` prefix
inside `issues.drafts`. Closing the host dialog preserves a draft; confirmed discard or successful
creation clears it. Feedback creates one Issue, calls `onCreated`, and never loads project metadata,
refreshes lists or opens an IDE workbench tab.
