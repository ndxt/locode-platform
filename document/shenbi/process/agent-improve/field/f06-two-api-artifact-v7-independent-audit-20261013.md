# F06 v7 独立只读审核

v7 prepare 原报告 SHA `918e784ba4ca9debd2fd68ef3e92013ebeb451a53cca59eb2fee31103112d703`，1462 项断言均为 true。本次独立审核 120 项通过；完整 before/after 相同，SAVE、DETAIL 两份完整 canonical 候选均等于已审 proposal `903f415c…f63a1`。

SAVE 目标 `56efbc810574`，CAS `900/900`；DETAIL 目标 `77d4ab11d98e`，CAS `150/150`。两者均绑定应用 TestOnt01 与模块 Mq37gdbdS4-vEr7jxWFGBw。完整递归差异仅为 SAVE 五项旧 extProps.params 移除、requestBody 新增及仓库表达式 `size(node_wh.objList) > 0` 改为 `size(node_wh) > 0`；DETAIL 两项旧 params 移除及 requestBody 新增。公开完整差异及 snapshots 均等于已审记录，没有截断。

五份原生 GET DTO 各34字段，batch DTO 各26字段。差异恰为八个固定顶层字段的显式 null 省略；所有共同字段及嵌套值完整相同，双方原始 DTO 各自 before/after 完全不变。F02 全文、完整工作区、发布 API/流程、权限、菜单、页面与统计均在保护快照中保持相同。

准确调用分母是 **128 GET + 2 只读 contents:batch POST =130 原生 HTTP**。另有19个有响应 protocol 请求和1个 initialized 通知，共20条协议消息。stage/native commit/publish/business/workflow/DDL/DML/model/retry 均为0；没有私有阶段或实际 preparedRequest 读取。115 runtime 与15 native 源码 hash 当前均符合记录。

九表元数据/列完整保护，六个库存表和仓库读取完整有限行；旧申请只读取已登记 P2 requestId 的一条 head 和一条 line，两新 marker 仅通过 head.collector 原生查询验证为空。全表1805条 head/9968条 line 的未选择旧行没有完整读取，不能声称全表旧行逐条相同。资源服务目录仅保存四字段安全投影，不能据此声称连接配置已完整保护。

v2/v4/v5/v6 原失败 SHA 全部不变，均保持0 stage。prepare 耗时 `828.318992` 秒，900秒预算仅余 `71.681008` 秒；本记录不能证明包含第三次完整 capture 的 v7 stage 可在同一预算中完成。v8 stage/独立 readback 仍待单独审核，不能增加预算或省略所需两次 fresh capture。

本次只执行本地证据比对并保存审核 JSON/Markdown；无平台/模型请求，无 helper 执行，无源码或官方进度修改。F06 业务运行验收尚未通过。
