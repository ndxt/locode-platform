-- 初始化用户 admin， 密码 abc@Locode
INSERT INTO f_user_info
(user_code, USER_NAME, LOGIN_NAME, ENGLISH_NAME, USER_TYPE, USER_STATUS, USER_PIN, user_sex, AVATAR_IMAGE, USER_BIRTHDAY, PHONE_NUMBER, PWD_Expired_Time, email_id, ID_CARD_NO, USER_WORD, USER_TAG, USER_ORDER, USER_DESC, creator, CREATE_TIME, last_last_updator, last_update_time)
VALUES('U0000000', '平台管理员', 'admin', 'admin', 'M', 'T', 'i52yx6PRMveNe6oDRTq0I721-sI', 'M', NULL, NULL, '13030303300', '2099-12-31', NULL, NULL, NULL, NULL, 1000, '平台唯一管理员', NULL, '2025-11-12 00:00:00', NULL, '2025-11-12 00:00:00');

-- 初始化租户
INSERT INTO f_tenant_info
(top_unit, tenant_name, own_user, tenant_status, tenant_desc, use_limit_time, tenant_fee, database_number_limit, app_number_limit, file_space_limit, data_space_limit, user_number_limit, unit_number_limit, gateway_url, LOGO_FILE_ID, creator, create_time, last_last_updator, last_update_time, tenant_route)
VALUES('system', '乐扣平台', 'U0000000', 'T', '乐扣平台', '2099-11-12 00:00:00', 1000000, 100, 100, 100, 100, 100, 100, NULL, NULL, 'U0000000', NULL, 'U0000000', '2025-11-12 00:00:00', NULL);

INSERT INTO f_unit_info
(UNIT_CODE, TOP_UNIT, PARENT_UNIT, UNIT_PATH, UNIT_TYPE, UNIT_STATUS, UNIT_NAME, SOCIAL_CREDIT_ID, ENGLISH_NAME, UNIT_SHORT_NAME, UNIT_WORD, UNIT_TAG, UNIT_ORDER, UNIT_GRADE, DEP_NO, UNIT_DESC, creator, CREATE_TIME, last_last_updator, LAST_UPDATE_TIME)
VALUES('system', 'system', NULL, 'system', 'A', 'T', '乐扣平台', NULL, NULL, 'system', NULL, NULL, NULL, NULL, NULL, NULL, 'U0000000', '2025-11-12 00:00:00', 'U0000000', '2025-11-12 00:00:00');

INSERT INTO f_user_unit
(USER_UNIT_ID, UNIT_CODE, USER_CODE, TOP_UNIT, USER_STATION, USER_RANK, POST_RANK, REL_TYPE, USER_ORDER, RANK_MEMO, last_last_updator, LAST_UPDATE_TIME)
VALUES('zzcwTs7S76agcKWr15211', 'system', 'U0000000', 'system', 'ZY', 'CM', 1, 'T', 1, NULL, 'U0000000', '2025-11-12');

INSERT INTO f_work_group
(group_id, user_code, role_code, user_order, auth_desc, creator, create_time, TOP_UNIT, AUTH_PARAMS)
VALUES('system', 'U0000000', 'tenantOwner', 1, '系统内置租户', 'U0000000', '2025-12-26 00:00:00', 'system', NULL);

-- 初始化文件库
INSERT INTO f_file_library_info
(library_id, library_name, library_type, top_unit, creator, create_time, own_unit, own_user, last_last_updator, last_update_time)
VALUES('locode', '乐扣平台文件库', 'I', 'system', 'U0000000', '2025-12-24 00:00:00', 'system', 'U0000000', 'U0000000', '2025-12-24 00:00:00');

INSERT INTO f_file_folder_info
(folder_id, library_id, folder_name, parent_folder, read_power, write_power, creator, create_time, last_last_updator, last_update_time)
VALUES('locode', 'locode', 'root', '/', 'P', 'W', 'U0000000', '2025-12-24 00:00:00', 'U0000000', '2025-12-24 00:00:00');
INSERT INTO f_file_folder_info
(folder_id, library_id, folder_name, parent_folder, read_power, write_power, creator, create_time, last_last_updator, last_update_time)
VALUES('locode-attachments', 'locode', 'attachments', 'locode', 'P', 'T', 'U0000000', '2025-12-24 00:00:00', 'U0000000', '2025-12-24 00:00:00');
INSERT INTO f_file_folder_info
(folder_id, library_id, folder_name, parent_folder, read_power, write_power, creator, create_time, last_last_updator, last_update_time)
VALUES('locode-avatar', 'locode', 'avatar', 'locode', 'A', 'G', 'U0000000', '2025-12-24 00:00:00', 'U0000000', '2025-12-24 00:00:00');
INSERT INTO f_file_folder_info
(folder_id, library_id, folder_name, parent_folder, read_power, write_power, creator, create_time, last_last_updator, last_update_time)
VALUES('locode-static', 'locode', 'static', 'locode', 'A', 'W', 'U0000000', '2025-12-24 00:00:00', 'U0000000', '2025-12-24 00:00:00');

-- 初始化数据字典
INSERT INTO f_data_catalog
(CATALOG_CODE, CATALOG_NAME, CATALOG_STYLE, CATALOG_TYPE, CATALOG_DESC, FIELD_DESC, LAST_UPDATE_TIME, CREATE_TIME, OPT_ID, NEED_CACHE, CREATOR, last_updator, TOP_UNIT, APPLICATION_ID)
VALUES('system-DT', '机构类别', 'S', 'L', '平台内置的字典，用于创建子机构时指定', '{"dataCode":{"isUse":"T","value":"编码"},"dataValue":{"isUse":"T","value":"名称"},"dataTag":{"isUse":"T","value":"启用"},"dataDesc":{"isUse":"T","value":"描述"},"extraCode":{"isUse":"F","value":"扩展编码"}}', '2021-12-27 14:31:33', NULL, 'public', '1', 'U0MudzXA', NULL, 'system', "locode");
INSERT INTO f_data_catalog
(CATALOG_CODE, CATALOG_NAME, CATALOG_STYLE, CATALOG_TYPE, CATALOG_DESC, FIELD_DESC, LAST_UPDATE_TIME, CREATE_TIME, OPT_ID, NEED_CACHE, CREATOR, last_updator, TOP_UNIT, APPLICATION_ID)
VALUES('system-PR', '职位级别', 'S', 'L', '平台内置的字典，用于关联用户和单位时指定', '{"dataCode":{"isUse":"T","value":"编码"},"dataValue":{"isUse":"T","value":"名称"},"dataTag":{"isUse":"T","value":"启用"},"dataDesc":{"isUse":"T","value":"描述"},"extraCode":{"isUse":"F","value":"扩展编码"}}', '2021-12-30 14:40:54', NULL, NULL, NULL, NULL, NULL, 'system', "locode");
INSERT INTO f_data_catalog
(CATALOG_CODE, CATALOG_NAME, CATALOG_STYLE, CATALOG_TYPE, CATALOG_DESC, FIELD_DESC, LAST_UPDATE_TIME, CREATE_TIME, OPT_ID, NEED_CACHE, CREATOR, last_updator, TOP_UNIT, APPLICATION_ID)
VALUES('system-RT', '行政职务', 'F', 'L', '平台内置的字典，用于关联用户和单位时指定', '{"dataCode":{"isUse":"T","value":"编码"},"dataOrder":{"isUse":"T","value":"排序"},"dataValue":{"isUse":"T","value":"名称"},"dataTag":{"isUse":"T","value":"启用"},"dataDesc":{"isUse":"T","value":"描述"},"extraCode":{"isUse":"F","value":"扩展编码"}}', '2023-08-09 13:56:11', NULL, 'public', '1', 'U0MudzXA', NULL, 'system', "locode");
INSERT INTO f_data_catalog
(CATALOG_CODE, CATALOG_NAME, CATALOG_STYLE, CATALOG_TYPE, CATALOG_DESC, FIELD_DESC, LAST_UPDATE_TIME, CREATE_TIME, OPT_ID, NEED_CACHE, CREATOR, last_updator, TOP_UNIT, APPLICATION_ID)
VALUES('system-ST', '用户岗位', 'F', 'L', '平台内置的字典，用于关联用户和单位时指定', '{"dataCode":{"isUse":"T","value":"编码"},"dataOrder":{"isUse":"T","value":"排序"},"dataValue":{"isUse":"T","value":"名称"},"dataTag":{"isUse":"T","value":"启用"},"dataDesc":{"isUse":"T","value":"描述"},"extraCode":{"isUse":"F","value":"扩展编码"}}', '2022-06-13 14:16:59', NULL, 'public', '1', 'U0MudzXA', NULL, 'system', "locode");

INSERT INTO f_data_dictionary
(CATALOG_CODE, DATA_CODE, EXTRA_CODE, PARENT_CODE, DATA_TAG, DATA_VALUE, DATA_STYLE, DATA_DESC, LAST_UPDATE_TIME, DATA_ORDER)
VALUES('system-DT', 'A', NULL, NULL, 'T', '一般机构', 'U', '', '2021-12-21 09:58:40', 1);
INSERT INTO f_data_dictionary
(CATALOG_CODE, DATA_CODE, EXTRA_CODE, PARENT_CODE, DATA_TAG, DATA_VALUE, DATA_STYLE, DATA_DESC, LAST_UPDATE_TIME, DATA_ORDER)
VALUES('system-PR', 'A0', NULL, NULL, 'T', '普通等级', 'S', NULL, '2022-02-23 14:36:21',  1);
INSERT INTO f_data_dictionary
(CATALOG_CODE, DATA_CODE, EXTRA_CODE, PARENT_CODE, DATA_TAG, DATA_VALUE, DATA_STYLE, DATA_DESC, LAST_UPDATE_TIME, DATA_ORDER)
VALUES('system-RT', 'YG', '', NULL, 'T', '普通员工', 'U', '', '2023-08-09 13:56:11',  1);
INSERT INTO f_data_dictionary
(CATALOG_CODE, DATA_CODE, EXTRA_CODE, PARENT_CODE, DATA_TAG, DATA_VALUE, DATA_STYLE, DATA_DESC, LAST_UPDATE_TIME, DATA_ORDER)
VALUES('system-ST', 'PT', NULL, NULL, 'T', '日常岗位', 'U', '', '2022-06-13 14:16:59',  1);

