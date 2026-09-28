-- Metadata design refactor: no business database changes and no draft-derived backfill.
CREATE TABLE IF NOT EXISTS F_META_TABLE_BASELINE (
  TABLE_ID varchar(64) NOT NULL,
  SERVICE_ID varchar(32) NOT NULL,
  TABLE_NAME varchar(128) NOT NULL,
  BASELINE_JSON longtext NOT NULL,
  BASELINE_HASH varchar(64) NOT NULL,
  CAPTURE_TIME datetime NOT NULL,
  CAPTURE_USER varchar(32),
  PRIMARY KEY (TABLE_ID)
);
