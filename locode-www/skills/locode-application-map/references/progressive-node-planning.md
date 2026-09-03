# Progressive single-node planning

Use this workflow for document-driven plans and continuation from an existing selected node.

## Operations

1. `application_map_plan_begin`
   - Use `mode:"continue"` with `scope.rootNodeIds` for a selected branch.
   - Use `mode:"document"` for a requirements-driven skeleton.
   - One application may have only one active current-device plan.
   - `initialProposal` is a lightweight skeleton only: application, entry, menu tree, logical
     surface, and relationship records. New surfaces must have empty features/descriptions; new
     menu trees must have empty items/descriptions. Do not include API resources, `binding`, or
     `observed` data.
2. `application_map_plan_get`
   - Resume the latest 24-hour checkpoint after refresh or interruption.
   - Respect the returned `baseRevision`, `proposalRevision`, status, node states, and conflicts.
3. `application_map_plan_apply_patch`
   - Send exactly one logical surface or menu tree per patch. A surface patch may include ordered
     features, incident transitions, and planned API resources. A menu patch may include ordered
     items with `parentItemId` and item-scoped route edges, but no API resources.
   - Patch only the returned `activeNodeId`. The service rejects a later or unrelated node and
     advances `activeNodeId` itself after a successful checkpoint.
   - Include a globally unique `patchId` and the exact `expectedProposalRevision`.
   - Reusing a patch id is an idempotent replay. Stale, late, out-of-branch, or missing-resource
     patches are errors.
   - Never include `binding` or `observed`; the service rejects attempts to fabricate either.
   - A failed node does not roll back prior nodes. Record the failure and retry that node alone.
   - Use this exact outer structure (optional arrays may be omitted):

     ```json
     {
       "planId": "plan id returned by plan_begin",
       "patch": {
         "patchId": "globally unique idempotency key",
         "expectedProposalRevision": 0,
         "node": {
           "id": "the exact activeNodeId",
           "pageType": "list",
           "descriptionMarkdown": "Page-level purpose.",
           "features": [
             {
               "id": "stable-feature-id",
               "title": "Query data",
               "descriptionMarkdown": "Trigger, API/data work, component feedback, and failures.",
               "implementationResourceIds": ["stable-api-id"]
             }
           ]
         },
         "implementationResources": [
           {
             "id": "stable-api-id",
             "title": "Query API",
             "contract": { "method": "GET", "path": "/items" }
           }
         ],
         "edges": []
       }
     }
     ```

     `node.id` is not a node object wrapper and the patch is not RFC 6902 JSON Patch. Do not put
     page details directly under `patch`.

     For a menu tree, use this node shape and set `sourceMenuItemId` on route edges:

     ```json
     {
       "id": "the exact activeNodeId",
       "kind": "menu",
       "items": [
         { "id": "menu-root", "title": "Meetings", "descriptionMarkdown": "" },
         {
           "id": "menu-list",
           "parentItemId": "menu-root",
           "title": "Meeting list",
           "descriptionMarkdown": "Open the meeting work area."
         }
       ]
     }
     ```

4. `application_map_plan_control`
   - `pause` keeps completed nodes and interrupts further generation.
   - `resume` retries the same failed/waiting node, then continues in the persisted `nodeOrder`.
   - `discard` removes the active proposal from the workflow without changing the formal map.
5. `application_map_plan_stage`
   - Materializes and validates the complete proposal through the existing application-map stage.
   - If the formal revision changed, the service safely rebases non-overlapping changes. Only
     same-field conflicts pause the plan for the user.
   - This operation does not commit or confirm a baseline.

## Node content quality

- A feature description should cover trigger, parameters/data, optional API dependency, state/data
  change, feedback, and failure behavior where relevant.
- `implementationResourceIds` expresses planned APIs. Observed API calls remain evidence only.
- Prefer `list`, `form`, or `detail` for `pageType`, but preserve a useful domain-specific type.
- Generate in stable graph order, one editable node at a time. Do not parallelize node planning
  merely to reduce latency.

## Realization after planning

- Page only: generate and validate the page artifact with `applicationMapNodeId`.
- Menu only: generate/update the menu with `applicationMapMenuItemId`.
- API only: generate and validate each API with `applicationMapResourceId`.
- One-click node: APIs first, then page. Stop before page generation if an API fails.
- Use artifact validate/diff/stage for every result. Present the combined review before any commit.
