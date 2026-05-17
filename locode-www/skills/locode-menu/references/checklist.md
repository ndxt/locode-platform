# Locode Menu Checklist

Use this checklist before finalizing menu JSON.

- Menu JSON was created unless the user explicitly rejected menu creation.
- Output does not recreate built-in user, organization, role, or permission menus.
- Menu document id is an 8-character lowercase hex id.
- Document uses `type: "permission-menu"` and contains `menus`.
- Every menu item has all required `PermissionMenuItem` fields.
- `route` starts with `/`.
- `component` points to a visible entry page file option value, preferably the generated page document id when no filePath convention exists.
- `permission` is a stable colon-delimited key.
- `status` and `visible` are consistent.
- Form/detail pages opened through `Modal`/`Drawer` do not get visible menu entries.
- Approval workflow output has a todo/list menu entry when approval is required.
- Menu item ids are unique across the tree.
- `parentId` values match actual parent item ids.
- `menuRoleGrants.menuId` values reference existing menu item ids.
