# DB semantic acceptance

Use for table/metadata acceptance beyond structural validation. Map requirement/model properties
to the actual physical columns and runtime `propertyName`; compare key/type/length,
null/default/generation/reference behavior and reviewed relationships. A fixed value alone does
not imply NOT NULL, and a model relationship alone does not imply a physical foreign key.

For structure edits, compare complete `draftColumns` when metadata exists; a draft-only public
context uses `columnsSource=draft` and `columns`. Verify independent native layers. After
an authorized publication/sync, independently read physical and metadata state and retain their
actual IDs/versions. Exercise required writes/reads through the intended API contract, including
omitted/null/default cases relevant to the requirement. An empty SELECT proves neither fields
nor defaults; a draft save does not execute DDL.

Use `checklist.md` for the live/offline structural route. Keep publication, actual metadata
readiness and behavior checks separate, and retain unresolved dependencies in the existing plan.
