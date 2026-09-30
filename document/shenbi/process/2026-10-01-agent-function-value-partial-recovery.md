# 原生函数值与跨域部分提交验收

第10.8节第三项继续固定 VERTICAL-001，15目标/R01～R12不变。油料仓库不扩展，测试没有手工修改业务成果。

第30次原批在最后一次 Edit 授权请求处失去登录会话，原Trace没有结束事件。既有自动登录恢复后，真实glm-5.3先按两个原fileId回读，前九处编辑均已保存，只有驳回终态条件缺失；九处不重放，仅补缺失一处。两API各一次新鲜预览、一次确认发布，草稿/已发布摘要匹配；同步原计划并独立回读，以 `batch_checkpoint` 结束。旧审批页stage仍unknown，未重放。

原Trace的三个完成请求 usage 为 input282763/output7199/cache-read154496；恢复Trace的37个完成请求为 input690875/output12284/cache-read3793792。原Trace无结束事件；两份证据分别保留，不当作同条件成本对照。恢复批有5次同输入无变化的静态验证，随后一次 `tool.loop.deferred` 阻止执行，再转为发布；退避确实生效，但额外调用仍存在，不能宣称没有空转。

证据：[原批](agent-evaluation/vertical-001/attempt-30.evidence.json)、[恢复批](agent-evaluation/vertical-001/attempt-30-auth-resume.evidence.json)、[恢复提示](agent-evaluation/vertical-001/attempt-30-auth-resume-prompt.md)。截图在 `locode-platform-core/target/attempt-30-checkpoint.jpg`。

## 原生运行反例

[native-runtime-attempt-6.json](agent-evaluation/vertical-001/native-runtime-attempt-6.json)复用原两条pending记录，跳过两次已确认提交。完整20例为14通过/2失败/4未验；其中沿用的既有通过证据显式标明来源，不冒充本批新测。自审批拒绝403，跨业务节点绑定拒绝702且两记录/实例身份不变。

正确B办理后，原审批节点C/agree、原流程C；驳回节点C/reject、原流程F，均确认B执行者和原身份，但业务仍pending，两API返回800。独立完整实例列表总数2，恰为原两条记录的两个实例。没有重复提交、重复节点办理或隐藏实例。

[原生日志和配置](agent-evaluation/vertical-001/decision-partial-readback-3.json)定位到 SQL 参数 `now` 的不支持 `__type__: function` 包装：H2实际收到JSON对象，报22007不能转换TIMESTAMP。首次日志GET暂时601（ES连接关闭），随后只读恢复，不重启服务。列表与详情日志时间格式不同，以原生详情+08:00归属本次运行，旧日志ID显式排除；首次收集及时间格式反例保留。返回800并不代表没有写入副作用，已完成流程动作禁止重放。

## 通用修复及边界

共享Gateway静态规则 `expression-unsupported-function-wrapper` 拦截嵌套参数中的不支持function包装；函数表达式使用既有variable或template的等号模式。原生Java回归确认错误包装保持对象、正确嵌套variable产生Date；不新增function别名或历史兼容分支。九份现用API配方的裸数组引用示例同时按实际反例校正，Skills入口保持十个。

验证：Java定向1项、schema静态23项、MCP受影响20项、技能漂移2项均通过；schema/MCP/技能包构建通过。首次Java命令只编译且默认跳过测试，不计通过；显式 `-DskipTests=false` 后才执行上述1项。首次schema夹具缺少type导致断言失败，补完整文档type后23项通过。已有全工作区验证不重复。

下一批由真实模型仅修原两个API的四个时间参数及原计划，保留所有身份/状态/受影响行数核验。恢复必须先GET原节点和流程已完成的事实，再选择既有恢复回写路径，禁止再次submit-flow；不能手工UPDATE补结果。页面交互、映射、本体采用及终态修改缺口仍未验，不记五域完成。共享JDBC仓库提交推送仍待用户授权。
