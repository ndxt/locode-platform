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
(top_unit, tenant_name, own_user, tenant_status, tenant_desc, use_limit_time, tenant_fee, database_number_limit, app_number_limit, file_space_limit, data_space_limit, user_number_limit, unit_number_limit, gateway_url, LOGO_FILE_ID, creator, create_time, last_updator, last_update_time, tenant_route)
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

-- 初始化文件库
INSERT INTO f_file_library_info
(library_id, library_name, library_type, top_unit, creator, create_time, own_unit, own_user, last_updator, last_update_time)
VALUES('locode', '乐扣平台文件库', 'I', 'system', 'U0000000', '2025-12-24 00:00:00', 'system', 'U0000000', 'U0000000', '2025-12-24 00:00:00');

INSERT INTO f_file_folder_info
(folder_id, library_id, folder_name, parent_folder, read_power, write_power, creator, create_time, last_updator, last_update_time)
VALUES('locode', 'locode', 'root', '/', 'P', 'W', 'U0000000', '2025-12-24 00:00:00', 'U0000000', '2025-12-24 00:00:00');
INSERT INTO f_file_folder_info
(folder_id, library_id, folder_name, parent_folder, read_power, write_power, creator, create_time, last_updator, last_update_time)
VALUES('locode-attachments', 'locode', 'attachments', 'locode', 'P', 'T', 'U0000000', '2025-12-24 00:00:00', 'U0000000', '2025-12-24 00:00:00');
INSERT INTO f_file_folder_info
(folder_id, library_id, folder_name, parent_folder, read_power, write_power, creator, create_time, last_updator, last_update_time)
VALUES('locode-avatar', 'locode', 'avatar', 'locode', 'A', 'G', 'U0000000', '2025-12-24 00:00:00', 'U0000000', '2025-12-24 00:00:00');
INSERT INTO f_file_folder_info
(folder_id, library_id, folder_name, parent_folder, read_power, write_power, creator, create_time, last_updator, last_update_time)
VALUES('locode-static', 'locode', 'static', 'locode', 'A', 'W', 'U0000000', '2025-12-24 00:00:00', 'U0000000', '2025-12-24 00:00:00');
INSERT INTO f_file_folder_info
(folder_id, library_id, folder_name, parent_folder, read_power, write_power, creator, create_time, last_updator, last_update_time)
VALUES('locode-help-doc', 'locode', 'helpDocs', 'locode', 'A', 'G', 'U0000000', '2025-12-24 00:00:00', 'U0000000', '2025-12-24 00:00:00');

-- 初始化数据字典
INSERT INTO f_data_catalog
(CATALOG_CODE, CATALOG_NAME, CATALOG_STYLE, CATALOG_TYPE, CATALOG_DESC, FIELD_DESC, LAST_UPDATE_TIME, CREATE_TIME, OPT_TYPE, NEED_CACHE, CREATOR, last_updator, TOP_UNIT)
VALUES('system-DT', '机构类别', 'S', 'L', '平台内置的字典，用于创建子机构时指定', '{"dataCode":{"isUse":"T","value":"编码"},"dataValue":{"isUse":"T","value":"名称"},"dataTag":{"isUse":"T","value":"启用"},"dataDesc":{"isUse":"T","value":"描述"},"extraCode":{"isUse":"F","value":"扩展编码"}}', '2021-12-27 14:31:33', NULL, 'public', '1', 'U0MudzXA', NULL, 'system');
INSERT INTO f_data_catalog
(CATALOG_CODE, CATALOG_NAME, CATALOG_STYLE, CATALOG_TYPE, CATALOG_DESC, FIELD_DESC, LAST_UPDATE_TIME, CREATE_TIME, OPT_TYPE, NEED_CACHE, CREATOR, last_updator, TOP_UNIT)
VALUES('system-PR', '职位级别', 'S', 'L', '平台内置的字典，用于关联用户和单位时指定', '{"dataCode":{"isUse":"T","value":"编码"},"dataValue":{"isUse":"T","value":"名称"},"dataTag":{"isUse":"T","value":"启用"},"dataDesc":{"isUse":"T","value":"描述"},"extraCode":{"isUse":"F","value":"扩展编码"}}', '2021-12-30 14:40:54', NULL, NULL, NULL, NULL, NULL, 'system');
INSERT INTO f_data_catalog
(CATALOG_CODE, CATALOG_NAME, CATALOG_STYLE, CATALOG_TYPE, CATALOG_DESC, FIELD_DESC, LAST_UPDATE_TIME, CREATE_TIME, OPT_TYPE, NEED_CACHE, CREATOR, last_updator, TOP_UNIT)
VALUES('system-RT', '行政职务', 'S', 'L', '平台内置的字典，用于关联用户和单位时指定', '{"dataCode":{"isUse":"T","value":"编码"},"dataOrder":{"isUse":"T","value":"排序"},"dataValue":{"isUse":"T","value":"名称"},"dataTag":{"isUse":"T","value":"启用"},"dataDesc":{"isUse":"T","value":"描述"},"extraCode":{"isUse":"F","value":"扩展编码"}}', '2023-08-09 13:56:11', NULL, 'public', '1', 'U0MudzXA', NULL, 'system');
INSERT INTO f_data_catalog
(CATALOG_CODE, CATALOG_NAME, CATALOG_STYLE, CATALOG_TYPE, CATALOG_DESC, FIELD_DESC, LAST_UPDATE_TIME, CREATE_TIME, OPT_TYPE, NEED_CACHE, CREATOR, last_updator, TOP_UNIT)
VALUES('system-ST', '用户岗位', 'S', 'L', '平台内置的字典，用于关联用户和单位时指定', '{"dataCode":{"isUse":"T","value":"编码"},"dataOrder":{"isUse":"T","value":"排序"},"dataValue":{"isUse":"T","value":"名称"},"dataTag":{"isUse":"T","value":"启用"},"dataDesc":{"isUse":"T","value":"描述"},"extraCode":{"isUse":"F","value":"扩展编码"}}', '2022-06-13 14:16:59', NULL, 'public', '1', 'U0MudzXA', NULL, 'system');
INSERT INTO f_data_catalog
(CATALOG_CODE, CATALOG_NAME, CATALOG_STYLE, CATALOG_TYPE, CATALOG_DESC, FIELD_DESC, LAST_UPDATE_TIME, CREATE_TIME, OPT_TYPE, NEED_CACHE, CREATOR, last_updator, TOP_UNIT)
VALUES('system-RL', '用户机构关系', 'S', 'L', '平台内置的字典，用于关联用户和单位时指定', '{"dataCode":{"isUse":"T","value":"编码"},"dataOrder":{"isUse":"T","value":"排序"},"dataValue":{"isUse":"T","value":"关系"},"dataTag":{"isUse":"T","value":"启用"},"dataDesc":{"isUse":"T","value":"描述"},"extraCode":{"isUse":"F","value":"扩展编码"}}', '2022-06-13 14:16:59', NULL, 'public', '1', 'U0MudzXA', NULL, 'system');
INSERT INTO f_data_catalog
(CATALOG_CODE, CATALOG_NAME, CATALOG_STYLE, CATALOG_TYPE, CATALOG_DESC, FIELD_DESC, NEED_CACHE, TOP_UNIT, OPT_TYPE, CREATE_TIME, LAST_UPDATE_TIME, creator, last_updator, SOURCE_ID)
VALUES('serviceType', '数据与服务类型', 'F', 'L', NULL, '{"dataCode":"","dataValue":"","dataOrder":"","parentCode":"","extraCode2":"","dataDesc":"","dataStatus":"F"}', NULL, 'system', NULL, '2026-04-08', '2026-04-08', 'U0000000', 'U0000000', NULL);

INSERT INTO f_data_catalog
(CATALOG_CODE, CATALOG_NAME, CATALOG_STYLE, CATALOG_TYPE, CATALOG_DESC, FIELD_DESC, LAST_UPDATE_TIME, CREATE_TIME, OPT_TYPE, NEED_CACHE, CREATOR, last_updator, TOP_UNIT, source_id)
VALUES('databaseType', '关系数据库类别', 'F', 'L', '关系数据库类别', '{"dataCode":{"isUse":"T","value":"编码"},"dataOrder":{"isUse":"T","value":"排序"},"dataValue":{"isUse":"T","value":"名称"},"dataTag":{"isUse":"T","value":"启用"},"dataDesc":{"isUse":"T","value":"描述"},"extraCode":{"isUse":"F","value":"扩展编码"},"extraCode2":{"isUse":"F","value":"扩展编码2"}}', '2026-01-12 14:16:33', NULL, '', '1', NULL, NULL, 'system', NULL);
INSERT INTO f_data_catalog
(CATALOG_CODE, CATALOG_NAME, CATALOG_STYLE, CATALOG_TYPE, CATALOG_DESC, FIELD_DESC, LAST_UPDATE_TIME, CREATE_TIME, OPT_TYPE, NEED_CACHE, CREATOR, last_updator, TOP_UNIT, source_id)
VALUES('ClickHouse', 'ClickHouses数据库参数', 'F', 'L', 'ClickHouses 数据库 连接池配置参数', '{"dataCode":{"isUse":"T","value":"编码"},"dataOrder":{"isUse":"T","value":"排序"},"dataValue":{"isUse":"T","value":"名称"},"dataTag":{"isUse":"T","value":"启用"},"dataDesc":{"isUse":"T","value":"描述"},"extraCode":{"isUse":"F","value":"扩展编码"},"extraCode2":{"isUse":"F","value":"扩展编码2"}}', '2024-05-28 15:00:04', NULL, 'platform', '1', NULL, NULL, 'system', NULL);
INSERT INTO f_data_catalog
(CATALOG_CODE, CATALOG_NAME, CATALOG_STYLE, CATALOG_TYPE, CATALOG_DESC, FIELD_DESC, LAST_UPDATE_TIME, CREATE_TIME, OPT_TYPE, NEED_CACHE, CREATOR, last_updator, TOP_UNIT, source_id)
VALUES('DB2', 'DB2数据库默认参数', 'F', 'L', 'DB2数据库 连接池配置参数', '{"dataCode":{"isUse":"T","value":"编码"},"dataValue":{"isUse":"T","value":"名称"},"dataTag":{"isUse":"T","value":"启用"},"dataDesc":{"isUse":"T","value":"描述"},"extraCode":{"isUse":"F","value":"扩展编码"}}', '2022-04-19 16:44:38', NULL, '', '1', NULL, NULL, 'system', NULL);
INSERT INTO f_data_catalog
(CATALOG_CODE, CATALOG_NAME, CATALOG_STYLE, CATALOG_TYPE, CATALOG_DESC, FIELD_DESC, LAST_UPDATE_TIME, CREATE_TIME, OPT_TYPE, NEED_CACHE, CREATOR, last_updator, TOP_UNIT, source_id)
VALUES('DM', '达梦数据库默认参数', 'F', 'L', '达梦数据库连接池默认参数', '{"dataCode":{"isUse":"T","value":"编码"},"dataValue":{"isUse":"T","value":"名称"},"dataTag":{"isUse":"T","value":"启用"},"dataDesc":{"isUse":"T","value":"描述"},"extraCode":{"isUse":"F","value":"扩展编码"}}', '2022-04-19 16:41:57', NULL, '', '1', NULL, NULL, 'system', NULL);
INSERT INTO f_data_catalog
(CATALOG_CODE, CATALOG_NAME, CATALOG_STYLE, CATALOG_TYPE, CATALOG_DESC, FIELD_DESC, LAST_UPDATE_TIME, CREATE_TIME, OPT_TYPE, NEED_CACHE, CREATOR, last_updator, TOP_UNIT, source_id)
VALUES('kingbase', '人大金仓', 'F', 'L', '', '{"dataCode":{"isUse":"T","value":"编码"},"dataOrder":{"isUse":"T","value":"排序"},"dataValue":{"isUse":"T","value":"名称"},"dataTag":{"isUse":"T","value":"启用"},"dataDesc":{"isUse":"T","value":"描述"},"extraCode":{"isUse":"F","value":"扩展编码"},"extraCode2":{"isUse":"F","value":"扩展编码2"}}', '2026-01-12 14:25:33', NULL, '', '1', NULL, NULL, 'system', NULL);
INSERT INTO f_data_catalog
(CATALOG_CODE, CATALOG_NAME, CATALOG_STYLE, CATALOG_TYPE, CATALOG_DESC, FIELD_DESC, LAST_UPDATE_TIME, CREATE_TIME, OPT_TYPE, NEED_CACHE, CREATOR, last_updator, TOP_UNIT, source_id)
VALUES('MySQL', 'MySQL', 'F', 'L', '', '{"dataCode":{"isUse":"T","value":"编码"},"dataOrder":{"isUse":"T","value":"排序"},"dataValue":{"isUse":"T","value":"名称"},"dataTag":{"isUse":"T","value":"启用"},"dataDesc":{"isUse":"T","value":"描述"},"extraCode":{"isUse":"F","value":"扩展编码"},"extraCode2":{"isUse":"F","value":"扩展编码2"}}', '2026-01-12 14:25:44', NULL, '', '1', NULL, NULL, 'system', NULL);
INSERT INTO f_data_catalog
(CATALOG_CODE, CATALOG_NAME, CATALOG_STYLE, CATALOG_TYPE, CATALOG_DESC, FIELD_DESC, LAST_UPDATE_TIME, CREATE_TIME, OPT_TYPE, NEED_CACHE, CREATOR, last_updator, TOP_UNIT, source_id)
VALUES('ORACLE', 'ORACLE', 'F', 'L', '', '{"dataCode":{"isUse":"T","value":"编码"},"dataValue":{"isUse":"T","value":"名称"},"dataTag":{"isUse":"T","value":"启用"},"dataDesc":{"isUse":"T","value":"描述"},"extraCode":{"isUse":"F","value":"扩展编码"}}', '2022-04-13 14:12:18', NULL, '', '1', NULL, NULL, 'system', NULL);
INSERT INTO f_data_catalog
(CATALOG_CODE, CATALOG_NAME, CATALOG_STYLE, CATALOG_TYPE, CATALOG_DESC, FIELD_DESC, LAST_UPDATE_TIME, CREATE_TIME, OPT_TYPE, NEED_CACHE, CREATOR, last_updator, TOP_UNIT, source_id)
VALUES('PostgreSQL', 'PostgreSQL', 'F', 'L', '', '{"dataCode":{"isUse":"T","value":"编码"},"dataValue":{"isUse":"T","value":"名称"},"dataTag":{"isUse":"T","value":"启用"},"dataDesc":{"isUse":"T","value":"描述"},"extraCode":{"isUse":"F","value":"扩展编码"}}', '2021-12-23 14:43:59', NULL, '', '1', NULL, NULL, 'system', NULL);
INSERT INTO f_data_catalog
(CATALOG_CODE, CATALOG_NAME, CATALOG_STYLE, CATALOG_TYPE, CATALOG_DESC, FIELD_DESC, LAST_UPDATE_TIME, CREATE_TIME, OPT_TYPE, NEED_CACHE, CREATOR, last_updator, TOP_UNIT, source_id)
VALUES('SQLServer', 'SQLServer', 'F', 'L', '', '{"dataCode":{"isUse":"T","value":"编码"},"dataValue":{"isUse":"T","value":"名称"},"dataTag":{"isUse":"T","value":"启用"},"dataDesc":{"isUse":"T","value":"描述"},"extraCode":{"isUse":"F","value":"扩展编码"}}', '2021-12-23 14:43:59', NULL, '', '1', NULL, NULL, 'system', NULL);

INSERT INTO f_data_catalog
(CATALOG_CODE, CATALOG_NAME, CATALOG_STYLE, CATALOG_TYPE, CATALOG_DESC, FIELD_DESC, LAST_UPDATE_TIME, CREATE_TIME, OPT_TYPE, NEED_CACHE, CREATOR, last_updator, TOP_UNIT, source_id)
VALUES('mongodbProperty', 'mongodb数据库资源配置', 'F', 'L', 'mongodb数据库资源配置属性和默认值', '{"dataCode":{"isUse":"T","value":"编码"},"dataValue":{"isUse":"T","value":"名称"},"dataTag":{"isUse":"T","value":"启用"},"dataDesc":{"isUse":"T","value":"描述"},"extraCode":{"isUse":"F","value":"扩展编码"}}', '2022-04-19 16:45:08', NULL, '', '1', NULL, NULL, 'system', NULL);
INSERT INTO f_data_catalog
(CATALOG_CODE, CATALOG_NAME, CATALOG_STYLE, CATALOG_TYPE, CATALOG_DESC, FIELD_DESC, LAST_UPDATE_TIME, CREATE_TIME, OPT_TYPE, NEED_CACHE, CREATOR, last_updator, TOP_UNIT, source_id)
VALUES('ESProperty', 'ES服务配置', 'F', 'L', '', '{"dataCode":{"isUse":"T","value":"编码"},"dataValue":{"isUse":"T","value":"名称"},"dataTag":{"isUse":"T","value":"启用"},"dataDesc":{"isUse":"T","value":"描述"},"extraCode":{"isUse":"F","value":"扩展编码"}}', '2022-01-12 15:33:22', NULL, '', '1', NULL, NULL, 'system', NULL);
INSERT INTO f_data_catalog
(CATALOG_CODE, CATALOG_NAME, CATALOG_STYLE, CATALOG_TYPE, CATALOG_DESC, FIELD_DESC, LAST_UPDATE_TIME, CREATE_TIME, OPT_TYPE, NEED_CACHE, CREATOR, last_updator, TOP_UNIT, source_id)
VALUES('FTPProperty', 'FTP配置项', 'F', 'L', 'FTP配置项', '{"dataCode":{"isUse":"T","value":"编码"},"dataOrder":{"isUse":"T","value":"排序"},"dataValue":{"isUse":"T","value":"名称"},"dataTag":{"isUse":"T","value":"启用"},"dataDesc":{"isUse":"T","value":"描述"},"extraCode":{"isUse":"F","value":"扩展编码"}}', '2022-05-11 13:44:51', NULL, 'platform', '1', NULL, NULL, 'system', NULL);
INSERT INTO f_data_catalog
(CATALOG_CODE, CATALOG_NAME, CATALOG_STYLE, CATALOG_TYPE, CATALOG_DESC, FIELD_DESC, LAST_UPDATE_TIME, CREATE_TIME, OPT_TYPE, NEED_CACHE, CREATOR, last_updator, TOP_UNIT, source_id)
VALUES('rabbitMQProperty', 'rabbitMQ数据库资源配置', 'F', 'L', '', '{"dataCode":{"isUse":"T","value":"编码"},"dataValue":{"isUse":"T","value":"名称"},"dataTag":{"isUse":"T","value":"启用"},"dataDesc":{"isUse":"T","value":"描述"},"extraCode":{"isUse":"F","value":"扩展编码"}}', '2021-12-23 14:43:59', NULL, '', '1', NULL, NULL, 'system', NULL);
INSERT INTO f_data_catalog
(CATALOG_CODE, CATALOG_NAME, CATALOG_STYLE, CATALOG_TYPE, CATALOG_DESC, FIELD_DESC, LAST_UPDATE_TIME, CREATE_TIME, OPT_TYPE, NEED_CACHE, CREATOR, last_updator, TOP_UNIT, source_id)
VALUES('redisProperty', 'redis数据库资源配置', 'F', 'L', '', '{"dataCode":{"isUse":"T","value":"编码"},"dataValue":{"isUse":"T","value":"名称"},"dataTag":{"isUse":"T","value":"启用"},"dataDesc":{"isUse":"T","value":"描述"},"extraCode":{"isUse":"F","value":"扩展编码"}}', '2021-12-23 14:43:59', NULL, '', '1', NULL, NULL, 'system', NULL);

INSERT INTO f_data_catalog (CATALOG_CODE, CATALOG_NAME, CATALOG_STYLE, CATALOG_TYPE, CATALOG_DESC, FIELD_DESC, LAST_UPDATE_TIME, CREATE_TIME, OPT_TYPE, NEED_CACHE, CREATOR, last_updator, TOP_UNIT, source_id)
VALUES('dataBaseProperty', '数据库资源配置', 'F', 'L', '数据库连接池 属性列表', '{"dataCode":{"isUse":"T","value":"编码"},"dataOrder":{"isUse":"T","value":"排序"},"dataValue":{"isUse":"T","value":"名称"},"dataTag":{"isUse":"T","value":"启用"},"dataDesc":{"isUse":"T","value":"描述"},"extraCode":{"isUse":"F","value":"扩展编码"}}', '2023-11-17 11:05:47', NULL, '', '1', NULL, NULL, 'system', NULL);
-- 字典明细
INSERT INTO f_data_dictionary
(CATALOG_CODE, DATA_CODE, EXTRA_CODE, PARENT_CODE, DATA_STATUS, DATA_VALUE, DATA_STYLE, DATA_DESC, LAST_UPDATE_TIME, DATA_ORDER)
VALUES('system-DT', 'A', NULL, NULL, 'T', '一般机构', 'U', '', '2021-12-21 09:58:40', 1);
INSERT INTO f_data_dictionary
(CATALOG_CODE, DATA_CODE, EXTRA_CODE, PARENT_CODE, DATA_STATUS, DATA_VALUE, DATA_STYLE, DATA_DESC, LAST_UPDATE_TIME, DATA_ORDER)
VALUES('system-PR', 'A0', NULL, NULL, 'T', '普通等级', 'U', NULL, '2022-02-23 14:36:21',  1);
INSERT INTO f_data_dictionary
(CATALOG_CODE, DATA_CODE, EXTRA_CODE, PARENT_CODE, DATA_STATUS, DATA_VALUE, DATA_STYLE, DATA_DESC, LAST_UPDATE_TIME, DATA_ORDER)
VALUES('system-RT', 'YG', '', NULL, 'T', '普通员工', 'U', '', '2023-08-09 13:56:11',  1);
INSERT INTO f_data_dictionary
(CATALOG_CODE, DATA_CODE, EXTRA_CODE, PARENT_CODE, DATA_STATUS, DATA_VALUE, DATA_STYLE, DATA_DESC, LAST_UPDATE_TIME, DATA_ORDER)
VALUES('system-ST', 'PT', NULL, NULL, 'T', '日常岗位', 'U', '', '2022-06-13 14:16:59',  1);
INSERT INTO f_data_dictionary
(CATALOG_CODE, DATA_CODE, EXTRA_CODE, PARENT_CODE, DATA_STATUS, DATA_VALUE, DATA_STYLE, DATA_DESC, LAST_UPDATE_TIME, DATA_ORDER)
VALUES('system-RL', 'T', NULL, NULL, 'T', '从属关系', 'U', '', '2022-06-13 14:16:59',  1);
INSERT INTO f_data_dictionary
(CATALOG_CODE, DATA_CODE, EXTRA_CODE, PARENT_CODE, DATA_STATUS, DATA_VALUE, DATA_STYLE, DATA_DESC, LAST_UPDATE_TIME, DATA_ORDER)
VALUES('system-RL', 'F', NULL, NULL, 'T', '工作关系', 'U', '', '2022-06-13 14:16:59',  1);

INSERT INTO f_data_dictionary
(CATALOG_CODE, DATA_CODE, PARENT_CODE, EXTRA_CODE, DATA_STATUS, DATA_VALUE, DATA_STYLE, DATA_DESC, DATA_ORDER, LAST_UPDATE_TIME)
VALUES('serviceType', 'D', NULL, NULL, 'T', '关系型数据库', NULL, NULL, 1, '2026-04-08');
INSERT INTO f_data_dictionary
(CATALOG_CODE, DATA_CODE, PARENT_CODE, EXTRA_CODE, DATA_STATUS, DATA_VALUE, DATA_STYLE, DATA_DESC, DATA_ORDER, LAST_UPDATE_TIME)
VALUES('serviceType', 'E', NULL, NULL, 'T', 'ES', NULL, NULL, 6, '2026-04-08');
INSERT INTO f_data_dictionary
(CATALOG_CODE, DATA_CODE, PARENT_CODE, EXTRA_CODE, DATA_STATUS, DATA_VALUE, DATA_STYLE, DATA_DESC, DATA_ORDER, LAST_UPDATE_TIME)
VALUES('serviceType', 'F', NULL, NULL, 'T', 'FTP服务', NULL, NULL, 3, '2026-04-08');
INSERT INTO f_data_dictionary
(CATALOG_CODE, DATA_CODE, PARENT_CODE, EXTRA_CODE, DATA_STATUS, DATA_VALUE, DATA_STYLE, DATA_DESC, DATA_ORDER, LAST_UPDATE_TIME)
VALUES('serviceType', 'H', NULL, NULL, 'T', 'Restful服务', NULL, NULL, 2, '2026-04-08');
INSERT INTO f_data_dictionary
(CATALOG_CODE, DATA_CODE, PARENT_CODE, EXTRA_CODE, DATA_STATUS, DATA_VALUE, DATA_STYLE, DATA_DESC, DATA_ORDER, LAST_UPDATE_TIME)
VALUES('serviceType', 'I', NULL, NULL, 'T', 'IM服务', NULL, NULL, 9, '2026-04-08');
INSERT INTO f_data_dictionary
(CATALOG_CODE, DATA_CODE, PARENT_CODE, EXTRA_CODE, DATA_STATUS, DATA_VALUE, DATA_STYLE, DATA_DESC, DATA_ORDER, LAST_UPDATE_TIME)
VALUES('serviceType', 'K', NULL, NULL, 'T', 'Kafka', NULL, NULL, 7, '2026-04-08');
INSERT INTO f_data_dictionary
(CATALOG_CODE, DATA_CODE, PARENT_CODE, EXTRA_CODE, DATA_STATUS, DATA_VALUE, DATA_STYLE, DATA_DESC, DATA_ORDER, LAST_UPDATE_TIME)
VALUES('serviceType', 'L', NULL, NULL, 'T', '邮件服务', NULL, NULL, 8, '2026-04-08');
INSERT INTO f_data_dictionary
(CATALOG_CODE, DATA_CODE, PARENT_CODE, EXTRA_CODE, DATA_STATUS, DATA_VALUE, DATA_STYLE, DATA_DESC, DATA_ORDER, LAST_UPDATE_TIME)
VALUES('serviceType', 'M', NULL, NULL, 'T', 'MongoDb', NULL, NULL, 4, '2026-04-08');
INSERT INTO f_data_dictionary
(CATALOG_CODE, DATA_CODE, PARENT_CODE, EXTRA_CODE, DATA_STATUS, DATA_VALUE, DATA_STYLE, DATA_DESC, DATA_ORDER, LAST_UPDATE_TIME)
VALUES('serviceType', 'R', NULL, NULL, 'T', 'Redis', NULL, NULL, 5, '2026-04-08');

-- in ('databaseType', 'ClickHouse', 'DB2', 'DM', 'kingbase','MySQL','ORACLE','PostgreSQL','SQLServer','mongodbProperty','ESProperty','FTPProperty','rabbitMQProperty','redisProperty')
INSERT INTO f_data_dictionary
(CATALOG_CODE, DATA_CODE, PARENT_CODE, EXTRA_CODE, DATA_STATUS, DATA_VALUE, DATA_STYLE, DATA_DESC, LAST_UPDATE_TIME, DATA_ORDER)
VALUES('ClickHouse', 'defaultPort', '', '', 'T', '8123', 'S', '默认端口', '2024-05-28 15:00:04', NULL);
INSERT INTO f_data_dictionary
(CATALOG_CODE, DATA_CODE, PARENT_CODE, EXTRA_CODE, DATA_STATUS, DATA_VALUE, DATA_STYLE, DATA_DESC, LAST_UPDATE_TIME, DATA_ORDER)
VALUES('ClickHouse', 'pattern', '', '', 'T', 'jdbc:clickhouse://%s:%s/%s', 'S', '链接串模版', '2024-05-28 15:00:04', NULL);
INSERT INTO f_data_dictionary
(CATALOG_CODE, DATA_CODE, PARENT_CODE, EXTRA_CODE, DATA_STATUS, DATA_VALUE, DATA_STYLE, DATA_DESC, LAST_UPDATE_TIME, DATA_ORDER)
VALUES('databaseType', 'ClickHouse', '', '', 'T', 'ClickHouse', 'S', 'ClickHouse（焦点）', '2026-01-12 14:16:33', 6);
INSERT INTO f_data_dictionary
(CATALOG_CODE, DATA_CODE, PARENT_CODE, EXTRA_CODE, DATA_STATUS, DATA_VALUE, DATA_STYLE, DATA_DESC, LAST_UPDATE_TIME, DATA_ORDER)
VALUES('databaseType', 'DB2', '', '', 'T', 'DB2', 'U', '', '2026-01-12 14:16:33', 7);
INSERT INTO f_data_dictionary
(CATALOG_CODE, DATA_CODE, PARENT_CODE, EXTRA_CODE, DATA_STATUS, DATA_VALUE, DATA_STYLE, DATA_DESC, LAST_UPDATE_TIME, DATA_ORDER)
VALUES('databaseType', 'DM', '', '', 'T', '达梦', 'U', '', '2026-01-12 14:16:33', 4);
INSERT INTO f_data_dictionary
(CATALOG_CODE, DATA_CODE, PARENT_CODE, EXTRA_CODE, DATA_STATUS, DATA_VALUE, DATA_STYLE, DATA_DESC, LAST_UPDATE_TIME, DATA_ORDER)
VALUES('databaseType', 'kingbase', '', '', 'T', '人大金仓', 'S', '人大金仓kingbase8', '2026-01-12 14:16:33', 8);
INSERT INTO f_data_dictionary
(CATALOG_CODE, DATA_CODE, PARENT_CODE, EXTRA_CODE, DATA_STATUS, DATA_VALUE, DATA_STYLE, DATA_DESC, LAST_UPDATE_TIME, DATA_ORDER)
VALUES('databaseType', 'MySQL', '', '', 'T', 'MySQL', 'U', '', '2026-01-12 14:16:33', 1);
INSERT INTO f_data_dictionary
(CATALOG_CODE, DATA_CODE, PARENT_CODE, EXTRA_CODE, DATA_STATUS, DATA_VALUE, DATA_STYLE, DATA_DESC, LAST_UPDATE_TIME, DATA_ORDER)
VALUES('databaseType', 'ORACLE', '', '', 'T', 'ORACLE', 'U', '', '2026-01-12 14:16:33', 3);
INSERT INTO f_data_dictionary
(CATALOG_CODE, DATA_CODE, PARENT_CODE, EXTRA_CODE, DATA_STATUS, DATA_VALUE, DATA_STYLE, DATA_DESC, LAST_UPDATE_TIME, DATA_ORDER)
VALUES('databaseType', 'PostgreSQL', '', '', 'T', 'PostgreSQL', 'U', '', '2026-01-12 14:16:33', 2);
INSERT INTO f_data_dictionary
(CATALOG_CODE, DATA_CODE, PARENT_CODE, EXTRA_CODE, DATA_STATUS, DATA_VALUE, DATA_STYLE, DATA_DESC, LAST_UPDATE_TIME, DATA_ORDER)
VALUES('databaseType', 'SQLServer', '', '', 'T', 'SQLServer', 'U', '', '2026-01-12 14:16:33', 5);
INSERT INTO f_data_dictionary
(CATALOG_CODE, DATA_CODE, PARENT_CODE, EXTRA_CODE, DATA_STATUS, DATA_VALUE, DATA_STYLE, DATA_DESC, LAST_UPDATE_TIME, DATA_ORDER)
VALUES('DB2', 'defaultPort', NULL, NULL, 'T', '5000', 'U', '', '2022-04-19 16:44:38', NULL);
INSERT INTO f_data_dictionary
(CATALOG_CODE, DATA_CODE, PARENT_CODE, EXTRA_CODE, DATA_STATUS, DATA_VALUE, DATA_STYLE, DATA_DESC, LAST_UPDATE_TIME, DATA_ORDER)
VALUES('DB2', 'pattern', NULL, NULL, 'T', 'jdbc:db2://%s:%s/%s:progressiveStreaming=2', 'U', '', '2022-04-19 16:44:38', NULL);
INSERT INTO f_data_dictionary
(CATALOG_CODE, DATA_CODE, PARENT_CODE, EXTRA_CODE, DATA_STATUS, DATA_VALUE, DATA_STYLE, DATA_DESC, LAST_UPDATE_TIME, DATA_ORDER)
VALUES('DM', 'defaultPort', NULL, NULL, 'T', '5236', 'U', '', '2022-04-19 16:41:57', NULL);
INSERT INTO f_data_dictionary
(CATALOG_CODE, DATA_CODE, PARENT_CODE, EXTRA_CODE, DATA_STATUS, DATA_VALUE, DATA_STYLE, DATA_DESC, LAST_UPDATE_TIME, DATA_ORDER)
VALUES('DM', 'pattern', NULL, NULL, 'T', 'jdbc:dm://%s:%s/%s', 'U', '', '2022-04-19 16:41:57', NULL);
INSERT INTO f_data_dictionary
(CATALOG_CODE, DATA_CODE, PARENT_CODE, EXTRA_CODE, DATA_STATUS, DATA_VALUE, DATA_STYLE, DATA_DESC, LAST_UPDATE_TIME, DATA_ORDER)
VALUES('ESProperty', 'authenticationEnabled', NULL, NULL, 'T', '1', 'U', NULL, '2021-12-23 14:43:59', NULL);
INSERT INTO f_data_dictionary
(CATALOG_CODE, DATA_CODE, PARENT_CODE, EXTRA_CODE, DATA_STATUS, DATA_VALUE, DATA_STYLE, DATA_DESC, LAST_UPDATE_TIME, DATA_ORDER)
VALUES('ESProperty', 'connectionRequestTimeout', NULL, NULL, 'T', '1', 'U', NULL, '2021-12-23 14:43:59', NULL);
INSERT INTO f_data_dictionary
(CATALOG_CODE, DATA_CODE, PARENT_CODE, EXTRA_CODE, DATA_STATUS, DATA_VALUE, DATA_STYLE, DATA_DESC, LAST_UPDATE_TIME, DATA_ORDER)
VALUES('ESProperty', 'connectTimeout', NULL, NULL, 'T', '1', 'U', NULL, '2021-12-23 14:43:59', NULL);
INSERT INTO f_data_dictionary
(CATALOG_CODE, DATA_CODE, PARENT_CODE, EXTRA_CODE, DATA_STATUS, DATA_VALUE, DATA_STYLE, DATA_DESC, LAST_UPDATE_TIME, DATA_ORDER)
VALUES('ESProperty', 'HttpClientConfigCallback', NULL, NULL, 'T', '1', 'U', NULL, '2021-12-23 14:43:59', NULL);
INSERT INTO f_data_dictionary
(CATALOG_CODE, DATA_CODE, PARENT_CODE, EXTRA_CODE, DATA_STATUS, DATA_VALUE, DATA_STYLE, DATA_DESC, LAST_UPDATE_TIME, DATA_ORDER)
VALUES('ESProperty', 'RequestConfigCallback', NULL, NULL, 'T', '1', 'U', NULL, '2021-12-23 14:43:59', NULL);
INSERT INTO f_data_dictionary
(CATALOG_CODE, DATA_CODE, PARENT_CODE, EXTRA_CODE, DATA_STATUS, DATA_VALUE, DATA_STYLE, DATA_DESC, LAST_UPDATE_TIME, DATA_ORDER)
VALUES('ESProperty', 'setConnectTimeout', NULL, NULL, 'T', '1', 'U', NULL, '2021-12-23 14:43:59', NULL);
INSERT INTO f_data_dictionary
(CATALOG_CODE, DATA_CODE, PARENT_CODE, EXTRA_CODE, DATA_STATUS, DATA_VALUE, DATA_STYLE, DATA_DESC, LAST_UPDATE_TIME, DATA_ORDER)
VALUES('ESProperty', 'setIoThreadCount', NULL, NULL, 'T', '1', 'U', NULL, '2021-12-23 14:43:59', NULL);
INSERT INTO f_data_dictionary
(CATALOG_CODE, DATA_CODE, PARENT_CODE, EXTRA_CODE, DATA_STATUS, DATA_VALUE, DATA_STYLE, DATA_DESC, LAST_UPDATE_TIME, DATA_ORDER)
VALUES('ESProperty', 'setSoTimeout', NULL, NULL, 'T', '1', 'U', NULL, '2021-12-23 14:43:59', NULL);
INSERT INTO f_data_dictionary
(CATALOG_CODE, DATA_CODE, PARENT_CODE, EXTRA_CODE, DATA_STATUS, DATA_VALUE, DATA_STYLE, DATA_DESC, LAST_UPDATE_TIME, DATA_ORDER)
VALUES('ESProperty', 'socketTimeout', NULL, NULL, 'T', '1', 'U', NULL, '2021-12-23 14:43:59', NULL);
INSERT INTO f_data_dictionary
(CATALOG_CODE, DATA_CODE, PARENT_CODE, EXTRA_CODE, DATA_STATUS, DATA_VALUE, DATA_STYLE, DATA_DESC, LAST_UPDATE_TIME, DATA_ORDER)
VALUES('FTPProperty', 'ftpPort', NULL, NULL, 'T', 'ftpPort', 'U', 'ftp服务端口', '2022-05-11 13:44:51', 0);
INSERT INTO f_data_dictionary
(CATALOG_CODE, DATA_CODE, PARENT_CODE, EXTRA_CODE, DATA_STATUS, DATA_VALUE, DATA_STYLE, DATA_DESC, LAST_UPDATE_TIME, DATA_ORDER)
VALUES('FTPProperty', 'proxyHost', NULL, NULL, 'T', 'proxyHost', 'U', '代理主机', '2022-05-11 13:44:51', 2);
INSERT INTO f_data_dictionary
(CATALOG_CODE, DATA_CODE, PARENT_CODE, EXTRA_CODE, DATA_STATUS, DATA_VALUE, DATA_STYLE, DATA_DESC, LAST_UPDATE_TIME, DATA_ORDER)
VALUES('FTPProperty', 'proxyPort', NULL, NULL, 'T', 'proxyPort', 'U', '代理端口', '2022-05-11 13:44:51', 3);
INSERT INTO f_data_dictionary
(CATALOG_CODE, DATA_CODE, PARENT_CODE, EXTRA_CODE, DATA_STATUS, DATA_VALUE, DATA_STYLE, DATA_DESC, LAST_UPDATE_TIME, DATA_ORDER)
VALUES('FTPProperty', 'proxyType', NULL, NULL, 'T', 'proxyType', 'U', 'proxyType，代理类别：http、direct、socks', '2022-05-11 13:44:51', 1);
INSERT INTO f_data_dictionary
(CATALOG_CODE, DATA_CODE, PARENT_CODE, EXTRA_CODE, DATA_STATUS, DATA_VALUE, DATA_STYLE, DATA_DESC, LAST_UPDATE_TIME, DATA_ORDER)
VALUES('kingbase', 'defaultPort', NULL, NULL, 'T', '54321', 'U', '', '2026-01-12 14:25:33', NULL);
INSERT INTO f_data_dictionary
(CATALOG_CODE, DATA_CODE, PARENT_CODE, EXTRA_CODE, DATA_STATUS, DATA_VALUE, DATA_STYLE, DATA_DESC, LAST_UPDATE_TIME, DATA_ORDER)
VALUES('kingbase', 'pattern', NULL, NULL, 'T', 'jdbc:kingbase8://%s:%s/%s', 'U', '', '2026-01-12 14:25:33', NULL);
INSERT INTO f_data_dictionary
(CATALOG_CODE, DATA_CODE, PARENT_CODE, EXTRA_CODE, DATA_STATUS, DATA_VALUE, DATA_STYLE, DATA_DESC, LAST_UPDATE_TIME, DATA_ORDER)
VALUES('mongodbProperty', 'maxConnectionIdleTime', NULL, NULL, 'T', '120', 'U', '', '2022-04-19 16:45:08', NULL);
INSERT INTO f_data_dictionary
(CATALOG_CODE, DATA_CODE, PARENT_CODE, EXTRA_CODE, DATA_STATUS, DATA_VALUE, DATA_STYLE, DATA_DESC, LAST_UPDATE_TIME, DATA_ORDER)
VALUES('mongodbProperty', 'maxSize', NULL, NULL, 'T', '100', 'U', '', '2022-04-19 16:45:08', NULL);
INSERT INTO f_data_dictionary
(CATALOG_CODE, DATA_CODE, PARENT_CODE, EXTRA_CODE, DATA_STATUS, DATA_VALUE, DATA_STYLE, DATA_DESC, LAST_UPDATE_TIME, DATA_ORDER)
VALUES('mongodbProperty', 'maxWaitQueueSize', NULL, NULL, 'T', '500', 'U', '', '2022-04-19 16:45:08', NULL);
INSERT INTO f_data_dictionary
(CATALOG_CODE, DATA_CODE, PARENT_CODE, EXTRA_CODE, DATA_STATUS, DATA_VALUE, DATA_STYLE, DATA_DESC, LAST_UPDATE_TIME, DATA_ORDER)
VALUES('mongodbProperty', 'maxWaitTime', NULL, NULL, 'T', '60', 'U', '', '2022-04-19 16:45:08', NULL);
INSERT INTO f_data_dictionary
(CATALOG_CODE, DATA_CODE, PARENT_CODE, EXTRA_CODE, DATA_STATUS, DATA_VALUE, DATA_STYLE, DATA_DESC, LAST_UPDATE_TIME, DATA_ORDER)
VALUES('mongodbProperty', 'minSize', NULL, NULL, 'T', '3', 'U', '', '2022-04-19 16:45:08', NULL);
INSERT INTO f_data_dictionary
(CATALOG_CODE, DATA_CODE, PARENT_CODE, EXTRA_CODE, DATA_STATUS, DATA_VALUE, DATA_STYLE, DATA_DESC, LAST_UPDATE_TIME, DATA_ORDER)
VALUES('MySQL', 'defaultPort', '', '', 'T', '3306', 'U', '', '2026-01-12 14:25:44', NULL);
INSERT INTO f_data_dictionary
(CATALOG_CODE, DATA_CODE, PARENT_CODE, EXTRA_CODE, DATA_STATUS, DATA_VALUE, DATA_STYLE, DATA_DESC, LAST_UPDATE_TIME, DATA_ORDER)
VALUES('MySQL', 'pattern', '', '', 'T', 'jdbc:mysql://%s:%s/%s?characterEncoding=UTF-8&useSSL=false&useUnicode=true&serverTimezone=UTC', 'U', '', '2026-01-12 14:25:44', NULL);
INSERT INTO f_data_dictionary
(CATALOG_CODE, DATA_CODE, PARENT_CODE, EXTRA_CODE, DATA_STATUS, DATA_VALUE, DATA_STYLE, DATA_DESC, LAST_UPDATE_TIME, DATA_ORDER)
VALUES('ORACLE', 'defaultPort', NULL, NULL, 'T', '1521', 'U', '', '2022-04-13 14:12:18', NULL);
INSERT INTO f_data_dictionary
(CATALOG_CODE, DATA_CODE, PARENT_CODE, EXTRA_CODE, DATA_STATUS, DATA_VALUE, DATA_STYLE, DATA_DESC, LAST_UPDATE_TIME, DATA_ORDER)
VALUES('ORACLE', 'pattern', NULL, NULL, 'T', 'jdbc:oracle:thin:@%s:%s:%s', 'U', '', '2022-04-13 14:12:18', NULL);
INSERT INTO f_data_dictionary
(CATALOG_CODE, DATA_CODE, PARENT_CODE, EXTRA_CODE, DATA_STATUS, DATA_VALUE, DATA_STYLE, DATA_DESC, LAST_UPDATE_TIME, DATA_ORDER)
VALUES('PostgreSQL', 'defaultPort', NULL, NULL, 'T', '5432', 'U', NULL, '2021-12-23 14:43:59', NULL);
INSERT INTO f_data_dictionary
(CATALOG_CODE, DATA_CODE, PARENT_CODE, EXTRA_CODE, DATA_STATUS, DATA_VALUE, DATA_STYLE, DATA_DESC, LAST_UPDATE_TIME, DATA_ORDER)
VALUES('PostgreSQL', 'pattern', NULL, NULL, 'T', 'jdbc:postgresql://%s:%s/%s', 'U', NULL, '2021-12-23 14:43:59', NULL);
INSERT INTO f_data_dictionary
(CATALOG_CODE, DATA_CODE, PARENT_CODE, EXTRA_CODE, DATA_STATUS, DATA_VALUE, DATA_STYLE, DATA_DESC, LAST_UPDATE_TIME, DATA_ORDER)
VALUES('rabbitMQProperty', 'retry.enabled', NULL, NULL, 'T', 'true', 'U', NULL, '2021-12-23 14:43:59', NULL);
INSERT INTO f_data_dictionary
(CATALOG_CODE, DATA_CODE, PARENT_CODE, EXTRA_CODE, DATA_STATUS, DATA_VALUE, DATA_STYLE, DATA_DESC, LAST_UPDATE_TIME, DATA_ORDER)
VALUES('rabbitMQProperty', 'template.replyTimeout', NULL, NULL, 'T', '5000', 'U', NULL, '2021-12-23 14:43:59', NULL);
INSERT INTO f_data_dictionary
(CATALOG_CODE, DATA_CODE, PARENT_CODE, EXTRA_CODE, DATA_STATUS, DATA_VALUE, DATA_STYLE, DATA_DESC, LAST_UPDATE_TIME, DATA_ORDER)
VALUES('redisProperty', 'maxActive', NULL, NULL, 'T', '50', 'U', NULL, '2021-12-23 14:43:59', NULL);
INSERT INTO f_data_dictionary
(CATALOG_CODE, DATA_CODE, PARENT_CODE, EXTRA_CODE, DATA_STATUS, DATA_VALUE, DATA_STYLE, DATA_DESC, LAST_UPDATE_TIME, DATA_ORDER)
VALUES('redisProperty', 'maxIdle', NULL, NULL, 'T', '10', 'U', NULL, '2021-12-23 14:43:59', NULL);
INSERT INTO f_data_dictionary
(CATALOG_CODE, DATA_CODE, PARENT_CODE, EXTRA_CODE, DATA_STATUS, DATA_VALUE, DATA_STYLE, DATA_DESC, LAST_UPDATE_TIME, DATA_ORDER)
VALUES('redisProperty', 'maxWait', NULL, NULL, 'T', '1000', 'U', NULL, '2021-12-23 14:43:59', NULL);
INSERT INTO f_data_dictionary
(CATALOG_CODE, DATA_CODE, PARENT_CODE, EXTRA_CODE, DATA_STATUS, DATA_VALUE, DATA_STYLE, DATA_DESC, LAST_UPDATE_TIME, DATA_ORDER)
VALUES('redisProperty', 'testOnBorrow', NULL, NULL, 'T', 'true', 'U', NULL, '2021-12-23 14:43:59', NULL);
INSERT INTO f_data_dictionary
(CATALOG_CODE, DATA_CODE, PARENT_CODE, EXTRA_CODE, DATA_STATUS, DATA_VALUE, DATA_STYLE, DATA_DESC, LAST_UPDATE_TIME, DATA_ORDER)
VALUES('SQLServer', 'defaultPort', NULL, NULL, 'T', '1433', 'U', NULL, '2021-12-23 14:43:59', NULL);
INSERT INTO f_data_dictionary
(CATALOG_CODE, DATA_CODE, PARENT_CODE, EXTRA_CODE, DATA_STATUS, DATA_VALUE, DATA_STYLE, DATA_DESC, LAST_UPDATE_TIME, DATA_ORDER)
VALUES('SQLServer', 'pattern', NULL, NULL, 'T', 'jdbc:sqlserver://%s:%s;DatabaseName=%s', 'U', NULL, '2021-12-23 14:43:59', NULL);

INSERT INTO f_data_dictionary (CATALOG_CODE, DATA_CODE, PARENT_CODE, EXTRA_CODE, DATA_STATUS, DATA_VALUE, DATA_STYLE, DATA_DESC, LAST_UPDATE_TIME, DATA_ORDER)
VALUES('dataBaseProperty', 'connectionInitSqls', '', NULL, 'T', '10', 'U', '', '2023-11-17 11:05:52', NULL);
INSERT INTO f_data_dictionary (CATALOG_CODE, DATA_CODE, PARENT_CODE, EXTRA_CODE, DATA_STATUS, DATA_VALUE, DATA_STYLE, DATA_DESC, LAST_UPDATE_TIME, DATA_ORDER)
VALUES('dataBaseProperty', 'connectionTimeout', '', NULL, 'T', 'connectionTimeout', 'S', '', '2023-11-17 11:05:52',  1);
INSERT INTO f_data_dictionary (CATALOG_CODE, DATA_CODE, PARENT_CODE, EXTRA_CODE, DATA_STATUS, DATA_VALUE, DATA_STYLE, DATA_DESC, LAST_UPDATE_TIME, DATA_ORDER)
VALUES('dataBaseProperty', 'driverClassName', '', NULL, 'T', '10', 'U', '', '2023-11-17 11:05:52', NULL);
INSERT INTO f_data_dictionary (CATALOG_CODE, DATA_CODE, PARENT_CODE, EXTRA_CODE, DATA_STATUS, DATA_VALUE, DATA_STYLE, DATA_DESC, LAST_UPDATE_TIME, DATA_ORDER)
VALUES('dataBaseProperty', 'exceptionSorter', '', NULL, 'T', '10', 'U', '', '2023-11-17 11:05:52', NULL);
INSERT INTO f_data_dictionary (CATALOG_CODE, DATA_CODE, PARENT_CODE, EXTRA_CODE, DATA_STATUS, DATA_VALUE, DATA_STYLE, DATA_DESC, LAST_UPDATE_TIME, DATA_ORDER)
VALUES('dataBaseProperty', 'filters', '', NULL, 'T', '10', 'U', '', '2023-11-17 11:05:52', NULL);
INSERT INTO f_data_dictionary (CATALOG_CODE, DATA_CODE, PARENT_CODE, EXTRA_CODE, DATA_STATUS, DATA_VALUE, DATA_STYLE, DATA_DESC, LAST_UPDATE_TIME, DATA_ORDER)
VALUES('dataBaseProperty', 'initialSize', '', NULL, 'T', '10', 'U', '', '2023-11-17 11:05:52', NULL);
INSERT INTO f_data_dictionary (CATALOG_CODE, DATA_CODE, PARENT_CODE, EXTRA_CODE, DATA_STATUS, DATA_VALUE, DATA_STYLE, DATA_DESC, LAST_UPDATE_TIME, DATA_ORDER)
VALUES('dataBaseProperty', 'maxActive', '', NULL, 'T', '10', 'U', '', '2023-11-17 11:05:52', NULL);
INSERT INTO f_data_dictionary (CATALOG_CODE, DATA_CODE, PARENT_CODE, EXTRA_CODE, DATA_STATUS, DATA_VALUE, DATA_STYLE, DATA_DESC, LAST_UPDATE_TIME, DATA_ORDER)
VALUES('dataBaseProperty', 'maxIdle', '', NULL, 'T', '10', 'U', '', '2023-11-17 11:05:52', NULL);
INSERT INTO f_data_dictionary (CATALOG_CODE, DATA_CODE, PARENT_CODE, EXTRA_CODE, DATA_STATUS, DATA_VALUE, DATA_STYLE, DATA_DESC, LAST_UPDATE_TIME, DATA_ORDER)
VALUES('dataBaseProperty', 'maxLifetime', '', NULL, 'T', 'maxLifetime', 'S', NULL, '2023-11-17 11:05:52',  2);
INSERT INTO f_data_dictionary (CATALOG_CODE, DATA_CODE, PARENT_CODE, EXTRA_CODE, DATA_STATUS, DATA_VALUE, DATA_STYLE, DATA_DESC, LAST_UPDATE_TIME, DATA_ORDER)
VALUES('dataBaseProperty', 'maxOpenPreparedStatements', '', NULL, 'T', '10', 'U', '', '2023-11-17 11:05:52', NULL);
INSERT INTO f_data_dictionary (CATALOG_CODE, DATA_CODE, PARENT_CODE, EXTRA_CODE, DATA_STATUS, DATA_VALUE, DATA_STYLE, DATA_DESC, LAST_UPDATE_TIME, DATA_ORDER)
VALUES('dataBaseProperty', 'maxWait', '', NULL, 'T', '10', 'U', '', '2023-11-17 11:05:52', NULL);
INSERT INTO f_data_dictionary (CATALOG_CODE, DATA_CODE, PARENT_CODE, EXTRA_CODE, DATA_STATUS, DATA_VALUE, DATA_STYLE, DATA_DESC, LAST_UPDATE_TIME, DATA_ORDER)
VALUES('dataBaseProperty', 'minEvictableIdleTimeMillis', '', NULL, 'T', '10', 'U', '', '2023-11-17 11:05:52', NULL);
INSERT INTO f_data_dictionary (CATALOG_CODE, DATA_CODE, PARENT_CODE, EXTRA_CODE, DATA_STATUS, DATA_VALUE, DATA_STYLE, DATA_DESC, LAST_UPDATE_TIME, DATA_ORDER)
VALUES('dataBaseProperty', 'minIdle', '', NULL, 'T', '10', 'U', '', '2023-11-17 11:05:52', NULL);
INSERT INTO f_data_dictionary (CATALOG_CODE, DATA_CODE, PARENT_CODE, EXTRA_CODE, DATA_STATUS, DATA_VALUE, DATA_STYLE, DATA_DESC, LAST_UPDATE_TIME, DATA_ORDER)
VALUES('dataBaseProperty', 'numTestsPerEvictionRun', '', NULL, 'T', '10', 'U', '', '2023-11-17 11:05:52', NULL);
INSERT INTO f_data_dictionary (CATALOG_CODE, DATA_CODE, PARENT_CODE, EXTRA_CODE, DATA_STATUS, DATA_VALUE, DATA_STYLE, DATA_DESC, LAST_UPDATE_TIME, DATA_ORDER)
VALUES('dataBaseProperty', 'poolPreparedStatements', '', NULL, 'T', '10', 'U', '', '2023-11-17 11:05:52', NULL);
INSERT INTO f_data_dictionary (CATALOG_CODE, DATA_CODE, PARENT_CODE, EXTRA_CODE, DATA_STATUS, DATA_VALUE, DATA_STYLE, DATA_DESC, LAST_UPDATE_TIME, DATA_ORDER)
VALUES('dataBaseProperty', 'proxyFilters', '', NULL, 'T', '10', 'U', '', '2023-11-17 11:05:52', NULL);
INSERT INTO f_data_dictionary (CATALOG_CODE, DATA_CODE, PARENT_CODE, EXTRA_CODE, DATA_STATUS, DATA_VALUE, DATA_STYLE, DATA_DESC, LAST_UPDATE_TIME, DATA_ORDER)
VALUES('dataBaseProperty', 'testOnBorrow', '', NULL, 'T', '10', 'U', '', '2023-11-17 11:05:52', NULL);
INSERT INTO f_data_dictionary (CATALOG_CODE, DATA_CODE, PARENT_CODE, EXTRA_CODE, DATA_STATUS, DATA_VALUE, DATA_STYLE, DATA_DESC, LAST_UPDATE_TIME, DATA_ORDER)
VALUES('dataBaseProperty', 'testOnReturn', '', NULL, 'T', '10', 'U', '', '2023-11-17 11:05:52', NULL);
INSERT INTO f_data_dictionary (CATALOG_CODE, DATA_CODE, PARENT_CODE, EXTRA_CODE, DATA_STATUS, DATA_VALUE, DATA_STYLE, DATA_DESC, LAST_UPDATE_TIME, DATA_ORDER)
VALUES('dataBaseProperty', 'testWhileIdle', '', NULL, 'T', '10', 'U', '', '2023-11-17 11:05:52', NULL);
INSERT INTO f_data_dictionary (CATALOG_CODE, DATA_CODE, PARENT_CODE, EXTRA_CODE, DATA_STATUS, DATA_VALUE, DATA_STYLE, DATA_DESC, LAST_UPDATE_TIME, DATA_ORDER)
VALUES('dataBaseProperty', 'timeBetweenEvictionRunsMillis', '', NULL, 'T', '10', 'U', '', '2023-11-17 11:05:52', NULL);
INSERT INTO f_data_dictionary (CATALOG_CODE, DATA_CODE, PARENT_CODE, EXTRA_CODE, DATA_STATUS, DATA_VALUE, DATA_STYLE, DATA_DESC, LAST_UPDATE_TIME, DATA_ORDER)
VALUES('dataBaseProperty', 'validationQuery', '', NULL, 'T', '10', 'U', '', '2023-11-17 11:05:52', NULL);
INSERT INTO f_data_dictionary (CATALOG_CODE, DATA_CODE, PARENT_CODE, EXTRA_CODE, DATA_STATUS, DATA_VALUE, DATA_STYLE, DATA_DESC, LAST_UPDATE_TIME, DATA_ORDER)
VALUES('dataBaseProperty', 'validationTimeout', '', NULL, 'T', 'validationTimeout', 'S', '', '2023-11-17 11:05:52',  3);

-- 初始化内置校验规则
INSERT INTO f_data_check_rule
(RULE_ID, TOP_UNIT, RULE_TYPE, RULE_NAME, RULE_FORMULA, RULE_PARAM_SUM, RULE_PARAM_DESC, FAULT_MESSAGE, RULE_DESC, source_id)
VALUES('between', 'system', 'sz', '数值范围', 'checkValue >= param1 and checkValue<=param2', 0, '{"param1":{"name":"最小值","type":"double"},"param2":{"name":"最大值","type":"double"}}', '数值{checkValue}需要介于{param1}与{param2}之间', '数值范围校验', NULL);
INSERT INTO f_data_check_rule
(RULE_ID, TOP_UNIT, RULE_TYPE, RULE_NAME, RULE_FORMULA, RULE_PARAM_SUM, RULE_PARAM_DESC, FAULT_MESSAGE, RULE_DESC, source_id)
VALUES('email', 'system', 'yw', 'email', 'regexMatch( ''^[A-Za-z0-9+_.-]+@[A-Za-z0-9.-]+$'', checkValue)', 0, '{}', '字符串{checkValue}不符合email格式', '', NULL);
INSERT INTO f_data_check_rule
(RULE_ID, TOP_UNIT, RULE_TYPE, RULE_NAME, RULE_FORMULA, RULE_PARAM_SUM, RULE_PARAM_DESC, FAULT_MESSAGE, RULE_DESC, source_id)
VALUES('idCard', 'system', 'yw', '身份证号码', 'checkIdCardNo(ckeckValue)', 0, '{}', '字符串{checkValue}不符合身份证号码的规律', '', NULL);
INSERT INTO f_data_check_rule
(RULE_ID, TOP_UNIT, RULE_TYPE, RULE_NAME, RULE_FORMULA, RULE_PARAM_SUM, RULE_PARAM_DESC, FAULT_MESSAGE, RULE_DESC, source_id)
VALUES('isInDictionary', 'system', 'sz', '是否在数据字典中', 'inDictionary(checkValue, param1)', 0, '{"param1":{"name":"数据字典类别代码","type":"string"}}', '数值{checkValue}不在数据字典{param1}中', '', NULL);
INSERT INTO f_data_check_rule
(RULE_ID, TOP_UNIT, RULE_TYPE, RULE_NAME, RULE_FORMULA, RULE_PARAM_SUM, RULE_PARAM_DESC, FAULT_MESSAGE, RULE_DESC, source_id)
VALUES('length', 'system', 'sc', '字符串长度范围', 'strlen(checkValue) >  param1 and strlen( checkValue) <  param2', 2, '{"param1":{"name":"最小长度","type":"integer"},"param2":{"name":"最大长度","type":"integer"}}', '字符串{checkValue}的长度要介于{param1}和{param2}之间', '', NULL);
INSERT INTO f_data_check_rule
(RULE_ID, TOP_UNIT, RULE_TYPE, RULE_NAME, RULE_FORMULA, RULE_PARAM_SUM, RULE_PARAM_DESC, FAULT_MESSAGE, RULE_DESC, source_id)
VALUES('match', 'system', 'sc', '通配符匹配', 'match(param1, checkValue)', 1, '{"param1":{"name":"匹配模式","type":"string"}}', '字符串{checkValue}不匹配模式{param1}', '匹配模式中*/%  ?/_ 为通配符', NULL);
INSERT INTO f_data_check_rule
(RULE_ID, TOP_UNIT, RULE_TYPE, RULE_NAME, RULE_FORMULA, RULE_PARAM_SUM, RULE_PARAM_DESC, FAULT_MESSAGE, RULE_DESC, source_id)
VALUES('max', 'system', 'sz', '最大值', 'checkValue <= param1', 1, '{"param1":{"name":"最大值","type":"integer"}}', '数值{checkValue}超过了最大值{param1}', '', NULL);
INSERT INTO f_data_check_rule
(RULE_ID, TOP_UNIT, RULE_TYPE, RULE_NAME, RULE_FORMULA, RULE_PARAM_SUM, RULE_PARAM_DESC, FAULT_MESSAGE, RULE_DESC, source_id)
VALUES('min', 'system', 'sz', '最小值', 'checkValue >= param1', 1, '{"param1":{"name":"最小值","type":"integer"}}', '数值{checkValue}需要大于{param1}', '', NULL);
INSERT INTO f_data_check_rule
(RULE_ID, TOP_UNIT, RULE_TYPE, RULE_NAME, RULE_FORMULA, RULE_PARAM_SUM, RULE_PARAM_DESC, FAULT_MESSAGE, RULE_DESC, source_id)
VALUES('mobile', 'system', 'yw', '电话号码', 'regexMatch(''0\\d{2,3}[-]?\\d{7,8}|0\\d{2,3}\\s?\\d{7,8}|1[3-9]\\d{9}'',  checkValue)', 0, '{}', '字符串{checkValue}不符合电话号码格式。', '固定电话，手机号码都可以', NULL);
INSERT INTO f_data_check_rule
(RULE_ID, TOP_UNIT, RULE_TYPE, RULE_NAME, RULE_FORMULA, RULE_PARAM_SUM, RULE_PARAM_DESC, FAULT_MESSAGE, RULE_DESC, source_id)
VALUES('regexMatch', 'system', 'sc', '自定义正则表达式', 'regexMatch(param1,checkValue)', 1, '{"param1":{"name":"正则表达式","type":"string"}}', '字符串{checkValue}不匹配{param1}。', '', NULL);
INSERT INTO f_data_check_rule
(RULE_ID, TOP_UNIT, RULE_TYPE, RULE_NAME, RULE_FORMULA, RULE_PARAM_SUM, RULE_PARAM_DESC, FAULT_MESSAGE, RULE_DESC, source_id)
VALUES('telephone', 'system', 'yw', '手机号码', 'regexMatch( ''^1[3-9]\\d(9)$'', checkValue)', 1, '{}', '字符串{checkValue}不符合手机号码格式。', '', NULL);


INSERT INTO f_role_info
(ROLE_CODE, ROLE_NAME, ROLE_TYPE, TOP_UNIT, ROLE_DESC, LAST_UPDATE_TIME, CREATE_TIME, CREATOR, LAST_UPDATOR, APPLICATION_ID)
VALUES('anonymous', '匿名角色', 'F', 'system', '开放的接口，不需要登录就可以访问', '2022-01-11 17:59:45', '2019-12-04 11:23:51', 'u0000000', 'u0000000', NULL);
INSERT INTO f_role_info
(ROLE_CODE, ROLE_NAME, ROLE_TYPE, TOP_UNIT, ROLE_DESC, LAST_UPDATE_TIME, CREATE_TIME, CREATOR, LAST_UPDATOR, APPLICATION_ID)
VALUES('public', '公共角色', 'F', 'system', '所有登录的用户都具备的权限', '2022-02-28 11:26:08', '2019-12-22 20:44:38', 'u0000000', 'u0000000', NULL);
