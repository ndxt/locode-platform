# Format 2 native archive contract fixtures

These examples are synthetic, normalized vectors. They are not runnable pages, APIs or flows,
and must not be uploaded into TestDB or presented as native database collector output.

- full-package: draft and formal definitions, a formal-only page, orphan API, native workspace
  document and node registry, draft/formal tables, role permissions, project i18n, resource
  references, composite identities, and a legal 160-character node ID.
- partial-package: the selected category page and forward dependencies, including an API cycle.
  It carries only selected native node records and necessary ancestors, plus application context.
  It omits the complete workspace document and excludes reverse callers and unrelated objects.
- commands.json: independent active endpoint request bodies; counters are decimal strings.
  requestSchema/endpoint are test harness metadata, never HTTP fields. null means no request body.
  There is no commandType or generic EXECUTE envelope. FULL RESTORE uses a fixed source SHA
  and a complete seven-field server-frozen execution request; it accepts no partial selection.
- expectations.json: scope, unchanged ordinary text, typed identity, native SOURCE_ID and
  mapping vectors. B/C independence assumes a shared database where source keys are occupied.

Every definition has one BODY containing an original native JSON object or an aggregate-array
pointer. React source/modules and Markdown docContent remain in their native attributes.
Workspace paths keep the IDE relative name; a non-JSON name gets a .json suffix.
There is no artifact index, codec conversion, split source, alias or old-package fallback.

Module/page/API/flow BODY fixtures carry their native sourceId. A null sourceId exports as the
object's own scalar ID; an existing lineage value is retained. This does not change manifest
sourceKey/objectKey/portableKey. The synthetic import vectors cover target-scoped lineage reuse,
globally free original ID retention, occupied original ID allocation, and excluded project/tenant
candidates. Verified shared lineage can retain distinct typed source tuples pointing at one
target; it still requires target evidence and explicit confirmation before a content update.
These vectors do not grant shared-resource writes or replace importer/transaction tests.

The repository's `.gitattributes` disables text conversion for both package directories:
their declared file hashes cover exact bytes, so a Windows checkout must not rewrite line endings.

.locode/workspace.json has the native ApplicationDocument shape: its docContent is a String
containing the source fileTree envelope. It appears only for FULL when the source document exists.
.locode/workspace-nodes.json is a flat array of native node records for directory/file-node BODY
pointers; it is not a second reconstructed workspace tree. Empty directories remain native records.

Normalized reference fields model contract vectors, not active business adapters. Actual typed
reference extraction and target authorization are checked separately against real domain fields.
Only flow versions identify historical definitions; other binding version values remain native
receipts requiring actual target proof. Complete source PKs are never truncated. Composite, long,
or reserved-prefix keys use sha256 of canonical {kind, sourceKey} only as an index identity.

Hashes and content digests are real. Git/ZIP envelope checks preserve payload bytes and validate
the manifest, paths, sizes, hashes and declared references. Import decoding separately parses
native JSON once, checks pointers/source PKs and returns defensive copies.

All fixture object/manifest files are readable multiline JSON. Production collectors and the
shared Git/ZIP tree writer use Fastjson PrettyFormat plus WriteMapNullValue; already supplied
BODY bytes are never parsed or reformatted by transport. The compact canonical representation
is used only for identity/content/request digests. These are separate byte representations:
file SHA/bytes describe the saved readable text, while contentDigest describes canonical facts.

Run from the repository root using the existing frontend Ajv 8 dependency:

    node document/delopAndVersion/process/scripts/validate-s01-contracts.mjs

This checks schemas and vectors only; it does not exercise DB, remote Git, restore/import
transactions or prove that the examples are runnable application data.

`GitVersionPackageTest` uses this real FULL fixture for local bare Git writes, fixed SHA reads,
IDE path preservation, exact operation reuse and concurrent HEAD CAS. `GitColdRepositoryTest`
uses real bare object databases and fetch commands with a local transport seam while the public
configuration remains HTTPS Token. It covers cold history/diff/tag reads through private cache
refs, unchanged HEAD/local branches, the original remote commit as the first local write's parent,
preserved ordinary files and collisions, native identity checks, and remote rewinds/deletions.
Reads return only the manifest-managed native tree; unmanaged ordinary files stay in the branch.
These tests do not contact an HTTP server or remote Git repository and do not prove remote deployment acceptance.
