# Locode Menu Checklist

Use this checklist before finalizing menu JSON.

- In live backend mode, `permission.menu.syncGeneratedMenus` was used instead of creating `菜单.menu.json`.
- In offline mode, a single root `菜单.menu.json` was created unless the user explicitly rejected menu creation.
- Output does not create per-business menu files such as `考勤申请菜单.menu.json` or `员工菜单.menu.json`.
- Output does not recreate built-in employee/user, organization, role, or permission menus.
- Offline menu document id is an 8-character lowercase hex id.
- Offline document uses `type: "permission-menu"` and contains `menus`.
- Live backend payload contains `menus` and does not include a menu document `id`.
- Every menu item has all required `PermissionMenuItem` fields.
- `route` starts with `/`.
- `component` points to a visible entry page file option value, preferably the generated page document id when no filePath convention exists; live backend sync persists it as ModuleInfo `pageCode`.
- `permission` is a stable colon-delimited key.
- `status` and `visible` are consistent.
- Form/detail pages opened through `Modal`/`Drawer` do not get visible menu entries.
- Approval workflow output has a todo/list business menu entry when approval is required, but no menu entry for the `.flow.json` definition file.
- Menu item ids are unique across the tree.
- `parentId` values match actual parent item ids.
- `menuRoleGrants` is empty unless the user explicitly asked for role authorization.
- If offline `menuRoleGrants` is used, every `menuRoleGrants.menuId` references an existing menu item id and uses role ids.
- If live backend `menuRoleGrants` is used, every grant references an existing menu item id and uses confirmed role codes.
