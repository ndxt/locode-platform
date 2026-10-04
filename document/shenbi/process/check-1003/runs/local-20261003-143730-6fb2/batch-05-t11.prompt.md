B05-T11：只首次生成领用申请表单草稿，actual-root-admitted 单目标。
沿用原SID；app SC6FB2/tenant Tydmpovh/module TUU-VzJYL-_uUWQzXXau7A。唯一T11 /workspace/T11_领用申请表单.page.json，无ID；其他17项正文/expected/checks/history保持，不修T08/T09。15目标/12R/41子项/20例/7API/4页/11字段/2实例/18账本不变。
唯一门：实际HEAD b775fba8e268264c5d51ffdb5b1b8daf4853fffa；wrapper C:/Users/codef/.locode/agent-acceptance/local-20261003-143730-6fb2/t11-current-source-version.actual-20261004-01.json SHA83148120c018091fffa442356efa07f2740ec3cfad6b3f2f5066476d70d7323d，74源码逐个hash保持runtime08/sourceDigest0378a68d025232630144c8c0dae1fdd8ac881c3aaf05725d7ccdb6fd414066ea；原4loaded/构建证据沿原历史，不假新构建。原SID实际idle/currentopen0、18账本expected/check/history/requirements/deps/status/reviewed exact，proof C:/Users/codef/.locode/agent-acceptance/local-20261003-143730-6fb2/t11-predispatch-fresh-native-idle-ledger-20261004-01.json SHA9592460523e95dfdca5b1daaa60b0adca6dc441944dc575be1d047e4c814befc。T03同db031ed8887b4fbe08b7d6b6d2611739 saved95、T05同1a8ad73070a8256a1e2db285ac8c7737 saved78、T01同2f74afb64ba84b3e95df12af9533ee41 draft；上次保存/原生回读passed不表示发布/业务验收，须你本run全文fresh读实际采用，不把未pub当生成阻碍。T09一次策略调整已耗尽且noWrite，不再修它；T11只依T03/T05。cost47冻结I87，当前I88。少解释，禁止在普通文本输出业务JSON；独立read尽量同轮，当前已加载skill可按实际合同复用。作者工具参数尽量短，每次仍完整合法有行为的PageSchema，不写空骨架/占位/半JSON，不提前complete；若输出同类cap首现且0工具保持unfinished。：ROOT填实际HEAD/源码部署loaded、同SID idle无未知写、18冻结账本、T03/T05/T01保存合同与未发布处置；不补历史终态。

真加载locode、locode-page，读page-schema/page-patterns/form-submit/所用组件合同；非平凡actions先locode-flow。真加载locode-ontology/context-generation，读requirement fcdaf1fbf5e247d683711fe3d4630467 revision7及T01全文/可见性版本，说明采用元素/理由，不invent批准/verified。真读T03全文db031ed8887b4fbe08b7d6b6d2611739及T05全文1a8ad73070a8256a1e2db285ac8c7737。T06/T07已保存且程序回读确认，不是本页硬门/保存API。notes/ToolSearch描述不替代全文读取。
先inspect T11/currenttree核冲突。由你按artifact identity/allocator当前schema分配一次新ID，仅支持count时count:1，不添seed/value/length，保plain/metadata回执。已有ID沿用；后续同ID不复制别名。按当前page-writer合同自主完整PageSchema，委派失败不擅换作者；ROOT不给JSON/表达式/绑定实现。行为完成后真加载locode-page-theme。

R09-01：同页create/own-draft edit。新建只开放itemName/quantity/purpose，create省略id键，id只读。edit用真实string id由T05加载owner授权draft；缺id/无record/拒绝/失败/loading分开，pending/approved/rejected禁编辑保存。授权依后端会话，不拿query.actor/currentUser当trusted。
按真实T03/T05完整显示11字段/日期，后三关联审批字段初始真实null不伪样本。applicantId/createdAt/status/flowInstId/decision/reviewedAt六键只读，不进保存请求，含null，不藏入collect Form。
itemName/purpose必填非空白，128/1024 Unicode codepoints，不用撤回64/256；Input.maxLength/JS.length的UTF16不等codepoints，中文/emoji依实际validator自主处理勿缩窄。quantity正整数number，拒缺失/0/负/小数/数字字符串/空白，不parseInt偷转。
Form.Item真实name；异步detail同时更新可见Form控件和状态；route切换/重开/刷新不串记录，不watcher覆盖未保存输入。

真实Form.events.onFinish→save只一条保存链，Button htmlType submit，不onClick重复请求；method params/body/event依合同。无效输入阻断整链零Save请求，不仅靠后端拒；本批不运行C02。loading防双击，失败onFinally恢复，不初始化自动保存；callGateway用原T03真实ID/method/body，onSuccess.response是解包data不另取.data。
edit存detail原始itemName/quantity/purpose三值为expectedDraft，旧文本不trim/镜像新值；请求真实id+新值+原三值CAS，不造第12列version。成功仅按真实返回重建显示/下轮原值并回填，失败不假成功。T12/T13无真pageId，路由deferred禁用，不猜链接/增页/API，不为flow/T14循环扩目标。

事前登记literal JSONPointer谓词，保原目的/历史；Write/Edit前冻结完整作者intent，不复制actual重置expected；Edit前当前run workspace Read全文。validate与page contractAudit/static（若有）→diff→fresh stage FIRSTcommit一次→同ID完整native回读→Todo review/verify→最终inspect→checkpoint reason<200。auto-save/changed:false照实；unknown只读receipt/stage不重放，一次窄纠正仍失败unfinished。
不pub/fake/businessHTTP/SQL/业务行/提交审批/实例/权限，不改API/flow/ontology/table/T14。JSON/nativeflags不证明UI/CAS/零请求/整体，20例/C02后续独立执行。
30普通完成/20分钟，20完成或15分钟收束，25停止扩展优先保存回读/checkpoint；ROOT唯一Stop，锁在途先真实关闭。完成只本页。
