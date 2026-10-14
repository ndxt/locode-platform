# 环境准备、构建与服务启停

## 当前服务核查

先核监听端口、PID、实际进程入口、JAR/bundle和代理目标，确认所需服务的身份。记录配置获取位置和用途，不把某次PID、私有账号或数据库快照写成永久环境事实。

本地H2启动器为 [start-local-h2.ps1](../../../locode-background-apis/scripts/start-local-h2.ps1)。它只在新库时执行代码资源db/bootstrap下的createTables/initData，已有未核验库拒绝覆盖，显式Build才构建。不要用该启动器初始化或替换现有用户库。

## 拉取/同步/切分支后的重启

1. 验证并停止旧后台，释放Windows运行JAR。
2. 仓库根执行 `mvn -pl locode-platform-core -am install '-DskipTests' '-Dmaven.jar.forceCreation=true' -B`。
3. 执行 `mvn -f locode-background-apis/pom.xml package '-DskipTests' '-Dmaven.jar.forceCreation=true' -B`。
4. locode-www执行 `pnpm install --frozen-lockfile`，即使lockfile未变化也要恢复workspace依赖链接。
5. 全部成功后启动服务，核登录、API代理和受影响模块，skipTests构建不计测试通过。

后台重启后前端显示登录页，先刷新让已有token恢复；刷新后仍失败才手工登录。保持当前应用接口范围，不能从一个首页请求推断全模块健康。

## 数据库与恢复

显式部署SQL位于后台deploy/sql，Python迁移工具位于scripts/db；同目录公共模块加载关系须保留。变更前核目标库、DDL/数据范围和备份，变更后读取真实结果；本轮文档清理没有执行迁移工具或修改用户数据库。

文件/Git/数据库/物理DDL各自核验结果，不能把部分成功回执当跨系统原子成功。失败或unknown先读取原操作与保护状态，不重放写入。资源发布已成功但回读失败时先只读恢复状态。
