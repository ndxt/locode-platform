# Submit an approval or ordinary task

`submit-flow` handles both ordinary C tasks and C tasks marked with `optParam.approve`.
Use the actual pending `nodeInstId` and authenticated handling context. Approval tasks normally
require `approvalResult`; ordinary correction tasks can submit `nodeOptDesc` without a decision.

Map `approvalOpinion` from the same-named handling-page field. Return-to-applicant sends
`approvalResult: "reject"` and `rejectAction: "toStart"`; when the group reaches a reject verdict,
`toStart` overrides even a node configured with `reject: "route"`. An O/W reject vote that leaves
the group pending does not immediately return it. The flow must have a real applicant/correction
node and its handling page.
For F, pass `nextApprover` on agreement only; empty ends the chain, self-transfer is rejected,
and an eligible historical approver can complete automatically when dedup is enabled.
L follows its adjacent-merged ordered list; do not send F-style additions for L.

The output is the next-node ID list, not a business approval result. Submission success does not
mean the flow has finished, and a returned flow may retain the prior round's rejection result.
Use the actual flow state plus `_approveResult_<nodeCode>` for business writeback. Repeated or
concurrent submissions use the engine's current task-state checks; do not replay an uncertain write.

See [business integration](skill://locode-api/references/recipes/workflow-business-integration.md)
for page-field mapping, ordinary returned tasks, business state and projection synchronization;
see [approval patterns](skill://locode-flow/references/approval-flow-patterns.md) for S/O/W/L/F.
