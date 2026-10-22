# Locode Menu Contract

Use this reference when writing menu definitions. Source contracts are in `packages/editor-plugins/permission/src/types.ts`, `mock-data.ts`, `components/MenuManagementView.tsx`, and `components/role/api-resource-files.ts`.

## Live Backend Shape

In a live Locode backend context, send a command payload instead of creating `菜单.menu.json`:

```json
{
  "operations": [
    {
      "action": "create",
      "moduleId": "attendance-approval",
      "moduleName": "考勤审批",
      "parentId": null,
      "pageCode": "actual-page-id",
      "orderInd": 10,
      "iconUri": "icon-menu",
      "visible": true
    }
  ]
}
```

Call `menu_list` before making changes, then call
`menu_validate`, `menu_stage`, and confirmed `menu_commit`. Operations use `create`, `update`,
`delete`, `move`, or `sort`. Their fields map directly to ModuleInfo:

- `moduleId` -> `moduleId`
- `parentId` -> `preModuleId`
- `moduleName` -> `moduleName`
- `orderInd` -> `orderInd`
- `iconUri` -> `iconUri`
- `visible` -> `isInToolbar`
- `pageCode` -> `pageCode`

Offline fields such as `route`, `permission`, `cache`, `external`, `externalUrl`, and `openMode`
are not accepted by the live operation contract. Live menu grants use the real moduleId with
RolePower powerType `M`; menu commit does not create hidden permission APIs or grant roles.

The native `GET /app/module/menu/{applicationId}` snapshot returns an opaque fingerprint and all
editable `O` modules in the actual application, including hidden entries. Internal `C` modules and
application-entry `A` modules are not menu-operation targets. `menu_stage` retains the reviewed
fingerprint, before/after menu and project generation. `menu_commit` sends one atomic batch to
`PUT /app/module/menu/{applicationId}`; the backend checks identity, application, generation,
fingerprint, targets, parent relationships and page bindings before committing the transaction.
Unselected module configuration is preserved. A stale fingerprint is rejected even when the
generation is unchanged. Successful completion requires independent snapshot readback; an unknown
write receipt permits only readback recovery and must not trigger another write.

## Offline Document Shape

Offline generated menu output should be a single application-level wrapper document so the file has a stable document id:

```json
{
  "id": "9a7b6c5da00c",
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
- `component`: real page id from `file_search` (fileType page); follow nextOffset while hasMore and use file_read for target details. context_get only reports artifact counts. The UI builds options from `queryFileOptions('page')` and stores `rawValue` first, with file path kept for display/search.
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

Default generated output should use `"menuRoleGrants": []`. Use grants only when the user asks for role authorization and provides or confirms existing role ids/codes. Do not invent role ids, and do not create employee/user, organization, role, or permission master data unless explicitly requested; those are built in.

The live MCP menu operation contract does not mutate role grants. If live role authorization is
requested, use `mcp__locode_permission__read_context`, `mcp__locode_permission__stage` and authorized
`mcp__locode_permission__commit`. The context reads roles from the actual application catalog;
workflow role names are not proof of native RoleInfo identities. Only current-application roles,
unbound current-tenant general roles and actual system public/anonymous roles are eligible. Select
real module/API targets and application-owned data scope codes from that context. Permission
fingerprints, independent readback and unknown-receipt recovery are separate from menu CAS.

## API Permissions

The permission plugin can derive API resources from `api-gateway` files through `queryFileOptions('api')`. API permissions use the Gateway start route and method to build keys like `attendance:approval:list:get`. Menu permissions are separate visible-entry keys such as `attendance:approval:list`.

## Application workspace tab policies

The desktop runtime reads optional `appSetUp.workspace.menuOverrides[actualModuleId]` with
`open: reuse | new | current` and optional boolean `refresh`. These settings are saved through
application settings, not the native menu mutation payload above. Do not submit workspace policy
as a menu field or repurpose offline openMode. Read
[workspace tabs](skill://locode-page/references/workspace-tabs.md). Existing applications default to
single page and menu grants remain native ModuleInfo/RolePower authorization.
