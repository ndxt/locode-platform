# 关于工作流引擎的最新实践

## 目标
在 document/workflow/workflow-performance-plan.md 中我们创建了一个关于性能的最佳实践 document/dde/BestPractice/阶段5-工作流待办同步
其中 biz_flow_task 中我还想添加一个字段 OPT_PARAMS 大文本字段，用来存放 optParamsJson 中的参数。

另外还想创建两个表：
1. 流程业务表，每一个流程对应其中的一条记录，主要场景是 系统中有多个和流程相关的业务，比如OA中有，请假流程、报销流程、资源申请流程等等，它们在业务上差别很大，但是又想用一个统一的待办页面来展示所有的业务的待办时需要这样的表。
2. 流程执行过程表（也可以认为是执行日志表），记录业务执行过程中所有的关键操作，比如：流程的创建、审批过程、取消终止（等流程管理）操作 、流程移交、补充材料等等，这些操作可以是和流程节点相关也可以不和流程节点相关，可以用于按时间人员（类似于git操作时序 有多个分支（不同的人并行操作不同的分支）） 的操作记录。

请根据上面的需求 将 document/dde/BestPractice/阶段5-工作流待办同步 更改为 流程相关业务最佳实践（不仅仅是考虑性能）。可以修改文件夹的名称。
在方案中描述典型的应用场景，和配置步骤。 可以检索互联网查找更多的应用场景，并给出业务端需要创建的表结构和相应的配置步骤。

## 材料
项目文档：
 - document/platform/architecture.md
工作流文档目录：
 - document/workflow
 - document/dde/BestPractice/阶段5-工作流待办同步
工作流代码：
 - locode-platform-core/src/main/java/net/locode/platform/workflow
 - locode-platform-core/src/main/java/net/locode/platform/dde/engine/bizopt/workflow
DDE示例文档：
 - document/dde/BestPractice
DDE引擎代码：
 - locode-platform-core/src/main/java/net/locode/platform/dde
Agent skills：
 - locode-www/skills

# 最佳实践中 biz_flow_opt_log 表内容再次审核

下面的表是 以前业务中 开发人员创建的。

```sql

-- `centit-oa`.opt_idea_info definition

CREATE TABLE `opt_idea_info` (
`LEAVE_NO` varchar(32) CHARACTER SET utf8mb3 COLLATE utf8mb3_bin NOT NULL,
`NODE_INST_ID` varchar(32) CHARACTER SET utf8mb3 COLLATE utf8mb3_bin NOT NULL,
`FLOW_INST_ID` varchar(100) CHARACTER SET utf8mb3 COLLATE utf8mb3_bin DEFAULT NULL,
`UNIT_CODE` varchar(100) CHARACTER SET utf8mb3 COLLATE utf8mb3_bin DEFAULT NULL,
`UNIT_NAME` varchar(100) CHARACTER SET utf8mb3 COLLATE utf8mb3_bin DEFAULT NULL,
`USER_CODE` varchar(100) CHARACTER SET utf8mb3 COLLATE utf8mb3_bin DEFAULT NULL,
`USER_NAME` varchar(100) CHARACTER SET utf8mb3 COLLATE utf8mb3_bin DEFAULT NULL,
`TRANS_DATE` datetime DEFAULT CURRENT_TIMESTAMP,
`IDEA_CODE` varchar(100) CHARACTER SET utf8mb3 COLLATE utf8mb3_bin DEFAULT NULL,
`TRANS_IDEA` varchar(100) CHARACTER SET utf8mb3 COLLATE utf8mb3_bin DEFAULT NULL,
`TRANS_CONTENT` varchar(2000) CHARACTER SET utf8mb3 COLLATE utf8mb3_bin DEFAULT NULL,
`NODE_NAME` varchar(100) CHARACTER SET utf8mb3 COLLATE utf8mb3_bin DEFAULT NULL,
`FLOW_PHASE` varchar(100) CHARACTER SET utf8mb3 COLLATE utf8mb3_bin DEFAULT NULL,
`NODE_CODE` varchar(100) CHARACTER SET utf8mb3 COLLATE utf8mb3_bin DEFAULT NULL,
`GRANTOR` varchar(100) CHARACTER SET utf8mb3 COLLATE utf8mb3_bin DEFAULT NULL,
`FLOW_OPT_TAG` varchar(32) CHARACTER SET utf8mb3 COLLATE utf8mb3_bin DEFAULT NULL COMMENT 'FLOW_OPT_TAG',
PRIMARY KEY (`LEAVE_NO`,`NODE_INST_ID`) USING BTREE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb3 COLLATE=utf8mb3_bin;
```

和 最佳实践中 biz_flow_opt_log 相比，多了一下字段：
1. USER_NAME 对应的是 OPT_USER（USER_CODE）的 用户名，opt_idea_info不仅记录了用户的代码还记录用户的名称，提高查询效率
2. 同上 UNIT_NAME 是 OPT_UNIT（UNIT_CODE）的 单位名称，提高查询效率
3. TRANS_IDEA 是 OPT_RESULT_TAG（IDEA_CODE）的 对应的 定性处理结果的文字描述 OPT_RESULT_TAG（IDEA_CODE）是定性结果的编码，比如是否同意，是否通过等等
4. FLOW_PHASE 流程所在的 阶段（阶段的名称，不是代码）
5. GRANTOR 授权人，主要记录作为被委托人处理的节点
6. FLOW_OPT_TAG 这个用户表示业务表的主键 biz_flow_info 表中的 BIZ_ID

其他的字段都能对应的上，opt_idea_info 中的设计我觉得还是比较合理的。
请根据这个信息，并阅读 document/workflow/Best_Practice.md 和 document/dde/BestPractice/阶段5-流程业务集成 中的内容。
更新最佳实践中的设计，要求：
1. 可以添加冗余字段，减少表连接查询，尤其要减少跨库查询，用户表、机构表、流程引擎相关的表都在平台库中，不在业务库中。
2. 表名和字段名要规范统一并且不容易引起歧义。

# 工作流引擎测试过程

1. 用请假测试传统的流程是否能够跑通
2. 用新增的 “审批环节（宏）” 重新绘制流程并跑通，用ai根据 document/workflow目录中的 workflow-approve-mode-plan.md 中的信息绘制
3. 测试流程创建和 流程提交时 待办列表的同步； 用ai根据 document/BestPractice/阶段5-流程业务集成 中的内容生成
