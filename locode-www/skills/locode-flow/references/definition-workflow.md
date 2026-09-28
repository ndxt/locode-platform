# Standalone workflow definitions

For explicit approval/workflow/pending-approval requests, produce a standalone `<业务>流程.flow.json` alongside its owning business pages/APIs/metadata, not a root technical-layer `flow/` folder unless requested. Web files use `fileType: "flow"`; JSON uses `type: "workflow-flow"` and nodes/edges, never PageSchema ActionChain arrays.

Read `skill://locode-flow/references/flow-document-schema.md` and, for approval, `skill://locode-flow/references/approval-flow-patterns.md`. Read `skill://locode-flow/references/workflow-nodes/index.md`, then the needed `base.md` or `route.md` under that directory. The approval example is `skill://locode-flow/references/examples/approval-flow.flow.json`.

- Generate new workflow document IDs with `id_generate` (12 lowercase hex characters). Count >1 returns `ids`, one returns `id`; preserve existing backend flowCode when referenced. Do not replace real IDs with invented values or Node-generated IDs.
- Minimal approval: start → commonly → end. The interaction node must have `properties.optCode` pointing to the real approval handling page ID/workspace option, plus required `optType` and `roleType`.
- Obtain the approver role, permission expression or assignment rule from the user's confirmed requirements. If missing, ask before generating that dependent approval step. `roleType: "NO"` requires an explicit no-role decision.
- Prefer declarative `optParam.approve` modes S/O/W/L/F on commonly nodes; use the approval pattern's current contract instead of constructing a one-hop C node.
- Built-in approval/workflow runtime metadata and APIs already exist. Do not recreate them. Custom Gateway workflow APIs belong to `locode-api` and its gateway-workflow contracts.
- Do not create a menu for the workflow definition. Menus point to visible todo/list/handling pages; definitions open through the workflow panel/canvas.

After saving, verify IDs, page/action references and all required branches against the latest backend definition. A definition readback is not a completed process instance: retain explicit pending checks for start, assignment, approval/rejection paths and terminal state where required.
