# T05、T06 原生发布验收进展

T05、T06 的发布子层通过，整体验收仍 `unverified`。本段由原会话 ShenBi 执行；每个API各一次真实预览、一次原样确认，原生独立回读 published、acknowledgment observed，草稿/发布摘要相等。

| 目标 | 原生ID | 内容版本 | 发布摘要 | 结果 |
| --- | --- | --- | --- | --- |
| T05 | 1a8ad73070a8256a1e2db285ac8c7737 | 78 | c61cce6065fc723fd9b534015ca9fb28482ea0a9f755b819ef89d1d5c5d84c8e | 发布子层通过 |
| T06 | 94b84e417d5f | 124 | db7df0303dd2fb65e01f461e78c3d707cc9a3c0d7bb7057bdbe0b66605299c68 | 发布子层通过 |

原生 trace `trace_52815679-0ed0-4026-89da-6a484560c2e6`，08:36:04.777–08:37:10.542 UTC，65765ms；6模型开始/完成、0失败，6工具全部成功，0压缩，原生 batch_checkpoint结束。未ROOT Stop。18项expected/checks/history等冻结字段独立逐值一致；14项自动验证元数据变动保留，不能说wholeitem不变。未执行提示要求的原生inspect；checkpoint reason实际202字符，未满足<200。这两项程序遵循失败单列，不重放发布来美化结果。

成本55 SHA `7ea1c02d8cf0d5ecdab1b2351d73e2c9eb2d432760b094913d6be4428d89abe1`，旧54逐值保留。普通892开始/850完成/40失败/2历史open；工具840尝试/839执行/806成功/33失败/1历史open。完成普通usage：input29870512、output441682、cache-read84731456；cache创建/写入/fullRunUsage、失败/open usage、全程wallTime未知。50实际压缩但coverage39保持；requested工具817观察/789覆盖/104缺失不代表完整总量，后端round trips未知。干预99=91Codex+8人工冻结I99；三历史终态缺口仍在，公司样本未闭。

本段没有业务JSON编辑、ID分配、stage/commit、fake、SQL、业务保存/流程办理或权限变更；原生发布写2次。运行源码08b3dff及74指纹保持，记录head46e32967c；未源码修改/重启/新测试。旧相关164回归证据保持，不当本段新测试。

正式文档/OpenAPI/角色MCP/fake/业务运行后验未完成，7API整项仍0通过，15/12/41/20/7/4/11/2分母不变。C03仍需真实T14页面/T10页面参数绑定及流程发布；不消费两正向实例。下一段先独立GET正式文档和现角色MCP、内存OAS转换/校验。

完整发布回执、确切input与独立审查refs见 `bp-t05-t06-native-publication-review.json`。前完整矩阵 `acceptance-progress-checkpoint-20261004.json` 是发布前/成本54时点快照；其旧cost摘要原字节在私有cost-summary54-T15-private-20261004.json保留，此处为最新进展。上一记录46e32967c一次推送SSH22超时，失败不阻塞；本段随后提交并尝试推送。
