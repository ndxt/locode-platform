# 运行维护验证

选择验证方法时，先确定需要判断的是脚本行为、发布制品、实际部署，还是用户业务。每种结果记录环境、版本、操作、可观察的回执与覆盖范围。

| 要验证的对象 | 怎么查 |
| --- | --- |
| 后台发布与部署脚本 | [镜像发布脚本测试](../../../locode-background-apis/scripts/publish-image.test.ps1)和[KubeSphere 脚本测试](../../../locode-background-apis/scripts/deploy-kubesphere.test.ps1)加载脚本函数，核对镜像传输、凭据与临时文件处理、部署补丁及 rollout 判断。真实发布查对应批次的部署与镜像回执。 |
| 新库初始化 | 使用独立空库检查 bootstrap SQL、初始数据及重复初始化行为。[初始化测试](../../../locode-background-apis/src/test/java/net/locode/installation/BootstrapSqlTest.java) · [本地 H2 启动器](../../../locode-background-apis/scripts/start-local-h2.ps1) |
| 日志与指标 | 分别验证控制台/文件日志输出、业务日志存储、查询及统计。敏感 SQL 参数的收敛由[日志输出测试](../../../locode-background-apis/src/test/java/net/locode/platform/config/SqlParameterLoggingTest.java)覆盖；监控系统的建设状态见[日志与监控](monitoring.md)。 |
| 启停与部署结果 | 核对当前运行制品和监听进程，再用实际登录态检查目标应用经代理访问的接口及业务模块。使用 `-DskipTests` 的打包记录只提供构建结果。[启停步骤](operations.md) |
| 客户现场或国产实验环境 | 从[归档索引](../deliveries/README.md)选择客户、制品与日期，阅读同一环境的业务办理、备份恢复、重启及性能数据。用[运维事项](../backlog.md)追踪客户实机与外部服务的补验条件。 |

测试使用代码模块中的运行资源。Java 运行 Schema 由所属模块的 classpath 加载，初始化 SQL 在后台 bootstrap 资源中，Node Skills 由代码或分发包提供。

2026-10-06 的 P00–P13 专项验证了当时平台前端的可见文字。后端和生成业务应用的语言与页面范围见 OPS-04。
