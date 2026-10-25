-- =====================================================================
-- 流程业务集成：业务侧三表模板（待办行 / 流程业务档 / 操作流水）
-- 执行在业务库（已注册 DataService），不执行在 locode 平台主库。
-- 表名/字段可由业务调整；锚点列（NODE_INST_ID / FLOW_INST_ID）与
-- SYNC_BATCH 列（待办表、流程档）不可少。首次建立后再同步表元数据
-- （f_meta_*）供 sqlWrite 使用。
--
-- 三表一档模型：
--   biz_flow_task    待办行   节点实例粒度，N 行/流程 —— 统一待办列表/复杂过滤（对账同步）
--   biz_flow_info    流程业务档 流程实例粒度，1 行/流程 —— 跨业务类型的统一流程中心（upsert）
--   biz_flow_opt_log 操作流水  操作粒度，append-only  —— 审批轨迹/操作时序/审计（insert）
-- =====================================================================


-- ---------------------------------------------------------------------
-- 1. 待办行表（原"工作流待办同步"P3 方案，性能专项主推）
--
-- 同步语义（对账式，不物理删除）：
--   全量：完整取得 nodeList 后按 NODE_INST_ID upsert，再将本实例仍为活动态
--         且 SYNC_BATCH 不是本批次号的行置 NODE_STATE='F'；读取失败不收敛。
--   增量：lastUpdateNode 仅 upsert 明确返回的行（含关闭态更新）；
--         窗口外缺席或空结果不关闭本地待办。
--   仅 deleteFlow 分支物理删除本实例全部行。
-- ---------------------------------------------------------------------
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
    OPT_PARAMS       text         NULL COMMENT '节点业务参数 JSON（viewFlow 出参 optParamsJson：页面绑定 {viewPageId,mode,params} + 审批节点 approveSummary）——统一待办页免查平台直接打开办理页',
    SYNC_BATCH       varchar(64)  NULL COMMENT '最近一次同步批次号（孤儿收敛依据）',
    -- 业务扩展字段示例（按需增删；upsert 只更新 fieldMap 声明的列，业务自加列不受影响）
    -- BIZ_TITLE      varchar(500) NULL COMMENT '业务标题（业务自填）',
    PRIMARY KEY (NODE_INST_ID),
    KEY idx_bft_user (USER_CODE, NODE_STATE, CREATE_TIME),
    KEY idx_bft_flow (FLOW_INST_ID),
    KEY idx_bft_batch (FLOW_INST_ID, NODE_STATE, SYNC_BATCH)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COMMENT='待办行表（业务侧，对账同步）';


-- ---------------------------------------------------------------------
-- 2. 流程业务档表（实例粒度，一流程一行）
--
-- 场景：系统中多个流程相关业务（请假/报销/资源申请……）业务结构差异大，
-- 但需要统一的待办页面 / 流程中心页面跨业务类型聚合展示。
-- 各业务表（leave_apply / expense_apply ...）保持独立；本表只存"流程视角
-- 的公共投影 + 业务摘要"，是统一列表页的数据源，不是业务事实源。
--
-- 同步语义（upsert，操作后刷新）：
--   创建流程后 insert（createFlow 输出 FlowInstance + 业务表单字段）；
--   后续每次流程操作后 merge 刷新 INST_STATE 等平台字段；
--   CURRENT_NODES 由同库子查询从 biz_flow_task 聚合（见模板 sqlRun）。
-- ---------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS biz_flow_info (
    FLOW_INST_ID     varchar(32)  NOT NULL COMMENT '流程实例ID（锚点，主键）',
    FLOW_CODE        varchar(32)  NULL COMMENT '流程代码',
    BIZ_TYPE         varchar(100) NULL COMMENT '业务类型（如 leave/expense/asset；与 flowOptTag 对齐或业务自定，统一列表的分类维度）',
    BIZ_ID           varchar(64)  NULL COMMENT '业务单据主键（=平台 flowOptId，反查业务表的关联键）',
    BIZ_TITLE        varchar(500) NULL COMMENT '业务标题（=平台 flowOptName，列表展示）',
    BIZ_EXT_JSON     text         NULL COMMENT '业务摘要 JSON（金额/申请时间等列表展示字段，业务建流程时自填——列表页免 join 业务表）',
    INST_STATE       varchar(1)   NOT NULL DEFAULT 'N' COMMENT '实例状态（平台投影）：N-运行 C-完成 P-暂停 F-终止',
    CREATE_USER      varchar(32)  NULL COMMENT '发起人（=FlowInstance.userCode）',
    CREATE_UNIT      varchar(32)  NULL COMMENT '发起机构（=FlowInstance.unitCode）',
    CREATE_USER_NAME varchar(64)  NULL COMMENT '发起人姓名（推荐冗余列：统一流程中心列表展示免跨库 join 平台用户表，建流程时登录上下文现成）',
    CREATE_UNIT_NAME varchar(100) NULL COMMENT '发起机构名（同上）',
    CREATE_TIME      datetime     NULL COMMENT '发起时间（=FlowInstance.createTime）',
    CURRENT_NODES    varchar(1000) NULL COMMENT '当前环节快照（活动节点名去重串，由 biz_flow_task 聚合刷新，展示用冗余）',
    FINISH_TIME      datetime     NULL COMMENT '结束时间（实例进入 C/F 时由编排写入，时效统计用）',
    LAST_UPDATE_TIME datetime     NULL COMMENT '档案最后刷新时间',
    SYNC_BATCH       varchar(64)  NULL COMMENT '最近一次同步批次号',
    PRIMARY KEY (FLOW_INST_ID),
    KEY idx_bfi_list (INST_STATE, CREATE_TIME) COMMENT '统一列表：状态+时间',
    KEY idx_bfi_biz (BIZ_TYPE, INST_STATE) COMMENT '按业务类型过滤',
    KEY idx_bfi_user (CREATE_USER, CREATE_TIME) COMMENT '我发起的流程',
    KEY idx_bfi_biz_id (BIZ_TYPE, BIZ_ID) COMMENT '业务单据反查流程'
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COMMENT='流程业务档表（业务侧，实例粒度，统一流程中心主档）';


-- ---------------------------------------------------------------------
-- 3. 操作流水表（执行过程日志，append-only，只插入不更新不删除）
--
-- 场景：记录流程执行过程中的所有关键操作——创建/审批/取消终止等流程
-- 管理操作、移交、催办、补充材料等；操作可关联节点（审批）也可不关联
-- （实例级操作、纯业务动作）。按时间+人员构成操作时序（类似 git log：
-- RUN_TOKEN 即"分支"，T 主干 / R 游离 / L 临时加签；PREV_NODE_INST_ID
-- 即父提交引用），支撑审批轨迹页、时序图与操作审计。
--
-- 写入语义（insert，编排内显式追加）：
--   各流程操作（createFlow/submitFlow/flowStatus/flowDispatch/taskManager）
--   或业务动作（补充材料等）节点之后接一段日志写入；
--   无对账、不删除——流水是事实记录，重试幂等靠调用方 LOG_ID 去重或
--   接受重复行（推荐上游 API 层幂等）。
-- ---------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS biz_flow_opt_log (
    LOG_ID            bigint       NOT NULL AUTO_INCREMENT COMMENT '日志ID（自增，即时间序）',
    FLOW_INST_ID      varchar(32)  NOT NULL COMMENT '流程实例ID',
    NODE_INST_ID      varchar(32)  NULL COMMENT '节点实例ID（节点相关操作填写；实例级/纯业务操作为空）',
    NODE_CODE         varchar(100) NULL COMMENT '节点代码（冗余自节点实例/定义）',
    NODE_NAME         varchar(200) NULL COMMENT '节点名称（冗余，轨迹展示免回查）',
    RUN_TOKEN         varchar(64)  NULL COMMENT '运行令牌（T主干/R游离/L临时加签——时序图分支维度，取自 NodeInstance.runToken）',
    PREV_NODE_INST_ID varchar(32)  NULL COMMENT '前序节点实例ID（时序图父引用，取自 NodeInstance.prevNodeInstId）',
    OPT_TYPE          varchar(32)  NOT NULL COMMENT '操作类型（推荐枚举见 README §6；与平台 DDE 组件 optType 对齐，业务可扩展）',
    OPT_USER          varchar(32)  NOT NULL COMMENT '操作人',
    OPT_UNIT          varchar(32)  NULL COMMENT '操作机构',
    OPT_USER_NAME     varchar(64)  NULL COMMENT '操作人姓名（写时冗余：登录/页面上下文现成，轨迹展示免跨库 join 平台用户表——opt_idea_info 实战反哺）',
    OPT_UNIT_NAME     varchar(100) NULL COMMENT '操作机构名（写时冗余，同上）',
    OPT_TIME          datetime     NOT NULL COMMENT '操作时间',
    OPT_CONTENT       varchar(1000) NULL COMMENT '操作内容（审批意见/管理原因/补充说明等文本）',
    OPT_RESULT_TAG    varchar(32)  NULL COMMENT '操作结果定性标记（推荐：Y-成功/N-失败；业务语义可用 agree/reject/return 等自定义枚举）',
    OPT_RESULT_NAME   varchar(100) NULL COMMENT '定性结果文字（OPT_RESULT_TAG 编码的显示名，如 同意/不同意/退回——轨迹展示免字典翻译；对应旧表 TRANS_IDEA）',
    STAGE_CODE        varchar(100) NULL COMMENT '阶段代码（节点所属阶段，过滤/统计用）',
    STAGE_NAME        varchar(100) NULL COMMENT '阶段名称（展示用冗余；对应旧表 FLOW_PHASE）',
    GRANTOR           varchar(32)  NULL COMMENT '代办委托人代码（委托办理时：OPT_USER=被委托人/实际办理人，本列=委托人）',
    GRANTOR_NAME      varchar(64)  NULL COMMENT '代办委托人姓名（写时冗余，"张三（代李四）"式展示免回查）',
    BIZ_ID            varchar(64)  NULL COMMENT '业务单据主键（=biz_flow_info.BIZ_ID=平台 flowOptId——按单据查轨迹免经流程实例中转；对应旧表以 FLOW_OPT_TAG 存业务主键的用法，更名避免与流程业务标签混淆）',
    OPT_PARAMS        text         NULL COMMENT '操作参数快照 JSON（提交变量摘要、移交目标人、补充材料清单等）',
    PRIMARY KEY (LOG_ID),
    KEY idx_bfol_flow_time (FLOW_INST_ID, OPT_TIME) COMMENT '实例时间序：时序图/轨迹页主查询',
    KEY idx_bfol_node (NODE_INST_ID) COMMENT '节点维度：该节点的审批历史',
    KEY idx_bfol_user (OPT_USER, OPT_TIME) COMMENT '人员维度：按人按时间的操作记录',
    KEY idx_bfol_type (OPT_TYPE, OPT_TIME) COMMENT '操作类型维度：审计与统计',
    KEY idx_bfol_biz (BIZ_ID, OPT_TIME) COMMENT '单据维度：按业务单据直查审批轨迹（免流程实例中转）'
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COMMENT='流程操作流水表（业务侧，append-only 执行日志）';
