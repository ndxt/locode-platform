# React Page Inputs

Record the page's purpose and external input names/types/requiredness from the actual host contract.
Reuse existing page metadata and preserve it during edits; do not embed real record IDs or auth
tokens in source. Page accessibility is independent of API data permission. Supply metadata in the
artifact's `content`: `params` holds defaults and `paramsSchema` maps names to native
ContextValueSchema (`kind`, `description`, `required`, nested `properties/items`). Keep TSX in `source`.
The published runtime injects the resolved values as `locode.params`; read them there instead of
hardcoding query strings or record IDs. MCP and IDE source edits preserve existing metadata.
Ordinary React page generation remains available without ontology.

For a searchable list, report or create form, declare the filters or prefill fields the caller
can supply. Describe each field's meaning, wire format and identifier source where applicable.
For a list that queries on entry, use the same resolved values for the visible controls and
the first read request. Verify that opening from the menu also works without those inputs.

Treat `locode.params` as a page-opening initialization input. Preserve the page's existing one-way
state/props and event/action flow: initialize declared defaults through its existing state owner,
then pass values downward. Do not introduce a second component-owned business store, direct DOM
prefill, or a broad effect that reapplies defaults on every render/params object identity change.
Use one initialization transition per opening/record identity, with the existing unsaved-edit
handling. Async option loading must preserve user edits and known dependent values. Existing Form
field collection/validation stays in place; initialization must not save or submit business.

## Workflow handling and view entry

Follow the [page workflow input guidance](skill://locode-page/references/page-schema.md) for
`params` defaults, consumed `paramsSchema` declarations and business parameter descriptions,
including automatically supplied context. Node mappings do not repeat same-name native inputs.
Use the [interaction-node contract](skill://locode-flow/references/workflow-nodes/base.md) for full
`optParamsJson` configuration/context, `NO` task-list handling and handling/view page selection;
use [approval patterns](skill://locode-flow/references/approval-flow-patterns.md) for submission.
These contracts apply equally to TSX; do not infer new fields from page source or replace existing
task configuration while adapting a task list.

Read resolved inputs through `locode.params`. In a generated general-purpose handling page using
standard navigation, `locode.params.mode === 'view'` defaults to disabling the form and guarding
the submission handler before any write. Preserve explicitly requested custom behavior; mode is a
presentation input and does not grant API permission. Reuse the injected bridge and the real
submission API rather than importing platform workflow code or generating a fixed artifact set.
