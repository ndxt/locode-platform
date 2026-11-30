# React Page Draft Workflow

Use this when live source persistence or preview is unfamiliar. Reuse known application/module and
existing target context. Verify actual `react-page` support; restarting cannot add missing host
capabilities. TSX needs no codePageUseCase reason token or separate approval.

A React artifact uses `source` for TSX, optional `entry`/`modules` for local imports and optional
JSON `content` for page metadata, params and paramsSchema. Preserve existing identity, metadata and
modules. Follow the current host's ordinary source save or the advertised external stage/commit
transport. Validation/diff are useful checks, not mandatory preliminary calls. See the shared live
workflow for an uncertain outcome; recover the original write instead of recreating the page.

Check the changed default export/import boundaries and syntax. Compile/preview when appropriate
and verify the requested render/input/submit behavior; preserve unsupported checks as unverified.
Saving a draft, publishing and observing business behavior are separate facts.

## Publish a saved React page

When the host advertises `artifact_publish` with `docType: "react-page"`, use the actual saved
native page ID and preserve that type. React pages share the native page publication resource
family; do not relabel them as PageSchema `page`. Project modules publish with their owning page.

The default call is a read-only preview. It reads saved TSX, modules and metadata, validates the
React project and returns the native `draftDigest` and content revision. Its digest covers the
whole native draft, including input contracts and defaults; a local source hash cannot replace it.
Within an authorized publication scope, use the returned `nextAction.kind: "confirm_publish"`
input with its exact digest. This keeps the captured project generation and native digest CAS.
An exactly published version returns `nextAction.kind: "none"` and needs no additional publish.

The result independently reads publication status and checks the real `react-page` type and
matching native digests. A changed generation or digest requires a fresh review. An unknown POST
or readback is not permission to replay: retain the original target, generation and reviewed
digest, then read native state. Publication does not prove React rendering, prefilling or submit
behavior; verify the requested runtime interactions separately.
