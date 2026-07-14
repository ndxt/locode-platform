-- P2: USBKey 认证 —— F_USER_BIND_INFO 增加 PUBLIC_KEY 列
--
-- 背景：USBKey 登录需要校验 UKey 对挑战码的签名，故需在用户绑定表存放 UKey 公钥。
-- 复用 F_USER_BIND_INFO（infoType='UK'）：bindId 存 UKey 设备/证书序列号，PUBLIC_KEY 存 Base64 公钥。
--
-- PUBLIC_KEY 存放 Base64 编码的 X.509 SubjectPublicKeyInfo：
--   RSA 2048 ≈ 392 字符、RSA 4096 ≈ 736 字符、EC/SM2 更短，VARCHAR(1024) 足够且预留余量。
-- 用 VARCHAR(1024) 而非 TEXT，是为了在 MySQL/PostgreSQL/Oracle/达梦/人大金仓等多种数据库上类型语义一致。
-- 如将来需存放完整 X.509 证书，可将该列改为 VARCHAR(2048) 或 TEXT。
--
-- 各数据库执行语句（任选对应一条）：

-- MySQL / 达梦 / 人大金仓(PostgreSQL兼容模式)
ALTER TABLE F_USER_BIND_INFO ADD COLUMN PUBLIC_KEY VARCHAR(1024);

-- PostgreSQL
-- ALTER TABLE F_USER_BIND_INFO ADD COLUMN PUBLIC_KEY VARCHAR(1024);

-- Oracle（VARCHAR2）
-- ALTER TABLE F_USER_BIND_INFO ADD PUBLIC_KEY VARCHAR2(1024);

-- 说明：
-- 1. 该列为可空，仅 infoType='UK' 的行使用，其它绑定类型（WX/DD/QQ/FS/PC/CP）保持 NULL，无需回填。
-- 2. 本项目不使用 Hibernate ddl-auto，DDL 需手工执行；执行前请先备份数据库。
