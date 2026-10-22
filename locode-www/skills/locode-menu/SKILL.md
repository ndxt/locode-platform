---
name: locode-menu
description: Creates, syncs, reviews, and validates Locode menu definitions when an AI agent needs permission menu entries, ModuleInfo-backed backend menus, route/component/permission naming, visible business menu trees, or menu role grants for generated Locode pages.
---

# Locode Menu

Use for menu definitions only. Coordinate other artifacts with `locode`; use their domain skills
for pages, APIs, tables, or workflows. Do not generate frontend routes or application code here.

## Choose the authority

Read `references/menu-contract.md` and `references/menu-patterns.md` before writing.

- **Live backend:** ModuleInfo is authoritative. Call `menu_list`, prepare the supported
  create/update/delete/move/sort `operations`, then `menu_validate`, `menu_stage`, and authorized
  `menu_commit`. Do not create `菜单.menu.json`. `menu_list` reads the native application menu
  snapshot, including hidden editable modules, and returns its fingerprint. Staging freezes that
  snapshot; commit uses one atomic backend CAS and independently reads it back. Do not replace a
  stale preview with the latest menu or resend a write after an uncertain receipt.
- **Offline/file-only:** create or update one root `菜单.menu.json` for the complete application
  menu tree unless the user rejects menus. Preserve an existing document id; generate new document
  ids using `skill://locode/references/artifact-identity.md`. Read the compact shape in
  `references/examples/attendance-menu.menu.json` only when needed.

Live item `moduleId` is a stable readable business id; it is not an offline menu document id.
Use actual target page ids for live `pageCode` and offline `component`. Do not infer role grants:
RolePower authorization is separate, requires an explicit user request and a dedicated tool.
Offline `menuRoleGrants` defaults to `[]`; confirmed roles must be real.

## Scope and verification

- Use list/dashboard/todo entry pages. Keep Modal/Drawer form/detail pages and approval handling
  pages hidden/nested unless direct entry is requested. Never link `.flow.json` as a runtime menu.
- Do not recreate built-in user/personnel, organization, role, or permission menus.
- Follow the contract's hierarchy, unique ids, permission keys, and consistent status/visibility.
- Reuse authorization for the current agreed work; read back uncertain commits before another write.
  A menu save does not prove page runtime access or API permission; verify those separately.
- Keep the original project generation captured by list/review through staging and commit. A newer
  generation closes the current session's write path; preserve the staged menu intent and review in
  a new session. Never obtain a fresh generation just to resend an older menu operation.
- A menu fingerprint change within the same generation also rejects the old stage. If commit is
  uncertain, repeat only its readback recovery; review a new stage when the observed menu differs.
  Menu writes preserve unselected modules and configuration and do not create permission APIs.
- Before finalizing, read `references/checklist.md` and `references/validation-rules.md`.
  Live menus use tool validation and backend readback, never a local menu-file validator.
- For real local offline files run
  `node <skill-dir>/scripts/validate-menu-json.mjs <output-root>`; report `Validation: script passed`
  only on exit success. Web/IndexedDB/virtual `/workspace` (or uncertain filesystem access) uses
  manual inspection and `Validation: manual Web check completed`, listing issues and unverified
  checks explicitly. Do not launch Node, shell, or a subagent just to validate a virtual path.

For application tab opening policies, read [workspace tabs](skill://locode-page/references/workspace-tabs.md). Policies use appSetUp.workspace.menuOverrides keyed by native moduleId; offline openMode is not an application tab policy.
