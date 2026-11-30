-- MySQL 8 平台库。对仍使用 creator、create_time 的文件表执行一次。
ALTER TABLE f_file_info
    CHANGE COLUMN creator last_updator varchar(32) DEFAULT NULL COMMENT '最近更新人',
    CHANGE COLUMN create_time last_update_time datetime(3) DEFAULT NULL COMMENT '最近更新时间';
