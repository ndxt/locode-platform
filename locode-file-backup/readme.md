# Locode 文件备份工具

`locode-file-backup` 是一个非 Web Spring Boot 命令行程序，用于把 Locode 平台中的文件备份到指定目录。

备份工具需要与后台 API 使用同一个数据库和文件存储目录，因此运行时应通过
`spring.config.additional-location` 指向后台 API 使用的 `application.yaml`。

## 运行环境

- JDK 17
- Maven 3.8+
- 可以访问 `application.yaml` 中配置的数据库
- 可以读取 `framework.app.file-dir` 指向的文件目录
- 对备份目标目录具有写权限

## 构建

在项目根目录执行：

```bash
cd /Users/codefan/projects/centit/locode

JAVA_HOME=/Library/Java/JavaVirtualMachines/jdk-17.0.8.jdk/Contents/Home \
  mvn -f locode-file-backup/pom.xml clean package -DskipTests
```

构建成功后生成：

```text
locode-file-backup/target/locode-file-backup-1.0-SNAPSHOT.jar
```

## 运行可执行 JAR

推荐使用后台 API 配置文件的绝对路径：

```bash
java -jar locode-file-backup/target/locode-file-backup-1.0-SNAPSHOT.jar \
  --spring.config.additional-location=file:/Users/codefan/projects/centit/locode/locode-background-apis/src/main/resources/application.yaml \
  destPath=/tmp/locode-backup \
  applicationId=your-application-id
```

如果当前目录是项目根目录，也可以使用相对路径：

```bash
java -jar locode-file-backup/target/locode-file-backup-1.0-SNAPSHOT.jar \
  --spring.config.additional-location=file:./locode-background-apis/src/main/resources/application.yaml \
  destPath=/tmp/locode-backup \
  applicationId=your-application-id
```

## 通过 Maven 运行

进入备份模块后执行：

```bash
cd locode-file-backup

mvn spring-boot:run \
  -Dspring-boot.run.arguments="--spring.config.additional-location=file:../locode-background-apis/src/main/resources/application.yaml destPath=/tmp/locode-backup applicationId=your-application-id"
```

## 使用环境变量指定配置文件

可以通过 Spring Boot 标准环境变量指定共享配置文件：

```bash
export SPRING_CONFIG_ADDITIONAL_LOCATION=file:/Users/codefan/projects/centit/locode/locode-background-apis/src/main/resources/application.yaml

java -jar locode-file-backup/target/locode-file-backup-1.0-SNAPSHOT.jar \
  destPath=/tmp/locode-backup \
  applicationId=your-application-id
```

后台 API 的默认文件目录配置为：

```yaml
framework:
  app:
    home: ${LOCODE_APP_HOME:${user.home}/.locode}
    file-dir: ${framework.app.home}/files
```

本地默认读取 `${user.home}/.locode/files`。如果后台使用了其他目录，应为后台 API 和备份工具设置相同的 `LOCODE_APP_HOME`：

```bash
export LOCODE_APP_HOME=/path/to/locode-data
```

## IntelliJ IDEA 运行配置

创建 Application 类型的运行配置：

- Main class：`net.locode.platform.file.BackupApplication`
- Working directory：项目根目录 `/Users/codefan/projects/centit/locode`
- JRE：17
- Program arguments：

```text
--spring.config.additional-location=file:/Users/codefan/projects/centit/locode/locode-background-apis/src/main/resources/application.yaml destPath=/tmp/locode-backup applicationId=your-application-id
```

## 备份参数

| 参数 | 是否必填 | 说明 |
| --- | --- | --- |
| `destPath` | 新建备份时必填 | 备份文件写入的目标目录 |
| `backupId` | 继续备份时必填 | 继续指定的历史备份任务；使用该参数时可以不传 `destPath` |
| `applicationId` | 否 | 仅备份指定应用的附件；不传时可能备份全部应用 |
| `beginTime` | 否 | 仅备份在该日期及之后新增的附件 |
| `endTime` | 否 | 仅备份在该日期之前新增的附件 |

日期参数示例：

```bash
java -jar locode-file-backup/target/locode-file-backup-1.0-SNAPSHOT.jar \
  --spring.config.additional-location=file:./locode-background-apis/src/main/resources/application.yaml \
  destPath=/tmp/locode-backup \
  applicationId=your-application-id \
  beginTime=2026-01-01 \
  endTime=2026-07-01
```

继续未完成的备份：

```bash
java -jar locode-file-backup/target/locode-file-backup-1.0-SNAPSHOT.jar \
  --spring.config.additional-location=file:./locode-background-apis/src/main/resources/application.yaml \
  backupId=your-backup-id
```

## 注意事项

- 工具会连接配置文件中的真实数据库，并创建或更新文件备份记录。
- 首次本地验证建议使用 `/tmp/locode-backup` 作为目标目录，并明确指定 `applicationId`。
- 不要在备份模块中复制数据库账号和文件目录配置，应始终与后台 API 使用同一份外部配置。
- `spring.config.additional-location` 的相对路径以程序的 Working directory 为基准。
