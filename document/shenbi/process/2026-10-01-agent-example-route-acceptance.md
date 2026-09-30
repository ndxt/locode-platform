# 接口示例契约及原生路由验收

继续第10.8节第三项，固定15目标/R01～R12；第32次仅说明修复不代表R08完成。独立UserA真实查询两个当前响应符合schema，但stored fakeData缺code/data，需区分同源交付与语义一致。

## 通用诊断

现用 `artifact_validate.contractAudit` 增加 literal fakeData 与第一个成功HTTP响应schema的结构比较，发现 `API_EXAMPLE_SCHEMA`。不修改业务工件，不自动添加包装，不执行接口或把推断当规范。动态表达式、非JSON示例及无法编译的schema引用返回 `API_EXAMPLE_UNRESOLVED`。JSON Schema格式和业务规则不在本地检查完成边界。诊断只给首个错误的关键字和路径，不回显示例正文或全部验证错误；未建立额外缓存架构。

实际原契约中的nullable联合类型合法，却被旧审计误报缺类型；现接受合法JSON Schema类型数组，仍保留原生页面kind合同。两原API生产校验结构仍ok，分别报告示例不匹配，原类型误报消失；列表items容器描述顾问项保留，不声称语义通过。见[当前原工件生产审计](agent-evaluation/vertical-001/fake-production-audit.json)。17项受影响回归及MCP构建通过；工作流参考只增必要规则，Skills构建/6项漂移与渐进检查通过。首次格式命令的相对路径错误已改为包内路径，未把失败命令算通过。

## 真实原生阻碍与修复

七API第一次原生fake观测均路由404，结果全部未观察，不能计示例本身失败。后台ApiFakeController日志确认没有匹配路由；隔离H2回归重现 `OptApiInfoDao.listApiWithRoute` 的SQL智能引号导致语法错误，刷新缓存无法建立路由树。仅将现用查询引号改正，保留当前应用、未删除及有路由筛选，无旧路径兼容分支。原测试2项修复前1失败/1错误，修复后2/2通过；覆盖原生GET/POST映射、应用隔离及删除/方法排除。

实际阻碍要求加载新Java代码：验证8080原后端身份后停止，JDK17强制core/reactor install、backend package及前端frozen install均成功，后台PID17260在05:22:23监听8080。前三命令跳过测试，不作为测试证据；单独H2测试日志才是测试证据。其它3100/5173/8890服务未重启。日志 `locode-platform-core/target/api-route-{before-test,after-test,core-install,backend-package,frontend-install,backend}-1001.*`，前端登录、应用/原API模块代理与原native fake路由通过，见[代理证据](agent-evaluation/vertical-001/api-route-proxy-readback.json)。

第二次原生fake观测7/7获得响应，7/7与各自成功schema不匹配，全部缺code/data。现有A/B调用原ApiFakeController，它只返回变换后fakeData，未执行DDE图：零业务创建、提交、流程决定或重放；fake POST不等于业务POST。失败、当前版本文档摘要和完整七分母保留，见[第一次未观察](agent-evaluation/vertical-001/fake-contract-runtime-1.json)、[修复后原生反例](agent-evaluation/vertical-001/fake-contract-runtime-2.json)。输出不添加包装由现用ApiFakeController.returnFakeData源码及真实响应共同支持。

## 第33次真实模型小批

glm-5.3/Max/medium/原生思考，仅原列表API、本人详情API及计划三目标。两个fakeData由模型修正、工作区保存、单次新鲜预览/摘要绑定发布及回读；列表rev1076/digest884ead82…，详情rev1077/digest7799a877…。独立[规范字段比较](agent-evaluation/vertical-001/attempt-33-contract-comparison.json)证明只有fakeData改变，另四类规范字段不变；[原生图回读](agent-evaluation/vertical-001/attempt-33-metadata-readback.json)与第32次图和responses摘要相同，说明缺失仍0/0。当前生产审计不再报告这两个示例不匹配。

只重验受影响两个原生fake返回：[第3份独立证据](agent-evaluation/vertical-001/fake-contract-runtime-3.json)两项通过，其余五项完整保留旧版本反例、明确未重验，不声称当前七项全部通过。原计划31/32/33历史存在、唯一机器要求块R01～R12保留，见[计划回读](agent-evaluation/vertical-001/attempt-33-plan-readback.json)。模型曾拟缩写第32次历史并错误引用前条，Codex退回一次后改为追加；这是维护干预，不是用户拒绝/暂停。仅按这个实际失败补共享工作流完整Read、保留旧历史及新记录简短规则，Skills构建与受影响6检查通过。

05:50:13真实batch_checkpoint，未派发下一批。[元数据Trace](agent-evaluation/vertical-001/attempt-33.evidence.json)21完成轮input286074/output13218/cache1872832，22工具，无未完成轮；同第32次会话续跑，不能计同条件整体token收益。最新排名最大Read37325字节、另两份32593字节，普通工具结果估算102168tokens；历史和完整要求不能通过删减分母来省token，写入/失败失效规则仍保留。

下一步由模型修正其余原反例及提交API裸数组条件，再进行最小页面/采用映射验收；禁止手工代写成果。四页面真实发布/交互、本体采用/映射及终态禁改仍未验；重复业务/流程动作不重放，旧审批stage仍未知。第4项已冻结的小规模对照复用，不扩建评测矩阵。

## 第34次启动前外部依赖阻碍

第33批提交推送e4f460a8a后，正常编辑器重载停在登录校验，后回到未登录。05:56:21后台Redis命令1分钟超时、连接提前关闭，05:56:40共享MySQL连接EOF/Hikari空池；Redis TCP端口可达不证明协议服务正常。一次必要原生开发登录20秒超时，见[启动前诊断](agent-evaluation/vertical-001/attempt-34-environment-preflight.json)。未发模型请求、无第34次Trace和业务/流程写入，不能记Agent生成失败或用户暂停。

[第34批原三目标提示](agent-evaluation/vertical-001/attempt-34-prompt.md)已准备：提交API原条件引用及fakeData、审批详情fakeData、原计划（保留历史/15/12并准确区分已存在物理唯一约束和元数据索引）。当前需恢复共享Redis/MySQL开发环境后，通过正常编辑器登录发起；未重启四服务或执行VPN操作，原已确认保存/发布/决定禁止重放。页面/采用映射等依赖项保持未验。
