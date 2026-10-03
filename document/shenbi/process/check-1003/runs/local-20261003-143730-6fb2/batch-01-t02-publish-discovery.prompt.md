原run local-20261003-143730-6fb2 / SC6FB2 / SID / b01-r2继续，只收束原T02发布，不改任何业务定义。上一trace由Codex因无变化停止；真实allocateDatabase已成功19→18，保留3个真实层，不再allocate、不登记checks、不重复read ledger、不调用图像工具。

第一步必须发现当前专用合同：ToolSearch {"query":"T02 table publish preview and readback","names":["mcp__locode_db__preview_publish_table_sql","mcp__locode_db__publish_table","mcp__locode_db__read_context"]}。这只是发现专用工具，不修改表。按返回的当前schema使用原resource KIjh8CsqOwq93LPR6eux4w、draftTableId phEzC2vUTk-TluX6Usk1hw、metadataTableId nFBkvPl5a-IX3XphcsNHXA。

先fresh preview原draft，原物理表ai_test_6fb2_requisition已有完整11列/PK/UQ。SQL非空、冲突或unknown立即checkpoint，不执行。仅空DDL且审阅真实fingerprint后允许原任务内一次合法publish收束；禁止新表/旧DDL/同步逆向覆盖。完整3层回读确认结果，再真实checkpoint结束；不写checks，不启动B02、不globalComplete。

当前最多8个普通完成请求/6分钟；若发现工具后仍无真实预览或同类协议失败再次出现，checkpoint明确阻碍，不无限重试。只使用当前暴露工具，没有图像/网页研究任务。