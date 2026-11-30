# Locode runtime components

Shared React presentation components used by the preview and application runtime.

## Application page roles

`ApplicationPageHostProvider` supplies the current business Outlet, authorized menus,
user actions, IM mount point, login state and the application's configuration.
`ApplicationOutlet`, `ApplicationMenu`, `ApplicationUserMenu`, `ApplicationImEntry`
and `ApplicationLoginForm` consume that context. Without a host they show design
placeholders and do not contact APIs. Authentication, routing and connections remain
host responsibilities. `currentPageId` remains the rendered business page identity;
`menuPageId`, `menuOpenKeys`, and `onMenuOpenChange` describe the separately resolved,
authorized menu selection and expansion. They are presentation-only and never change
page or API authorization.

The shared login form catches rejected host callbacks while
the host publishes the error, so invalid credentials do not create an unhandled promise.
The host supplies `captchaEnabled` and `loginConfigLoading` from the backend login policy.
While loading, submission waits; when disabled, the form neither requests nor submits a captcha.
An absent policy defaults to requiring captcha. Password-change and registration checks remain independent.

Frameworks must mount exactly one Outlet; the host claims its content slot before
mounting business content so duplicate React Outlets cannot run the same business page
twice. An IM header placement requires an explicit entry slot. React page host modules
export the same package instance as the provider. `configuration` carries appSetUp,
including optional `powerLimit` and `heartbeat` settings for templates to consume;
`heartbeat: true` means disabled. These options do not override backend API authorization.

## System pickers

Application hosts pass `applicationId` to `SystemPickerRuntimeProvider`. The unified
options request includes this application identity so the server resolves and
authorizes its tenant. Management pickers without an application send the selected
`topUnit` for the server to check against the caller's tenant membership.
Changing the application replaces the option cache, including for nested pages.

## AgentChatView

`AgentChatView` owns the chat layout, responsive conversation sidebar, file
selection/drop/paste controls, attachment cards and composer. The host owns messages,
attachments, session creation and network requests. Preview hosts only simulate
messages and attachments; the shared component never contacts an API. The
`onAttachFiles` host callback must publish pending attachment cards synchronously;
its promise may then cover the uploads. This lets all input paths reserve slots
without counting an in-flight file twice.

Page authoring options are defined by `AgentBubble` in `@shenbi/schema`. Its setter
groups include layout, attachments, sidebar, messages and input. `attachmentDisplay`
defaults to `compact`; use `dropzone` for a permanent 80px upload area. Upload options
only apply while `allowUpload` is enabled. Hidden setter values are retained.

Hosts can supply conversation items and callbacks for selection, creation and deletion.
Persistence and authorization remain host responsibilities; without those props the
sidebar represents only the current conversation. Below 600px it
opens as a panel-local drawer; wider panels respect the collapse settings. Disabling
the title does not remove close/sidebar controls. Input rows are clamped to 1–12,
sidebar width to 120–360px, requested panel width to 1–3840px and height to 240–2160px before
viewport constraints. Attachment limits are clamped to 1–100. Empty input hints
follow the selected submit shortcut.

Existing AgentBubble schemas remain valid. No backend API changes or migrations
are required. Omitted new settings use their contract defaults.

Hosts can reserve space below bottom floating launchers using the inherited CSS variables
`--locode-floating-right-bottom-offset` and `--locode-floating-left-bottom-offset`
(each defaults to `0px`). The launcher and panel honor only their configured corner's
variable; top corners and inline rendering are unaffected. The applications host reserves
`68px` plus the bottom safe area only in the corner of its enabled IM entry. Header IM
does not reserve either bottom corner. User dragging does not move other entries.

Runtime floating panels can be moved with the left mouse button on the title or
empty header area (also when the title is hidden). Header buttons remain clickable.
The panel stays at least 8px inside the viewport and is constrained again after a
viewport or panel resize. Closing and reopening keeps the offset in component
memory; remounting or changing the configured corner restores the default anchor.
The floating launcher (FAB) can also be moved independently with the left mouse
button. Movement below 4px is treated as a normal click; releasing after a drag
does not open or close the chat. Keyboard activation remains available. Its position
follows the same viewport limits and in-memory lifetime as the panel; opening or
closing the panel does not move either element. Initial placement still honors the
host's IM reservation. Inline/design-preview layout and touch interactions are unchanged.

`@shenbi/locode-runtime-components/floating-drag` exports `useFloatingDrag` for other
runtime floating surfaces. Pass the element ref, enabled/visible flags and a reset
key (configured corner or host identity); `clickable: true` enables the 4px click
threshold and click-capture guard for launcher buttons. Apply the returned transform
to the measured element and pointer handlers to its handle. The measured bounds must
include decorations such as unread badges. For animated, lazy-mounted surfaces,
set visible only after mounting/opening animation completes. Hiding preserves the
offset; disabling or changing the reset key clears it. The hook owns no persistence
or network state.

In inline mode, `fillContainer: true` fills the parent's available width and height,
ignoring configured panel dimensions and the viewport height cap. Give the parent a
definite height (including a height assigned by flex/grid). Messages scroll inside
the panel. The setter hides width/height while this option is active, retaining their
values for when it is disabled. Floating mode ignores this option.

The application runtime supplies a draggable conversation divider to inline chats in both
business pages and the assistant workspace. Narrow panels show the list in a drawer.

Runtime chat width follows its parent container. Page `viewport` dimensions configure the
editor's simulation canvas and do not impose a runtime minimum width. Content that requires
a fixed width defines it in its own layout and provides internal horizontal scrolling while
the containing runtime shell stays within its available width.

Messages may include an optional epoch-millisecond `createdAt`. It renders above the bubble as a muted 11px timestamp with seconds (and a date for older days). Hosts retain the original time during streaming; welcome messages and legacy messages without a timestamp show none. Inline roots and content use `min-width: 0` so flex containers can shrink below the requested width.

Conversation items may provide a plain-text `description` for a host-supplied status.
The conversation header shows refresh and new actions. Each saved conversation can expose
a delete action on hover or keyboard focus. The host supplies `onPrepareConversationDelete`
to read that conversation's revision and return the deletion callback for confirmation.
Filters and pagination use the `conversationToolbar` slot.

The optional `conversationNotice` slot displays host recovery feedback even when the
sidebar is hidden. `inputDisabled` blocks composing and attachment uploads while keeping
conversation navigation available. A narrow drawer closes after the host changes the
active conversation, so failed selections leave the navigation accessible.

## Flow instance view

`FlowInstanceView` lazily loads the workflow designer's public `instance-view`
entry. Nodes, edge paths, runtime states, progress details, zoom and minimap share
its read-only `InstanceCanvas`; there is no second runtime renderer. Input may be
an authorized native snapshot, a gateway data envelope, or serialized JSON. The
transport adapter preserves the instance's bound formal definition, layout and
runtime records. It does not fetch or mutate business data or editor state.

The applications host loads snapshots by `flowInstId`/`flowCode` through the
existing authorized instance API. Requests are cancelled on input changes and a
previous instance is never displayed under a new instance identity. PageSchema
and React consumers use `FlowInstanceView` directly.
