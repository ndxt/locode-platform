# P3 当前恢复位置

2026-09-14 05:56。阶段状态统一见[开发计划第4节](../ontology-development-plan.md#milestone-progress)。P2代表性生成验收完成；P3尚未完成，不能将本记录视为业务签认。

## 环境与已保存结果

开发Redis `192.168.134.250:31729` 在05:51、05:54、05:55连续TCP连接超时，本机8080请求也超时。未修改Redis配置或关闭认证。5173、8080、3100、8890仍监听；本次PID分别19460、4052、26048、25044，仅作定位，操作前重新核对。IDE和门户HTTP本身可返回200，不代表后台登录可用。

用户已授权睡眠期间持续开发，已设置当前任务每15分钟检查并续研（自动化ID `p3`）；环境不变时安静，恢复后接续下面步骤。P3完成或用户取消时停用。不得反复重跑产生业务数据的脚本来试探网络。

首轮受控比较已冻结在[对照记录](./ontology-p3-comparison.md)：两组均失败，未证明模型收益。共享校验修复已提交：忽略的节点text、已证实的动作别名；页面/DDE31项、MCP60项、技能13项通过。又补充显式writer请求约束（Mini及共享页面指引），委派/模型依据/迁移64项及Shell类型检查通过。这是指引增强，不表示后续真实Agent已证明遵守。

## 恢复顺序

1. 先做短超时Redis连接检查，恢复后按[本体测试环境](../test-ontplogy-case.md)真实登录。复用已有服务，避免重复登录挤掉正在执行的会话。
2. 检查详情API `77d4ab11d98e`：当前工作区已由Max和后续Mini修改，但最终validate/commit/read未完成，未发布。按真实审批API `ba1315d64e57`核对执行图：loadNode只提供节点字段，活动nodeState=N；另行loadFlow核对flowCode=`de59e0c34e0e`、flowOptId=objectKey、发起人=单据申请人、instState=N；单据pending、固定UserB、禁止自审。确认这些节点真实连线，不能只看说明。按平台契约返回detail/lines。重新核对模型实际元素，不沿用未经检查的modelElementRef。
3. 在既有workspace流程完成详情API草稿提交和回读，独立检查后发布并仅授予既有审批人测试角色API权限。运行 `node document/model-design/scripts/ontology-purpose-review-detail-acceptance.mjs`。它使用自审专项已恢复的待办，前置状态不符时先准备新fixture；目前该脚本仅语法检查通过，真实执行待完成。
4. 继续既有page delegate/writer生成实际办理页，携带真实modelBasis；页面只读展示申请、用途和明细，确认后调用既有通过/驳回API（参数为objectKey/nodeInstId）。只改流程`de59e0c34e0e`的页面绑定及必要参数映射，保留节点/角色/连线。独立检查后发布一次新版本，再新建申请/流程实例验证真实办理；旧版本1待办仍指向旧只读页面，不能假设自动更新。
5. 首轮模型组查询页`5afe4a603eda`的事后修复另记。Mini读取模型后仍尝试父级Write，已停止，未得到writer成功证据；恢复时先检查工作区与后台差异，不假定该写入成功或未发生。重新明确调用`mcp__locode_page__delegate`、edit模式、完整modelBasis及原ID。修复文字、response绑定、合法message/resetForm动作与真实表单清空；完整运行查询、重置、错误反馈再判定。不得覆盖首轮对照记录或将手写修复算成writer成功。
6. 完成真实申请→审批通过/驳回→查询结果回写、角色与错误恢复验证后，集中复核GF覆盖与遗留项。技术测试不替代用户最终业务签认。若同一问题已无新增证据，停止增加抽象或扩大案例。

## 本地证据与会话

`locode-platform-core/target/p2-purpose-agent-db.json`保存最新详情修复历史（Mini会话`pi_session_fc95cf65-a42d-47c5-b2b5-824443d19579`）；`p2-gf-agent-db.json`保存事后查询修复历史（`pi_session_ec90c1f0-dbdb-406f-b1cd-0fbab35eec46`）。其中含未完成工具调用，必须与工作区/后台实际内容交叉检查。原始两组比较使用独立`p3-comparison-*`证据，不要被后续脚本覆盖。

本任务Playwright控制台仍在工具会话14433，临时模块位于`locode-platform-core/target/`；按JSON行`{"module":"文件名.mjs?step=新编号"}`调度，需等待前一调用保存完成。应用门户仍在工具会话50184。导出页面变量的模块只能由规范路径导入，刷新时用包装模块调用原导出，避免创建不同绑定。浏览器已关闭20个完成验收的预览/比较页面并保存证据，旧runtimePages与comparisonPages不能直接复用；新建实际验收上下文。浏览器主会话因网络故障回到登录页，恢复后重新登录。

保留无关`OntologyPublication.java`换行变化，不纳入本次提交；当前授权为分阶段本地提交，未推送。
