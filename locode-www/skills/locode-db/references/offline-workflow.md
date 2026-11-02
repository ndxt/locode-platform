# Offline DB document output

Use only for explicit file export or when live DB tools/context are unavailable. This output does not create, save or publish a live database table.

Read `skill://locode-db/references/db-document-schema.md`, `skill://locode-db/references/metadata-patterns.md`, and when useful the compact example `skill://locode-db/references/examples/attendance-approval.db.json`. Follow `skill://locode/references/artifact-identity.md`: new DB document IDs use the short-ID default and native storage limits IDs to at most 32 characters after trimming; table-node IDs are graph-local and never substitute for live metadataTableId.

Check `skill://locode-db/references/checklist.md` and `skill://locode-db/references/validation-rules.md`. In Web/IndexedDB or virtual `/workspace`, validate the actual JSON inline and report manual findings; do not run bash/Node or delegate solely to run a script. For a real local output root, run `node <skill-dir>/scripts/validate-db-json.mjs <output-root>` and report script success only after exit 0. Structural JSON checks do not establish live DDL, constraints or business write behavior.
