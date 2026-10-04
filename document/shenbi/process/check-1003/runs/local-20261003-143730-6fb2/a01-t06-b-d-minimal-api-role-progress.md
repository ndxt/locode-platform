# A01 T06 最小测试授权

新验收应用SC6FB2的T06测试授权准备通过，整体验收仍unverified。I101由ROOT按计划A01执行27GET与2次CAS PUT；D/Re37909ddb和B/Rb35dc2c04各仅追加T06/94b84e417d5f的A/null权限。每角色一次PUT、无重试，保存回执和独立GET完整powers相等，removed=[]。

- 其他A/M权限逐值保持，A完整fingerprint/powers、U空memberships以及目标外其他roles保持；未改共享角色/创建账号/成员关系/流程分派。内容revision139不变；project153→154→155，generation0。
- 每次意图先wx封存，再带fresh fingerprint和generation确认；29回执元数据全HTTP200/code0。并非29份raw响应全部归档，结构化完整baseline/receipt/readback/grants与响应byteHash保留。ROOT和独立审查一致，详见 a01-t06-b-d-minimal-api-role-preparation-review.json。
- 未执行业务、fake、SQL、页面/流程/本体作者、发布或源码变更。本权限准备不是ShenBi业务能力成功；后续仍须真实B MCP/fake/业务权限分别验。两正向实例未消费，7API整项/15主目标/12R/20例通过仍0，6/41既有子项和11字段存储层结果保持。
- 输出目录自引用错误在v01执行前被ROOT审阅发现，v01原字节保留且从未执行；v02只修初始化和内存token variants扫描，初始化/扫描控制通过。原生授权只执行修正v02一次。

成本55 SHA 7ea1c02d8cf0d5ecdab1b2351d73e2c9eb2d432760b094913d6be4428d89abe1 保持，冻结99=91Codex+8人工；当前101=93+8，I100/I101在冻结外且没有新Agent usage。运行源码08b3dff/74pins实际核，记录headc4e850d11，无重启/新应用测试。上一段c4e850d11 push因SSH22超时失败；本段随后提交并尝试推送，失败继续。

下一段仅当前已发布T05/T06的真实fake合同与完整前后零业务/流程写观察；response200媒体类型缺口仍由真正ShenBi有界修正。C03仍等T14真实页面及T10绑定/发布，不启动实例。
