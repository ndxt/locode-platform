# F06 五个正式 API 合同离线审查（2026-10-13）

依据已捕获的8GET完整DTO（SHA e9ed4974bf20ddb829331be66aa0f28023868a4fc4b53eb9b73bc006d1c6fd8c），没有追加平台请求。SAVE/DETAIL的旧body descriptors不符合当前canonical合同，须分别迁移为`params:[]`及`requestBody:{required:true,schema:{type:object,properties,required}}`；SUBMIT/APPROVE/REJECT已使用正确正文合同，无需重复更改。最小完整候选在JSON中，保留原description、类型、约束；不增加兼容fallback、未知默认或additionalProperties:false。

SAVE purpose.pattern实际只有两个字符，码点[92,83]，即单反斜杠S（非空白）。打印转义不是两条真实反斜杠；本机纯JS RegExp观察拒绝空串/空白、接受中文/非空白，保留原pattern。数量>0且round(value,2)一致与现有exclusiveMinimum0/multipleOf0.01数学意图相符，明细至少一条与minItems1一致；这些源码对应不是实际负例验收。普通gateway body预检只检查必填正文/根类型，不检查嵌套字段，因此不能把MCP contract root通过当业务约束验证。

另有一个真实静态阻断：SAVE `node_wh.isReturnPageInfo:false`由MetadataQueryOperation将JSONArray直接放入dataset；`node_gate_wh`的`wh_ok`却判断`size(node_wh.objList)>0`。最窄逻辑修复为`size(node_wh)>0`，保持原查询/分页/false不变。canonical位置是branch节点config.conditions[wh_ok].expression，正常转换生成native edge-whgate-maplines。没有执行SAVE，尚不声称观察到具体运行错误码。

五个完整native graph全部节点/配置/边条件已读取：SAVE写P2主从；SUBMIT条件写pending并创建/复用新审核流程；DETAIL仅查询；APPROVE/REJECT真实submitFlow后检查C/F终态并条件更新业务state。没有库存写节点/脚本/远程调用，effect分别write/write/read/write/write与声明吻合。这是静态范围证明，仍需保护九表与普通UserB真实办理。SUBMIT createFlow不显式传flowVersion，应在新实例独立读回version2。graph中恢复路径不授权自动重放。

当前Browser保护基线尚未解除：不保存/发布/执行。解除后先fresh draft/canonical contents及workspace CAS，SAVE一批审阅canonical迁移＋单条件修复，DETAIL迁移正文；严格保留ID/module/权限/路由/其它graph/事务/x-agent/response。只选一条artifact或metadata保存路径，不双重重放。单次commit→完整draft回读→真实digest发布→published/status完整回读后，才能冻结full-v3（五接口各真实body而非旧params列表）。九表保护、warehouse实际行、flowv2/角色、marker查空、未知只读原receipt和UserB普通UI双终态仍是独立必验层。

完整候选、约束对应、112节点107边清单、原native配置/结果/条件及分层后续在同名JSON。未写平台/生产源码、未新冻结full-v3，F06/B15未完整通过。
