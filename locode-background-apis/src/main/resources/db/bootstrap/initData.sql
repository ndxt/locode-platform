-- Local development accounts only; load referenceData.sql afterwards. Offline installs generate accounts.
-- 初始化用户 admin， 密码 abc@LOCO1 通过 framework.app.psw-encrypt-type 指定加密方式，默认 BCrypt
-- BCrypt:$2a$10$LrVkQvUp1r0z5L9D4TvFL.RAJR4cQky7Y5Q3BPBQ/fzouKknIUp3a
-- SM3_SALT:vYQi9r5G61v-94yKfeb5bi-96AGq3l3-mHraUUM__7A
-- SM3:maMTbxAQJcljw9jzYygweyi2lKw412uReQFQx46DkFg
-- Sha1_SALT:4S4rROm5fkIZXEjSH0oGqxDhK3A
-- use locodetest;

INSERT INTO f_user_info
(user_code, USER_NAME, LOGIN_NAME, ENGLISH_NAME, USER_TYPE, USER_STATUS, USER_PIN, user_sex, AVATAR_IMAGE, USER_BIRTHDAY, PHONE_NUMBER, PWD_Expired_Time, email_id, ID_CARD_NO, USER_WORD, USER_TAG, USER_ORDER, USER_DESC, creator, CREATE_TIME, last_updator, last_update_time)
VALUES('U0000000', '平台管理员', 'admin', 'admin', 'M', 'T', '$2a$10$LrVkQvUp1r0z5L9D4TvFL.RAJR4cQky7Y5Q3BPBQ/fzouKknIUp3a', 'M', NULL, NULL, '13030303300', '2099-12-31', NULL, NULL, NULL, NULL, 1000, '平台唯一管理员', NULL, '2025-11-12 00:00:00', NULL, '2025-11-12 00:00:00');

-- 初始化租户
INSERT INTO f_tenant_info
(top_unit, tenant_name, own_user, tenant_status, tenant_desc, use_limit_time, tenant_fee, service_number_limit, app_number_limit, file_space_limit, data_space_limit, user_number_limit, unit_number_limit, gateway_url, LOGO_FILE_ID, creator, create_time, last_updator, last_update_time, tenant_route)
VALUES('system', '乐扣平台', 'U0000000', 'T', '乐扣平台', '2099-11-12 00:00:00', 1000000, 100, 100, 100, 100, 100, 100, NULL, NULL, 'U0000000', NULL, 'U0000000', '2025-11-12 00:00:00', NULL);

INSERT INTO f_unit_info
(UNIT_CODE, TOP_UNIT, PARENT_UNIT, UNIT_PATH, UNIT_TYPE, UNIT_STATUS, UNIT_NAME, SOCIAL_CREDIT_ID, ENGLISH_NAME, UNIT_SHORT_NAME, UNIT_WORD, UNIT_TAG, UNIT_ORDER, UNIT_GRADE, DEP_NO, UNIT_DESC, creator, CREATE_TIME, last_updator, LAST_UPDATE_TIME)
VALUES('system', 'system', NULL, 'system', 'A', 'T', '乐扣平台', NULL, NULL, 'system', NULL, NULL, NULL, NULL, NULL, NULL, 'U0000000', '2025-11-12 00:00:00', 'U0000000', '2025-11-12 00:00:00');

INSERT INTO f_user_unit
(USER_UNIT_ID, UNIT_CODE, USER_CODE, TOP_UNIT, USER_STATION, USER_RANK, POST_RANK, REL_TYPE, USER_ORDER, RANK_MEMO, last_updator, LAST_UPDATE_TIME)
VALUES('zzcwTs7S76agcKWr15211', 'system', 'U0000000', 'system', 'ZY', 'CM', 1, 'T', 1, NULL, 'U0000000', '2025-11-12');

INSERT INTO f_work_group
(group_id, user_code, role_code, user_order, auth_desc, creator, create_time, TOP_UNIT, AUTH_PARAMS)
VALUES('system', 'U0000000', 'tenantOwner', 1, '系统内置租户', 'U0000000', '2025-12-26 00:00:00', 'system', NULL);
