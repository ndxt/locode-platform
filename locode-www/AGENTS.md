# AGENTS.md

Guidance for AI coding agents working in `locode-www`.

## Scope

- This repo is now a pnpm monorepo centered on `apps/*`, `packages/*`, and `packages/editor-plugins/*`.
- The legacy standalone `apps/im` app and port 5180 entry have been removed. Maintain IM in `apps/applications`, `packages/im`, and `packages/editor-plugins/im`.

## 济拓 customer deployment context

- User-confirmed on 2026-10-19: 济拓 uses the three separate Docker images `locode-background-apis`, `locode-web`, and `locode-agent`, under `hub.centit.com:80/locode/`.
- Known delivery tags: backend `0.1.22-r1-g77b6dced85b1`; web and agent `0.1.22-g57d0c401fc69`. These are historical delivery identifiers, not proof of the customer's currently running version or the latest release.
- The next offline delivery is a **first installation**, without Internet access but with access to an **internal model service**. Customer OS/architecture confirmed 2026-10-19: **Ubuntu 22.04, amd64**. Customer runtime confirmed 2026-10-20: **Docker 28.3.2, build 578ccf6; Docker Compose v2.24.7**. Preserve the existing runtime; the 22.04 delivery supplies no Docker/Compose host packages. The separate 192.168.137.58 test host is Ubuntu26.04.1/amd64. New Ubuntu22 userland + exact Docker/Compose isolated offline verification does not establish customer kernel/systemd/reboot or actual customer web UI acceptance. See the 22.04 package verification records; older 24/26 archives are not customer 22.04 deliveries.
- Check remote registry tags as well as the local Docker cache when identifying available versions. A missing local tag does not establish that the release does not exist.
- Installation requirements, current packaging gaps, and acceptance criteria are maintained in [the deployment guide](../document/operations/Description/deployment.md#济拓离线交付); outstanding work is tracked only in the operations backlog.

## Workspace Basics

- Package manager: `pnpm@10`
- App stack: Vite 6, React 19, TypeScript
- Monorepo file: `pnpm-workspace.yaml`
- Root quality commands:
  - `pnpm install`
  - `pnpm build`
  - `pnpm lint`
  - `pnpm lint:fix`
  - `pnpm format:check`
  - `pnpm type-check`

## Active Packages To Care About

### Apps

- `apps/preview`
  - Main preview / integration app.
  - Has `dev`, `build`, `type-check`, `test`, and Playwright `test:e2e*`.
  - Start here for page rendering, preview interaction, mock data flow, and end-to-end regressions.
- `apps/locode-shell`
  - Main editor shell app.
  - Start here for editor frame, workbench composition, plugin mounting, and shell-level routing/state wiring.

### Core packages

- `packages/schema`
  - Source of truth for `PageSchema`, node structures, actions, expressions, and component contracts.
  - Any cross-package type breakage usually starts here.
- `packages/engine`
  - Compiles and renders schema into runtime React pages.
  - Check this package for renderer, runtime, resolver, datasource, watcher, or compiled-expression bugs.
- `packages/editor-core`
  - Pure editor domain logic.
  - Owns editor state, history, command bus, file storage adapters, and schema patch helpers.
- `packages/editor-ui`
  - Editor host shell and plugin runtime realization.
  - Check here for activity bar, sidebar, inspector, command palette, host hooks, shortcut wiring, and plugin activation issues.
- `packages/i18n`
  - Shared locale resources.
- `packages/expression-input`
  - Shared expression editing UI / logic.

### Plugin packages

- `packages/editor-plugins/api`
  - The only plugin protocol source.
  - Check here first if a plugin manifest, command contribution, menu contribution, shortcut, or `PluginContext` contract breaks.
- `packages/editor-plugins/files`
  - File panel and file workflow behavior.
- `packages/editor-plugins/setter`
  - Inspector / setter panel behavior.
- `packages/editor-plugins/gateway`
  - Gateway-related editor integration.
- `packages/editor-plugins/app-settings`
  - Current project configuration, native Git versions, and resource publication workbench.
- `packages/editor-plugins/logic-flow`
  - Logic flow editing behavior.
- `packages/editor-plugins/page-canvas`
  - Canvas-specific page editing behavior.

Projects are created by administrators in the management platform. The development IDE opens and
switches existing projects; its project menu does not create projects or clone repositories.
Project Git configuration and version operations belong to the native Versions and Releases workbench.

## Fast Bug Triage

- Preview page renders wrong:
  - Check `apps/preview` first.
  - Then inspect `packages/engine` and `packages/schema`.
- Editor shell opens but panels/commands/selection behave wrong:
  - Check `apps/locode-shell`, then `packages/editor-ui`, then `packages/editor-core`.
- Undo/redo, save, open schema, patch node props fail:
  - Start in `packages/editor-core`.
- Plugin tab/menu/shortcut/command missing or not activating:
  - Start in `packages/editor-plugins/api`, then the concrete plugin package, then `packages/editor-ui`.
- Schema fields or component contracts changed and many packages fail together:
  - Start in `packages/schema`.
- Built page behavior is wrong but editor-side schema looks correct:
  - Check `packages/engine` before changing editor packages.

## Recommended Read Order

When touching architecture-sensitive code, read package READMEs before random source diving:

1. `packages/schema/README.md`
2. `packages/engine/README.md`
3. `packages/editor-core/README.md`
4. `packages/editor-ui/README.md`
5. `packages/editor-plugins/api/README.md`
6. Concrete plugin README if the bug is plugin-specific
7. `../document/frontend/README.md` and `../document/page/README.md` for cross-package rules

## Commands By Scenario

### Whole repo

```bash
pnpm lint
pnpm type-check
pnpm build
```

### Preview app

```bash
pnpm --filter @shenbi/preview dev
pnpm --filter @shenbi/preview type-check
pnpm --filter @shenbi/preview test
pnpm --filter @shenbi/preview test:e2e
```

### Editor shell

```bash
pnpm --filter @shenbi/locode-shell dev
pnpm --filter @shenbi/locode-shell type-check
pnpm --filter @shenbi/locode-shell test
```

### Engine / schema / editor packages

```bash
pnpm --filter @shenbi/engine test
pnpm --filter @shenbi/editor-ui test
pnpm --filter @shenbi/editor-core test
pnpm --filter @shenbi/schema test
```

### Plugin boundary enforcement

```bash
pnpm lint:plugin-context-boundaries
pnpm test:plugin-context-boundaries
```

## Practical Rules For Agents

- Prefer fixing the narrowest owning package instead of patching around the bug in an app.
- If a bug crosses package boundaries, confirm whether the real source is `schema`, `engine`, `editor-core`, `editor-ui`, or a concrete plugin before editing.
- Do not invent new plugin host contracts in plugin packages; `packages/editor-plugins/api` is the protocol source of truth.
- Do not push editor-only behavior into `packages/engine`.
- Do not duplicate schema patch logic in apps; keep it in `packages/editor-core`.
- When a change affects stable contracts, update the related package README if the documented boundary changed.

## Files And Paths Worth Knowing

- `package.json`
- `pnpm-workspace.yaml`
- `scripts/check-plugin-context-boundaries.mjs`
- `apps/preview/src`
- `apps/locode-shell/src`
- `packages/schema/types`
- `packages/schema/contracts`
- `packages/engine/src`
- `packages/editor-core/src`
- `packages/editor-ui/src`
- `packages/editor-plugins/*`

## Feature Map

### Preview shell composition

- `apps/preview/src/App.tsx`
  - Main integration entry for the editor shell in preview mode.
  - Wires `activeDocument`, `usePreviewWorkspaceState`, `usePreviewPersistence`, canvas callbacks, tab actions, renderer save notifications, and plugin context.
- `apps/preview/src/hooks/usePreviewWorkspaceState.ts`
  - Preview-side wrapper around `useWorkspaceHost`.
  - Good place to confirm toast/message text and shell-level workspace behavior.
- `apps/preview/src/hooks/usePreviewPlugins.tsx`
  - Builds the preview plugin set and injects workspace/canvas/project proxies.
  - Start here when a plugin exists but behaves differently in preview vs shell.

### Workspace host, tabs, save and close

- `packages/editor-ui/src/hooks/useWorkspaceHost.ts`
  - Host-side workspace brain for tabs, file tree, save/undo/redo guards, close-tab confirmation, dirty file ids, and save state.
  - Start here for unsaved markers, close behavior, shell save status, file operations, and tree refresh behavior.
- `packages/editor-ui/src/commands/host-command-registry.ts`
  - Host command registration and command availability rules.
  - Start here when save/saveAs/undo/redo commands exist but do not trigger under specific focus or shell conditions.
- `packages/editor-ui/src/shortcuts/shortcut-manager.ts`
  - Host shortcut matching and runtime focus context evaluation.
  - Start here for browser default shortcut leakage, input-focused shortcut behavior, or iframe shortcut routing issues.
- `packages/editor-plugins/files/src/use-file-workspace.ts`
  - Toolbar/file-panel side of save, undo, redo, file list refresh, and file status text.
  - Useful when UI save actions look wrong, shortcut handling looks duplicated, or `editor-core` commands may still be correct.
- `packages/editor-core/src/create-editor.ts`
  - Source of truth for command registration including `tab.save`, `tab.syncState`, `tab.open`, `tab.close`, VFS writes, session updates, and `file:saved` events.
  - Start here if behavior looks like the shell triggered the right intent but command execution/state transitions are suspicious.

### Page canvas and renderer-owned document bridge

- `packages/editor-ui/src/ui/AppShell.tsx`
  - Main host UI composition.
  - Key location for canvas document wiring, renderer document bridge, tab strip callbacks, save notifications, and canvas host callbacks.
- `packages/editor-ui/src/hooks/useCanvasDocumentContext.ts`
  - Bridge between renderer-owned documents and host save/dirty/undo/redo lifecycle.
  - Start here when Gateway-like renderers and host toolbars disagree about dirty or save state.
- `packages/editor-core/src/page-document-provider.ts`
  - Page document provider that proxies page-editor save/undo/redo into core commands.
  - Useful for page-specific dirty and history state questions, especially when the page editor becomes inactive during tab switches.
- `packages/editor-core/src/renderer-document-provider.ts`
  - Renderer-owned document provider used by non-page canvas editors.
  - Start here for renderer save callbacks, `markDirty`, or `reportUndoRedoState` issues.
- `apps/preview/src/App.tsx`
  - Preview-side composition point where page `activeDocument`, page provider state, renderer document state, and shell snapshot are merged.
  - Start here when page-only tab dirty markers, toolbar save state, or tab-switch behavior differs from Gateway.

### Gateway editor drag/drop and document JSON

- `packages/editor-plugins/gateway/src/plugin.tsx`
  - Registers the `api` file canvas renderer and the Gateway component panel.
  - Start here when the Gateway editor does not mount in the shell or the wrong panel appears.
- `packages/editor-plugins/gateway/src/components/GatewayNodePanel.tsx`
  - Sidebar palette entry point.
  - Uses `buildGatewayPaletteAssets()` to render draggable Gateway node items.
- `packages/editor-plugins/gateway/src/components/gateway-palette-assets.ts`
  - Builds the actual palette metadata.
  - Converts schema contracts into shared drag payloads with `kind: 'gateway-node'`, `type`, label, icon, and visibility flags for sidebar / quick-insert / edge-insert.
- `packages/editor-plugins/gateway/src/components/GatewayCanvas.tsx`
  - Main React Flow canvas.
  - `handleDrop()` reads the shared palette payload with `readPaletteDragPayload`, validates `payload.kind === 'gateway-node'`, looks up the node contract, computes the drop position with `screenToFlowPosition()`, creates a `GatewayNode`, and emits document updates.
  - Also owns edge creation, node move/change handling, deferred document emits during drag/pan, and config-panel-driven node updates.
- `packages/editor-plugins/gateway/src/gateway-document.ts`
  - Source of truth for Gateway graph <-> document conversion.
  - `gatewayDocumentToGraph()` hydrates `.api.json` into React Flow nodes/edges with runtime handles.
  - `gatewayGraphToDocument()` serializes canvas state back to the persisted JSON shape.
- `packages/editor-plugins/gateway/src/components/GatewayEditor.tsx`
  - File-level orchestration for Gateway documents.
  - Owns local `nodes` / `edges` / `viewport`, history integration, save/dirty bridging, and synchronization with host document context.
- `packages/editor-plugins/gateway/src/types.ts`
  - Canonical runtime/document types for Gateway nodes, edges, and `.api.json`.
  - `GatewayDocumentSchema` is the persisted format: `{ id, name, type: 'api-gateway', nodes, edges, params?, viewport? }`.
- `packages/schema/contracts/gateway/`
  - Contract source of truth for Gateway node kinds, port definitions, prop metadata, icons, and colors.
  - If dropped nodes have the wrong handles, labels, or max-instance behavior, start here before editing React Flow code.
- Distinguish this from page-schema drag/drop:
  - Page canvas drag/drop lives in `packages/editor-ui/src/hooks/useCanvasDragDrop.ts` and `packages/editor-core/src/schema-tree-utils.ts`.
  - Gateway canvas drag/drop is a separate React Flow implementation and does not use `SchemaNode` insertion logic.

### Canvas interaction and selection

- `packages/editor-ui/src/ui/PageCanvasRenderer.tsx`
  - Main page canvas renderer host.
  - Start here for device preview bar, canvas viewport, selection overlay hookup, and page-frame composition issues.
- `packages/editor-ui/src/canvas/CanvasSurface.tsx`
  - Canvas mount layer for direct vs iframe rendering.
  - Important for click/hover/coordinate/event propagation problems.
- `packages/editor-ui/src/hooks/useCanvasZoom.ts`
  - Zoom, fit-to-viewport, and focus-on-selection logic.
- `packages/editor-ui/src/ui/SelectionOverlay.tsx`
  - Hover/selection boxes and overlay hit logic.
- `packages/editor-ui/src/ui/CanvasToolRail.tsx`
  - Left floating canvas tool rail.
- `packages/editor-ui/src/ui/CanvasZoomHud.tsx`
  - Bottom-right zoom HUD / minimap controls.
- `packages/editor-ui/src/ui/DevicePreviewBar.tsx`
  - Top device/viewport toolbar.
- `packages/editor-ui/src/styles/preview-ide.css`
  - Most canvas chrome styles, including grid, HUD, toolbar, and overlay visuals.
- `packages/editor-plugins/page-canvas/src/plugin.tsx`
  - Registers the page canvas renderer plugin.
- `apps/preview/src/components/PreviewCanvasStage.tsx`
  - Renders the actual page runtime content inside the canvas.

### Locode shell backend sync and draft persistence

- `apps/locode-shell/src/locode/useLocodePreviewHost.tsx`
  - Shell host adapter that injects the Locode VFS into the shared preview shell.
  - Start here to understand whether the shell is using local IndexedDB VFS or backend-synced Locode VFS.
- `apps/locode-shell/src/locode/synced-vfs.ts`
  - Backend-synced VFS adapter used in locode shell.
  - Owns local write-through plus remote draft sync, file-module initialization, and dedupe logic for repeated same-content saves.
- `apps/locode-shell/src/locode/draft-link-store.ts`
  - IndexedDB mapping between local file ids and remote draft ids / sync metadata.
  - Important when first-save vs later-save behavior differs or remote ids are reused incorrectly.
- `apps/locode-shell/src/locode/application.ts`
  - Application/module helpers including module list loading and hidden file-module initialization.
  - Start here when requests hit `/app/module/list/*` or module bootstrap behavior is involved.
  - Alternative backend-facing VFS implementation with eager tree reloads.
  - Useful for understanding server-backed tree reads, rename/move/delete behavior, and shell-only resource operations.
- `apps/locode-shell/src/locode/client.ts`
  - Shared Locode API client; source of `/apis/locode` request prefix, auth header handling, and response unwrapping.

### Useful event/command landmarks

- `packages/editor-core/src/create-editor.ts`
  - `tab.save`
  - `tab.syncState`
  - `file:saved`
  - `tab:dirtyChanged`
- `packages/editor-ui/src/hooks/useWorkspaceHost.ts`
  - `handleCloseTab`
  - `handleCloseOtherTabs`
  - `handleCloseSavedTabs`
- `apps/preview/src/App.tsx`
  - `onCanvasDocumentDirtyChange`
  - `onCanvasDocumentSchemaChange`
  - `onCanvasDocumentUndoRedoStateChange`
  - `onRendererSaveNotify`

## Testing Reality

- This repo does have targeted tests now.
- `apps/preview`, `packages/engine`, `packages/editor-ui`, `packages/schema`, and several packages use Vitest.
- `apps/preview` also has Playwright E2E coverage.
- Run the smallest relevant package test first, then widen to root checks if the fix touches shared contracts.
