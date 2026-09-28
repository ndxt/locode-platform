# React Page Inputs

Record the page's purpose and external input names/types/requiredness from the actual host contract.
Reuse existing page metadata and preserve it during edits; do not embed real record IDs or auth
tokens in source. Page accessibility is independent of API data permission. Supply metadata in the
artifact's `content`: `params` holds defaults and `paramsSchema` maps names to native
ContextValueSchema (`kind`, `required`, nested `properties/items`). Keep TSX in `source`.
The published runtime injects the resolved values as `locode.params`; read them there instead of
hardcoding query strings or record IDs. MCP and IDE source edits preserve existing metadata.
Ordinary React page generation remains available without ontology.

Treat `locode.params` as a page-opening initialization input. Preserve the page's existing one-way
state/props and event/action flow: initialize declared defaults through its existing state owner,
then pass values downward. Do not introduce a second component-owned business store, direct DOM
prefill, or a broad effect that reapplies defaults on every render/params object identity change.
Use one initialization transition per opening/record identity, with the existing unsaved-edit
handling. Async option loading must preserve user edits and known dependent values. Existing Form
field collection/validation stays in place; initialization must not save or submit business.
