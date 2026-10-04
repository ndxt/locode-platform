# C01 已发布 T05/T06 只读检查

两目标发布与文档送达子层已核，整体验收仍 unverified。本段 I100 实际71 GET，没有 fake、业务调用、SQL、发布、权限或流程写入。完整证据见 c01-published-t05-t06-native-readonly-contract-review.json。

- T05/78 与 T06/124 的原生草稿/发布摘要双读精确相等，workspace、权限清单、角色和MCP目录前后稳定。
- D/A/B/U 均获得真实 ApiDocView（HTTP200/code0）。纯转换及完整 OAS3.0.3 metaschema 结构通过；两份 response200 未声明 contentType，consumer 真实告警，schema/example仅落在 x-locode-schema/x-locode-example。标准响应媒体合同尚未通过。
- T05 A 的完整MCP目录/工具/输入输出schema和bindings送达通过；B/U双轮业务403。T06 A/B/U双轮业务403/目录无目标；B和D尚无目标POWER_TYPE=A grant，模块M授权不等价API授权。这是当前测试fixture缺口，不能宣称B运行权限验证通过。所有角色能读文档也不等于可调用API。
- fake真实payload、null/日期格式、零业务/流程写入和业务运行均待验；7API整项0、15目标0、12需求0、20原生业务例0，既有6/41子项及11字段存储层通过不变；4页/两正向实例不消费。
- 下一段按计划A01最小修正T06 B+D测试API授权，保留A/U和其他资源；再采当前精确fake路由的一次调用/前后完整只读观察。response媒体元数据只能由真正ShenBi进行新发现的一次有界修正，不用默认值掩盖。C03仍等真实T14页面、T10参数绑定/发布。

成本55保持 SHA 7ea1c02d8cf0d5ecdab1b2351d73e2c9eb2d432760b094913d6be4428d89abe1，冻结99=91Codex+8人工；当前100=92+8，I100在冻结外，GET不是原生Agent usage。历史缺usage/终态不补。当前记录head acf246212ece808ee4f7337a77821e69174f77ed，运行源码08b3dff及74指纹保持，未重启/源改/新测试。上一段acf246212一次push因SSH22超时失败，本段随后提交并尝试推送，失败继续。
