# Approval Flow Patterns

Use this reference when the user explicitly needs approval, workflow approval, pending approval, or approval handling.

Use the declarative `approve` rule below for approval steps. An ordinary interaction node
without `approve` is for a non-approval workflow task, not a compatibility alternative for approval.

## Possible business artifacts

Reuse existing dependencies and create only the requested missing artifacts:

- A business list page for normal search and management.
- A form page for creating or editing the business record.
- A detail page for read-only display.
- A todo list page for pending approval tasks.
- An approval handling page for approve/reject/submit handling.
- A `<业务>流程.flow.json` workflow definition.

Create DB metadata when new storage is needed. Live menus use ModuleInfo; requested offline menu entries belong to the application menu document; do not create a separate workflow menu file. Do not create built-in approval runtime metadata or built-in approval APIs.

## File Relationships

- Business list page opens form/detail pages through Modal/Drawer `Model`.
- Todo list page opens the approval handling page through Modal/Drawer `Model`.
- Form page saves the business record and may start or submit a workflow only when the requested business process requires it.
- Approval handling page loads the business detail, presents approve/reject inputs, and uses integrated approval/workflow capability or a suitable custom Gateway workflow API when the business needs it.
- `.flow` `commonly.properties.optCode` uses the actual handling page runtime ID, or `NO` when the task list chooses its own behavior.
- The root `菜单.menu.json` points to visible list and todo entry pages. Keep the approval handling page hidden or nested unless direct navigation is requested.
- Do not point a menu entry to the `.flow.json` workflow definition. The flow definition is opened by the workflow editor panel/canvas.

## Instance Participants and Organizational Approval

Use native `BJ` work-item roles for participants whose identity belongs to the current instance:
the applicant/initiator normally comes from the actual creator; owner/responsible participants
come from confirmed creation inputs. Bind their real module role codes and user identities through
`create-flow`/`submit-flow` workTeam. Saving a displayed roles array does not create native module
roles. Read the actual module context; missing module/participant definitions are a capability or
configuration gap, not permission to invent them.

Use institution/department plus native `XZ`/`GW` for organizational approvers. A new dictionary
entry is not a user's appointment; confirm the user–unit–post relation. Keep application menu/API
authorization separate from who handles a workflow node.

## Resolve Approvers From Organization Data

Read `mcp__locode_flow__read_module_context` for the actual module and inherited native
variables/stages/participant roles/organizations. Use `mcp__locode_flow__read_assignment_context`
to resolve intended units, XZ/GW categories/codes, actual appointments and candidate users.
File display arrays are not proof that those module resources or appointments exist.

When the current task includes configuration changes, use the preview and returned fingerprint
of `mcp__locode_flow__update_module_context` for module resources. Native rank/station catalog
entries use `mcp__locode_flow__update_organization_dictionary`; ordinary business dictionary
updates do not write the tenant's fixed RT/ST catalogs. Reuse authorized scope, inspect the
actual diff and independently reread. Adding a code does not assign a person to that post.

The module update tool defines instance roles; it does not create personnel or physical units:

| `kind`     | Writable definition fields                                                                                      | Instance binding                                                                                                            |
| ---------- | --------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------- |
| `role`     | `roleCode`, `roleName`, optional `formulaCode` / `roleOrder`; BJ is implicit, so omit `roleType`                | Bind actual users through the instance's `flowRoleUsers` or the selected Gateway node's `workTeam` contract.                |
| `organize` | `roleCode`, `roleName`, optional `roleOrder`; this is a workflow organization role, not `unitCode` / `unitName` | Bind the role to an actual unit in the instance's `flowOrganizes`; a module definition does not create or select that unit. |

For organizational approvals, first use the workflow engine's existing user–department
associations, administrative posts and stations. Business participant names such as employee,
department manager or HR manager do not establish application `RoleInfo` codes. Do not create
matching permission roles or hard-code user IDs merely to implement those titles.

1. Resolve the unit scope from the confirmed business rule: for example, the applicant's
   department or the actual personnel department. Read native workflow assignment metadata and
   the relevant user–unit/post relations; do not silently use the developer's current department.
2. Use the discovered administrative post code with `roleType: "XZ"`, or station code with
   `roleType: "GW"` when the rule calls for a station. `roleCode` is the actual code returned by
   that category's native metadata, not a translated title or invented `deptManager`/`hrManager`
   identifier. Set the supported `unitExp`/department binding from that evidence: a post code
   alone does not limit assignment to the applicant's department, and an empty unit may match
   people across the tenant. Do not rely on the engine taking the first unit from an ambiguous
   set. Confirmed multi-department approval needs an explicit supported expression or expanded
   assignment, while preserving the requested multi-person convergence rule.
3. Use `roleType: "RO"` for a system permission role only when the confirmed assignment rule
   explicitly names such a role, using its real identity. Menu/API/data authorization remains
   separate from deciding who handles a workflow node.
4. Verify resolved assignees in the intended unit and preserve confirmed sequencing,
   multi-person approval and initiator/self-approval rules. Missing relations, ambiguous unit or
   post mapping, or an unresolved single-assignee choice block only the dependent step: ask the
   developer with the actual candidates. Do not select the first user, substitute an
   administrator/initiator, or add automatic approval as a fallback.

## Declarative Approve Rule (`optParam.approve`)

An approval step is a `commonly` (C) node whose `properties.optParam` is an object or JSON text
containing a nonempty `approve.mode`. No new node type exists — the rule is an attribute of the
interaction node:

```json
{
  "optParam": "{\"mode\":\"form\",\"approve\":{\"mode\":\"S\",\"reject\":\"route\"}}"
}
```

`approve` fields for authoring and runtime behavior. Definition diagnostics are reminders and do not block saving or publication:

| Field              | Values / type                                    | Meaning                                                                                                                                                                                                                                                                          |
| ------------------ | ------------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `mode`             | `S` / `O` / `W` / `L` / `F` (required)           | S/O/W are parallel convergence rules; L is ordered approval and F is dynamic/free approval, see table below |
| `param`            | string                                           | `W`: vote threshold — decimal number that is `> 0` and an integer when `>= 1` (`1.0`, `.5`, `2` all pass); `L`: name of the ordered approver-list flow variable **or a literal comma-separated user list** (`"u1,u2,u3"`, ordered); `F`: first approver (variable / supported personnel formula / user code); when omitted, confirmed normal node assignment supplies the first approver |
| `reject`           | `end` (default) / `toStart` / `toPrev` / `route` | Reject strategy: terminate flow / send back to initiator node / roll back to previous approval node / follow the reject exit edge                                                                                                                                                |
| `maxChainLength`   | positive integer, optional                       | `L`/`F` chain-length guard against accidental circular countersigning; unlimited when omitted                                                                                                                                                                                    |
| `urge.dailyLimit`  | positive integer, optional                       | Daily urge limit for this node (system timeout warnings and manual urges count together); unlimited when omitted                                                                                                                                                                 |
| `dedup`            | boolean, default `true`                          | S/O/W/F only: on arrival, an approver who already agreed at an approval node in this flow (or who is the initiator) is automatically completed with an audit record. Set `false` to require another review. L always requires each listed round. |
| `allowBlankSubmit` | boolean, default `false`                         | Interactive submits on approval nodes must carry an approval result (`agree`/`agree2`/`reject`); a blank submit is rejected at the entry. Set `true` only for custom pages that deliberately submit without a conclusion                                                         |
| `opinionRequired`  | boolean, default `false`                         | When `true`, a `reject` submit must carry a non-empty opinion (`approvalOpinion`/opt desc) — the common "veto must state a reason" compliance rule                                                                                                                               |

Convergence rules (checked after every submit on the approval node):

| `approve.mode` | Pattern                | Rule                                                                                                                                                         |
| -------------- | ---------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `S` unanimous  | All must agree         | All instances of the group submitted with no `reject` → pass; any `reject` → immediate veto                                                                  |
| `O` or-sign    | Any agreement passes   | First `agree` → pass (siblings auto-closed); all submitted with zero `agree` → veto                                                                          |
| `W` vote       | Threshold              | `agree` count ≥ `param` → pass; remaining unsubmitted + already-agreed < `param` → veto (unreachable)                                                        |
| `L` layered    | Sequential per-list    | Current approver agrees and a next list entry exists → node reopens to the next approver; `reject` → veto; last approver agrees → pass                       |
| `F` free chain | Countersign (post-add) | `agree` + submit carries `nextApprover` → node reopens to that person; `agree` without `nextApprover` → chain ends and passes; `reject` → whole chain vetoed |

For S/O/W/F, enabled dedup completes the target instance on arrival, before exposing a
new actionable todo. It records the automatic reason and source approval, and never
rewrites a later human submission. Only completed approval-node agreement counts;
historical rejection and ordinary nodes with an agreement-like tag do not count.
Parallel groups are fully materialized before automatic completion and convergence.

L collapses adjacent duplicate users only: A→A→B→B→A runs as A→B→A. Non-adjacent repeats
and a round assigned to the initiator remain real reviews; dedup does not skip those L
entries. First and subsequent approvers use the same normalized list. A next round is created only after agreement: any rejection
stops the remaining list and follows the configured reject strategy; if B rejects in
A→B→A, the third round is never created. F transfers to the current approver are rejected
regardless of dedup. With dedup enabled, F A→B→A records
the third round as automatic agreement and ends the chain, because that automatic
round supplies no new nextApprover. Never replay a historical nextApprover. With
dedup disabled, F A→B→A creates a real third-round todo.

## Approve Macro Expansion and Hand-Built Equivalents

The Agent tool `mcp__locode_flow__build_approval_fragment` uses the same pure constructor as
the editor macro. For example, `{"mode":"S","nodeCode":"REVIEW"}` returns ordinary canonical
`nodes`/`edges`, `entryNodeId`, `approveNodeId`, `resultNodeId`, `resultVariable` and
pass/reject conditions. Choose a nodeCode unique in the owning flow; host-generated graph IDs
need no model-supplied ID factory. Optional `approveProperties` retain the actual page binding,
participant/organization/stage fields and `optParam.approve` extensions. Optional
`expansionProperties` configure the parallel expansion node; `position` sets the origin.
Explicit `param`/`reject` override only their corresponding approval settings. W/L parameters
come from the confirmed approval rule, with no invented vote count or approver list.

The result is a fragment, not a saved or runnable flow. Connect its entry and result branch to
the actual upstream/pass/reject destinations, preserving business assignment and ownership.
Copy `passCondition` and `rejectCondition` into the corresponding outgoing edge's
`properties.transCondition`; `properties.condition` is not a workflow field.
It does not look up an application, choose approvers, save or publish. Hand-authoring an
existing valid equivalent remains supported; calling the constructor is not a save prerequisite.

The editor offers three palette entries: parallel approval (default S, selectable O/W),
ordered approval (L), and dynamic approval (F). All expand through the shared constructor
to real node combinations (three equivalent authoring paths:
drag the macro / hand-build C and configure `approve` / expand the macro then tweak):

- `S` / `O` / `W` (parallel modes): `instance` node with `multiInstType: "U"`
  (expands one C instance per approver) **+ one `commonly` C node carrying `approve`**.
- `L` / `F` (serial modes): a **single `commonly` C node** carrying `approve` (the node
  instance reopens sequentially — no multi-instance router).

Both macro forms append a result `branch`: parallel `instance(U) -> commonly -> branch`, serial `commonly -> branch`. Internal edges are inserted and persisted together with nodes and stages. The C node has exactly one unconditional exit; the result branch owns pass/reject conditions. No extra convergence node is needed. The actual upstream and business outcome destinations still need to be connected.

## Exit Edges (Pass / Reject)

Set the approval node's non-empty `properties.nodeCode`. Connect it to the result branch with a single unconditional edge, then connect branch exits using:

- pass: `_approveResult_<nodeCode> == 'agree'`;
- reject: `else` or an explicit condition on the persisted approval result.

For `reject: "route"`, configure both pass and reject paths on the result branch. `end` terminates directly; `toStart`/`toPrev` redirect. Bare `_approveResult` and `_approvals` are transient context of the approval node itself, so do not use them on the downstream branch. Existing custom conditions using these variables need explicit redesign with supported persisted values, not blind relocation.

ELSE is optional and unique. Preserve existing explicit conditions and do not invent a fallback when no condition matches.

## Submit Parameters (approval semantics)

The approval handling page submits through the workflow submit entry with:

- `approvalResult`: `agree` / `reject` (mapped to the node opt tag; invalid values rejected)
- `approvalOpinion`: opinion text
- `nextApprover`: `F` mode only — target of the countersign; with `agree` it reopens the
  node to that person, omitted it ends the chain; ignored when `reject`
- `rejectAction`: `toStart` — explicit one-shot override "veto back to initiator" that
  beats the node's configured `reject` strategy, including `route`, when this submit
  produces the group's rejection verdict

The override does not change S/O/W convergence: an O/W reject vote that still leaves the
group pending does not immediately return the flow. Do not promise a separate unconditional
return operation through this parameter.

Return reopens the existing first business node with a new task instance and its original
handler; it does not create an applicant correction page or assignment. Configure that first
node as the real applicant/correction step, and include its ordinary task in todo queries.
After correction, L starts its ordered list again while preserving old audit rounds. A prior
persisted reject result may remain while the flow is running; combine actual flow state and
result for business writeback, as described in
`skill://locode-api/references/recipes/workflow-business-integration.md`.

Submit validation on approve nodes (interactive submits): a missing conclusion is rejected
(unless `approve.allowBlankSubmit: true`; in `F` mode a blank result with `nextApprover`
means "agree and transfer"); a non-enum opt tag is rejected; `reject` without an opinion is
rejected when `approve.opinionRequired: true`; `F`/`L` approver user codes are validated
against the user directory — an unknown user code fails the submit instead of silently
stranding the chain on a nonexistent person.

## Fixed Handling Page Scaffold

The editor's fixed `createTaskPageTemplate` scaffold is separate from ShenBi Agent page
generation. Creation requires a page name and an existing submission API runtime identity.
The selected API must map the canonical fields above and perform business writeback;
the scaffold does not invent application SQL. Ordinary tasks receive a remark form,
approval tasks receive an opinion and decision form, and F additionally receives a
next-approver picker. Explicit return sends `approvalResult: reject` plus
`rejectAction: toStart`; configure a real applicant/correction node for that route.
The scaffold validates before submitting, prevents duplicate clicks, and resets loading
on failure. Optional FlowInstanceView supplies progress and node history without an
unbound approval-record query. Workspace creation saves locally and synchronizes the
page draft/file tree asynchronously and binds the created page to the node's optCode; it does not publish the page.
The scaffold declares mode and flowOptId alongside the native task context. In `params.mode === 'view'`,
its form and submission are disabled. Use this default for Agent-generated general-purpose handling
pages with standard navigation; preserve explicitly requested custom handling/view behavior.
The mode is a presentation input and does not replace server-side authorization.

For Agent-authored handling pages, use the same submission contract. The structural example
`skill://locode-flow/references/examples/approval-task.page.json` is generated from the F
scaffold: replace its API identity with the real runtime API. S/O/W/L pages omit the
next-approver field and payload; ordinary applicant/correction pages use a separate remark
form that sends `nodeOptDesc`. Keep the Gateway call inside `validate.onSuccess`, read its
`values`, use `message.content`, and reset submitting state on validation or request failure.
`FlowInstanceView` uses the actual `params.flowInstId` for native progress/history.

## Built-in Approve Variables

Consumable in transition conditions, DDE orchestration, and handling pages:

| Variable                      | Written                                                                               | Content                                                                                                                                                                                     |
| ----------------------------- | ------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `_approvals`                  | computed live on demand                                                               | `[{userCode, result, opinion, time}]` plus `agreeCount / rejectCount / pendingCount / total`                                                                                                |
| `_approveResult`              | on group convergence, **in-memory only** (evaluation context of the convergence hook) | `agree` / `reject` — **never persisted**; usable only in the approve node's own exit-line conditions (`_approveResult == 'agree'`), evaluated at convergence time                           |
| `_approveResult_<nodeCode>`   | on group convergence, persisted at the **global layer**                               | same value as `_approveResult`; **the only cross-step consumption form** — downstream routing conditions, DDE orchestration, and notification templates must reference results by node code |
| `_approveOpinions_<nodeCode>` | on group convergence, persisted at the **global layer**                               | opinions JSON `[{userCode, opinion, result}]` — for document-generation DDE / notification templates (the bare `_approveOpinions` name was removed: it had no viable consumer after M1)     |

Persistence rule (M1): the bare name `_approveResult` is **never written to the variable
store** — parallel approve groups share token layers and would overwrite each other. It
exists only as a transient value while the approve node's exit lines are evaluated. Any
consumption beyond the approve node's own exit edges — downstream branch routers, DDE
callbacks, notification templates — must use the `_approveResult_<nodeCode>` /
`_approveOpinions_<nodeCode>` persisted forms.
`_approvals` is not stored either; it is aggregated on demand from the group instances
when evaluated (e.g. `_approvals.agreeCount`, `_approvals.rejectCount` in a custom
exit-line condition on the approve node itself).

## Result Notification and Urge

- Result notification: set the approve node's `noticeType` to `"R"` — on pass/veto
  convergence the initiator and all approvers so far receive a NotificationCenter message
  (same channel/method as timeout warnings). `N`/`D` keep their original arrival-notice
  semantics; omit `R` to stay silent.
- Cancel notice: with `noticeType: "R"`, approvers whose pending task is canceled by an
  early convergence (e.g. one-vote veto) also receive a "no action needed" message, so
  the todo does not silently disappear.
- Urge (manual reminder for a pending task): `POST /flow/manager/node/{nodeInstId}/urge`
  or the `locode-api` `task-manager` node with `taskType: "urge"` (`nodeInstId` required,
  `urgeUserCode` optional). Same concept and same `FlowWarning` record type as timeout
  warning; `approve.urge.dailyLimit` caps reminders per day (shared with system timeout
  warnings — over the limit the backend rejects with error 666). Dynamically assigned
  nodes with no concrete handler cannot be urged (rejected, error 654).

## Single Approval Step

Use a `commonly` node with the requested declarative rule; a single-person/or-sign approval
can use `approve.mode: "O"`. Append a result branch only when the requested outcome needs routing:

```text
node-start(start) -> node-approve(commonly) -> node-end(end)
```

Required interaction node properties:

- `nodeName`: readable approval step name, such as `部门审批`.
- `nodeType`: `C`.
- `noticeType`: `N` unless notification is requested.
- `type`: `commonly`.
- `limitType`: `N` unless a deadline is requested.
- `expireOpt`: `O` unless deadline handling is requested.
- `optCode`: actual handling page runtime id, or `NO` when the application task list deliberately chooses its own handling behavior.
- `optType`: `A` for specified person/role assignment, `B` for dynamic assignment.
- `roleType`: assignment category resolved from the organization rule above; ask only when the
  confirmed rule or native mapping remains missing or ambiguous.
- `roleCode` or `powerExp`: required according to `roleType`.

Do not use `roleType: "NO"` unless the user explicitly asks for no role assignment.

## Multi-Step Approval

Use one L approval node for an ordered list sharing the same operation/page. Use separate
`commonly` nodes when levels have distinct business actions, pages or routing rules. Add
`branch`, `parallel`, `instance`, `converge`, or `youli` only when the business process actually
needs conditional, parallel, multi-instance, convergence, or flexible routing behavior.

## Custom Workflow APIs

Gateway workflow nodes such as `create-flow`, `submit-flow`, `task-list`, `task-manager`, `flow-runtime`, `flow-dispatch`, `flow-status`, and `flow-script` belong to `locode-api`, not this `.flow` document contract. Use them only when the user asks for custom workflow operation APIs.
