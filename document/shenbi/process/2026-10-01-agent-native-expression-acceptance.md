# 跨域节点身份：原生表达式反例

第10.8节第三项实际运行失败定位：原B审批日志在第7节点返回702，提示节点不存在或不匹配。原`flow/view/nodes`视图未带nodeCode，不能推导DDE关联查询也缺字段；同DAO的`flow/view/nodeStats`新鲜GET返回完整正确节点身份、review和版本1。证据见[cross-domain-node-readback.json](agent-evaluation/vertical-001/cross-domain-node-readback.json)，只有原身份GET，没有审批重放。

隔离Java实测先排除size函数不存在的推测（该函数有效）；进一步逐项实测确认，裸`node_load_node[0].nodeCode`被VariableFormula截断为数组，后续比较未执行，`isnotempty`内同样失效。原生`${node_load_node[0].nodeCode}`标签路径正确求值，完整身份条件为true。测试保留裸引用反例、字段身份、正文身份、节点编码、流程引用及完整条件，7/7通过。首次两次编译误用环境JAVA_HOME的JDK8，保留失败日志；显式JDK17后进行真实回归，不以PATH上的java版本替代Maven实际JDK。

通用修复为共享Gateway静态检查`expression-bare-array-path`和API值规则，禁止在branch条件、variable及以等号开头的template公式中使用会截断的裸数组路径；保留`${path}`、带转义的引号数据和普通字符串。错误在保存/发布前暴露，不新增解析兼容层或数组别名。只有实际失败规则被补，10个Skills入口不重构。共享schema3526项（命令实际运行该包全套）、受影响MCP92项、schema/MCP构建及技能合同漂移检查通过。

原生运行夹具继续完整20例/15目标/12需求，既有attempt-5的14通过/5失败/1未验不改写。接续仅允许先回读原两条pending身份，跳过已确认提交，未知POST不自动接续。审批要求业务approved及流程C；驳回允许本定义已有审批否决策略终止为F，但必须同时验证原节点C、reject标签、B执行者和业务rejected；F单独不构成通过。正向终态没有建立时，后续终态负例保持未验，不派发无意义POST。

attempt-30由真实glm-5.3仅修原两个API并同步原计划；源码验证不等同模型已完成或运行验收已通过，结果另存。系统服务保持运行，不因测试或提交例行重启。
