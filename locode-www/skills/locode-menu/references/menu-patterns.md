# Locode Menu Patterns

Use this reference before deciding menu hierarchy and page links.

## Default Creation Rule

When the user asks for Locode business capabilities, create/sync visible menu entries by default unless the user explicitly says not to create menus.

In live Locode backend mode:

- Do not create `菜单.menu.json`.
- Call `menu_list`, then `menu_validate`, `menu_stage`, and confirmed `menu_commit` with an `operations` batch.
- Let menu commit atomically write the reviewed ModuleInfo batch and independently read it back.
  It does not create permission APIs or mutate RolePower grants. A changed fingerprint requires a
  new review; an uncertain write is recovered by reads rather than another commit request.

In offline/file-only mode:

- File name: `菜单.menu.json`.
- Location: workspace root, not inside a business folder.
- Purpose: offline fallback for generated business entries.
- Do not create one menu file per business capability.

Skip menus for built-in capabilities:

- Employees, personnel, users, and user management.
- Organizations, units, and departments.
- Roles and role management.
- Permissions and permission management.

Do not create menu entries for built-in approval runtime pages. For custom approval business output, create a menu for the business todo/list entry page.
Do not create menu entries for `.flow.json` workflow definition files; those open in the workflow editor.

## Entry Page Mapping

- Business list page: create one visible child menu entry.
- Dashboard/workbench page: create one visible menu entry when it is an entry point.
- Form page: no visible menu if opened by list page `Modal`.
- Detail page: no visible menu if opened by list page `Drawer` or read-only `Modal`.
- Approval todo page: visible menu entry.
- Approval handling page: hidden or nested only when direct navigation is required.

## Route and Component

Use route paths based on business slugs:

- Parent: `/attendance`
- Child list: `/attendance/approval`
- Todo list: `/attendance/approval/todo`

Set `component` to the target page id. In live backend sync, use the target page document id so the backend ModuleInfo `pageCode` points at the page. Generated offline JSON also uses the target page document id.

## Permission Key

Use stable colon-delimited keys:

- Parent: `attendance`
- List: `attendance:approval:list`
- Todo: `attendance:approval:todo`

Do not reuse API permission keys for menu entries unless the existing system convention requires it.

## Parent/Child Shape

Use a root menu item for the application or business domain, then add child entries for visible generated pages:

```json
{
  "id": "attendance",
  "parentId": null,
  "name": "考勤管理",
  "children": []
}
```

For a one-page app, one visible root item may point directly to the page. For multi-page apps, prefer a parent folder plus child entries.

## Document Ownership

In live backend mode, ModuleInfo owns the complete generated business menu tree. When adding another generated business capability, sync the new/updated entries into backend ModuleInfo instead of creating `<业务>菜单.menu.json`.

In offline mode, `菜单.menu.json` owns the complete generated business menu tree. When adding another generated business capability, update this file's `menus` array instead of creating `<业务>菜单.menu.json`.

Keep offline `menuRoleGrants` empty unless the user explicitly asks for role authorization. Do not invent role ids. Live MCP menu operations do not mutate grants.
