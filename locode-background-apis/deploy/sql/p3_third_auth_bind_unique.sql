-- 第三方账号绑定完整性约束。
-- 应用层检查不能防止并发绑定，需在数据库层保证同一平台账号只能属于一个本地用户。
-- 执行前请确认历史数据没有重复 (INFO_TYPE, BIND_ID)，并按实际数据库方言调整索引语法。

ALTER TABLE F_USER_BIND_INFO
    ADD UNIQUE INDEX UK_USER_BIND_INFO_TYPE_ID (INFO_TYPE, BIND_ID);
