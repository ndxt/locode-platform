# 维护人员在领域中心维护

可用 `facets` 核对公开词表。使用当前客户端实际公开的 `mcp__locode_domain_knowledge__*` 工具及参数。确定去向后，按授权调用 `source_register`、`candidate_create` 或 `candidate_update` 保存来源及候选。发布前重新检索同题条目，确认其他维护者或本批次是否已经发布相同结论或新版本。用 `candidate_read` 核对候选修订、摘要和来源，只对草稿使用 `merge_preview` 核对基线及拟公开的差异。出现同题新条、基线或修订冲突时，重新检索、回读最新公开版本和候选，按差异决定复用或更新候选，更新后重新预览。确认已有条目覆盖全部内容时记录复用并停止该候选的发布。

`search` 返回摘要、精确总数、检索视图批序 `watermark` 和已确认发行批序 `confirmedSeq`。保存检索条件和批序。以当前正文返回的 `ref`、`contentHash` 和来源锚点记录比对依据；搜索后正文有变化时，按这次读取的内容重新判断。翻页保持原条件，把 `nextCursor` 作为下一次请求的 `cursor`。游标过期时从第一页重新检索。复查时若 `watermark < confirmedSeq`，须核对这段已发行增量或等索引追平后重查。检索失败、索引落后及同批尚未发布的草稿都不能作为无重复的依据。

需要找回未发布的工作时，用 `candidate_list` 传 `{"status":"draft","offset":0,"limit":30}` 查看维护记录摘要。可按需传 `updatedFrom` 和 `updatedBefore` 限定最近更新时间，使用含起、不含止的 Unix 毫秒时间戳。根据 `total` 和本页条数翻页，再按 `candidateId` 读取所需材料。省略状态可查全部，已发布和已撤回记录可分别按 `published`、`withdrawn` 检索。

用户已授权且当前身份具备发布权限时，单项可用 `release_publish` 直接发布。一份文档或同次项目导入有多项新增或修订时，将已逐项核对、公开许可一致且可同时发布的候选编为一批，跳过已决定复用的条目。调用 `release_publish_batch`，提交 `operationId` 和有序的 `items[{candidateId,expectedRevision,contentHash}]`。每个知识 ID 在清单中只出现一次。一次确认整份清单，产生一次发行，任一项发生冲突会阻止整批发布。

发出写请求前记录操作号及原始输入。结果未知时以原身份、渠道和编号查询 `operation_read`。`release_publish_batch` 的待确认及已完成回执都通过发起批次的 MCP 渠道查询。如果原调用已中断且仍为 `pending`，用同一编号、条目顺序、修订和摘要重试。已明确发生冲突时，重新检索、回读并预览相关候选，为变更后的清单生成新编号。按回执中的逐项引用和摘要核查结果，索引追平后可在 `/specialty/search` 复核。修订已有条目时逐处核证引用用途、结论、对象和适用时间。历史草稿缺少这些内容时，先补证再发行。统一补录同一来源地区时沿用 `entry_source_region_publish`，每批最多 100 条。只整理或起草时，按授权范围交付草稿或候选。
