# T05/T06 描述漂移原生纠正审计

两个原 API 各 save 一次，只恢复 responses200.schema.properties.requestNo.description 中 AI_TEST_6FB2- 的连字符；作者输入与返回 canonical metadata 精确对应，application/json 与其它 metadata 保持。T05 revision142、T06 revision143，各 fresh preview 后精确 nextAction.input 确认一次，acknowledgment observed、草稿与发布摘要一致。完整 DTO 后验、DOC/MCP 与业务运行仍未验。

10 模型/10 宿主成功闭合，真实 batch_checkpoint、ROOT 无 Stop。18 项 expected/checks/checkRevisions/requirements/依赖/reviewed/顺序保持，但 T05/T06 status 两处 completed→in_progress，因此全 frozen ledger 保持失败。实际 TodoWrite 唯一 checkpoint、没有显式 status/items 提交，状态变化原因不武断归给作者。两项 saved=false、valid=true、readback=mismatch、checksPassed=true，不能宣称最终 native verification 通过。reason260 字符超过 <200，最终 inspect18 没有调用。

历史错误保留，15/12/41/20/7/4 分母与整体通过数不改。cost57 真采 a11049 exit0，此前两次 preflight f5341b/3832ff 在输出前拒绝，仅修正 stopInitiator 与原预算字段投影，未重跑作者或放宽限额；成本另独审。本审计无 HTTP/SQL/native/UI/公共或源写入，仅读当前21消息及所引用 baseline/source/new metadata。

成本57已独立复核并封存，旧56 perTrace/source/engine前缀逐值保留：累计912开始、870完成、40失败、2历史open；宿主860尝试/859执行/826成功/33失败/1历史open。完成普通input30411055、output446634、cache-read86896256，cache创建/写入及fullRunUsage未知；50压缩/39用量覆盖保持，三历史终态缺口不补。冻结I108=100Codex+8人工。

下一段修复通用API文档普通gateway地址缺applicationId的问题，定向测试后按规定重建部署，再用新版本验收器核当前正式文档、OpenAPI、角色MCP及fake。此前shadow额外门失败和媒体段越界失败保持；不原样重复停下的作者批次。C03仍等真实T14及T10实际参数绑定/发布，不启动实例。按用户要求本段提交并尝试推送，推送失败继续。
