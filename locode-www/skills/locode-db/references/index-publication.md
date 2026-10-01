# Ordinary and unique indexes

Use the current `db_create_draft_table` / `db_save_draft_table_columns` schema. Both accept an optional `indexes` array with the complete desired draft definitions. Column saves require the `expectedFingerprint` captured before editing and the complete column list; omitted `indexes` preserves the saved definitions.

```json
{
  "indexes": [{ "indexName": "UQ_EXAMPLE_CODE", "indexType": "UNIQUE", "indexFields": ["CODE"] }]
}
```

- `indexType` is exactly `NORMAL` or `UNIQUE`. `indexFields` is a nonempty, ordered, distinct list of existing column names, all ascending. Identifiers are unquoted ASCII letters/digits/underscores, beginning with a letter or underscore. Expressions, filtered/descending indexes and other index types are unsupported; do not silently substitute another definition.
- `indexComment` is draft documentation, not a published physical comment. A column's numeric `index` field is display order and does not create an index. Application-generated IDs do not establish a database uniqueness constraint.
- Preview and independently reread the saved draft. Inspect publish SQL: it includes missing index creation. Existing physical indexes require fresh JDBC evidence. Same name with different/unknown uniqueness, order, fields, filter or direction fails; do not drop/recreate to bypass it.
- Publication is additive: removing a definition, or passing `indexes: []`, does not remove a physical index. Do not claim physical deletion or exact index-set synchronization.
- After publication, read `verificationLayer: "physical"` and check the requested index name, uniqueness and ordered fields. DDL receipts and draft metadata alone are insufficient. Execute authorized positive/negative behavior tests separately; UNIQUE null semantics and CHECK constraints are not inferred.
- A failed create/DDL/readback may have partially applied. Read draft, metadata and physical state before retrying. Never replay creation or DDL blindly. Missing metadata after partial new-table DDL must be reconciled through the existing metadata-sync workflow before another publication attempt.
