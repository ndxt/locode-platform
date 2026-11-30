-- Vastbase G100 / PostgreSQL 模式平台库。对仍使用 creator、create_time 的文件表执行一次。
BEGIN;
ALTER TABLE f_file_info RENAME COLUMN creator TO last_updator;
ALTER TABLE f_file_info RENAME COLUMN create_time TO last_update_time;
ALTER TABLE f_file_info ALTER COLUMN last_update_time TYPE timestamp(3) without time zone;
COMMENT ON COLUMN f_file_info.last_updator IS '最近更新人';
COMMENT ON COLUMN f_file_info.last_update_time IS '最近更新时间';
COMMIT;
