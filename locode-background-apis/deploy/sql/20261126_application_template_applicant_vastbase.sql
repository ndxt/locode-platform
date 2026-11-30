-- Vastbase PG 模式平台模板表升级：在应用服务停写期间执行一次。
BEGIN;
ALTER TABLE f_application_template ADD COLUMN last_updator varchar(32) DEFAULT NULL;
COMMENT ON COLUMN f_application_template.creator IS '创建人';
COMMENT ON COLUMN f_application_template.last_updator IS '最后编辑人员/申请人';

-- 旧版复提会覆盖 creator，保留记录中已知的最近申请人。
UPDATE f_application_template
SET last_updator = creator
WHERE last_updator IS NULL AND creator IS NOT NULL;
COMMIT;
