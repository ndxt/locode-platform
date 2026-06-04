# Locode Menu Contract

Use this reference when writing menu definitions. Source contracts are in `packages/editor-plugins/permission/src/types.ts`, `mock-data.ts`, `components/MenuManagementView.tsx`, and `components/role/api-resource-files.ts`.

## Live Backend Shape

In a live Locode backend context, send a command payload instead of creating `菜单.menu.json`:

```json
{
  "menus": [],
  "menuRoleGrants": [],
  "openAfterSync": true
}
```

The host command is `permission.menu.syncGeneratedMenus`. It maps menu items to ModuleInfo:

- `id` -> `moduleId`
- `parentId` -> `preModuleId`
- `name` -> `moduleName`
- `order` -> `orderInd`
- `icon` -> `iconUri`
- `visible` -> `isInToolbar`
- `component` -> `pageCode`

`route`, `cache`, `external`, `externalUrl`, and `openMode` are not persisted to ModuleInfo in live backend mode. Hidden permission APIs use `${moduleId}__menu_permission` and are created/published by the host command for new modules or when grants require a missing historical hidden API.

## Offline Document Shape

Offline generated menu output should be a single application-level wrapper document so the file has a stable document id:

```json
{
  "id": "9a7b6c5d",
  "name": "菜单",
  "type": "permission-menu",
  "menus": [],
  "menuRoleGrants": []
}
```

`menus` is the real `PermissionMenuItem[]` contract used by the permission plugin. Use the wrapper for offline generated Locode skill output and write it as root `菜单.menu.json`; use a raw `PermissionMenuItem[]` only if the target import path explicitly expects the plugin state array.

## PermissionMenuItem

Each menu item must include:

- `id`: stable menu item id, usually kebab-case such as `attendance-approval`.
- `parentId`: parent menu item id or `null` for root.
- `name`: display name.
- `order`: numeric sort order under the same parent.
- `status`: `enabled` or `hidden`.
- `route`: route path beginning with `/`.
- `component`: page file option value. The UI builds options from `queryFileOptions('page')` and uses `filePath || rawValue || path || label`.
- `permission`: colon-delimited permission key.
- `icon`: icon token such as `icon-folder`, `icon-menu`, or another existing business icon. Do not use built-in role/org/user icons unless the user explicitly asks to create custom management entries for those built-ins.
- `visible`: boolean.
- `cache`: boolean.
- `external`: boolean.
- `externalUrl`: string, empty for internal pages.
- `openMode`: `internal` or `new-tab`.
- `remark`: description.
- `children`: optional child menu items.

`status` is derived from `visible` in the menu UI. Keep them consistent in generated JSON.

## Menu Grants

`PermissionMenuRoleGrant` connects a menu to roles in offline files:

Default generated output should use `"menuRoleGrants": []`. Use grants only when the user asks for role authorization and provides or confirms existing role ids. Do not invent role ids, and do not create employee/user, organization, role, or permission master data unless explicitly requested; those are built in.

Live backend grants use role codes:

```json
{
  "menuId": "attendance-approval",
  "roleCodes": ["app-admin"]
}
```

Do not invent role codes. If role authorization is requested, use only existing/confirmed role codes.

## API Permissions

The permission plugin can derive API resources from `api-gateway` files through `queryFileOptions('api')`. API permissions use the Gateway start route and method to build keys like `attendance:approval:list:get`. Menu permissions are separate visible-entry keys such as `attendance:approval:list`.
