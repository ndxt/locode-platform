---
name: locode-react-page
description: Use when an AI agent is creating Locode React Page TSX drafts for .page.tsx/react-page files after the user explicitly asks for React, TSX, code-page generation, or when a requested page is impractical to express with Locode PageSchema JSON.
---

# Locode React Page

Default page generation uses `locode-page` JSON. Use TSX only for an explicit React/code-page request
or after explaining why the requested UI is impractical in JSON. Ordinary TSX generation does not
require ontology. Verify both tool and host support before writing; a restart cannot add support.

## Required contract

- Use `.page.tsx` / `fileType: "react-page"`. `source` contains a default-exported component;
  optional JSON `content` carries page metadata, `params` and native `paramsSchema`, never TSX.
- Preserve existing ids, purpose, input contract and source/modules when editing. Read host inputs
  from `locode.params`, not hard-coded record ids or query strings. Page access is not API permission.
- The host supplies React, AntD, icons and the Locode bridge. Do not import those runtime packages,
  platform source, arbitrary URLs or credentials. Use real Gateway ids and uploaded file ids.
- Preserve the existing state owner and Form/event flow. Initialize defaults once per opening or
  record identity, preserve edits during async options, and never save merely to prefill a form.

## Read only the selected path

1. Always read `references/runtime-bridge.md` before creating or changing TSX.
2. For inputs, metadata, defaults or prefills, also read `references/page-input.md`.
3. For a complex project with relative imports, read `references/project-modules.md`; modules have
   no independent page ids, menus or publishing. Otherwise prefer a single page source.
4. For external SDKs or static assets, read `references/external-assets.md`; dependencies must be
   in the current platform whitelist. A requested package is not permission to import arbitrary code.
5. For a new source template only, read `references/examples/basic.page.tsx`. Do not load its demo
   for an existing small edit; real data sources replace demo state.
6. For live save, read `references/live-workflow.md`: preserve metadata, use the actual code-page
   use case, validate/diff/stage/commit within authorization, then independently read back the draft.

Validate default export, import boundaries and syntax; run supported compile/preview checks and
verify the requested rendering/input/submit behavior. Distinguish source generation, draft save,
publication and observed runtime acceptance; report unavailable checks. Other metadata, API, menu
and workflow artifacts use their own Locode skills.

For application tabs, titles, unsaved protection or data refresh, read the workspace section of [runtime bridge](references/runtime-bridge.md) and [workspace tabs](skill://locode-page/references/workspace-tabs.md). Use the injected bridge rather than browser globals.
