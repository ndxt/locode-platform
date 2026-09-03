# Document-driven website-map planning

Use this workflow when the user attaches a requirements document or asks to create a website map
from zero.

1. Read only the supplied requirements and relevant Locode context. Produce a bounded summary of
   actors, business goals, menus, logical pages, cross-page actions, data concepts, and explicit
   constraints. Mark unclear items as assumptions; do not invent backend bindings.
2. Build a valid `schemaVersion:2` skeleton containing application/entry/menu-tree/surface
   relationships. New surfaces may use `surfaceKind:"page"`, `"modal"`, or `"drawer"`; keep action
   names in `label`. Each entry gets one menu tree, while individual menu items remain inside it.
   Start from the full `draft` returned by `application_map_get`, preserve every graph-level field,
   and replace/populate only its `nodes` and `edges`. An empty-map example is:

   ```json
   {
     "id": "<preserve draft.id>",
     "applicationId": "<preserve draft.applicationId>",
     "name": "<preserve draft.name>",
     "layoutDirection": "horizontal",
     "viewport": { "x": 0, "y": 0, "zoom": 1 },
     "nodes": [
       {
         "id": "stable-application-id",
         "kind": "application",
         "title": "Application title",
         "descriptionMarkdown": "",
         "position": { "x": 0, "y": 0 },
         "syncStatus": "planned"
       },
       {
         "id": "stable-menu-tree-id",
         "kind": "menu",
         "title": "Web menu",
         "descriptionMarkdown": "",
         "position": { "x": 320, "y": 0 },
         "items": [],
         "syncStatus": "planned"
       },
       {
         "id": "stable-page-id",
         "kind": "surface",
         "surfaceKind": "page",
         "title": "Logical page title",
         "descriptionMarkdown": "",
         "position": { "x": 640, "y": 0 },
         "features": [],
         "syncStatus": "planned"
       }
     ],
     "edges": [
       {
         "id": "stable-edge-id",
         "source": "stable-application-id",
         "target": "stable-page-id",
         "relation": "contains",
         "origin": "ai",
         "syncStatus": "planned"
       }
     ],
     "implementationResources": [],
     "ignoredSourceKeys": [],
     "diagnostics": [],
     "unlinkedResources": []
   }
   ```

   A document plan with no surface or menu tree is invalid and must not be staged as a `0/0`
   proposal.

3. Call `application_map_plan_begin` with `mode:"document"`, the bounded summary, and the initial
   skeleton when available. The formal map revision must remain unchanged.
4. Process menu trees and logical surfaces serially. Before expanding a node, use its existing
   scanner evidence and requirements summary. Apply one idempotent node patch, then checkpoint
   before moving on.
5. For every page choose one primary `pageType`, write complete user-intent feature descriptions,
   and create unbound planned API resources only when implementation is actually needed.
6. Do not copy secrets, production samples, or arbitrary document prose into the map. Keep the
   summary and Markdown concise enough to drive later page/API generation.
7. After all nodes complete, call `application_map_plan_stage`. Present the complete validation and
   diff. Commit only after the user confirms; never confirm a baseline automatically.

Attachments remain runtime context. They are not persisted inside the application map.
