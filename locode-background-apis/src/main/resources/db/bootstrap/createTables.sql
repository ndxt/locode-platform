-- locodetest.f_api_client definition

CREATE TABLE `f_api_client` (
                                `CLIENT_ID` varchar(32) NOT NULL,
                                `CLIENT_SECRET_HASH` varchar(128) NOT NULL,
                                `APPLICATION_ID` varchar(32) NOT NULL,
                                `TOP_UNIT` varchar(32) NOT NULL,
                                `CLIENT_NAME` varchar(64) DEFAULT NULL,
                                `BOUND_ROLE_CODE` varchar(32) NOT NULL,
                                `STATUS` varchar(1) DEFAULT 'T',
                                `CREATE_TIME` datetime DEFAULT NULL,
                                `LAST_UPDATE_TIME` datetime DEFAULT NULL,
                                `CLIENT_DESC` varchar(1000) DEFAULT NULL,
                                PRIMARY KEY (`CLIENT_ID`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;


-- locodetest.f_application_info definition

CREATE TABLE `f_application_info` (
                                      `APPLICATION_ID` varchar(32) NOT NULL COMMENT '业务系统ID',
                                      `APP_NAME` varchar(200) NOT NULL COMMENT '应用名',
                                      `TOP_UNIT` varchar(32) NOT NULL COMMENT '租户(顶级)机构',
                                      `APP_STATUS` varchar(1) DEFAULT NULL COMMENT '应用状态',
                                      `APP_TYPE` varchar(16) NOT NULL COMMENT '应用类型',
                                      `git_config` text CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_ai_ci DEFAULT NULL COMMENT 'Git专用配置，凭据仅密文',
                                      `PROJECT_IDENTITY` char(22) CHARACTER SET ascii COLLATE ascii_bin NOT NULL COMMENT '不可变项目身份UUID22',
                                      `GIT_CONFIG_REVISION` bigint NOT NULL DEFAULT '0' COMMENT 'Git配置修订号',
                                      `PROJECT_REVISION` bigint NOT NULL DEFAULT '0' COMMENT '项目内容修订号',
                                      `GENERATION` bigint NOT NULL DEFAULT '0' COMMENT '项目写入代数',
                                      `IM_GROUP_ID` varchar(32) DEFAULT NULL COMMENT '即时消息用户组',
                                      `LOGO_FILE_ID` varchar(32) DEFAULT NULL COMMENT 'LOGO文件',
                                      `APP_SET_UP` longtext COMMENT '应用设置',
                                      `CREATOR` varchar(32) DEFAULT NULL COMMENT '创建人',
                                      `CREATE_TIME` datetime DEFAULT NULL COMMENT '创建时间',
                                      `LAST_UPDATOR` varchar(32) DEFAULT NULL COMMENT '最后修改人',
                                      `LAST_UPDATE_TIME` datetime DEFAULT NULL COMMENT '修改时间',
                                      `APPLICATION_DESC` varchar(200) DEFAULT NULL,
                                      PRIMARY KEY (`APPLICATION_ID`),
                                      UNIQUE KEY `uk_application_project_identity` (`PROJECT_IDENTITY`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;


-- locodetest.f_application_resources definition

CREATE TABLE `f_application_resources` (
                                           `APPLICATION_ID` varchar(32) NOT NULL COMMENT '业务系统ID',
                                           `resource_id` varchar(32) NOT NULL COMMENT '资源代码',
                                           `top_unit` varchar(32) NOT NULL COMMENT '归属租户',
                                           `resource_type` varchar(1) NOT NULL COMMENT '资源类别',
                                           `ASSOCIATION_TYPE` varchar(1) NOT NULL COMMENT '关联类型',
                                           `allot_time` datetime DEFAULT NULL COMMENT '分配时间',
                                           `allot_user` varchar(32) NOT NULL COMMENT '分配人',
                                           `as_default` varchar(1) DEFAULT NULL COMMENT '是否为默认关系数据库',
                                           PRIMARY KEY (`APPLICATION_ID`,`resource_id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;


-- locodetest.f_application_template definition

CREATE TABLE `f_application_template` (
                                          `TEMPLATE_ID` varchar(32) NOT NULL COMMENT '模版ID',
                                          `TEMPLATE_NAME` varchar(500) DEFAULT NULL COMMENT '模版名称',
                                          `TEMPLATE_TYPE` varchar(32) DEFAULT NULL COMMENT '模版类型',
                                          `TEMPLATE_MEMO` longtext COMMENT '模版说明',
                                          `TEMPLATE_CONTENT` varchar(64) DEFAULT NULL COMMENT '模版内容',
                                          `PIC_ID` varchar(64) DEFAULT NULL COMMENT '模版图片文件ID',
                                          `TEMPLATE_STATUS` varchar(1) DEFAULT NULL COMMENT '模版状态',
                                          `updator` varchar(32) DEFAULT NULL COMMENT '跟新人',
                                          `LAST_UPDATE_TIME` datetime DEFAULT NULL COMMENT '最后更新时间',
                                          PRIMARY KEY (`TEMPLATE_ID`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;


-- locodetest.f_application_version definition

CREATE TABLE `f_application_version` (
                                         `APP_VERSION_ID` varchar(32) NOT NULL COMMENT '版本id',
                                         `APPLICATION_ID` varchar(32) DEFAULT NULL COMMENT '关联的应用',
                                         `VERSION_LABEL` varchar(200) DEFAULT NULL COMMENT '版本标签',
                                         `SOURCE_TYPE` varchar(1) DEFAULT NULL COMMENT '源头类别',
                                         `VERSION_TYPE` varchar(1) DEFAULT NULL COMMENT '版本（备份）类别',
                                         `GIT_COMMIT_ID` varchar(48) DEFAULT NULL COMMENT 'git提交标签',
                                         `BACKUP_FILE_PATH` varchar(200) DEFAULT NULL COMMENT '备份文件路径',
                                         `NOTE_INFO` varchar(2000) DEFAULT NULL COMMENT '备注信息',
                                         `CREATE_TIME` datetime DEFAULT NULL COMMENT '创建日期',
                                         `CREATOR` varchar(32) DEFAULT NULL COMMENT '创建人',
                                         `MERGE_STATUS` varchar(1) DEFAULT NULL COMMENT '合并状态',
                                         `MERGE_TIME` datetime DEFAULT NULL COMMENT '合并时间',
                                         PRIMARY KEY (`APP_VERSION_ID`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;


-- locodetest.f_compile_problems definition

CREATE TABLE `f_compile_problems` (
                                      `problem_id` varchar(64) NOT NULL COMMENT '主键',
                                      `problem_type` varchar(1) NOT NULL COMMENT '关联表类型 1：工作流 2：页面设计 3：api网关',
                                      `relation_id` varchar(32) NOT NULL COMMENT '关联表(对象)id',
                                      `APPLICATION_ID` varchar(32) NOT NULL COMMENT '业务系统ID',
                                      `problem_level` varchar(32) DEFAULT NULL COMMENT '问题等级',
                                      `problem_location` varchar(200) NOT NULL COMMENT '问题定位',
                                      `problem_content` varchar(500) NOT NULL COMMENT '问题描述',
                                      `problem_state` varchar(1) DEFAULT NULL COMMENT '问题状态',
                                      `check_time` datetime DEFAULT NULL COMMENT '检查时间',
                                      PRIMARY KEY (`problem_id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;


-- locodetest.f_data_catalog definition

CREATE TABLE `f_data_catalog` (
                                  `CATALOG_CODE` varchar(32) CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_ai_ci NOT NULL COMMENT '类别代码',
                                  `CATALOG_NAME` varchar(64) NOT NULL COMMENT '类别名称',
                                  `CATALOG_STYLE` varchar(1) NOT NULL COMMENT '类别状态',
                                  `CATALOG_TYPE` varchar(1) NOT NULL COMMENT '类别形式',
                                  `CATALOG_DESC` varchar(256) DEFAULT NULL COMMENT '类别描述',
                                  `FIELD_DESC` varchar(1024) DEFAULT NULL COMMENT '字典字段描述',
                                  `NEED_CACHE` varchar(1) DEFAULT NULL COMMENT '是否需要缓存',
                                  `TOP_UNIT` varchar(32) DEFAULT NULL COMMENT '顶级机构',
                                  `OPT_TYPE` varchar(64) CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_ai_ci DEFAULT NULL COMMENT '业务分类',
                                  `CREATE_TIME` datetime DEFAULT NULL COMMENT '创建时间',
                                  `LAST_UPDATE_TIME` datetime DEFAULT NULL COMMENT '更新时间',
                                  `creator` varchar(32) DEFAULT NULL COMMENT '创建人',
                                  `last_updator` varchar(32) DEFAULT NULL COMMENT '更新人',
                                  `SOURCE_ID` varchar(32) DEFAULT NULL,
                                  PRIMARY KEY (`CATALOG_CODE`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;


-- locodetest.f_data_check_rule definition

CREATE TABLE `f_data_check_rule` (
                                     `RULE_ID` varchar(32) NOT NULL COMMENT '规则ID',
                                     `TOP_UNIT` varchar(32) DEFAULT NULL COMMENT '所属租户',
                                     `RULE_TYPE` varchar(10) DEFAULT NULL COMMENT '规则类别',
                                     `RULE_NAME` varchar(64) DEFAULT NULL COMMENT '规则名称',
                                     `RULE_FORMULA` varchar(1000) DEFAULT NULL COMMENT '规则脚本',
                                     `RULE_PARAM_SUM` int DEFAULT NULL COMMENT '规则参数个数',
                                     `RULE_PARAM_DESC` varchar(2000) DEFAULT NULL COMMENT '规则参数说明，名称、类型 json',
                                     `FAULT_MESSAGE` varchar(50) DEFAULT NULL COMMENT '不符合提示信息',
                                     `RULE_DESC` varchar(500) DEFAULT NULL COMMENT '规则使用说明',
                                     `source_id` varchar(32) DEFAULT NULL COMMENT '源头 ID',
                                     `last_updator` varchar(32) DEFAULT NULL,
                                     `last_update_time` datetime DEFAULT NULL,
                                     PRIMARY KEY (`RULE_ID`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;


-- locodetest.f_data_dictionary definition

CREATE TABLE `f_data_dictionary` (
                                     `CATALOG_CODE` varchar(32) CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_ai_ci NOT NULL COMMENT '类别代码',
                                     `DATA_CODE` varchar(64) CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_ai_ci NOT NULL COMMENT '数据代码',
                                     `PARENT_CODE` varchar(32) CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_ai_ci DEFAULT NULL COMMENT '附加代码',
                                     `EXTRA_CODE` varchar(64) CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_ai_ci DEFAULT NULL COMMENT '附加代码2',
                                     `DATA_STATUS` varchar(1) CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_ai_ci DEFAULT NULL COMMENT '标志符',
                                     `DATA_VALUE` varchar(2048) DEFAULT NULL COMMENT '数据值',
                                     `DATA_STYLE` varchar(1) DEFAULT NULL COMMENT '属性',
                                     `DATA_DESC` varchar(256) DEFAULT NULL COMMENT '备注',
                                     `DATA_ORDER` bigint DEFAULT NULL COMMENT '数据排序',
                                     `LAST_UPDATE_TIME` datetime DEFAULT NULL COMMENT '最后修改时间',
                                     PRIMARY KEY (`CATALOG_CODE`,`DATA_CODE`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;


-- locodetest.f_data_service definition

CREATE TABLE `f_data_service` (
                                  `service_id` varchar(32) CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_ai_ci NOT NULL COMMENT '服务代码',
                                  `service_name` varchar(100) CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_ai_ci DEFAULT NULL COMMENT '服务名称',
                                  `top_unit` varchar(32) NOT NULL COMMENT '所属租户',
                                  `service_type` varchar(1) CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_ai_ci DEFAULT NULL COMMENT '服务类别',
                                  `service_url` varchar(1000) CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_ai_ci DEFAULT NULL COMMENT '服务url',
                                  `username` varchar(100) DEFAULT NULL COMMENT '用户名',
                                  `password` varchar(100) DEFAULT NULL COMMENT '密码',
                                  `EXT_PROPS` longtext COMMENT '扩展属性',
                                  `service_desc` varchar(500) CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_ai_ci DEFAULT NULL COMMENT '服务描述',
                                  `create_time` datetime DEFAULT NULL COMMENT '创建时间',
                                  `creator` varchar(32) DEFAULT NULL COMMENT '创建人',
                                  PRIMARY KEY (`service_id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;


-- locodetest.f_develop_task_info definition

CREATE TABLE `f_develop_task_info` (
                                       `TASK_ID` varchar(32) NOT NULL COMMENT '任务编号',
                                       `TASK_TITLE` varchar(100) DEFAULT NULL COMMENT '任务标题',
                                       `TASK_CONTENT` longtext COMMENT '任务内容',
                                       `TASK_OFFICER` varchar(32) DEFAULT NULL COMMENT '任务分配人',
                                       `TASK_REPORTER` varchar(32) DEFAULT NULL COMMENT '任务报告人',
                                       `ASSIGN_TIME` datetime DEFAULT NULL COMMENT '分配时间',
                                       `WORKLOAD` bigint DEFAULT NULL COMMENT '工作实际使用时间，单位分钟',
                                       `DEADLINE_TIME` datetime DEFAULT NULL COMMENT '最后期限',
                                       `TOP_UNIT` varchar(32) DEFAULT NULL COMMENT '所属租户',
                                       `USER_CODE` varchar(32) DEFAULT NULL COMMENT '操作用户',
                                       `APPLICATION_ID` varchar(32) DEFAULT NULL COMMENT '业务系统id:等同于APPLICATION_ID,对应应用系统，比如工作流引擎workflow、考勤系统id',
                                       `MODULE_ID` varchar(64) DEFAULT NULL COMMENT '业务模块:对应工作流中的流程代码，考勤系统中的功能',
                                       `OPT_METHOD` varchar(64) DEFAULT NULL COMMENT '操作方法:对应工作流中的节点',
                                       `TASK_STATE` varchar(1) DEFAULT NULL COMMENT '任务状态 A:未开始 B:处理中 C:已完成 D:已关闭',
                                       `ESTIMATE_WORKLOAD` bigint DEFAULT NULL COMMENT '评估 工作量，单位分钟',
                                       `TASK_CLASS` varchar(1) DEFAULT NULL COMMENT '任务类别 A:任务 B:问题',
                                       `TASK_PRIORITY` varchar(1) DEFAULT NULL COMMENT '优先级 A:细微 B:次要 C:一般 D:严重 E:致命',
                                       PRIMARY KEY (`TASK_ID`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;


-- locodetest.f_develop_task_log definition

CREATE TABLE `f_develop_task_log` (
                                      `LOG_ID` varchar(32) NOT NULL COMMENT '任务日志编号',
                                      `TASK_ID` varchar(32) NOT NULL COMMENT '任务编号',
                                      `APPLICATION_ID` varchar(32) DEFAULT NULL COMMENT '业务系统id:等同于APPLICATION_ID,对应应用系统，比如工作流引擎workflow、考勤系统id',
                                      `LOG_CONTENT` longtext COMMENT '日志内容',
                                      `LOG_TYPE` varchar(1) DEFAULT NULL COMMENT '日志类型 日志类型，M:备注，R:日志',
                                      `LOG_TIME` datetime DEFAULT NULL COMMENT '记录时间',
                                      `TOP_UNIT` varchar(32) DEFAULT NULL COMMENT '所属租户',
                                      `USER_CODE` varchar(32) DEFAULT NULL COMMENT '操作用户',
                                      `WORKLOAD` bigint DEFAULT NULL COMMENT '自评工作量，小時',
                                      `CALC_WORKLOAD` int DEFAULT NULL COMMENT '自动计算工作量，小時',
                                      `CONFIRM_WORKLOAD` int DEFAULT NULL COMMENT '确认工作量',
                                      PRIMARY KEY (`LOG_ID`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;


-- locodetest.f_file_backup_info definition

CREATE TABLE `f_file_backup_info` (
                                      `BACKUP_ID` varchar(32) NOT NULL COMMENT '备份ID',
                                      `APPLICATION_ID` varchar(32) DEFAULT NULL COMMENT '应用系统',
                                      `DEST_PATH` varchar(300) DEFAULT NULL COMMENT '目标地址',
                                      `BEGIN_TIME` datetime DEFAULT NULL COMMENT '数据开始时间',
                                      `END_TIME` datetime DEFAULT NULL COMMENT '数据结束时间',
                                      `CREATE_TIME` datetime DEFAULT NULL COMMENT '任务创建时间',
                                      `COMPLETE_TIME` datetime DEFAULT NULL COMMENT '任务完成时间',
                                      `FILE_COUNT` int DEFAULT NULL COMMENT '备份文件数',
                                      `SUCCESS_COUNT` int DEFAULT NULL COMMENT '成功备份数量',
                                      `ERROR_COUNT` int DEFAULT NULL COMMENT '备份失败数量',
                                      PRIMARY KEY (`BACKUP_ID`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;


-- locodetest.f_file_backup_list definition

CREATE TABLE `f_file_backup_list` (
                                      `BACKUP_ID` varchar(32) NOT NULL COMMENT '备份ID',
                                      `FILE_ID` varchar(32) NOT NULL COMMENT '文件ID',
                                      `BACKUP_STATUS` varchar(1) DEFAULT NULL COMMENT '状态',
                                      PRIMARY KEY (`BACKUP_ID`,`FILE_ID`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;


-- locodetest.f_file_download_auth definition

CREATE TABLE `f_file_download_auth` (
                                        `file_id` varchar(32) NOT NULL COMMENT '文件ID',
                                        `user_code` varchar(32) NOT NULL COMMENT '用户id',
                                        `AUTH_TIME` datetime NOT NULL COMMENT '授权时间',
                                        `AUTHOR` varchar(32) DEFAULT NULL COMMENT '授权人',
                                        `AUTH_DESC` varchar(200) DEFAULT NULL COMMENT '授权说明',
                                        PRIMARY KEY (`file_id`,`user_code`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;


-- locodetest.f_file_folder_info definition

CREATE TABLE `f_file_folder_info` (
                                      `folder_id` varchar(32) NOT NULL COMMENT '文件夹id',
                                      `library_id` varchar(32) NOT NULL COMMENT '库id',
                                      `folder_name` varchar(255) NOT NULL COMMENT '文件夹名称',
                                      `parent_folder` varchar(32) NOT NULL COMMENT '上级文件夹',
                                      `read_power` varchar(4) NOT NULL COMMENT '读文件权限',
                                      `write_power` varchar(4) NOT NULL COMMENT '写文件权限',
                                      `creator` varchar(32) DEFAULT NULL COMMENT '创建人',
                                      `create_time` datetime DEFAULT NULL COMMENT '创建时间',
                                      `last_updator` varchar(32) DEFAULT NULL COMMENT '修改人',
                                      `last_update_time` datetime DEFAULT NULL COMMENT '修改时间',
                                      `source_id` varchar(32) DEFAULT NULL,
                                      PRIMARY KEY (`folder_id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;


-- locodetest.f_file_info definition

CREATE TABLE `f_file_info` (
                               `file_id` varchar(32) NOT NULL COMMENT '文件ID',
                               `file_md5` varchar(32) DEFAULT NULL COMMENT '文件MD5编码',
                               `file_name` varchar(200) DEFAULT NULL COMMENT '原始文件名称',
                               `top_unit` varchar(32) NOT NULL COMMENT '所属租户',
                               `library_id` varchar(32) DEFAULT NULL COMMENT '库id',
                               `folder_id` varchar(32) DEFAULT NULL COMMENT '文件夹id',
                               `file_catalog` varchar(1) DEFAULT NULL COMMENT 'A:应用B:组件C:运行',
                               `file_type` varchar(32) DEFAULT NULL COMMENT '文件后缀名',
                               `file_Desc` varchar(200) DEFAULT NULL COMMENT '文件内容描述',
                               `file_state` varchar(1) DEFAULT NULL COMMENT 'C : 正在上传  N : 正常 Z:空文件 F:文件上传失败',
                               `file_size` bigint DEFAULT NULL COMMENT '文件大小',
                               `download_times` bigint DEFAULT NULL COMMENT '下载次数',
                               `module_id` varchar(64) DEFAULT NULL COMMENT '模块，或者表',
                               `opt_tag` varchar(200) DEFAULT NULL COMMENT '一般用于关联到业务主体',
                               `creator` varchar(32) DEFAULT NULL COMMENT '创建人',
                               `create_time` datetime DEFAULT NULL COMMENT '创建时间',
                               `file_owner` varchar(32) DEFAULT NULL COMMENT '文件属主',
                               `file_unit` varchar(32) DEFAULT NULL COMMENT '文件所属机构',
                               `preview_file_md5` varchar(36) DEFAULT NULL COMMENT '预览文件MD5',
                               `preview_type` varchar(8) DEFAULT NULL COMMENT '预览文件类别：N :   没有  T：缩略图  P： pdf只读文件',
                               `APPLICATION_ID` varchar(32) DEFAULT NULL COMMENT '关联应用ID',
                               PRIMARY KEY (`file_id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;


-- locodetest.f_file_library_info definition

CREATE TABLE `f_file_library_info` (
                                       `library_id` varchar(32) NOT NULL COMMENT '库id',
                                       `library_name` varchar(255) DEFAULT NULL COMMENT '库名称',
                                       `library_type` varchar(1) DEFAULT NULL COMMENT '类别(个人、组织、项目)',
                                       `top_unit` varchar(32) DEFAULT NULL COMMENT '所属租户',
                                       `creator` varchar(32) DEFAULT NULL COMMENT '创建人',
                                       `create_time` datetime DEFAULT NULL COMMENT '创建时间',
                                       `own_unit` varchar(32) DEFAULT NULL COMMENT '所属机构',
                                       `own_user` varchar(32) DEFAULT NULL COMMENT '所属人员',
                                       `last_updator` varchar(32) DEFAULT NULL COMMENT '修改人',
                                       `last_update_time` datetime DEFAULT NULL COMMENT '修改时间',
                                       `is_deleted` varchar(1) DEFAULT NULL COMMENT '是否已删除',
                                       PRIMARY KEY (`library_id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;


-- locodetest.f_file_store_info definition

CREATE TABLE `f_file_store_info` (
                                     `file_md5` varchar(32) NOT NULL COMMENT '文件MD5编码',
                                     `file_store_path` varchar(200) DEFAULT NULL COMMENT '文件存储位置',
                                     `file_size` bigint DEFAULT NULL COMMENT '文件大小',
                                     `file_reference_count` bigint DEFAULT NULL COMMENT '文件引用次数',
                                     `is_temp` varchar(1) DEFAULT NULL COMMENT '是否临时文件',
                                     `create_time` datetime DEFAULT NULL COMMENT '创建时间',
                                     PRIMARY KEY (`file_md5`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;


-- locodetest.f_flow_define definition

CREATE TABLE `f_flow_define` (
                                 `FLOW_CODE` varchar(32) NOT NULL COMMENT '流程代码',
                                 `flow_version` bigint NOT NULL COMMENT '版本',
                                 `FLOW_NAME` varchar(120) DEFAULT NULL COMMENT '流程名称',
                                 `FLOW_CLASS` varchar(4) DEFAULT NULL COMMENT '流程类别',
                                 `FLOW_Publish_TIME` datetime DEFAULT NULL COMMENT '流程发布时间',
                                 `FLOW_STATE` varchar(1) DEFAULT NULL COMMENT '流程状态',
                                 `FLOW_JSON_DESC` longtext COMMENT '流程图描述json',
                                 `Time_Limit` varchar(200) DEFAULT NULL COMMENT '时间限制',
                                 `Expire_Opt` varchar(1) DEFAULT NULL COMMENT '超时操作类别',
                                 `EXPIRE_CALL_API` varchar(32) DEFAULT NULL COMMENT '超时操作API',
                                 `TOP_UNIT` varchar(32) NOT NULL COMMENT '所属租户',
                                 `APPLICATION_ID` varchar(32) NOT NULL COMMENT '关联应用',
                                 `MODULE_ID` varchar(32) NOT NULL COMMENT '模块代码',
                                 `Warning_Param` varchar(200) DEFAULT NULL COMMENT '预警参数',
                                 `LAST_UPDATE_TIME` datetime DEFAULT NULL COMMENT '定时发布时间',
                                 `FIRST_NODE_ID` varchar(32) DEFAULT NULL COMMENT '首节点ID',
                                 `flow_tag` varchar(256) DEFAULT NULL COMMENT '流程标签',
                                 `FLOW_DESC` varchar(500) DEFAULT NULL COMMENT '流程描述',
                                 `SOURCE_ID` varchar(32) DEFAULT NULL COMMENT '源头追踪ID-用于备份',
                                 `last_updator` varchar(32) DEFAULT NULL,
                                 `IS_DELETED` char(1) DEFAULT 'F',
                                 PRIMARY KEY (`FLOW_CODE`,`flow_version`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;


-- locodetest.f_flow_event_info definition

CREATE TABLE `f_flow_event_info` (
                                     `FLOW_EVENT_ID` varchar(32) NOT NULL COMMENT '事件ID',
                                     `FLOW_INST_ID` varchar(32) NOT NULL COMMENT '流程ID',
                                     `SENDER_USER` varchar(32) DEFAULT NULL COMMENT '发送人',
                                     `EVENT_NAME` varchar(64) NOT NULL COMMENT '事件名称',
                                     `EVENT_PARAM` varchar(2000) DEFAULT NULL COMMENT '事件参数',
                                     `RECEIVE_TIME` datetime DEFAULT NULL COMMENT '接收时间',
                                     `OPT_TIME` datetime DEFAULT NULL COMMENT '操作时间',
                                     `OPT_STATE` varchar(1) NOT NULL COMMENT '操作状态',
                                     `OPT_RESULT` varchar(2000) DEFAULT NULL COMMENT '操作结果',
                                     PRIMARY KEY (`FLOW_EVENT_ID`)
                                     , KEY `idx_flow_event_inst` (`FLOW_INST_ID`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;


-- locodetest.f_flow_instance definition

CREATE TABLE `f_flow_instance` (
                                   `FLOW_INST_ID` varchar(32) NOT NULL COMMENT '流程实例代码',
                                   `flow_version` bigint NOT NULL COMMENT '版本',
                                   `FLOW_CODE` varchar(32) NOT NULL COMMENT '流程代码',
                                   `FLOW_Opt_Name` varchar(1000) DEFAULT NULL COMMENT '流程业务名称-标题',
                                   `FLOW_Opt_ID` varchar(200) DEFAULT NULL COMMENT '流程业务主键',
                                   `FLOW_Opt_Tag` varchar(500) DEFAULT NULL COMMENT '流程业务标签',
                                   `INST_STATE` varchar(1) DEFAULT NULL COMMENT '实例状态',
                                   `IS_SUB_INST` varchar(1) DEFAULT NULL COMMENT '是否是子实例',
                                   `PRE_INST_ID` varchar(32) DEFAULT NULL COMMENT '父实例代码',
                                   `PRE_NODE_INST_ID` varchar(32) DEFAULT NULL COMMENT '父实例节点代码',
                                   `UNIT_CODE` varchar(32) DEFAULT NULL COMMENT '所属机构代码',
                                   `USER_CODE` varchar(32) DEFAULT NULL COMMENT '用户代码-发起人',
                                   `FLOW_GROUP_ID` varchar(32) DEFAULT NULL COMMENT '流程分组id - 保留',
                                   `APPLICATION_ID` varchar(32) DEFAULT NULL COMMENT '应用ID',
                                   `MODULE_ID` varchar(32) DEFAULT NULL COMMENT '模块ID',
                                   `TOP_UNIT` varchar(32) DEFAULT NULL COMMENT '租户代码',
                                   `TIMER_STATUS` varchar(1) DEFAULT NULL COMMENT '计时状态',
                                     `ARCHIVED` varchar(1) NOT NULL DEFAULT '0' COMMENT '归档标记：0=在档，1=已归档（默认查询排除）',
                                   `warning_time` datetime DEFAULT NULL COMMENT '预警时间',
                                   `deadline_time` datetime DEFAULT NULL COMMENT '最后期限时间',
                                   `pause_time` datetime DEFAULT NULL COMMENT '计时暂停时间',
                                   `CREATE_TIME` datetime DEFAULT NULL COMMENT '创建时间',
                                   `last_updator` varchar(32) CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_ai_ci DEFAULT NULL COMMENT '更新人',
                                   `last_update_time` datetime DEFAULT NULL COMMENT '最后更新时间',
                                   PRIMARY KEY (`FLOW_INST_ID`)
                                     , KEY `idx_flow_inst_state_archived` (`INST_STATE`, `ARCHIVED`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;


-- locodetest.f_flow_node_info definition

CREATE TABLE `f_flow_node_info` (
                                    `NODE_ID` varchar(32) NOT NULL COMMENT '节点ID',
                                    `FLOW_CODE` varchar(32) DEFAULT NULL COMMENT '流程代码',
                                    `flow_version` bigint DEFAULT NULL COMMENT '版本',
                                    `NODE_CODE` varchar(64) DEFAULT NULL COMMENT '节点代码',
                                    `STAGE_CODE` varchar(32) DEFAULT NULL COMMENT '阶段代码',
                                    `NODE_TYPE` varchar(1) DEFAULT NULL COMMENT '节点类型',
                                    `NODE_NAME` varchar(120) DEFAULT NULL COMMENT '节点名',
                                    `OPT_TYPE` varchar(1) DEFAULT NULL COMMENT '操作类型',
                                    `APPLICATION_ID` varchar(32) DEFAULT NULL COMMENT '所属业务系统',
                                    `MODULE_ID` varchar(32) DEFAULT NULL COMMENT '所属业务模块',
                                    `OPT_CODE` varchar(64) CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_ai_ci DEFAULT NULL COMMENT '操作方法',
                                    `OPT_PARAM` varchar(2000) DEFAULT NULL COMMENT '操作参数',
                                    `SUB_FLOW_CODE` varchar(64) DEFAULT NULL COMMENT '子流程代码',
                                    `NOTICE_TYPE` varchar(16) DEFAULT NULL COMMENT '通知了行',
                                    `NOTICE_MESSAGE` varchar(1000) DEFAULT NULL COMMENT '通知消息',
                                    `ROLE_TYPE` varchar(8) DEFAULT NULL COMMENT '角色类别',
                                    `ROLE_CODE` varchar(32) DEFAULT NULL COMMENT '角色代码',
                                    `UNIT_EXP` varchar(128) DEFAULT NULL COMMENT '结构表达式',
                                    `POWER_EXP` varchar(512) DEFAULT NULL COMMENT '权限表达式',
                                    `multi_Inst_Type` varchar(1) DEFAULT NULL COMMENT '多实例类型',
                                    `multi_Inst_Param` varchar(512) DEFAULT NULL COMMENT '多实例参数',
                                    `converge_Type` varchar(1) DEFAULT NULL COMMENT '汇聚类型',
                                    `converge_Param` varchar(64) DEFAULT NULL COMMENT '汇聚参数',
                                    `NODE_DESC` varchar(500) DEFAULT NULL COMMENT '节点描述',
                                    `Limit_Type` varchar(1) DEFAULT NULL COMMENT '时间约束类型',
                                    `Time_Limit` varchar(200) DEFAULT NULL COMMENT '时间约束参数',
                                    `inherit_Type` varchar(1) DEFAULT NULL COMMENT '继承类别',
                                    `inherit_Node_Code` varchar(20) DEFAULT NULL COMMENT '继承节点代码',
                                    `Expire_Opt` varchar(1) DEFAULT NULL COMMENT '超时操作类别',
                                    `Warning_Param` varchar(200) DEFAULT NULL COMMENT '预警参数',
                                    `NOTICE_USER_EXP` varchar(512) DEFAULT NULL COMMENT '通知用户表达式',
                                    `EXPIRE_CALL_API` varchar(32) DEFAULT NULL COMMENT '超时操作API',
                                    PRIMARY KEY (`NODE_ID`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;


-- locodetest.f_flow_node_instance definition

CREATE TABLE `f_flow_node_instance` (
                                        `NODE_INST_ID` varchar(32) NOT NULL COMMENT '节点实例ID',
                                        `FLOW_INST_ID` varchar(32) NOT NULL COMMENT '流程实例ID',
                                        `NODE_ID` varchar(32) DEFAULT NULL COMMENT '节点ID',
                                        `CREATE_TIME` datetime DEFAULT NULL COMMENT '创建时间按',
                                        `START_TIME` datetime DEFAULT NULL COMMENT '开始时间',
                                        `PREV_NODE_INST_ID` varchar(32) DEFAULT NULL COMMENT '前一个节点实例ID',
                                        `NODE_STATE` varchar(2) DEFAULT NULL COMMENT '节点状态',
                                        `SUB_FLOW_INST_ID` varchar(32) DEFAULT NULL COMMENT '子流程实例ID',
                                        `UNIT_CODE` varchar(32) DEFAULT NULL COMMENT '机构代码',
                                        `STAGE_CODE` varchar(32) DEFAULT NULL COMMENT '阶段代码',
                                        `ROLE_TYPE` varchar(8) DEFAULT NULL COMMENT '角色类别',
                                        `ROLE_CODE` varchar(32) DEFAULT NULL COMMENT '角色代码',
                                        `USER_CODE` varchar(32) DEFAULT NULL COMMENT '用户代码-执行人',
                                        `NODE_PARAM` varchar(128) DEFAULT NULL COMMENT '节点参数',
                                        `TASK_ASSIGNED` varchar(1) DEFAULT NULL COMMENT '任务分配类别',
                                        `Run_Token` varchar(100) DEFAULT NULL COMMENT '运行令牌',
                                        `GRANTOR` varchar(32) DEFAULT NULL COMMENT '委托人',
                                        `last_updator` varchar(32) CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_ai_ci DEFAULT NULL COMMENT '最后更新人',
                                        `last_update_time` datetime DEFAULT NULL COMMENT '最后更新时间',
                                        `TRANS_PATH` varchar(512) DEFAULT NULL COMMENT '流转路径',
                                        `TIMER_STATUS` varchar(1) DEFAULT NULL COMMENT '计时状态',
                                        `warning_time` datetime DEFAULT NULL COMMENT '预警时间',
                                        `deadline_time` datetime DEFAULT NULL COMMENT '最后期限',
                                        `pause_time` datetime DEFAULT NULL COMMENT '暂停时间',
                                        `NODE_OPT_TAG` varchar(500) DEFAULT NULL,
                                        `NODE_OPT_DESC` varchar(1000) DEFAULT NULL,
                                        PRIMARY KEY (`NODE_INST_ID`)
                                     , KEY `idx_flow_node_inst` (`FLOW_INST_ID`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;


-- locodetest.f_flow_organize definition

CREATE TABLE `f_flow_organize` (
                                   `FLOW_INST_ID` varchar(32) NOT NULL COMMENT '流程实例ID',
                                   `UNIT_CODE` varchar(64) NOT NULL COMMENT '机构代码',
                                   `ROLE_CODE` varchar(32) NOT NULL COMMENT '角色代码',
                                   `UNIT_ORDER` bigint DEFAULT NULL COMMENT '机构顺序',
                                   `AUTH_DESC` varchar(255) DEFAULT NULL COMMENT '授权描述',
                                   `AUTH_TIME` datetime DEFAULT NULL COMMENT '授权时间',
                                   PRIMARY KEY (`FLOW_INST_ID`,`UNIT_CODE`,`ROLE_CODE`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;


-- locodetest.f_flow_organize_define definition

CREATE TABLE `f_flow_organize_define` (
                                          `MODULE_ID` varchar(32) NOT NULL COMMENT '业务模块ID',
                                          `ROLE_CODE` varchar(32) NOT NULL COMMENT '角色代码',
                                          `ROLE_NAME` varchar(100) NOT NULL COMMENT '角色名称',
                                          `ROLE_ORDER` bigint DEFAULT NULL COMMENT '角色顺序',
                                          `LAST_UPDATE_TIME` datetime DEFAULT NULL COMMENT '更新时间',
                                          `last_updator` varchar(32) CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_ai_ci DEFAULT NULL COMMENT '更新人',
                                          PRIMARY KEY (`MODULE_ID`,`ROLE_CODE`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;


-- locodetest.f_flow_role_define definition

CREATE TABLE `f_flow_role_define` (
                                      `MODULE_ID` varchar(32) NOT NULL COMMENT '业务模块ID',
                                      `ROLE_CODE` varchar(100) NOT NULL COMMENT '办件角色code',
                                      `ROLE_NAME` varchar(100) DEFAULT NULL COMMENT '办件角色名称',
                                      `FORMULA_CODE` varchar(100) DEFAULT NULL COMMENT '办件角色的约束范围',
                                      `ROLE_ORDER` bigint DEFAULT NULL COMMENT '办件角色排序',
                                      `last_updator` varchar(32) CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_ai_ci DEFAULT NULL COMMENT '修改人',
                                      `LAST_UPDATE_TIME` datetime DEFAULT NULL COMMENT '修改时间',
                                      PRIMARY KEY (`MODULE_ID`,`ROLE_CODE`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;


-- locodetest.f_flow_runtime_warning definition

CREATE TABLE `f_flow_runtime_warning` (
                                          `WARNING_ID` varchar(32) NOT NULL COMMENT '预警ID',
                                          `FLOW_INST_ID` varchar(32) NOT NULL COMMENT '流程实例ID',
                                          `NODE_INST_ID` varchar(32) DEFAULT NULL COMMENT '节点实例ID',
                                          `MODULE_ID` varchar(32) DEFAULT NULL COMMENT '模块代码',
                                          `STAGE_CODE` varchar(32) DEFAULT NULL COMMENT '流程代码',
                                          `OBJ_TYPE` varchar(1) DEFAULT NULL COMMENT '预警对象类型',
                                          `WARNING_TYPE` varchar(1) DEFAULT NULL COMMENT '预警类型',
                                          `WARNING_TIME` datetime DEFAULT NULL COMMENT '预警时间',
                                          `SEND_USERS` varchar(1000) DEFAULT NULL COMMENT '发送用户',
                                          `WARNING_MSG` varchar(500) DEFAULT NULL COMMENT '预警消息',
                                          PRIMARY KEY (`WARNING_ID`)
                                     , KEY `idx_flow_warning_inst` (`FLOW_INST_ID`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;


-- locodetest.f_flow_stage definition

CREATE TABLE `f_flow_stage` (
                                `FLOW_INST_ID` varchar(32) NOT NULL COMMENT '流程实例ID',
                                `STAGE_CODE` varchar(32) NOT NULL COMMENT '阶段代码',
                                `MODULE_ID` varchar(32) NOT NULL COMMENT '模块ID',
                                `begin_Time` datetime DEFAULT NULL COMMENT '阶段开始时间',
                                `last_update_time` datetime DEFAULT NULL COMMENT '最后更新时间',
                                `TIMER_STATUS` varchar(1) NOT NULL COMMENT '计时状态',
                                `warning_time` datetime DEFAULT NULL COMMENT '预警时间',
                                `deadline_time` datetime DEFAULT NULL COMMENT '最后期限时间',
                                `pause_time` datetime DEFAULT NULL COMMENT '暂停时间',
                                PRIMARY KEY (`FLOW_INST_ID`,`STAGE_CODE`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;


-- locodetest.f_flow_stage_define definition

CREATE TABLE `f_flow_stage_define` (
                                       `MODULE_ID` varchar(32) NOT NULL COMMENT '业务模块ID',
                                       `STAGE_CODE` varchar(32) NOT NULL COMMENT '阶段代码',
                                       `STAGE_NAME` varchar(60) NOT NULL COMMENT '阶段名称',
                                       `Time_Limit` varchar(200) DEFAULT NULL COMMENT '时间限制',
                                       `Expire_Opt` varchar(1) DEFAULT NULL COMMENT '超时操作',
                                       `STAGE_ORDER` bigint DEFAULT NULL COMMENT '阶段排序',
                                       `EXPIRE_CALL_API` varchar(32) DEFAULT NULL COMMENT '超时调用API',
                                       `Warning_Param` varchar(200) DEFAULT NULL COMMENT '预警参数',
                                       `last_updator` varchar(32) DEFAULT NULL,
                                       `LAST_UPDATE_TIME` datetime DEFAULT NULL,
                                       PRIMARY KEY (`MODULE_ID`,`STAGE_CODE`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;


-- locodetest.f_flow_transition definition

CREATE TABLE `f_flow_transition` (
                                     `TRANS_ID` varchar(32) NOT NULL COMMENT '流转ID',
                                     `flow_version` bigint DEFAULT NULL COMMENT '版本',
                                     `FLOW_CODE` varchar(32) DEFAULT NULL COMMENT '流程代码',
                                     `TRANS_NAME` varchar(120) DEFAULT NULL COMMENT '流转名称',
                                     `START_NODE_ID` varchar(32) DEFAULT NULL COMMENT '开始节点',
                                     `END_NODE_ID` varchar(32) DEFAULT NULL COMMENT '结束节点',
                                     `TRANS_CONDITION` varchar(500) DEFAULT NULL COMMENT '流转条件',
                                     `TRANS_DESC` varchar(500) DEFAULT NULL COMMENT '流转说明',
                                     `Limit_Type` varchar(1) DEFAULT NULL COMMENT '时间限制类型',
                                     `Time_Limit` varchar(20) DEFAULT NULL COMMENT '时间限制',
                                     `can_ignore` varchar(1) DEFAULT NULL COMMENT '是否可以忽略',
                                     PRIMARY KEY (`TRANS_ID`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;


-- locodetest.f_flow_variable definition

CREATE TABLE `f_flow_variable` (
                                   `FLOW_INST_ID` varchar(32) NOT NULL COMMENT '流程实例ID',
                                   `Run_Token` varchar(100) NOT NULL COMMENT '运行令牌',
                                   `VAR_NAME` varchar(50) NOT NULL COMMENT '变量名',
                                   `VAR_VALUE` varchar(1024) NOT NULL COMMENT '变量值',
                                   `Var_Type` varchar(1) DEFAULT NULL COMMENT '变量类型',
                                   PRIMARY KEY (`FLOW_INST_ID`,`Run_Token`,`VAR_NAME`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;


-- locodetest.f_flow_variable_define definition

CREATE TABLE `f_flow_variable_define` (
                                          `MODULE_ID` varchar(32) NOT NULL COMMENT '业务模块ID',
                                          `VAR_NAME` varchar(100) NOT NULL COMMENT '变量名',
                                          `VAR_DESC` varchar(100) NOT NULL COMMENT '变量中文描述',
                                          `VAR_TYPE` varchar(100) DEFAULT NULL COMMENT '变量类型：E:集合 S:单值',
                                          `DEFAULT_VALUE` varchar(256) DEFAULT NULL COMMENT '变量默认值',
                                          `LAST_UPDATE_TIME` datetime DEFAULT NULL COMMENT '修改时间',
                                          `last_updator` varchar(32) DEFAULT NULL,
                                          PRIMARY KEY (`MODULE_ID`,`VAR_NAME`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;


-- locodetest.f_flow_work_team definition

CREATE TABLE `f_flow_work_team` (
                                    `FLOW_INST_ID` varchar(32) NOT NULL COMMENT '流程实例ID',
                                    `ROLE_CODE` varchar(32) NOT NULL COMMENT '角色代码',
                                    `USER_CODE` varchar(32) NOT NULL COMMENT '用户代码',
                                    `USER_ORDER` bigint DEFAULT NULL COMMENT '用户顺序',
                                    `AUTH_DESC` varchar(255) DEFAULT NULL COMMENT '授权描述',
                                    `AUTH_TIME` datetime DEFAULT NULL COMMENT '授权时间',
                                    `RUN_TOKEN` varchar(100) NOT NULL COMMENT '运行令牌',
                                    PRIMARY KEY (`FLOW_INST_ID`,`ROLE_CODE`,`USER_CODE`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;


-- locodetest.f_help_doc definition

CREATE TABLE `f_help_doc` (
                              `DOC_ID` varchar(32) NOT NULL COMMENT '文档ID',
                              `DOC_TITLE` varchar(500) DEFAULT NULL COMMENT '文档标题',
                              `PARENT_DOC_ID` varchar(32) DEFAULT NULL COMMENT '上级文档',
                              `DOC_FILE` longtext COMMENT '富文本 CLOB',
                              `TOP_UNIT` varchar(32) NOT NULL COMMENT '所属租户',
                              `APPLICATION_ID` varchar(64) NOT NULL COMMENT '业务系统ID',
                              `MODULE_ID` varchar(64) DEFAULT NULL COMMENT '模块，或者表',
                              `OWNER_USER` varchar(32) DEFAULT NULL COMMENT '归属人员 null， 他有管理权',
                              `OPEN_EDIT` varchar(1) DEFAULT NULL COMMENT '是否开放编辑，默认为true',
                              `doc_order` int NOT NULL COMMENT '顺序ID',
                              `last_updator` varchar(32) DEFAULT NULL COMMENT '编辑人员',
                              `last_update_time` datetime DEFAULT NULL COMMENT '编辑时间',
                              PRIMARY KEY (`DOC_ID`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;


-- locodetest.f_i18n_messages definition

CREATE TABLE `f_i18n_messages` (
                                   `APPLICATION_ID` varchar(32) NOT NULL COMMENT '应用ID',
                                   `MSG_KEY` varchar(100) NOT NULL COMMENT '标签ID',
                                   `MSG_VALUE` varchar(2000) DEFAULT NULL COMMENT '标签文本',
                                   `last_update_time` datetime DEFAULT NULL COMMENT '最后更新时间',
                                   `last_updator` varchar(32) DEFAULT NULL COMMENT '更新人员',
                                   PRIMARY KEY (`APPLICATION_ID`,`MSG_KEY`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;


-- locodetest.f_im_conversation definition

CREATE TABLE `f_im_conversation` (
                                     `USER_CODE` varchar(32) NOT NULL COMMENT '会话归属用户',
                                     `CONVERSATION_TYPE` varchar(1) CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_ai_ci NOT NULL COMMENT '会话类型',
                                     `TARGET_ID` varchar(64) NOT NULL COMMENT '对方ID',
                                     `TARGET_NAME` varchar(64) DEFAULT NULL COMMENT '对方名称',
                                     `LAST_MSG_TIME` datetime NOT NULL COMMENT '最后消息时间',
                                     `LAST_MSG_TYPE` varchar(16) DEFAULT NULL COMMENT '最后消息类型',
                                     `LAST_MSG_CONTENT` varchar(1000) DEFAULT NULL COMMENT '最后消息内容',
                                     `UNREAD_COUNT` int DEFAULT NULL COMMENT '未读信息数量',
                                     PRIMARY KEY (`USER_CODE`,`CONVERSATION_TYPE`,`TARGET_ID`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;


-- locodetest.f_im_group definition

CREATE TABLE `f_im_group` (
                              `GROUP_ID` varchar(32) NOT NULL COMMENT '群ID',
                              `TOP_UNIT` varchar(32) CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_ai_ci DEFAULT NULL COMMENT '所属租户',
                              `GROUP_TYPE` varchar(1) DEFAULT NULL COMMENT '群类别',
                              `GROUP_NAME` varchar(100) NOT NULL COMMENT '群名称',
                              `CREATOR` varchar(32) DEFAULT NULL COMMENT '创建人',
                              `CREATE_TIME` datetime DEFAULT NULL COMMENT '创建时间',
                              `GROUP_NOTICE` varchar(1000) DEFAULT NULL COMMENT '群描述',
                              `is_deleted` varchar(1) CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_ai_ci DEFAULT 'F' COMMENT '是否已删除',
                              `LAST_UPDATOR` varchar(32) DEFAULT NULL,
                              `LAST_UPDATE_TIME` datetime DEFAULT NULL,
                              PRIMARY KEY (`GROUP_ID`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;


-- locodetest.f_im_group_member definition

CREATE TABLE `f_im_group_member` (
                                     `GROUP_ID` varchar(32) CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_ai_ci NOT NULL COMMENT '群组ID',
                                     `USER_CODE` varchar(32) NOT NULL COMMENT '群成员',
                                     `GROUP_MEMO` varchar(1000) DEFAULT NULL COMMENT '用户对群的备注',
                                     `GROUP_ALIAS` varchar(100) DEFAULT NULL COMMENT '用户在群中的昵称',
                                     `JOIN_TIME` datetime DEFAULT NULL COMMENT '用户加入时间',
                                     `LAST_READ_TIME` datetime DEFAULT NULL COMMENT '最后阅读时间',
                                     `ROLE_CODE` varchar(8) DEFAULT NULL,
                                     PRIMARY KEY (`GROUP_ID`,`USER_CODE`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;


-- locodetest.f_im_message definition

CREATE TABLE `f_im_message` (
                                `MSG_ID` varchar(32) NOT NULL COMMENT '消息ID',
                                `MSG_TYPE` varchar(1) DEFAULT NULL COMMENT '消息类别',
                                `GROUP_ID` varchar(32) DEFAULT NULL COMMENT '群ID',
                                `SENDER` varchar(32) DEFAULT NULL COMMENT '发送人',
                                `SENDER_NAME` varchar(100) DEFAULT NULL COMMENT '发送人名称',
                                `RECEIVER` varchar(32) DEFAULT NULL COMMENT '接收人',
                                `SEND_TIME` datetime DEFAULT NULL COMMENT '发送时间',
                                `MSG_STATE` varchar(1) DEFAULT NULL COMMENT '阅读状态',
                                `READ_TIME` datetime DEFAULT NULL COMMENT '阅读（送达）时间',
                                `CONTENT_TYPE` varchar(16) DEFAULT NULL COMMENT '消息类型',
                                `CONTENT` varchar(1000) DEFAULT NULL COMMENT '消息内容',
                                `EXTRA_PARAMS` varchar(400) DEFAULT NULL COMMENT '扩展参数',
                                PRIMARY KEY (`MSG_ID`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;


-- locodetest.f_login_info definition

CREATE TABLE `f_login_info` (
                                `USER_CODE` varchar(32) NOT NULL COMMENT '用户ID',
                                `LOGIN_SOURCE` varchar(48) CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_ai_ci NOT NULL COMMENT '登录源',
                                `LOGIN_TYPE` varchar(1) DEFAULT NULL COMMENT '登录方式',
                                `LOGIN_TIME` datetime NOT NULL COMMENT '登录时间',
                                `ACCESS_TOKEN` varchar(48) CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_ai_ci DEFAULT NULL COMMENT '有效令牌',
                                `AUTH_LEVEL` int NOT NULL COMMENT '授权等级',
                                `LOGIN_IP` varchar(32) DEFAULT NULL COMMENT '登录IP',
                                `APP_ID` varchar(32) DEFAULT NULL COMMENT '登录应用',
                                `TOP_UNIT` varchar(32) DEFAULT NULL COMMENT '登录租户',
                                `AUTO_LOGIN` varchar(1) DEFAULT 'F',
                                `APPLICATION_ID` varchar(32) DEFAULT NULL,
                                PRIMARY KEY (`USER_CODE`,`LOGIN_SOURCE`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;


-- locodetest.f_meta_column definition

CREATE TABLE `f_meta_column` (
                                 `TABLE_ID` varchar(64) NOT NULL COMMENT '表ID',
                                 `COLUMN_NAME` varchar(64) NOT NULL COMMENT '字段名',
                                 `FIELD_LABEL_NAME` varchar(200) DEFAULT NULL COMMENT '字段展示名称',
                                 `COLUMN_LENGTH` bigint DEFAULT NULL COMMENT '字段长度',
                                 `SCALE` bigint DEFAULT NULL COMMENT '字段精度',
                                 `ACCESS_TYPE` varchar(1) DEFAULT NULL COMMENT '存储类别',
                                 `COLUMN_TYPE` varchar(32) DEFAULT NULL COMMENT '字段类型',
                                 `FIELD_TYPE` varchar(32) DEFAULT NULL COMMENT '属性类型',
                                 `PRIMARY_KEY` varchar(1) DEFAULT NULL COMMENT '是否主键',
                                 `MANDATORY` varchar(1) DEFAULT NULL COMMENT '是否必填',
                                 `DEFAULT_VALUE` varchar(200) DEFAULT NULL COMMENT '字段默认值',
                                 `LAZY_FETCH` varchar(1) DEFAULT NULL COMMENT '是否懒加载',
                                 `COLUMN_COMMENT` varchar(1024) DEFAULT NULL COMMENT '字段备注',
                                 `COLUMN_ORDER` bigint DEFAULT NULL COMMENT '字段排序',
                                 `LAST_UPDATE_TIME` datetime DEFAULT NULL COMMENT '最后更新时间',
                                 `last_updator` varchar(32) CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_ai_ci DEFAULT NULL COMMENT '更新人',
                                 `REFERENCE_TYPE` varchar(1) DEFAULT NULL COMMENT '引用类型',
                                 `REFERENCE_DATA` varchar(256) DEFAULT NULL COMMENT '引用数据',
                                 `CHECK_RULE_ID` varchar(64) DEFAULT NULL COMMENT '校验规则ID',
                                 `CHECK_RULE_PARAMS` varchar(512) DEFAULT NULL COMMENT '校验规则参数',
                                 `AUTO_CREATE_RULE` varchar(1) DEFAULT NULL COMMENT '自动创建规则',
                                 `AUTO_CREATE_PARAM` varchar(200) DEFAULT NULL COMMENT '自动创建参数',
                                 `AUTO_CREATE_CONDITION` varchar(1) DEFAULT NULL COMMENT '自动创建条件',
                                 `WORKFLOW_VARIABLE_TYPE` varchar(1) DEFAULT NULL COMMENT '工作流变量类型',
                                 `SENSITIVE_TYPE` varchar(16) DEFAULT NULL COMMENT '脱敏规则',
                                 PRIMARY KEY (`TABLE_ID`,`COLUMN_NAME`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;


-- locodetest.f_meta_relation definition

CREATE TABLE `f_meta_relation` (
                                   `RELATION_ID` varchar(64) NOT NULL COMMENT '关联ID',
                                   `PARENT_TABLE_ID` varchar(64) NOT NULL COMMENT '父表ID',
                                   `CHILD_TABLE_ID` varchar(64) NOT NULL COMMENT '子表ID',
                                   `RELATION_NAME` varchar(64) NOT NULL COMMENT '关联名称',
                                   `RELATION_DETAIL` varchar(2000) DEFAULT NULL COMMENT '关联明细',
                                   `RELATION_COMMENT` varchar(256) DEFAULT NULL COMMENT '关联备注',
                                   `last_update_time` datetime DEFAULT NULL COMMENT '最后更新时间',
                                   `last_updator` varchar(32) CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_ai_ci DEFAULT NULL COMMENT '更新人',
                                   PRIMARY KEY (`RELATION_ID`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;


-- locodetest.f_meta_table definition

CREATE TABLE `f_meta_table` (
                                `TABLE_ID` varchar(64) NOT NULL COMMENT '表ID',
                                `TABLE_LABEL_NAME` varchar(200) DEFAULT NULL COMMENT '表名称',
                                `service_id` varchar(32) CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_ai_ci DEFAULT NULL COMMENT '数据库代码',
                                `TABLE_NAME` varchar(64) DEFAULT NULL COMMENT '数据表面名',
                                `TABLE_TYPE` varchar(1) DEFAULT NULL COMMENT '表/视图 目前只能是表',
                                `ACCESS_TYPE` varchar(1) DEFAULT NULL COMMENT '系统 S / R 查询(只读)/ N 新建(读写)',
                                `TABLE_COMMENT` varchar(256) DEFAULT NULL COMMENT '表备注信息',
                                `last_update_time` datetime DEFAULT NULL COMMENT '最后更新时间',
                                `last_updator` varchar(32) CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_ai_ci DEFAULT NULL COMMENT '更新人',
                                `FULLTEXT_SEARCH` varchar(1) DEFAULT NULL COMMENT '全文检索文字',
                                `WRITE_OPT_LOG` varchar(1) DEFAULT NULL COMMENT '是否修改日志',
                                `object_title` varchar(200) DEFAULT NULL COMMENT '对象名称',
                                `table_state` varchar(1) DEFAULT NULL COMMENT '待发布W、已发布S',
                                `DELETE_TAG_FIELD` varchar(100) DEFAULT NULL COMMENT '删除标志字段名',
                                `CHECK_VERSION_FIELD` varchar(100) DEFAULT NULL COMMENT '校验版本字段',
                                `TABLE_SUMMARY` varchar(2000) DEFAULT NULL,
                                PRIMARY KEY (`TABLE_ID`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;


-- locodetest.f_mobile_apk_info definition

CREATE TABLE `f_mobile_apk_info` (
                                     `APK_ID` varchar(32) NOT NULL COMMENT '应用安装包id',
                                     `APPLICATION_ID` varchar(32) NOT NULL COMMENT '关联应用',
                                     `APK_TYPE` varchar(32) NOT NULL COMMENT '设备类别',
                                     `APK_VERSION` varchar(32) NOT NULL COMMENT '发行版本号',
                                     `TOP_UNIT` varchar(32) NOT NULL COMMENT '所属租户',
                                     `PUBLISH_DATE` datetime DEFAULT NULL COMMENT '发型日期',
                                     `PUBLISH_DESC` varchar(1000) DEFAULT NULL COMMENT '发行版本描述',
                                     `APK_FILE_NAME` varchar(80) DEFAULT NULL COMMENT '安装包文件名',
                                     `APK_FILE_ID` varchar(32) DEFAULT NULL COMMENT '文件id',
                                     `APK_FILE_SIZE` bigint DEFAULT NULL COMMENT '文件大小',
                                     `CREATOR` varchar(32) DEFAULT NULL COMMENT '上传人员',
                                     `CREATE_TIME` datetime DEFAULT NULL COMMENT '上传时间',
                                     PRIMARY KEY (`APK_ID`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;


-- locodetest.f_module_info definition

CREATE TABLE `f_module_info` (
                                 `MODULE_ID` varchar(32) NOT NULL COMMENT '业务模块ID',
                                 `APPLICATION_ID` varchar(32) NOT NULL COMMENT '归属业务系统',
                                 `PRE_MODULE_ID` varchar(32) CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_ai_ci DEFAULT NULL COMMENT '上级业务模块',
                                 `MODULE_NAME` varchar(100) NOT NULL COMMENT '业务名称',
                                 `MODULE_TYPE` varchar(32) DEFAULT NULL COMMENT '模块类别',
                                 `PAGE_CODE` varchar(32) DEFAULT NULL COMMENT '入口页面代码',
                                 `IS_IN_TOOLBAR` varchar(1) DEFAULT NULL COMMENT '是否放入工具栏',
                                 `PAGE_OPEN_TYPE` varchar(1) CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_ai_ci DEFAULT NULL COMMENT '页面打开方式',
                                 `ORDER_IND` bigint DEFAULT NULL COMMENT '业务顺序',
                                 `Icon_uri` varchar(512) DEFAULT NULL COMMENT '图标uri',
                                 `CREATE_TIME` datetime DEFAULT NULL COMMENT '创建时间',
                                 `creator` varchar(32) DEFAULT NULL COMMENT '创建人',
                                 `last_updator` varchar(32) DEFAULT NULL COMMENT '更新人',
                                 `LAST_UPDATE_TIME` datetime DEFAULT NULL COMMENT '更新时间',
                                 `SOURCE_ID` varchar(32) DEFAULT NULL,
                                 `MODULE_CONFIG` varchar(500) DEFAULT NULL,
                                 `MODULE_DESC` varchar(200) DEFAULT NULL,
                                 PRIMARY KEY (`MODULE_ID`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

-- locodetest.f_application_document definition

CREATE TABLE `F_APPLICATION_DOCUMENT` (
                                `DOC_ID` varchar(32) NOT NULL COMMENT '文档ID，普通文档UUID，系统单例按应用与类型确定',
                                `APPLICATION_ID` varchar(32) NOT NULL COMMENT '业务系统ID',
                                `MODULE_ID` varchar(32) DEFAULT NULL COMMENT '可为空，不参与文档身份或目录',
                                `DOC_TYPE` varchar(16) NOT NULL COMMENT '文档类型: requirement/tableDesign/workspace/applicationMap/testStats，后续扩展',
                                `DOC_NAME` varchar(100) DEFAULT NULL COMMENT '文档名称，可变更；单例类型为 NULL',
                                `DOC_SUMMARY` varchar(200) DEFAULT NULL COMMENT '文档摘要',
                                `DOC_CONTENT` longtext COMMENT '文档内容',
                                `LAST_UPDATOR` varchar(32) DEFAULT NULL COMMENT '最后更新人',
                                `LAST_UPDATE_TIME` datetime DEFAULT NULL COMMENT '最后更新时间',
                                `IS_DELETED` varchar(1) NOT NULL DEFAULT 'F' COMMENT '是否逻辑删除',
                                `CREATOR` varchar(32) DEFAULT NULL COMMENT '创建人',
                                `CREATE_TIME` datetime DEFAULT NULL COMMENT '创建时间',
                                PRIMARY KEY (`DOC_ID`),
                                KEY `ind_app_module` (`APPLICATION_ID`, `MODULE_ID`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;


-- locodetest.f_msg_push_device definition

CREATE TABLE `f_msg_push_device` (
                                     `user_code` varchar(32) NOT NULL COMMENT '用户代码',
                                     `device_id` varchar(32) NOT NULL COMMENT '设备ID',
                                     `LAST_ACTIVITY_TIME` datetime NOT NULL COMMENT '最后活跃时间',
                                     `device_type` varchar(64) DEFAULT NULL COMMENT '设备类别',
                                     `device_name` varchar(200) DEFAULT NULL COMMENT '设备名称',
                                     PRIMARY KEY (`user_code`,`device_id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;


-- locodetest.f_one_time_page definition

CREATE TABLE `f_one_time_page` (
                                   `page_id` varchar(32) NOT NULL COMMENT '页面ID',
                                   `top_unit` varchar(32) NOT NULL COMMENT '租户',
                                   `REL_MSG_ID` varchar(32) NOT NULL COMMENT '关联消息',
                                   `REL_ENTITY_ID` varchar(32) NOT NULL COMMENT '关联主体（人员/群）',
                                   `page_name` varchar(200) DEFAULT NULL COMMENT '页面名称',
                                   `PAGE_CONTENT` longtext NOT NULL COMMENT '页面内容',
                                   `PAGE_DESC` varchar(500) DEFAULT NULL COMMENT '页面描述',
                                   `create_TIME` datetime NOT NULL COMMENT '生成时间',
                                   `CREATOR` varchar(32) NOT NULL COMMENT '生成人员',
                                   `IS_ACCEPT` varchar(1) DEFAULT 'F',
                                   `PAGE_TYPE` varchar(1) NOT NULL,
                                   PRIMARY KEY (`page_id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;


-- locodetest.f_opt_api_draft definition

CREATE TABLE `f_opt_api_draft` (
                                   `OPT_API_ID` varchar(32) NOT NULL COMMENT '接口ID（操作代码）',
                                   `OPT_NAME` varchar(100) DEFAULT NULL COMMENT '操作名称',
                                   `TOP_UNIT` varchar(32) DEFAULT NULL COMMENT '所属租户',
                                   `APPLICATION_ID` varchar(64) DEFAULT NULL COMMENT '关联应用ID',
                                   `MODULE_ID` varchar(32) DEFAULT NULL COMMENT '业务模块编号',
                                   `OPT_DESC` varchar(256) DEFAULT NULL COMMENT '操作说明',
                                   `route_url` varchar(256) DEFAULT NULL COMMENT '路由 URL',
                                   `OPT_ORDER` bigint DEFAULT NULL COMMENT '方法排序',
                                   `data_opt_desc_json` longtext COMMENT '操作流程图',
                                   `EXT_PROPS` longtext COMMENT '保存kafka消息队列配置信息，独有的，公共的在资源管理界面配置',
                                   `schema_props` longtext COMMENT '模式信息',
                                   `task_type` varchar(1) DEFAULT NULL COMMENT '接口任务类型',
                                   `task_Cron` varchar(100) DEFAULT NULL COMMENT '定时任务定时器',
                                   `last_run_time` datetime DEFAULT NULL COMMENT '定时任务运行时间',
                                   `next_run_time` datetime DEFAULT NULL COMMENT '下次运行时间',
                                   `opt_status` varchar(1) DEFAULT NULL COMMENT '业务状态',
                                   `publish_time` datetime DEFAULT NULL COMMENT '发布时间',
                                   `EXIT_WHEN_ERROR` varchar(1) CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_ai_ci DEFAULT NULL COMMENT '需要回滚',
                                   `BUFFER_FRESH_PERIOD` int DEFAULT NULL COMMENT '缓存时间',
                                   `buffer_fresh_period_type` int DEFAULT NULL COMMENT '缓存单位  1:分 2:时 3:日  -1:不缓存',
                                   `log_level` int DEFAULT NULL COMMENT '日志记录级别，1=ERROR,3=INFO,7=DEBUG',
                                   `is_deleted` varchar(1) DEFAULT NULL COMMENT '是否禁用（是否逻辑删除），T：禁用，F：启用（默认）',
                                   `request_body_type` varchar(5) DEFAULT NULL COMMENT 'api请求体数据类型  obj:对象，file:文件',
                                   `FALL_BACK_LEVEL` varchar(1) DEFAULT NULL COMMENT '熔断等级',
                                   `api_tag` varchar(200) DEFAULT NULL COMMENT '标签',
                                   `creator` varchar(32) DEFAULT NULL COMMENT '创建人',
                                   `last_updator` varchar(32) CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_ai_ci DEFAULT NULL COMMENT '更新人',
                                   `CREATE_TIME` datetime DEFAULT NULL COMMENT '创建时间',
                                   `LAST_UPDATE_TIME` datetime DEFAULT NULL COMMENT '更新时间',
                                   `SOURCE_ID` varchar(32) DEFAULT NULL,
                                   `fake_data` longtext COMMENT '桩数据',
                                   `async_run` varchar(1) DEFAULT 'F',
                                   PRIMARY KEY (`OPT_API_ID`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;


-- locodetest.f_opt_api_info definition

CREATE TABLE `f_opt_api_info` (
                                  `OPT_API_ID` varchar(32) NOT NULL COMMENT '接口ID（操作代码）',
                                  `OPT_NAME` varchar(100) NOT NULL COMMENT '操作名称',
                                  `TOP_UNIT` varchar(32) DEFAULT NULL COMMENT '所属租户',
                                  `APPLICATION_ID` varchar(64) NOT NULL COMMENT '关联应用ID',
                                  `MODULE_ID` varchar(32) NOT NULL COMMENT '业务模块编号',
                                  `OPT_DESC` varchar(256) DEFAULT NULL COMMENT '操作说明',
                                  `route_url` varchar(256) DEFAULT NULL COMMENT '路由 URL',
                                  `OPT_ORDER` bigint DEFAULT NULL COMMENT '方法排序',
                                  `data_opt_desc_json` longtext COMMENT '操作流程图',
                                  `schema_props` longtext COMMENT '模式信息',
                                  `EXT_PROPS` longtext COMMENT '保存kafka消息队列配置信息，独有的，公共的在资源管理界面配置',
                                  `task_type` varchar(1) NOT NULL COMMENT '接口任务类别',
                                  `task_Cron` varchar(100) DEFAULT NULL COMMENT '定时任务定时器',
                                  `last_run_time` datetime DEFAULT NULL COMMENT '定时任务运行时间',
                                  `next_run_time` datetime DEFAULT NULL COMMENT '下次运行时间',
                                  `opt_status` varchar(1) DEFAULT NULL COMMENT '业务状态（是否禁用）',
                                  `publish_time` datetime DEFAULT NULL COMMENT '发布时间',
                                  `EXIT_WHEN_ERROR` varchar(1) CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_ai_ci DEFAULT NULL COMMENT '需要回滚',
                                  `BUFFER_FRESH_PERIOD` int DEFAULT NULL COMMENT '缓存时间',
                                  `buffer_fresh_period_type` int DEFAULT NULL COMMENT '缓存单位  1:分 2:时 3:日  -1:不缓存',
                                  `log_level` int DEFAULT NULL COMMENT '日志记录级别，1=ERROR,3=INFO,7=DEBUG',
                                  `is_deleted` varchar(1) DEFAULT NULL COMMENT '是否删除（是否逻辑删除），T：禁用，F：启用（默认）',
                                  `request_body_type` varchar(5) DEFAULT NULL COMMENT 'api请求体数据类型  obj:对象，file:文件',
                                  `FALL_BACK_LEVEL` varchar(1) DEFAULT NULL COMMENT '熔断等级',
                                  `api_tag` varchar(200) DEFAULT NULL COMMENT '标签',
                                  `creator` varchar(32) DEFAULT NULL COMMENT '创建人',
                                  `last_updator` varchar(32) CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_ai_ci DEFAULT NULL COMMENT '更新人',
                                  `CREATE_TIME` datetime DEFAULT NULL COMMENT '创建时间',
                                  `LAST_UPDATE_TIME` datetime DEFAULT NULL COMMENT '更新时间',
                                  `SOURCE_ID` varchar(32) DEFAULT NULL,
                                  `fake_data` longtext COMMENT '桩数据',
                                  `async_run` varchar(1) DEFAULT 'F',
                                  PRIMARY KEY (`OPT_API_ID`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;


-- 阶段0：数据中台作业运行实例表 f_dde_job_run
-- 权威定义见 document/sql/p8_create_f_dde_job_run.sql；此处保持平台全量建表脚本一致。

CREATE TABLE IF NOT EXISTS `f_dde_job_run` (
    `RUN_ID` varchar(32) NOT NULL COMMENT '作业运行实例ID（= CallApiLog.runId）',
    `OPT_API_ID` varchar(32) NOT NULL COMMENT '作业API ID（关联 f_opt_api_info.OPT_API_ID）',
    `DEDUPE_KEY` varchar(255) DEFAULT NULL COMMENT '一次逻辑触发的幂等键',
    `TOP_UNIT` varchar(32) DEFAULT NULL COMMENT '所属租户',
    `APPLICATION_ID` varchar(64) DEFAULT NULL COMMENT '关联应用ID',
    `BUSINESS_DATE` datetime DEFAULT NULL COMMENT '业务日期（补数据/依赖对齐用）',
    `JOB_STATE` varchar(16) NOT NULL COMMENT '作业状态：PENDING/RUNNING/SUCCESS/FAILED/CANCELLED',
    `TRIGGER_TYPE` varchar(16) NOT NULL COMMENT '触发类型：CRON/MANUAL/UPSTREAM/BACKFILL/RETRY',
    `PARENT_RUN_ID` varchar(32) DEFAULT NULL COMMENT '触发本作业的上游运行实例ID（DAG依赖链）',
    `RETRY_ATTEMPT` int DEFAULT 0 COMMENT '重试次数（0=首次执行）',
    `NEXT_RETRY_TIME` datetime DEFAULT NULL COMMENT '下次重试到点时间（RETRY PENDING 用；NULL=立即可消费）',
    `PROGRESS_JSON` longtext COMMENT '进度/水位/自定义变量（JSON，供 jobContext 算子读写）',
    `PROGRESS_VERSION` bigint NOT NULL DEFAULT 0 COMMENT '进度乐观锁版本号',
    `ERROR_MESSAGE` varchar(1024) DEFAULT NULL COMMENT '错误信息',
    `BEGIN_TIME` datetime DEFAULT NULL COMMENT '开始时间',
    `END_TIME` datetime DEFAULT NULL COMMENT '结束时间',
    `creator` varchar(32) DEFAULT NULL COMMENT '创建人',
    `last_updator` varchar(32) CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_ai_ci DEFAULT NULL COMMENT '更新人',
    `CREATE_TIME` datetime DEFAULT NULL COMMENT '创建时间',
    `LAST_UPDATE_TIME` datetime DEFAULT NULL COMMENT '更新时间',
    PRIMARY KEY (`RUN_ID`),
    UNIQUE KEY `uk_dedupe_key` (`DEDUPE_KEY`),
    KEY `idx_opt_api_state` (`OPT_API_ID`, `JOB_STATE`),
    KEY `idx_parent_run` (`PARENT_RUN_ID`),
    KEY `idx_top_state` (`TOP_UNIT`, `JOB_STATE`),
    KEY `idx_business_date` (`BUSINESS_DATE`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;


-- locodetest.f_opt_data_scope definition

CREATE TABLE `f_opt_data_scope` (
                                    `OPT_SCOPE_CODE` varchar(32) NOT NULL COMMENT '数据权限',
                                    `SCOPE_NAME` varchar(64) DEFAULT NULL COMMENT '数据权限名称',
                                    `MODULE_ID` varchar(32) NOT NULL COMMENT '业务模块ID',
                                    `FILTER_CONDITION` varchar(1024) NOT NULL COMMENT '过滤条件',
                                    `SCOPE_MEMO` varchar(1024) DEFAULT NULL COMMENT '数据权限说明',
                                    `last_updator` varchar(32) CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_ai_ci DEFAULT NULL COMMENT '更新人员',
                                    `last_update_time` datetime DEFAULT NULL COMMENT '更新时间',
                                    PRIMARY KEY (`OPT_SCOPE_CODE`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;


-- locodetest.f_opt_flow_no_info definition

CREATE TABLE `f_opt_flow_no_info` (
                                      `Owner_Code` varchar(80) NOT NULL COMMENT '属主代码',
                                      `Code_Code` varchar(32) NOT NULL COMMENT '编码代码',
                                      `Code_Date` date NOT NULL COMMENT '编码基础日期',
                                      `Cur_No` bigint NOT NULL COMMENT '当前序号',
                                      `Last_Code_TIME` datetime DEFAULT NULL COMMENT '最后编码日期',
                                      `Create_TIME` datetime DEFAULT NULL COMMENT '创建时间',
                                      PRIMARY KEY (`Owner_Code`,`Code_Code`,`Code_Date`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;


-- locodetest.f_opt_flow_no_pool definition

CREATE TABLE `f_opt_flow_no_pool` (
                                      `Owner_Code` varchar(80) NOT NULL COMMENT '属主编码',
                                      `Code_Code` varchar(32) NOT NULL COMMENT '编码代码',
                                      `Code_Date` date NOT NULL COMMENT '编码基础日期',
                                      `Cur_No` bigint NOT NULL COMMENT '缓存序号',
                                      `Create_TIME` datetime DEFAULT NULL COMMENT '创建时间',
                                      PRIMARY KEY (`Owner_Code`,`Code_Code`,`Code_Date`,`Cur_No`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;


-- locodetest.f_page_define definition

CREATE TABLE `f_page_define` (
                                 `page_id` varchar(64) NOT NULL COMMENT '页面id',
                                 `page_Name` varchar(64) DEFAULT NULL COMMENT '页面名称',
                                 `module_ID` varchar(64) DEFAULT NULL COMMENT '所属业务ID',
                                 `APPLICATION_ID` varchar(64) DEFAULT NULL COMMENT '应用id',
                                 `Model_Comment` varchar(1024) DEFAULT NULL COMMENT '注释',
                                 `APP_PAGE_DEFINITION` longtext COMMENT '移动页面json',
                                 `PAGE_DEFINITION` longtext COMMENT '页面定义json',
                                 `DATA_STRUCTURE` longtext COMMENT '数据结构',
                                 `publish_time` datetime DEFAULT NULL COMMENT '发布时间',
                                 `PAGE_TAG` varchar(64) DEFAULT NULL COMMENT '页面标签',
                                 `IS_DELETED` varchar(1) DEFAULT NULL COMMENT '是否逻辑删除，T：禁用，F：启用（默认）',
                                 `SOURCE_ID` varchar(32) DEFAULT NULL COMMENT '源追溯ID',
                                 `last_updator` varchar(32) CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_ai_ci DEFAULT NULL COMMENT '更新人',
                                 `last_update_time` datetime DEFAULT NULL COMMENT '最后更新时间',
                                 `TOP_UNIT` varchar(32) DEFAULT NULL,
                                 PRIMARY KEY (`page_id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;


-- locodetest.f_page_draft definition

CREATE TABLE `f_page_draft` (
                                `page_id` varchar(64) NOT NULL COMMENT '页面id',
                                `page_Name` varchar(64) DEFAULT NULL COMMENT '页面名称',
                                `module_ID` varchar(64) DEFAULT NULL COMMENT '所属业务ID',
                                `APPLICATION_ID` varchar(64) DEFAULT NULL COMMENT '应用id',
                                `Model_Comment` varchar(1024) DEFAULT NULL COMMENT '注释',
                                `APP_PAGE_DEFINITION` longtext COMMENT '移动页面json',
                                `PAGE_DEFINITION` longtext COMMENT '页面定义json',
                                `DATA_STRUCTURE` longtext COMMENT '数据结构',
                                `publish_time` datetime DEFAULT NULL COMMENT '发布时间',
                                `PAGE_TAG` varchar(64) DEFAULT NULL COMMENT '页面标签',
                                `IS_DELETED` varchar(1) DEFAULT NULL COMMENT '是否逻辑删除，T：禁用，F：启用（默认）',
                                `SOURCE_ID` varchar(32) DEFAULT NULL COMMENT '源追溯ID',
                                `last_updator` varchar(32) CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_ai_ci DEFAULT NULL COMMENT '更新人',
                                `last_update_time` datetime DEFAULT NULL COMMENT '最后更新时间',
                                `TOP_UNIT` varchar(32) DEFAULT NULL,
                                PRIMARY KEY (`page_id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;


-- locodetest.f_role_formula definition

CREATE TABLE `f_role_formula` (
                                  `FORMULA_CODE` varchar(32) NOT NULL COMMENT '表达式代码',
                                  `FORMULA_NAME` varchar(200) DEFAULT NULL COMMENT '表达式名称',
                                  `ROLE_FORMULA` varchar(500) DEFAULT NULL COMMENT '权限表达式',
                                  `ROLE_TYPE` varchar(1) DEFAULT NULL COMMENT '表达式类别',
                                  `top_unit` varchar(64) DEFAULT NULL COMMENT '所属租户',
                                  `FORMULA_DESC` varchar(255) DEFAULT NULL COMMENT '表达式描述',
                                  `last_updator` varchar(32) CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_ai_ci DEFAULT NULL COMMENT '更新人',
                                  `last_update_TIME` datetime DEFAULT NULL COMMENT '更新时间',
                                  `SOURCE_ID` varchar(32) DEFAULT NULL,
                                  PRIMARY KEY (`FORMULA_CODE`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;


-- locodetest.f_role_info definition

CREATE TABLE `f_role_info` (
                               `ROLE_CODE` varchar(32) NOT NULL COMMENT '角色代码',
                               `ROLE_NAME` varchar(64) DEFAULT NULL COMMENT '角色名称',
                               `ROLE_TYPE` varchar(1) NOT NULL COMMENT '角色类别',
                               `TOP_UNIT` varchar(32) DEFAULT NULL COMMENT '所属租户',
                               `APPLICATION_ID` varchar(32) CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_ai_ci DEFAULT NULL COMMENT '业务系统ID',
                               `ROLE_DESC` varchar(256) DEFAULT NULL COMMENT '角色说明',
                               `creator` varchar(32) DEFAULT NULL COMMENT '创建人',
                               `create_time` datetime DEFAULT NULL COMMENT '创建时间',
                               `last_updator` varchar(32) DEFAULT NULL COMMENT '最后更新人',
                               `last_update_time` datetime DEFAULT NULL COMMENT '最后更新时间',
                               PRIMARY KEY (`ROLE_CODE`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;


-- locodetest.f_role_power definition

CREATE TABLE `f_role_power` (
                                `ROLE_CODE` varchar(32) NOT NULL COMMENT '角色代码',
                                `OPT_API_ID` varchar(32) NOT NULL COMMENT '权限目标ID：A为接口，M为模块',
                                `POWER_TYPE` varchar(1) NOT NULL DEFAULT 'A' COMMENT 'A：接口，M：模块菜单',
                                `last_updator` varchar(32) CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_ai_ci DEFAULT NULL COMMENT '更新人',
                                `OPT_SCOPE_CODES` varchar(1000) DEFAULT NULL COMMENT '数据权限[集合]',
                                `LAST_UPDATE_TIME` datetime DEFAULT NULL COMMENT '更新时间',
                                PRIMARY KEY (`ROLE_CODE`,`OPT_API_ID`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;


-- locodetest.f_role_relegate definition

CREATE TABLE `f_role_relegate` (
                                   `RELEGATE_ID` varchar(32) NOT NULL COMMENT '委托ID',
                                   `GRANTOR` varchar(32) DEFAULT NULL COMMENT '委托人',
                                   `GRANTEE` varchar(32) DEFAULT NULL COMMENT '被委托人',
                                   `RELEGATE_STATUS` varchar(1) DEFAULT NULL COMMENT '委托状态',
                                   `RELEGATE_TIME` datetime DEFAULT NULL COMMENT '委托时间',
                                   `EXPIRE_TIME` datetime DEFAULT NULL COMMENT '过期时间',
                                   `UNIT_CODE` varchar(32) DEFAULT NULL COMMENT '机构代码',
                                   `ROLE_TYPE` varchar(8) DEFAULT NULL COMMENT '角色类型',
                                   `ROLE_CODE` varchar(32) DEFAULT NULL COMMENT '角色代码',
                                   `grant_Desc` varchar(256) DEFAULT NULL COMMENT '委托描述',
                                   `TOP_UNIT` varchar(32) DEFAULT NULL COMMENT '租户代码',
                                   `APPLICATION_ID` varchar(32) DEFAULT NULL COMMENT '应用ID',
                                   `MODULE_ID` varchar(32) DEFAULT NULL COMMENT '业务模块',
                                   `last_updator` varchar(32) DEFAULT NULL COMMENT '最后更新人',
                                   `last_update_time` datetime DEFAULT NULL COMMENT '最后更新时间',
                                   PRIMARY KEY (`RELEGATE_ID`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;


-- locodetest.f_system_notice definition

CREATE TABLE `f_system_notice` (
                                   `notice_ID` varchar(32) NOT NULL COMMENT '通知ID',
                                   `USER_CODE` varchar(32) NOT NULL COMMENT '接收用户代码',
                                   `EXTRA_PARAMS` varchar(500) DEFAULT NULL COMMENT '扩展属性',
                                   `SEND_TYPE` varchar(32) DEFAULT NULL COMMENT '发送类别',
                                   `NOTICE_STATUS` varchar(1) DEFAULT NULL COMMENT '发送状态',
                                   `NOTICE_TIME` datetime NOT NULL COMMENT '送达时间（阅读时间）',
                                   `CONTENT_TYPE` varchar(16) DEFAULT NULL COMMENT '消息内容类别',
                                   `MSG_SUBJECT` varchar(32) NOT NULL COMMENT '主题',
                                   `MSG_CONTENT` varchar(2000) DEFAULT NULL COMMENT '正文',
                                   `top_unit` varchar(32) NOT NULL COMMENT '所属租户',
                                   `application_id` varchar(32) DEFAULT NULL COMMENT '所属应用',
                                   `module_id` varchar(32) DEFAULT NULL COMMENT '关联业务类别',
                                   `opt_tag` varchar(200) DEFAULT NULL COMMENT '关联业务主键',
                                   `opt_method` varchar(32) DEFAULT NULL COMMENT '接口方法',
                                   `CREATE_TIME` datetime DEFAULT NULL COMMENT '创建时间',
                                   `CREATOR` varchar(32) DEFAULT NULL COMMENT '创建人、发送人',
                                   PRIMARY KEY (`notice_ID`,`USER_CODE`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;


-- locodetest.f_table_publish_log definition

CREATE TABLE `f_table_publish_log` (
                                       `publish_ID` varchar(64) NOT NULL COMMENT '发布id',
                                       `service_id` varchar(32) CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_ai_ci DEFAULT NULL COMMENT '资源代码',
                                       `Table_ID` varchar(64) DEFAULT NULL COMMENT '表单主键',
                                       `change_Script` longtext COMMENT '变更脚本',
                                       `publish_comment` longtext COMMENT '发布备注',
                                       `publisher` varchar(64) DEFAULT NULL COMMENT '发布人',
                                       `publish_time` datetime DEFAULT NULL COMMENT '发布时间',
                                       PRIMARY KEY (`publish_ID`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;


-- locodetest.f_table_struct definition

CREATE TABLE `f_table_struct` (
                                  `TABLE_ID` varchar(32) NOT NULL COMMENT '表ID',
                                  `service_id` varchar(32) CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_ai_ci NOT NULL COMMENT '资源代码',
                                  `COLUMN_FIELD_JSON` longtext COMMENT '字段信息JSON',
                                  `TABLE_COMMENT` varchar(500) DEFAULT NULL COMMENT '表描述',
                                  `TABLE_LABEL_NAME` varchar(200) DEFAULT NULL COMMENT '表中文名',
                                  `TABLE_NAME` varchar(100) DEFAULT NULL COMMENT '表名',
                                  `TABLE_TYPE` varchar(1) DEFAULT NULL COMMENT '表类别',
                                  `VIEW_SQL` varchar(4000) DEFAULT NULL COMMENT '试图select语句',
                                  `PUBLISH_STATUS` varchar(1) DEFAULT NULL COMMENT '发布状态',
                                  `last_updator` varchar(32) CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_ai_ci DEFAULT NULL COMMENT '更新人',
                                  `LAST_UPDATE_TIME` datetime DEFAULT NULL COMMENT '最新更新时间',
                                  `SOURCE_ID` varchar(32) DEFAULT NULL COMMENT '源头追踪ID-用于备份',
                                  PRIMARY KEY (`TABLE_ID`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;


-- locodetest.f_tenant_info definition

CREATE TABLE `f_tenant_info` (
                                 `top_unit` varchar(32) NOT NULL COMMENT '租户机构代码',
                                 `tenant_name` varchar(200) DEFAULT NULL COMMENT '租户名称',
                                 `own_user` varchar(32) DEFAULT NULL COMMENT '租户所有人',
                                 `tenant_status` varchar(1) DEFAULT NULL COMMENT '租户状态',
                                 `tenant_desc` varchar(500) DEFAULT NULL COMMENT '租户描述',
                                 `use_limit_time` datetime DEFAULT NULL COMMENT '使用时间限制',
                                 `tenant_fee` bigint DEFAULT NULL COMMENT '剩余费用',
                                 `service_number_limit` bigint DEFAULT NULL COMMENT '数据库数量限制',
                                 `app_number_limit` bigint DEFAULT NULL COMMENT '应用数量限制',
                                 `file_space_limit` bigint DEFAULT NULL COMMENT '文件空间限制',
                                 `data_space_limit` bigint DEFAULT NULL COMMENT '数据空间限制',
                                 `user_number_limit` bigint DEFAULT NULL COMMENT '用户数量限制',
                                 `unit_number_limit` bigint DEFAULT NULL COMMENT '机构数量限制',
                                 `gateway_url` varchar(200) DEFAULT NULL COMMENT '租户门户入口',
                                 `LOGO_FILE_ID` varchar(64) DEFAULT NULL COMMENT '租户logo文件',
                                 `creator` varchar(32) DEFAULT NULL COMMENT '创建人',
                                 `create_time` datetime DEFAULT NULL COMMENT '创建时间',
                                 `last_updator` varchar(32) DEFAULT NULL COMMENT '更新人',
                                 `last_update_time` datetime DEFAULT NULL COMMENT '更新时间',
                                 `tenant_route` varchar(64) DEFAULT NULL,
                                 `FILE_SPACE_SIZE` bigint DEFAULT NULL,
                                 `FILE_SPACE_STAT_TIME` datetime DEFAULT NULL,
                                 PRIMARY KEY (`top_unit`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;


-- Tenant ownership transfers use the native F_TENANT_TRANSFER_LOG entity.
CREATE TABLE `f_tenant_transfer_log` (
    `TRANSFER_ID` varchar(255) NOT NULL,
    `TOP_UNIT` varchar(255) DEFAULT NULL,
    `ASSIGNOR_USER_CODE` varchar(255) DEFAULT NULL,
    `ASSIGNOR_USER_NAME` varchar(255) DEFAULT NULL,
    `ASSIGNEE_USER_CODE` varchar(255) DEFAULT NULL,
    `ASSIGNEE_USER_NAME` varchar(255) DEFAULT NULL,
    `BUSINESS_REASON` varchar(255) DEFAULT NULL,
    `TRANSFER_TIME` datetime DEFAULT NULL,
    PRIMARY KEY (`TRANSFER_ID`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

-- locodetest.f_tenant_member_apply definition

CREATE TABLE `f_tenant_member_apply` (
                                         `user_code` varchar(32) NOT NULL COMMENT '用户代码',
                                         `top_unit` varchar(32) NOT NULL COMMENT '租户代码',
                                         `inviter_user_code` varchar(64) DEFAULT NULL COMMENT '申请人',
                                         `apply_type` varchar(1) DEFAULT NULL COMMENT '申请类型',
                                         `apply_time` datetime DEFAULT NULL COMMENT '申请时间',
                                         `apply_state` varchar(1) DEFAULT NULL COMMENT '申请状态',
                                         `apply_remark` varchar(500) DEFAULT NULL COMMENT '申请说明',
                                         `approve_remark` varchar(500) DEFAULT NULL COMMENT '答复说明',
                                         `unit_code` varchar(32) DEFAULT NULL COMMENT '加入机构',
                                         `user_station` varchar(32) DEFAULT NULL COMMENT '加入的岗位',
                                         `user_rank` varchar(16) CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_ai_ci DEFAULT NULL COMMENT '加入的职务',
                                         `POST_RANK` varchar(8) CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_ai_ci DEFAULT NULL COMMENT '职级',
                                         PRIMARY KEY (`user_code`,`top_unit`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;


-- locodetest.f_tenant_user_directory definition

CREATE TABLE `f_tenant_user_directory` (
                                           `directory_id` varchar(32) NOT NULL COMMENT '目录ID',
                                           `directory_name` varchar(32) DEFAULT NULL COMMENT '目录名称',
                                           `top_unit` varchar(32) DEFAULT NULL COMMENT '所属租户',
                                           `directory_type` varchar(32) DEFAULT NULL COMMENT '目录类型',
                                           `directory_url` varchar(128) DEFAULT NULL COMMENT '目录地址',
                                           `can_login` varchar(1) DEFAULT NULL COMMENT '是否可用与登录',
                                           `user_name` varchar(64) DEFAULT NULL COMMENT '用户名',
                                           `user_pwd` varchar(64) DEFAULT NULL COMMENT '密码',
                                           `EXT_PROPS` longtext COMMENT '扩展参数',
                                           `default_rank` varchar(32) DEFAULT NULL COMMENT '默认职务',
                                           `default_station` varchar(32) DEFAULT NULL COMMENT '默认岗位',
                                           `default_user_role` varchar(32) DEFAULT NULL COMMENT '默认角色代码',
                                           `last_update_time` datetime DEFAULT NULL COMMENT '最后修改时间',
                                           `last_updator` varchar(32) DEFAULT NULL COMMENT '修改人员',
                                           PRIMARY KEY (`directory_id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;


-- locodetest.f_third_auth_state definition

CREATE TABLE `f_third_auth_state` (
                                      `STATE_ID` varchar(64) NOT NULL COMMENT '状态ID',
                                      `AUTH_TYPE` varchar(8) DEFAULT NULL COMMENT '认证类型: WX/DD/QQ/FS/SCAN',
                                      `AUTH_ACTION` varchar(8) DEFAULT NULL COMMENT '操作类型: BIND/LOGIN',
                                      `USER_CODE` varchar(32) DEFAULT NULL COMMENT '用户ID(绑定时必填)',
                                      `CLIENT_TYPE` varchar(8) DEFAULT NULL COMMENT '客户端类型: WEB/APP/H5',
                                      `REDIRECT_URI` varchar(512) DEFAULT NULL COMMENT '前端回调地址',
                                      `AUTH_STATUS` varchar(8) DEFAULT NULL COMMENT '状态: P(待处理)/S(已扫描)/C(已确认)/E(过期)/F(失败)',
                                      `THIRD_USER_ID` varchar(128) DEFAULT NULL COMMENT '第三方用户ID',
                                      `THIRD_USER_INFO` longtext COMMENT '第三方用户信息JSON',
                                      `SESSION_ID` varchar(64) DEFAULT NULL COMMENT '关联会话ID',
                                      `CREATE_TIME` datetime DEFAULT NULL COMMENT '创建时间',
                                      `EXPIRE_TIME` datetime DEFAULT NULL COMMENT '失效时间',
                                      `LAST_UPDATE_TIME` datetime DEFAULT NULL COMMENT '最后更新时间',
                                      `TOP_UNIT` varchar(32) DEFAULT NULL COMMENT '租户代码',
                                      `APPLICATION_ID` varchar(32) DEFAULT NULL COMMENT '登录的应用代码',
                                      PRIMARY KEY (`STATE_ID`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;


-- locodetest.f_unit_info definition

CREATE TABLE `f_unit_info` (
                               `UNIT_CODE` varchar(32) NOT NULL COMMENT '机构代码',
                               `TOP_UNIT` varchar(32) DEFAULT NULL COMMENT '租户顶级机构',
                               `PARENT_UNIT` varchar(32) DEFAULT NULL COMMENT '上级机构',
                               `UNIT_PATH` varchar(1000) DEFAULT NULL COMMENT '机构层级关系树',
                               `UNIT_TYPE` varchar(1) DEFAULT NULL COMMENT '机构类别',
                               `UNIT_STATUS` varchar(1) NOT NULL COMMENT '机构状态',
                               `UNIT_NAME` varchar(300) NOT NULL COMMENT '机构名称',
                               `SOCIAL_CREDIT_ID` varchar(32) DEFAULT NULL COMMENT '统一社会信用代码',
                               `ENGLISH_NAME` varchar(300) DEFAULT NULL COMMENT '英文名(外文名）',
                               `UNIT_SHORT_NAME` varchar(32) DEFAULT NULL COMMENT '机构简称',
                               `UNIT_WORD` varchar(100) DEFAULT NULL COMMENT '机构自定义编码',
                               `UNIT_TAG` varchar(100) DEFAULT NULL COMMENT '机构标记',
                               `UNIT_ORDER` bigint DEFAULT NULL COMMENT '机构排序',
                               `UNIT_GRADE` bigint DEFAULT NULL COMMENT '机构等级',
                               `DEP_NO` varchar(100) DEFAULT NULL COMMENT '机构编码',
                               `UNIT_DESC` varchar(256) DEFAULT NULL COMMENT '机购描述',
                               `creator` varchar(32) DEFAULT NULL COMMENT '创建人',
                               `CREATE_TIME` datetime DEFAULT NULL COMMENT '创建时间',
                               `last_updator` varchar(32) DEFAULT NULL COMMENT '最后更新人员',
                               `LAST_UPDATE_TIME` datetime DEFAULT NULL COMMENT '更新时间',
                               PRIMARY KEY (`UNIT_CODE`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;


-- locodetest.f_user_app_set_up definition

CREATE TABLE `f_user_app_set_up` (
                                     `user_code` varchar(32) NOT NULL COMMENT '用户id',
                                     `APPLICATION_ID` varchar(32) NOT NULL COMMENT '业务系统ID',
                                     `user_set_up` longtext COMMENT '用户设置',
                                     `last_update_time` datetime DEFAULT NULL COMMENT '最后更新时间',
                                     PRIMARY KEY (`user_code`,`APPLICATION_ID`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;


-- locodetest.f_user_bind_info definition

CREATE TABLE `f_user_bind_info` (
                                    `user_code` varchar(32) NOT NULL COMMENT '用户ID',
                                    `INFO_TYPE` varchar(4) NOT NULL COMMENT '信息类别',
                                    `BIND_ID` varchar(100) NOT NULL COMMENT '绑定设备账号ID',
                                    `bind_time` datetime DEFAULT NULL COMMENT '绑定时间',
                                    `PUBLIC_KEY` varchar(1024) CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_ai_ci DEFAULT NULL COMMENT '仅 UK 类型使用：Base64 编码的 X.509 SubjectPublicKeyInfo',
                                    PRIMARY KEY (`user_code`,`INFO_TYPE`),
                                    UNIQUE KEY `UK_USER_BIND_INFO_TYPE_ID` (`INFO_TYPE`,`BIND_ID`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;


-- locodetest.f_user_info definition

CREATE TABLE `f_user_info` (
                               `user_code` varchar(32) NOT NULL COMMENT '用户id',
                               `USER_NAME` varchar(64) NOT NULL COMMENT '用户姓名',
                               `LOGIN_NAME` varchar(64) NOT NULL COMMENT '用户昵称用户登录名',
                               `ENGLISH_NAME` varchar(50) DEFAULT NULL COMMENT '英文名（外文名）',
                               `USER_TYPE` varchar(1) NOT NULL COMMENT '用户类别',
                               `USER_STATUS` varchar(1) NOT NULL COMMENT '用户状态',
                               `USER_PIN` varchar(80) DEFAULT NULL COMMENT '用户密码',
                               `user_sex` varchar(32) DEFAULT NULL COMMENT '性别',
                               `AVATAR_IMAGE` varchar(32) DEFAULT NULL COMMENT '用户头像',
                               `USER_BIRTHDAY` date DEFAULT NULL COMMENT '生日',
                               `PHONE_NUMBER` varchar(32) DEFAULT NULL COMMENT '注册手机号',
                               `PWD_Expired_Time` datetime DEFAULT NULL COMMENT '密码有效期',
                               `email_id` varchar(120) CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_ai_ci DEFAULT NULL COMMENT 'email',
                               `ID_CARD_NO` varchar(20) DEFAULT NULL COMMENT '身份证',
                               `USER_WORD` varchar(100) DEFAULT NULL COMMENT '用户自定义编码',
                               `USER_TAG` varchar(200) DEFAULT NULL COMMENT '用户标签',
                               `USER_ORDER` int DEFAULT NULL COMMENT '用户排序号',
                               `USER_DESC` varchar(256) DEFAULT NULL COMMENT '描述',
                               `creator` varchar(32) DEFAULT NULL COMMENT '创建人',
                               `CREATE_TIME` datetime DEFAULT NULL COMMENT '创建日期',
                               `last_updator` varchar(32) DEFAULT NULL COMMENT '最后更新人',
                               `last_update_time` datetime DEFAULT NULL COMMENT '最后更新时间',
                               `Job_Number` varchar(32) DEFAULT NULL COMMENT '用户工号',
                               PRIMARY KEY (`user_code`),
                               KEY `ind_login_name` (`LOGIN_NAME`),
                               KEY `ind_phone_number` (`PHONE_NUMBER`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;


-- locodetest.f_user_role definition

CREATE TABLE `f_user_role` (
                               `USER_CODE` varchar(32) NOT NULL COMMENT '用户代码',
                               `ROLE_CODE` varchar(32) NOT NULL COMMENT '角色代码',
                               `CHANGE_DESC` varchar(256) DEFAULT NULL COMMENT '授予说明',
                               `CREATE_TIME` datetime DEFAULT NULL COMMENT '创建时间',
                               `creator` varchar(32) DEFAULT NULL COMMENT '创建人',
                               `TOP_UNIT` varchar(32) DEFAULT NULL,
                               PRIMARY KEY (`USER_CODE`,`ROLE_CODE`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;


-- locodetest.f_user_unit definition

CREATE TABLE `f_user_unit` (
                               `USER_UNIT_ID` varchar(32) CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_ai_ci NOT NULL COMMENT '用户机构编码',
                               `UNIT_CODE` varchar(32) CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_ai_ci NOT NULL COMMENT '机构代码',
                               `USER_CODE` varchar(32) CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_ai_ci NOT NULL COMMENT '用户代码',
                               `TOP_UNIT` varchar(32) CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_ai_ci NOT NULL COMMENT '顶级机构',
                               `USER_STATION` varchar(16) NOT NULL COMMENT '岗位',
                               `USER_RANK` varchar(16) CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_ai_ci NOT NULL COMMENT '职务',
                               `POST_RANK` varchar(8) DEFAULT NULL COMMENT '职级',
                               `REL_TYPE` varchar(1) CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_ai_ci NOT NULL DEFAULT 'T' COMMENT '关联类型',
                               `USER_ORDER` bigint DEFAULT NULL COMMENT '用户排序',
                               `RANK_MEMO` varchar(256) DEFAULT NULL COMMENT '备注',
                               `last_updator` varchar(32) DEFAULT NULL COMMENT '更新人',
                               `LAST_UPDATE_TIME` datetime DEFAULT NULL COMMENT '更新时间',
                               PRIMARY KEY (`USER_UNIT_ID`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;


-- locodetest.f_verify_code definition

CREATE TABLE `f_verify_code` (
                                 `VERIFY_ID` varchar(100) NOT NULL COMMENT 'ID（手机号或者邮箱）',
                                 `RAND_CODE` varchar(100) NOT NULL COMMENT '随机码',
                                 `SEND_TIME` datetime DEFAULT NULL COMMENT '发送时间',
                                 `SEND_PARAMS` varchar(400) DEFAULT NULL COMMENT '发送参数',
                                 PRIMARY KEY (`VERIFY_ID`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;


-- locodetest.f_work_calendar definition

CREATE TABLE `f_work_calendar` (
                                   `Work_Day` varchar(8) NOT NULL COMMENT '工作日期',
                                   `Day_Type` varchar(1) NOT NULL COMMENT 'A:工作日放假，B:周末调休成工作时间 C 正常上班 D正常休假',
                                   `Work_Time_Type` varchar(20) DEFAULT NULL COMMENT '工作时间范围类别',
                                   `Work_Day_Desc` varchar(255) DEFAULT NULL COMMENT '工作日描述',
                                   `TOP_UNIT` varchar(32) NOT NULL COMMENT '所属租户',
                                   PRIMARY KEY (`Work_Day`,`TOP_UNIT`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;


-- locodetest.f_work_group definition

CREATE TABLE `f_work_group` (
                                `group_id` varchar(32) NOT NULL COMMENT '组id',
                                `user_code` varchar(32) NOT NULL COMMENT '用户代码',
                                `role_code` varchar(32) CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_ai_ci NOT NULL COMMENT '角色',
                                `user_order` bigint DEFAULT NULL COMMENT '排序号',
                                `auth_desc` varchar(255) DEFAULT NULL COMMENT '授权说明',
                                `creator` varchar(32) DEFAULT NULL COMMENT '创建人',
                                `create_time` datetime DEFAULT NULL COMMENT '创建时间',
                                `TOP_UNIT` varchar(32) DEFAULT NULL,
                                `AUTH_PARAMS` varchar(200) DEFAULT NULL,
                                PRIMARY KEY (`group_id`,`user_code`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;


-- 创建 V_FLOW_INST_STATE 在不支持 group_concat 函数的数据库中
create view V_FLOW_INST_STATE as select aa.FLOW_INST_ID, group_concat(DISTINCT bb.Node_Name) as node_name
        from f_flow_node_instance cc join f_flow_instance aa on (aa.FLOW_INST_ID = cc.FLOW_INST_ID)
         join f_flow_node_info bb on (cc.NODE_ID = bb.NODE_ID)
         group by aa.FLOW_INST_ID;


-- 本体层（ontology）发布快照与运行索引，设计见 document/ontology/Description/contracts.md

CREATE TABLE `F_ONTOLOGY_DEFINE` (
                                `ONTOLOGY_ID` varchar(64) NOT NULL COMMENT '本体范围派生ID，语义slug保留在JSON中',
                                `VERSION` int NOT NULL COMMENT '发布版本号，从 1 递增',
                                `TOP_UNIT` varchar(32) NOT NULL COMMENT '租户ID',
                                `APPLICATION_ID` varchar(32) NOT NULL COMMENT '业务系统ID',
                                `MODULE_ID` varchar(32) NOT NULL COMMENT '业务模块ID（应用级共享本体使用当前应用实际通用模块ID）',
                                `PUBLISH_STATE` varchar(16) NOT NULL DEFAULT 'published' COMMENT '发布状态: published/deprecated',
                                `DEFINITION_JSON` longtext NOT NULL COMMENT '合并后的完整本体定义 JSON（locode.business-ontology/v1）',
                                `DEPENDENCY_HASH` varchar(64) DEFAULT NULL COMMENT '发布时来源工件版本依赖 hash',
                                `SOURCE_DRAFT_ID` varchar(32) DEFAULT NULL COMMENT '来源草稿主文档 DOC_ID（顶层定义文档）',
                                `PUBLISHED_BY` varchar(32) DEFAULT NULL COMMENT '发布人',
                                `PUBLISH_TIME` datetime DEFAULT NULL COMMENT '发布时间',
                                PRIMARY KEY (`ONTOLOGY_ID`, `VERSION`),
                                KEY `ind_app_module` (`APPLICATION_ID`, `MODULE_ID`),
                                KEY `ind_top_unit` (`TOP_UNIT`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;



CREATE TABLE `F_ONTOLOGY_DEPENDENCY` (
                                `ONTOLOGY_ID` varchar(64) NOT NULL COMMENT '本体ID',
                                `VERSION` int NOT NULL COMMENT '发布版本号',
                                `FROM_TYPE` varchar(16) NOT NULL COMMENT '依赖方类型: object/property/link/action/lifecycle/policy/projection',
                                `FROM_ID` varchar(192) NOT NULL COMMENT '依赖方ID（属性用 objectId.propertyId）',
                                `TO_TYPE` varchar(16) NOT NULL COMMENT '被依赖方类型: table/column/relation/dde-api/workflow/page/valueType/object/action/function/check-rule/requirement',
                                `TO_ID` varchar(192) NOT NULL COMMENT '被依赖方ID（平台真实ID或本体内语义ID）',
                                `DEPENDENCY_KIND` varchar(24) NOT NULL COMMENT '依赖种类: source/implementation/reference/policy/projection/requirement',
                                `REQUIRED_VERSION` varchar(64) DEFAULT NULL COMMENT '要求的来源版本或内容 hash',
                                `VERIFICATION_STATE` varchar(16) NOT NULL DEFAULT 'verified' COMMENT '验证状态: verified/stale/broken',
                                PRIMARY KEY (`ONTOLOGY_ID`, `VERSION`, `FROM_TYPE`, `FROM_ID`, `TO_TYPE`, `TO_ID`, `DEPENDENCY_KIND`),
                                KEY `ind_to` (`TO_TYPE`, `TO_ID`),
                                KEY `ind_from` (`FROM_TYPE`, `FROM_ID`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

CREATE TABLE `f_operation_log` (
    `LOG_ID`         varchar(32)  NOT NULL COMMENT '日志ID',
    `LOG_LEVEL`      varchar(2)   DEFAULT NULL COMMENT '日志级别：0操作 1错误 2警告 3调试 4本机构 5本人',
    `USER_CODE`      varchar(32)  DEFAULT NULL COMMENT '操作用户',
    `UNIT_CODE`      varchar(32)  DEFAULT NULL COMMENT '操作用户所属机构',
    `TOP_UNIT`       varchar(32)  DEFAULT NULL COMMENT '所属租户',
    `CORRELATION_ID` varchar(64)  DEFAULT NULL COMMENT '请求协作号（调试跟踪）',
    `OPT_TIME`       bigint       NOT NULL COMMENT '操作时间（epoch 毫秒，与 OperationLog.optTime 一致）',
    `APPLICATION_ID` varchar(64)  DEFAULT NULL COMMENT '业务系统编号',
    `MODULE_ID`      varchar(64)  DEFAULT NULL COMMENT '业务模块编号',
    `OPT_METHOD`     varchar(32)  DEFAULT NULL COMMENT '业务操作方法 create/update/delete',
    `OPT_TAG`        varchar(500) DEFAULT NULL COMMENT '业务对象组件，复合主键用&连接',
    `LOGIN_IP`       varchar(64)  DEFAULT NULL COMMENT '登录IP',
    `OPT_CONTENT`    longtext     COMMENT '日志内容描述，可以是json',
    `NEW_VALUE`      longtext     COMMENT '更新后新值，json格式',
    `OLD_VALUE`      longtext     COMMENT '更新前旧值，json格式',
    PRIMARY KEY (`LOG_ID`),
    KEY `idx_oplog_top_time` (`TOP_UNIT`,`OPT_TIME`),
    KEY `idx_oplog_time` (`OPT_TIME`),
    KEY `idx_oplog_user` (`USER_CODE`),
    KEY `idx_oplog_correlation` (`CORRELATION_ID`),
    KEY `idx_oplog_module` (`MODULE_ID`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

  -- 2. API 调用日志表（CallApiLog，原仅存 ES 索引 call_api_logs；明细整包 JSON 存 DETAIL_LOGS）
CREATE TABLE `f_call_api_log` (
    `LOG_ID`            varchar(32)  NOT NULL COMMENT '日志ID',
    `OPT_API_ID`        varchar(32)  DEFAULT NULL COMMENT 'API接口ID',
    `MODULE_ID`         varchar(64)  DEFAULT NULL COMMENT '模块ID',
    `APPLICATION_ID`    varchar(64)  DEFAULT NULL COMMENT '应用ID',
    `TOP_UNIT`          varchar(32)  DEFAULT NULL COMMENT '所属租户',
    `REQUEST_IP`        varchar(64)  DEFAULT NULL COMMENT '请求方地址',
    `REQUEST_PARAMS`    longtext     COMMENT '请求参数',
    `RUN_BEGIN_TIME`    datetime(3)  DEFAULT NULL COMMENT '执行开始时间（本地时间，不做UTC转换）',
    `RUN_DURING_TIME`   int          DEFAULT NULL COMMENT '执行时长（毫秒）',
    `RUN_TYPE`          varchar(16)  DEFAULT NULL COMMENT '执行方式',
    `RUNNER`            varchar(64)  DEFAULT NULL COMMENT '执行人员',
    `OTHER_MESSAGE`     longtext     COMMENT '其他提示信息（写入前截断10240）',
    `ERROR_PIECES`      int          DEFAULT NULL COMMENT '失败条数',
    `SUCCESS_PIECES`    int          DEFAULT NULL COMMENT '成功条数',
    `API_TYPE`          int          DEFAULT NULL COMMENT 'API类别：0草稿 1正式',
    `RUN_ID`            varchar(64)  DEFAULT NULL COMMENT '执行关联ID（=工作流correlationId/作业jobRunId）',
    `NODE_COUNT`        bigint       DEFAULT NULL COMMENT '引擎访问节点次数',
    `NODE_OUTCOME_COUNT` bigint      DEFAULT NULL COMMENT '产生结构化结果的节点次数',
    `NODE_SUCCESS_PIECES` bigint     DEFAULT NULL COMMENT '节点报告的成功数据条数',
    `NODE_ERROR_PIECES` bigint       DEFAULT NULL COMMENT '节点报告的失败数据条数',
    `NODE_SUCCESS_COUNT` bigint      DEFAULT NULL COMMENT '节点成功执行次数',
    `NODE_ERROR_COUNT`  bigint       DEFAULT NULL COMMENT '节点失败执行次数',
    `NODE_WARNING_COUNT` bigint      DEFAULT NULL COMMENT '节点警告次数',
    `WARNING_PIECES`    bigint       DEFAULT NULL COMMENT '节点报告的警告数据条数',
    `CANCELLED`         char(1)      DEFAULT 'F' COMMENT '是否取消（ORM 布尔惯例 T/F，tinyint 会写入失败）',
    `DEADLINE_EXCEEDED` char(1)      DEFAULT 'F' COMMENT '是否超过截止时间（T/F）',
    `LIMIT_EXCEEDED`    char(1)      DEFAULT 'F' COMMENT '是否超过执行限额（T/F）',
    `DETAIL_LOGS`       longtext     COMMENT '执行明细JSON数组（CallApiLogDetail列表，超100条保留前90+后10）',
    PRIMARY KEY (`LOG_ID`),
    KEY `idx_apilog_top_time` (`TOP_UNIT`,`RUN_BEGIN_TIME`),
    KEY `idx_apilog_app_time` (`APPLICATION_ID`,`RUN_BEGIN_TIME`),
    KEY `idx_apilog_api_time` (`OPT_API_ID`,`RUN_BEGIN_TIME`),
    KEY `idx_apilog_run_id`   (`RUN_ID`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;
