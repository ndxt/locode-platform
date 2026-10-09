# Issues Editor Plugin

Issues owns issue navigation, filters, statistics, compose and detail views. Clicking its activity
entry opens the issue list; mounting the sidebar only loads data and never changes the active tab.

List refreshes apply only the latest request result. Earlier filter or pagination responses and
errors cannot overwrite the current list or loading state; switching applications also invalidates
pending requests from the previous application.

`createIssuesPlugin({ activityOrder, panelOrder })` contributes the task activity entry (default
order 90), its primary sidebar panel and task workbench views. The sidebar contains task navigation,
filters for all open, assigned-to-me and unassigned tasks, plus statistics. Resource references remain
available in task bodies and details. Test Center contributes its own activity entry immediately below Tasks and
above Git; each plugin owns its sidebar, store and workbench views. Issues adds no `PluginContext`
services.

All project participants have the backend `canAssign` capability and can change or clear an issue's
assignee directly in its detail sidebar, without entering the full task editor. Detail, compose and
edit candidate lists contain all current project participants, including `developer`, `manager` and
`projectMember` roles. Assignment permission does not grant full task editing, label management or
state changes. Saving unrelated edits does not send an assignee update. List assignee and reporter
filters also keep all project members, while runtime feedback continues to disable assignment. The
backend validates the acting user's authority and the selected user's current project membership
independently of these controls.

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

The runtime imports `IssueFeedbackDialog` from `@shenbi/editor-plugin-issues/feedback`. Issues owns
the feedback list, status switch, pagination, detail, comments, create/edit forms and submission
lifecycle. The application framework only supplies the current authenticated context, theme,
resource hints, attachment upload and close callback. This entry does not import the plugin,
sidebar, statistics, store, editor UI or Monaco. New feedback fixes the Bug template and system
label and shows “问题反馈” / “Problem feedback”. Editing preserves the existing type, template marker
and labels. Both modes disable assignee and free-label changes. Priority, deadline, Markdown,
section recommendations, resource references and image validation match IDE compose.
Template section checks show a nonblocking warning; missing or removed sections do not prevent
submission. The title remains required.
The IDE wrapper continues to supply its permissions, metadata, refresh and workbench navigation.

IDE compose and detail keep their main content and metadata sidebar side by side when the browser
viewport is at least 640px wide, and stack them below 640px. Runtime feedback carries the
`issues-editor-page--feedback` modifier and keeps its existing 1000px stacking threshold. Filters,
statistics charts and template cards retain their own responsive rules.

The lower-level `IssueFeedbackEditor` accepts `context`, `onCancel`, `onCreated`, and an authenticated
`upload.uploadHandler`. Passing `existingIssue` enables owner editing and calls `onUpdated` after
success. Optional `draftId`, `relatedResource` and `saveRegistry` control draft identity, the initial
resource marker and Ctrl/Cmd+S handling. Pass `theme` to match the runtime's content theme and use
`onSavingChange` to prevent closing during submission. A completed older submission only clears
its own unchanged draft and does not close a newer feedback session. Resource hints use the host's
synchronous `filesystem.queryFileOptions`;
the runtime can project already loaded page menus without requesting editor metadata. Image uploads
must use a directory the current user can write; the component does not grant file permissions or
execute editor project-file commands. Drafts are scoped by application/user and a `feedback:` prefix
inside `issues.drafts`; edits add `:edit:{taskId}` to keep creation and other task drafts separate.
Closing the dialog preserves a draft; confirmed discard or successful save clears that draft. The
editor never loads project metadata or opens an IDE workbench tab.

The lightweight entry also exports `listFeedbackIssues`, `getFeedbackIssue`, `deleteFeedbackIssue`,
`updateFeedbackIssue`, `listFeedbackComments`, `addFeedbackComment`, `prepareFeedbackAttachmentFolder`,
`IssueFeedbackContent` and
`IssueFeedbackCommentEditor`. These APIs use tenant/application-scoped `/pm/issues/feedback` owner
endpoints and do not call developer list, capability, member, generic editing or generic comment
endpoints. Owner updates send only title, body, priority and deadline. The backend checks current
ownership and atomically requires open/unassigned state for editing and deletion; assigning or
closing a task during editing rejects the save. Assigned and closed issues still allow their author
to read and add comments. Comment Markdown uses the same canonical image links, resource hints and
authenticated feedback attachment upload as compose. Comment loading follows the backend's page
totals and fetches subsequent pages instead of truncating the thread at 200 entries. The shared
attachment preparation API validates the current application, tenant, application library ID and dedicated
`attachments/feedback` directory before the runtime's file upload adapter can upload an image.
