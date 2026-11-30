-- 对平台旧版 f_application_template 执行一次。保留旧说明及更新人字段中的数据。
BEGIN;
ALTER TABLE f_application_template RENAME COLUMN pic_id TO picture_file_id;
ALTER TABLE f_application_template
    ALTER COLUMN template_tags TYPE text,
    ALTER COLUMN last_update_time TYPE timestamp(3) without time zone,
    ADD COLUMN creator varchar(32) DEFAULT NULL,
    ADD COLUMN create_time timestamp without time zone DEFAULT NULL,
    ADD COLUMN reviewer varchar(32) DEFAULT NULL,
    ADD COLUMN review_time timestamp without time zone DEFAULT NULL,
    ADD COLUMN review_comments text,
    ADD COLUMN rel_application_id varchar(32) DEFAULT NULL,
    ADD COLUMN git_url varchar(2048) DEFAULT NULL,
    ADD COLUMN git_access_token text,
    ADD COLUMN git_info_branch varchar(255) DEFAULT NULL,
    ADD CONSTRAINT uk_template_application UNIQUE (rel_application_id);

COMMENT ON COLUMN f_application_template.last_update_time IS '上次成功同步时间';
-- 旧标签文本整体保留为一个标签，避免按未知的历史分隔符拆分。
UPDATE f_application_template
SET template_status = 'D',
    template_tags = CASE WHEN template_tags IS NULL OR TRIM(template_tags) = ''
                         THEN '[]' ELSE json_build_array(template_tags)::text END
WHERE rel_application_id IS NULL;
COMMIT;
