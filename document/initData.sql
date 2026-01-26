-- 初始化用户 admin， 密码 ABC#lOCODE
-- use locodetest;

INSERT INTO f_user_info
(user_code, USER_NAME, LOGIN_NAME, ENGLISH_NAME, USER_TYPE, USER_STATUS, USER_PIN, user_sex, AVATAR_IMAGE, USER_BIRTHDAY, PHONE_NUMBER, PWD_Expired_Time, email_id, ID_CARD_NO, USER_WORD, USER_TAG, USER_ORDER, USER_DESC, creator, CREATE_TIME, last_updator, last_update_time)
VALUES('U0000000', '平台管理员', 'admin', 'admin', 'M', 'T', 'i52yx6PRMveNe6oDRTq0I721-sI', 'M', NULL, NULL, '13030303300', '2099-12-31', NULL, NULL, NULL, NULL, 1000, '平台唯一管理员', NULL, '2025-11-12 00:00:00', NULL, '2025-11-12 00:00:00');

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


