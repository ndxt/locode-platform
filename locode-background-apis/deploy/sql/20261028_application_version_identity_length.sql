-- MySQL 8: widen only PROJECT_IDENTITY and OPERATION_ID in these two tables.
-- UUID22 generation/validation, stored values, indexes and nullability stay unchanged.
-- Apply this to existing databases before rerunning the updated S05/S09 schema checks.
SET SESSION lock_wait_timeout = 10;

ALTER TABLE f_application_version
    MODIFY COLUMN PROJECT_IDENTITY CHAR(32) CHARACTER SET ascii COLLATE ascii_bin NULL,
    MODIFY COLUMN OPERATION_ID CHAR(32) CHARACTER SET ascii COLLATE ascii_bin NULL;

ALTER TABLE f_application_version_operation
    MODIFY COLUMN PROJECT_IDENTITY CHAR(32) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
    MODIFY COLUMN OPERATION_ID CHAR(32) CHARACTER SET ascii COLLATE ascii_bin NOT NULL;
