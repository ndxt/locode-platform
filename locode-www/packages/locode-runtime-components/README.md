# Locode runtime components

Shared React presentation components used by the preview and application runtime.

## AgentChatView

`AgentChatView` owns the chat layout, responsive current-conversation sidebar, file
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

The sidebar currently represents the current conversation only. Below 600px it
opens as a panel-local drawer; wider panels respect the collapse settings. Disabling
the title does not remove close/sidebar controls. Input rows are clamped to 1–12,
sidebar width to 120–360px, panel width to 280–3840px and height to 240–2160px before
viewport constraints. Attachment limits are clamped to 1–100. Empty input hints
follow the selected submit shortcut.

Existing AgentBubble schemas remain valid. No backend API changes or migrations
are required. Omitted new settings use their contract defaults.

In inline mode, `fillContainer: true` fills the parent's available width and height,
ignoring configured panel dimensions and the viewport height cap. Give the parent a
definite height (including a height assigned by flex/grid). Messages scroll inside
the panel. The setter hides width/height while this option is active, retaining their
values for when it is disabled. Floating mode ignores this option.
