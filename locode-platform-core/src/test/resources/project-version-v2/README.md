# S01 format 2 contract fixtures

These are synthetic, normalized contract vectors. They are not runnable pages, APIs or workflows,
and must not be uploaded into TestDB or treated as production-codec output. S01 does not add a
format 2 production reader. S04 now validates these envelopes through the production reader;
the other normalized business bodies still do not constitute runnable codec output.
Existing domain codec examples remain in `../workspace/`.

- `full-package/`: draft/formal definitions, a formal-only unreferenced page, an orphan API,
  an empty directory, singleton workspace/testStats, table draft and metadata baseline,
  role A/M permissions and scope, project i18n, non-sensitive resource snapshots and an
  exact published ontology dependency, a second table and relation, normalized React source,
  common module and four flow-definition composite identities. External file references carry
  no file-record object or attachment bytes. A valid 160-character node ID stays intact.
- `partial-package/`: the category page with necessary forward dependencies, including an API
  cycle and resources. It excludes reverse callers, unrelated roles, documents and orphan objects;
  its workspace is a subset with needed ancestors and no full-project tombstones.
- `commands.json`: CURRENT and fixed RELEASE export, selected APPEND import, and fixed-plan
  execution. Revisions are decimal strings, including a value above JavaScript's safe integer.
- `expectations.json`: selected scope, ordinary text/local IDs to preserve, source and target
  identity vectors, and runtime/business entity kinds that must stay outside version packages.

`normalizedReferences` and `normalizedBindings` explicitly model the dependency vectors here.
They do not invent new fields in the active Gateway/page contracts. Actual reference extraction
uses the typed paths in the S01 domain matrix and the real codecs. Ontology `sourceDraftId` is
source provenance; target imported formal indexes and approval receipts are not reconstructed
from it. Formal table data is provenance unless target physical metadata was independently bound.

The package manifest stores each stable typed object once, with multiple definitions. All file
checksums and content digests are real. The partial workspace is a container/context file,
not permission to replace the target workspace singleton. Body file schema validation and actual
target ID allocation are required in later S03/S04/S07/S11 tests.

S04 corrected the synthetic scalar source-field names to the real domain primary-key whitelist
(including workspace `id`), without changing their values. React now uses `react-page`, a
`.page.tsx` BODY, SOURCE modules, and the real codec metadata shape under the fixed artifact index.
The former `react` type and JSON source placeholder were incorrect, and are not supported aliases.
The React example is still synthetic; its metadata is structurally reversible, not an application
approved for TestDB. File hashes, the long-node identity digest and both package digests were
recomputed after these corrections.

Composite keys, valid long scalar keys, and scalar keys occupying the reserved `sha256:` prefix
use `sha256:` plus SHA256 of canonical `{kind, sourceKey}`. Complete source fields remain in
`sourceKey`; the digest is an index identity, never the native target business primary key.

From the repository root, using the existing frontend Ajv 8 dependency:

```powershell
node document/delopAndVersion/process/scripts/validate-s01-contracts.mjs
```

This checks the new JSON schemas and fixture invariants. It does not prove that the legacy reader,
restoration, publishing, import transactions, remote Git or the OA sample work. Do not change
expected vectors merely to make an implementation pass; repair the contract or implementation
when a real domain rule requires it.
