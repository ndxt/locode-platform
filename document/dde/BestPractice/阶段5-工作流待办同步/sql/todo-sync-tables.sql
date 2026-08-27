-- 工作流待办同步：业务侧待办表模板。
-- 执行在业务库（已注册 DataService），不执行在 locode 平台主库。
-- 表名/字段可由业务调整；首次建立后再同步元数据（f_meta_*）供 sqlWrite 使用。

-- 同步语义（对账式，不物理删除）：
--   upsert：平台 lastUpdateNode 返回的行按 NODE_INST_ID 存在更新/不存在插入（含关闭态更新）；
--   收敛：仍为活动态但 SYNC_BATCH 不是本批次号的行置 NODE_STATE='F'（窗口外历史遗漏）；
--   仅 deleteFlow 分支物理删除本实例全部行。
CREATE TABLE IF NOT EXISTS biz_flow_task (
    NODE_INST_ID     varchar(32)  NOT NULL COMMENT '平台待办行锚点（主键）',
    FLOW_INST_ID     varchar(32)  NOT NULL,
    FLOW_CODE        varchar(32)  NULL,
    NODE_CODE        varchar(100) NULL,
    NODE_NAME        varchar(200) NULL,
    USER_CODE        varchar(32)  NULL COMMENT '办理人',
    UNIT_CODE        varchar(32)  NULL COMMENT '办理机构',
    ROLE_TYPE        varchar(10)  NULL,
    ROLE_CODE        varchar(100) NULL,
    TASK_ASSIGNED    varchar(1)   NULL COMMENT 'S 静态指定 / D 动态解析',
    GRANTOR          varchar(32)  NULL COMMENT '代办委托人',
    NODE_STATE       varchar(1)   NOT NULL COMMENT 'N/W/T/P/S 活动；C/F/B 关闭',
    CREATE_TIME      datetime     NULL,
    DEADLINE_TIME    datetime     NULL,
    TIMER_STATUS     varchar(1)   NULL,
    SYNC_BATCH       varchar(64)  NULL COMMENT '最近一次同步批次号（孤儿收敛依据）',
    -- 业务扩展字段示例（按需增删；upsert 只更新 fieldMap 声明的列，业务自加列不受影响）
    -- BIZ_TITLE      varchar(500) NULL COMMENT '业务标题（业务自填）',
    PRIMARY KEY (NODE_INST_ID),
    KEY idx_bft_user (USER_CODE, NODE_STATE, CREATE_TIME),
    KEY idx_bft_flow (FLOW_INST_ID),
    KEY idx_bft_batch (FLOW_INST_ID, NODE_STATE, SYNC_BATCH)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COMMENT='工作流待办同步表（业务侧，P3 对账同步）';
