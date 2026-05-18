# Locode Menu Patterns

Use this reference before deciding menu hierarchy and page links.

## Default Creation Rule

When the user asks for a Locode business capability, create menu JSON by default unless the user explicitly says not to create menus.

Skip menus for built-in capabilities:

- Users and user management.
- Organizations and units.
- Roles.
- Permissions.

Do not create menu entries for built-in approval runtime pages. For custom approval business output, create a menu for the business todo/list entry page.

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

Set `component` to the target page file option value. For generated Locode JSON, use the target page document id when no existing `filePath` convention exists. If the project already uses file paths in menu config, use the file path that `queryFileOptions('page')` will expose.

## Permission Key

Use stable colon-delimited keys:

- Parent: `attendance`
- List: `attendance:approval:list`
- Todo: `attendance:approval:todo`

Do not reuse API permission keys for menu entries unless the existing system convention requires it.

## Parent/Child Shape

Use a root folder when a business domain has more than one entry page:

```json
{
  "id": "attendance",
  "parentId": null,
  "name": "考勤管理",
  "children": []
}
```

Use a single root menu only for a one-page capability if the surrounding workspace does not need a parent domain folder.
