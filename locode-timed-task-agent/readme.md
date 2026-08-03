# Locode 定时任务 Agent

`locode-timed-task-agent` 是一个独立运行的 Spring Boot Web 应用，负责调度和执行 Locode 平台的定时任务。

Agent 需要访问 Locode 后台使用的数据库、文件目录和缓存等公共资源。运行时可以通过 Spring Boot 的
`spring.config.additional-location` 加载外部 `application.yaml`，从而和后台 API 共用公共配置。

## 运行环境

- JDK 17
- Maven 3.8+
- 可以访问配置文件中的数据库、Redis 等外部服务
- 可以读取 `framework.app.file-dir` 指向的文件目录

## 配置文件关系

Agent 启动时的配置由以下来源共同组成：

```text
locode-timed-task-agent 内置 application.yaml
                    +
spring.config.additional-location 指定的外部 application.yaml
                    +
环境变量、JVM 参数和命令行参数
                    ↓
             Spring Environment
```

配置优先级从低到高为：

1. Agent JAR 中内置的 `application.yaml`
2. `spring.config.additional-location` 指定的外部配置
3. 操作系统环境变量
4. JVM System Properties
5. 命令行参数

当多个配置源包含相同属性时，高优先级配置会覆盖低优先级配置。这是配置属性合并和覆盖关系，不是把
一个 YAML 文件的文本复制到另一个 YAML 文件中。

### 推荐的公共配置方式

推荐把后台 API 和 Agent 共用的配置放在独立的外部文件中，例如：

```text
/etc/locode/application-common.yaml
```

公共文件主要包含：

```yaml
framework:
  app:
    home: ${LOCODE_APP_HOME:${user.home}/.locode}
    file-dir: ${framework.app.home}/files
  jdbc:
    driver: com.mysql.cj.jdbc.Driver
    url: ${LOCODE_DB_URL}
    username: ${LOCODE_DB_USERNAME}
    password: ${LOCODE_DB_PASSWORD}
  cache-redis:
    host: ${LOCODE_REDIS_HOST}
    port: ${LOCODE_REDIS_PORT:6379}
```

各应用内置的 `application.yaml` 只保留应用专属配置：

- 后台 API：`spring.application.name=locode-apis`、`server.*` 等
- Task Agent：`spring.application.name=locode-agent`、`server.*`、`agent.*` 等

后台 API 和 Agent 分别通过相同的参数加载公共配置：

```text
--spring.config.additional-location=file:/etc/locode/application-common.yaml
```

### 直接使用后台 API 配置文件

本地开发时也可以直接加载：

```text
locode-background-apis/src/main/resources/application.yaml
```

但该文件同时包含后台 API 的专属配置，会覆盖 Agent 中的同名属性，例如：

- `spring.application.name` 会变成 `locode-apis`
- `server.servlet.context-path` 会变成 `/apis`
- `framework.jdbc.pool-name` 会变成 `HikariPool-locode-apis`
- Agent 自己配置的连接池大小可能被后台配置覆盖

因此直接使用后台配置时，应通过命令行恢复 Agent 专属属性：

```text
--spring.application.name=locode-agent
--server.servlet.context-path=/agent
--framework.jdbc.pool-name=HikariPool-locode-agent
```

`agent.*` 不会被后台配置覆盖，因为后台配置中没有这些属性。

## 构建

首先在项目根目录安装 Agent 依赖的项目模块：

```bash
cd /Users/codefan/projects/centit/locode

JAVA_HOME=/Library/Java/JavaVirtualMachines/jdk-17.0.8.jdk/Contents/Home \
  mvn install -DskipTests
```

然后构建 Agent：

```bash
JAVA_HOME=/Library/Java/JavaVirtualMachines/jdk-17.0.8.jdk/Contents/Home \
  mvn -f locode-timed-task-agent/pom.xml clean package -DskipTests
```

构建成功后生成：

```text
locode-timed-task-agent/target/locode-timed-task-agent-1.0-SNAPSHOT.jar
```

## 使用公共外部配置运行

推荐的运行命令：

```bash
java -jar locode-timed-task-agent/target/locode-timed-task-agent-1.0-SNAPSHOT.jar \
  --spring.config.additional-location=file:/etc/locode/application-common.yaml
```

本地公共配置在其他目录时，使用其绝对路径：

```bash
java -jar locode-timed-task-agent/target/locode-timed-task-agent-1.0-SNAPSHOT.jar \
  --spring.config.additional-location=file:/Users/codefan/config/locode/application-common.yaml
```

## 本地直接加载后台 API 配置

在项目根目录运行：

```bash
java -jar locode-timed-task-agent/target/locode-timed-task-agent-1.0-SNAPSHOT.jar \
  --spring.config.additional-location=file:./locode-background-apis/src/main/resources/application.yaml \
  --spring.application.name=locode-agent \
  --server.servlet.context-path=/agent \
  --framework.jdbc.pool-name=HikariPool-locode-agent
```

使用绝对路径时：

```bash
java -jar locode-timed-task-agent/target/locode-timed-task-agent-1.0-SNAPSHOT.jar \
  --spring.config.additional-location=file:/Users/codefan/projects/centit/locode/locode-background-apis/src/main/resources/application.yaml \
  --spring.application.name=locode-agent \
  --server.servlet.context-path=/agent \
  --framework.jdbc.pool-name=HikariPool-locode-agent
```

## 通过 Maven 运行

进入 Agent 模块后执行：

```bash
cd locode-timed-task-agent

mvn spring-boot:run \
  -Dspring-boot.run.arguments="--spring.config.additional-location=file:../locode-background-apis/src/main/resources/application.yaml --spring.application.name=locode-agent --server.servlet.context-path=/agent --framework.jdbc.pool-name=HikariPool-locode-agent"
```

## 使用环境变量指定配置文件

可以通过 Spring Boot 标准环境变量指定共享配置文件：

```bash
export SPRING_CONFIG_ADDITIONAL_LOCATION=file:/etc/locode/application-common.yaml

java -jar locode-timed-task-agent/target/locode-timed-task-agent-1.0-SNAPSHOT.jar
```

如果后台 API 和 Agent 在本地使用同一个 Locode 数据目录，应为两个进程设置相同的 `LOCODE_APP_HOME`：

```bash
export LOCODE_APP_HOME=/path/to/locode-data
```

数据库和 Redis 等敏感信息建议通过环境变量提供：

```bash
export LOCODE_DB_URL='jdbc:mysql://127.0.0.1:3306/locode?useUnicode=true&characterEncoding=UTF-8'
export LOCODE_DB_USERNAME=locode
export LOCODE_DB_PASSWORD=your-password
export LOCODE_REDIS_HOST=127.0.0.1
export LOCODE_REDIS_PORT=6379
```

## IntelliJ IDEA 运行配置

创建 Application 类型的运行配置：

- Main class：`net.locode.platform.agent.AgentApplication`
- Working directory：项目根目录 `/Users/codefan/projects/centit/locode`
- JRE：17
- Program arguments：

```text
--spring.config.additional-location=file:/Users/codefan/projects/centit/locode/locode-background-apis/src/main/resources/application.yaml --spring.application.name=locode-agent --server.servlet.context-path=/agent --framework.jdbc.pool-name=HikariPool-locode-agent
```

也可以在 IDEA 的 Environment variables 中配置：

```text
SPRING_CONFIG_ADDITIONAL_LOCATION=file:/etc/locode/application-common.yaml
LOCODE_APP_HOME=/path/to/locode-data
```

## Agent 专属配置

Agent 的任务过滤配置位于 `agent` 节点：

```yaml
agent:
  name: agent-local
  log-path: ${framework.app.home}/logs
  include-apps: []
  include-modules: []
  exclude-apps: []
  exclude-modules: []
```

主要属性说明：

| 属性 | 说明 |
| --- | --- |
| `agent.name` | Agent 实例名称，用于区分不同任务执行节点 |
| `agent.log-path` | Agent 日志目录 |
| `agent.include-apps` | 只执行指定应用的任务 |
| `agent.include-modules` | 只执行指定模块的任务 |
| `agent.exclude-apps` | 排除指定应用的任务 |
| `agent.exclude-modules` | 排除指定模块的任务 |

## 注意事项

- `spring.config.additional-location` 的相对路径以程序的 Working directory 为基准，生产环境建议使用绝对路径。
- 外部配置的优先级高于 JAR 内置配置，使用后台完整配置时必须关注同名属性覆盖。
- 公共配置文件中不应放置 `server.servlet.context-path`、`spring.application.name` 和 `agent.*` 等应用专属配置。
- Agent 启动后会连接真实数据库、Redis，并开始定时任务调度；本地调试前应确认连接目标和任务过滤条件。
- 密码和访问密钥不应明文提交到 Git，建议通过环境变量或部署平台的 Secret 管理能力注入。

## 定时任务同步行为

- Agent 每两分钟从数据库刷新一次属于当前分片的定时任务。
- Quartz 任务使用 Agent 专属任务组，Agent 只会清理该任务组中的任务，不会删除其他 Quartz 任务。
- JobDataMap 只保存 `taskApiId`，任务执行时重新从后台读取最新任务配置。
- Cron 为空表示停用任务，Agent 会删除对应的本地 Quartz 任务。
- Cron 表达式非法时会记录错误并停用对应的本地任务，后续刷新会继续校验。
- 同步采用逐项对账方式，不依赖全局 MD5；单个任务同步失败不会阻止其他任务处理，下一轮会自动重试。
- Quartz 错过触发时间后不补执行已经错过的周期，避免 Agent 重启后集中补执行历史任务。
- 任务执行异常会记录错误并结束本次执行，不会由 Quartz 立即重复触发；是否再次执行由下一次正常 Cron 周期决定。

本次没有修改心跳接口或 Actuator；平台核心 Controller 不会被 Agent 扫描注册。
