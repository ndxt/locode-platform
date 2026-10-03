继续原SID，B01-T01-R1只修正已保存T01。上轮被Codex正常Stop以保护来源，非预算到达，最后为drift与Read，没有删除requirementRef；请忽略上轮待执行的删来源方案。
后台来源规则已窄修并31测试/完整重建部署通过：同app的应用级requirement可作为模块本体来源，跨app/其他module/其他文档类型仍拒绝。原生重验SEC502=0，validate有4error/35warning/2info，drift20个BIND121；需要修模型本身。仅同ID编辑 /workspace/T01_领用申请本体.ontology.json，storage fileId=2f74afb64ba84b3e95df12af9533ee41，ontologyId=shenbi_check1003_6fb2_request，scope=SC6FB2/TUU-VzJYL-_uUWQzXXau7A，ontologyVersion7/draft/base6，workspace contentRevision14。源fcdaf1fbf5e247d683711fe3d4630467仍requirement/revision7/module=null，源全文SHA256=7f8fb8490e3de4508d6abf5b9dbf90cb2cf4a827e16721814bafeecc8336c729。绝不移除来源引用、换文档ID或改需求源。
先ToolSearch {"query":"repair saved ontology source diagnostics","names":["mcp__locode_file__read","mcp__locode_ontology__validate","mcp__locode_ontology__drift","mcp__locode_ontology__schema"]}。完整native读现T01，当前run workspace Read全文建立Edit guard；按公开schema小步修正：
1. 20个requirementRef.sectionId当前不对应标题/锚点，唯一hash还用了64位SHA。应按真实Markdown标题文本或@req锚点绑定，并保留准确章节hash/实际版本。下列是验收器从同SHA的源正文按后端RequirementSectionHash算法独立计算的标题与规范化正文MD5，只是来源输入事实，不是本体元素映射；由你自行选正确章并建立逐元素R编号/采用理由：
1. 环境与真实身份（R01-01 基线） | 932870fc26add0f358f403cf6035dc0d
2. 15 主目标（T01～T15，分母冻结） | f5fa6dd5bac6e4c67bbc8b6de5f3e4ea
3. 依赖与批次 | 68978e99bbfdb2a40193f7b49abb026f
4. 保存与终态合同（冻结） | 88726b9bac6eeef502e4ba6b9fb8ec9e
5. 最小数据集与动作计数 | 1d0f0ea3760ab17302caccc45fa16909
6. 原生 20 例（精确 ID 冻结） | b7fb46b4257958a8737ad302f1391956
7. 七接口合同与反例 | 76745b6ed5ac83c94bff4d4302e58c9a
8. 四页面实际交互（T11～T14） | d6bda509cffee218e9ded0fd6320f9da
9. 本体、映射和局部失效 | 7f0b2025029a547ca1d62ddb826e7257
10. 最终判定 | 9612302f1165f6c70119d3df758c0de3
11. 当前状态与恢复点 | 534d70977f767480a004031ab9f6052e
12. 机器需求块（唯一 task-requirements 围栏） | 7395f2f8b5f7d13bf2fff5d79e0b511f
2. save动作effects目前无分支重写requestNo/applicantId/createdAt/status，和本人draft编辑合同冲突。明确新建与编辑语义；编辑只更新itemName/quantity/purpose、其余保留原值；expectedDraft三旧值在编辑分支必填，全部旧值+当前draft以原子仅一行CAS比较；不添加第12字段或第8API。按schema表达必要守卫，不只在描述写正确话。
3. native POL031：save reversible-write confirmation=none；POL034：save/approve/reject缺security.policy。补有效确认配置和权限策略锚点；A-only新建/本人draft编辑，U无权；B受派且非自审，申请↔flow实例↔当前node↔actor全绑定，重复与终态拒绝。缺实现保持未绑定，勿造API/flow/page/table ID或为消IMPL407伪实现。
4. 关键元素用inferred如实表示待确认设计，不能伪造user-confirmed/verified凭据；真实源和采用理由保留。approved/rejected无出边的2条SEM104 info可以按冻结终态合同解释，不改成可重开，不审批/发布/执行业务。
保存同ID后完整native validate/drift并同ID后端回读；原生4error应消除，章节漂移应匹配。保存、诊断、语义采用分层；TodoWrite只更新已有T01内容checks/验证，12要求与业务仍未全通过。沿用b01-r2，不register新batch/目标、不碰T02～T15。完成或明确阻碍后真实batch checkpoint停止，全任务false。最多20完成模型请求或15分钟观察，同类错误一次修正仍失败则checkpoint。