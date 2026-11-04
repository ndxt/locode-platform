# Standalone workflow definitions

For explicit approval/workflow/pending-approval requests, produce a standalone `<业务>流程.flow.json` in the existing project/user layout; reuse the required pages/APIs/metadata rather than creating a fixed set. Web files use `docType: "flow"`; JSON uses `type: "workflow-flow"` and nodes/edges, never PageSchema ActionChain arrays.

Read `skill://locode-flow/references/flow-document-schema.md` and, for approval, `skill://locode-flow/references/approval-flow-patterns.md`. Read `skill://locode-flow/references/workflow-nodes/index.md`, then the needed `base.md` or `route.md` under that directory. The structural approval example is `skill://locode-flow/references/examples/approval-flow.flow.json`.
Its module/page/participant-role placeholders are not live identities. Replace them from current
native context, supply the confirmed approver variables and run the normal layout/save workflow;
passing structural validation does not prove that its users can handle the workflow.
The example combines an applicant/correction step with S, L and F to show their different
topologies; it is not a requirement to combine modes in every workflow. Default S/O/W/F dedup
can automatically complete an approver who already agreed earlier in the same flow, so do not
assume every example step produces a new manual todo. Its companion
`skill://locode-flow/references/examples/approval-task.page.json` demonstrates the F handling
form; replace its API placeholder and use the handling-page guidance in `approval-flow-patterns.md`.

- Allocate new document IDs through `skill://locode/references/artifact-identity.md`; preserve existing backend flowCode and graph-local IDs. Do not infer document ID length from examples.
- Read the current application's business modules, select the owning module from the confirmed task scope, and set its real ID in `attrs.moduleId` before writing a new flow. Preserve the saved `attrs.moduleId` on update. Directories do not determine module ownership; a root `moduleId` or artifact-stage argument does not populate this field. If the owner is ambiguous, clarify only that dependent item rather than inventing or moving it to another module.
- Minimal approval: start → commonly → end. For the standard page-opening behavior, set `properties.optCode` to the actual handling page runtime ID, plus the required assignment fields `optType` and `roleType`. Use `NO` when the application's task list deliberately chooses its own handling behavior; parameters and approval rules remain available without a selected page.
- Resolve organizational approvers from existing user–department relations and administrative
  posts/stations before considering system permission roles; follow the assignment section of
  `approval-flow-patterns.md`. Read actual unit/category codes instead of treating business titles
  as application roles. Honor an explicitly confirmed different assignment rule; clarify only
  missing or ambiguous rules/mappings. `roleType: "NO"` requires an explicit no-role decision.
- Read native module context through `mcp__locode_flow__read_module_context`, then use
  `mcp__locode_flow__read_assignment_context` when unit/post/candidate evidence is required.
  Save actual module resources through their dedicated preview/fingerprint update tool when
  requested; a `.flow.json` roles/variables array does not perform that native configuration.
- Prefer declarative `optParam.approve` modes S/O/W/L/F on commonly nodes. `mcp__locode_flow__build_approval_fragment` can construct the same ordinary fragment as the editor macro; supply the actual rule/bindings and connect business entry/result paths. See `approval-flow-patterns.md`; it does not save or publish.
- Built-in approval/workflow runtime metadata and APIs already exist. Do not recreate them. Custom Gateway workflow APIs belong to `locode-api` and its gateway-workflow contracts.
- Do not create a menu for the workflow definition. Menus point to visible todo/list/handling pages; definitions open through the workflow panel/canvas.

After saving, verify IDs, page/action references and all required branches against the latest backend definition. A definition readback is not a completed process instance: retain explicit pending checks for start, assignment, approval/rejection paths and terminal state where required.

Ordinary operation nodes have at most one outgoing edge. Preserve operation bindings and add a routing node for conditional outcomes; see `workflow-nodes/route.md`. Start and end follow their entry/exit restrictions.

For requested automatic layout or missing useful geometry, use `layout-workflow.md` and the
available `flow_layout` candidate. A valid authored layout needs no extra layout call. Inspect its
quality without removing business branches, then save through the active workspace/transaction
channel; validation/diff are optional diagnostics. Existing drawings preserve protected/manual
geometry unless the requested change covers it. A layout candidate does not itself prove saving
or process execution.
