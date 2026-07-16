-- M2M API客户端增加说明字段。
-- 适用于已存在 F_API_CLIENT 表的环境，执行前请备份数据库并确认字段尚未存在。
-- MySQL / PostgreSQL / 达梦 / 人大金仓：

ALTER TABLE F_API_CLIENT
    ADD COLUMN CLIENT_DESC VARCHAR(500);

-- Oracle 可使用：
-- ALTER TABLE F_API_CLIENT ADD CLIENT_DESC VARCHAR2(500);
