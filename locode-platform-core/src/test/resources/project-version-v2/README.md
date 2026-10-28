# Format 2 native archive contract fixtures

These examples are synthetic, normalized vectors. They are not runnable pages, APIs or flows,
and must not be uploaded into TestDB or presented as native database collector output.

- full-package: draft and formal definitions, a formal-only page, orphan API, native workspace
  document and node registry, draft/formal tables, role permissions, project i18n, resource
  references, composite identities, and a legal 160-character node ID.
- partial-package: the selected category page and forward dependencies, including an API cycle.
  It carries selected native node records and necessary ancestors, plus application context and
  the complete frozen source database descriptor inventory (including unused/zero-table databases).
  It omits the complete workspace document and excludes reverse callers and unrelated objects.
- commands.json: independent active endpoint request bodies; counters are decimal strings.
  requestSchema/endpoint are test harness metadata, never HTTP fields. null means no request body.
  There is no commandType or generic EXECUTE envelope. FULL RESTORE selects exactly one fixed
  development sourceCommitId or released versionId, then uses a seven-field frozen execution request.
  It accepts no partial selection. Public module import uses import-sessions, design-plans/designs,
  verifications, import-plans/imports and abandon under the session route; removed direct import
  routes are rejection vectors. Database mappings explicitly name every source; targets may repeat.
  RESTORE operation abandon has a separate operations/{operationId}/abandon route and requires
  exact expectedState/expectedPhase plus confirmStopGitSync=true; no caller-supplied DB proof.
- expectations.json: scope, unchanged ordinary text, typed identity, native SOURCE_ID and
  mapping vectors. B/C independence assumes a shared database where source keys are occupied.

These packages are mixed storage-format vectors, not live collector results. Production capture
has three separate purposes:

- Git DRAFT records only draft page/API bodies and flow 0 as development content, while preserving
  the original ER and referenced TableStruct designs. Read-only metadata baselines do not replace
  those drafts. No page/API/flow formal fallback is allowed when a draft is absent.
- CURRENT content exchange requires no Git setup. It uses the same draft page/API and flow 0
  sources, but table structure is metadata-only. Its ER projection uses captured metadata and
  presentation layout, excluding draft/physical structure caches. Its manifest type remains DRAFT.
- RELEASE captures published page/API bodies and each flow's maximum non-deleted version,
  including 0 when it is the only version. Such a flow keeps its real DRAFT/0 identity; no other
  DRAFT is admitted. It does not test flowState/firstNode runtime readiness. Released content
  export reads the chosen ApplicationVersion's fixed Git archive rather than recapturing the DB.

A reference to another flow version never expands these sources. Workflow startup version parameters remain in their original JSON and do not become exact-version
import requirements. Omitted/0 selects latest at runtime; explicit positive versions remain selected.
Import advice about a requested version is non-blocking. Ontology JSON is auxiliary input and does
not impose role, source, version or completeness constraints. Operator
project permissions and actual resource authorization remain independent mandatory checks.

Every source-associated database descriptor survives FULL and PARTIAL selection. Preview
`databases`/`databaseCount` is derived only from the frozen package. This is not a full shared-database
export: only metadata explicitly referenced by the application's ER and APIs is captured.
Unrecorded physical indexes, view SQL or other database features are outside the metadata claim.

Every definition has one BODY containing an original native JSON object or an aggregate-array
pointer. React source/modules and Markdown docContent remain in their native attributes.
Business files live directly at the package root and keep the IDE relative name, without a fixed
workspace/ directory; a non-JSON name gets a .json suffix. Manifest files and locations use the
same paths. .locode and manifest.json are reserved workspace root names.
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

.locode/workspace.json has the ApplicationDocument envelope: its docContent is a structured JSON
value containing the source fileTree envelope. Only plan/requirement keep docContent as Markdown
strings; other document types expand their database JSON strings for readable archive output.
Database DOC_CONTENT remains a string, serialized again when importing or restoring JSON documents.
It appears only for FULL when the source document exists.
.locode/workspace-nodes.json is a flat array of native node records for directory/file-node BODY
pointers; it is not a second reconstructed workspace tree. Empty directories remain native records.

Normalized reference fields model contract vectors, not active business adapters. Actual typed
reference extraction and target authorization are checked separately against real domain fields.
Definition versions and published content digests remain native domain facts. Import bindings
contain only source and target identities, with no version/receipt mapping. Frozen target content
digests and real metadata/physical checks still protect writes. Complete source PKs are never truncated. Composite, long,
or reserved-prefix keys use sha256 of canonical {kind, sourceKey} only as an index identity.

Hashes and content digests are real. Git/ZIP envelope checks preserve payload bytes and validate
the manifest, paths, sizes, hashes and typed reference declaration identities. Unresolved application identities and original runtime version parameters are preserved source facts. Import decoding separately parses
native JSON once, checks pointers/source PKs and returns defensive copies.

All fixture object/manifest files are readable multiline JSON. Production collectors and the
shared Git/ZIP tree writer use Fastjson PrettyFormat plus WriteMapNullValue; already supplied
BODY bytes are never parsed or reformatted by transport. The compact canonical representation
is used only for identity/content/request digests. These are separate byte representations:
file SHA/bytes describe the saved readable text, while contentDigest describes canonical facts.

Run from the repository root using the existing frontend Ajv 8 dependency:

    node locode-platform-core/src/test/scripts/project-version/validate-s01-contracts.mjs

This checks schemas and vectors only; it does not exercise DB, remote Git, restore/import
transactions or prove that the examples are runnable application data.
The current command and storage vectors pass 53 positive assertions and 75 rejection assertions.

`GitVersionPackageTest` uses this real FULL fixture for local bare Git writes, fixed SHA reads,
IDE path preservation, exact operation reuse and concurrent HEAD CAS. `GitColdRepositoryTest`
uses real bare object databases and fetch commands with a local transport seam while the public
configuration remains HTTPS Token. It covers cold history/diff/tag reads through private cache
refs, unchanged HEAD/local branches, the original remote commit as the first local write's parent,
preserved ordinary files and collisions, native identity checks, and remote rewinds/deletions.
Reads return only the manifest-managed native tree; unmanaged ordinary files stay in the branch.
These tests do not contact an HTTP server or remote Git repository and do not prove remote deployment acceptance.

Git development-version tests also preserve a complete appSetUp JSON object, including unknown
extension fields and old value types, and unresolved dependency facts with diagnostics. Local writes,
fixed reads, cold private-cache history and ZIP exchange share one storage-format validator.
Application value types, diagnostic severity and unresolved dependency targets do not gate file
transport. RELEASE preserves native records without checking whether a workflow is runnable;
only its single-definition flow DRAFT/0 exception is allowed. Module import separately proves target
identity, permissions and actual application-reference conversion. Ontology document JSON is retained
whole, without semantic completeness checks, mandatory business bindings or JSON-field rewriting. Same-project Git Restore
uses the shared archive contract, restores the complete appSetUp object and document strings,
and does not validate interface field values or reference completeness. Ownership, original keys,
concurrency, workspace structure, file hashes and shared/runtime protections remain enforced.
Module sessions freeze the complete source and selection. Source metadata becomes real target
TableStruct and tableDesign drafts; the user then follows normal Diff/SQL publication, physical
readback and metadata synchronization. Only verified real metadata IDs may satisfy dependent
page/API references. A draft ID never substitutes for a metadata ID. Both CURRENT and
RELEASE content imports write page/API drafts and flow 0 without automatic publication or DDL.
A Git development archive carrying table drafts must be re-exported through content exchange,
not passed around the staged database-design flow. Abandoning a session does not undo saved designs
or published DDL, and cannot clear unknown/RUNNING/NEEDS_REVIEW operations.

The separate RESTORE operation action stops remaining Git synchronization only after durable
DB_APPLIED evidence. Its exact original state must be FAILED or NEEDS_REVIEW and its phase must
be DB_APPLIED, LOCAL_COMMITTED, BRANCH_PUSHED or REMOTE_VERIFIED. The server locks and CAS-checks
the original RESTORE operation, records state ABANDONED while preserving its phase and applied
facts, and reports gitSyncAbandoned=true / syncStatus=GIT_SYNC_ABANDONED. It does not mark success,
undo platform data, write Git or re-execute content. Later work starts from a new reviewed plan.
Runtime DB evidence and concurrency are proved by Java operation tests, not this request schema.

Source exclusions and import blockers need actionable exits: save/publish the source and read it
again; prepare an authorized real target binding; publish/sync a target design; change database
mapping before writing; or abandon and recreate a smaller explicit selection. Required references
cannot be silently skipped. Unsupported physical verification must identify its scope and allow a
supported target or an explicit exit, not a success claim.

Default reference discovery records static paths only and never validates or executes expressions.
The runtime helper shares its wrapper/static classification; real runtime wrappers remain intact,
constant/function/expression are not unwrapped, and list-as-map uses the last same-key item with
template taking precedence. Import separately records unresolved rewriting paths as migration facts.
FULL/PARTIAL describe scope, not cross-project import readiness. Managed history follows the first parent and ends at the first
ancestor without manifest.json; a corrupt present manifest and an invalid current HEAD remain errors.
