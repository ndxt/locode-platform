# JDK 17 等价重构扫描报告

生成日期：2026-07-16

## 1. 目标和约束

本报告扫描从 JDK 8 迁移到 JDK 17 后的后端 Java 代码，寻找能够在不改变原有可观察语义的前提下，使代码更高效、更合理、更容易理解和维护的重构点。

本轮只建立基线、扫描和形成候选清单，没有修改 Java 业务代码。候选不是自动修改授权；实际实施时仍需逐处复核调用关系和测试覆盖。

等价性包括但不限于：

- 公共类、方法、字段和构造器签名不变；
- 返回值、异常类型、异常时机和副作用顺序不变；
- null、集合顺序、重复元素、可变性和运行时类型不变；
- JSON、JPA、Bean、反射、SQL、事务和资源关闭行为不变；
- 字符集、Locale、时区、换行和格式化结果不变；
- 并发可见性、锁、线程上下文和缓存行为不变。

如果发现原实现可能存在逻辑错误或平台依赖，将单独列为“缺陷/兼容性候选”，不混入等价重构。

## 2. 扫描范围和规模

扫描了所有后端模块的 `src/main/java` 和 `src/test/java`，排除了 `target`、前端代码和第三方生成代码。

| 模块 | 生产 Java 文件 | 测试 Java 文件 | 生产代码行数 |
| --- | ---: | ---: | ---: |
| locode-platform-adaptor | 32 | 0 | 3,236 |
| locode-platform-core | 573 | 57 | 86,913 |
| locode-background-apis | 8 | 4 | 862 |
| locode-timed-task-agent | 8 | 0 | 578 |
| locode-file-backup | 7 | 0 | 578 |
| 合计 | 628 | 61 | 92,167 |

根 POM 只聚合 `locode-platform-adaptor` 和 `locode-platform-core`；另外三个应用模块需要独立构建，不能只用根目录的一次 Maven 命令代表全项目。

## 3. 构建和测试基线

### 3.1 环境

- Maven：3.8.1
- 项目编译目标：`release 17`（根 POM 当前配置 `source/target=17`）
- 严格基线使用：Oracle JDK 17.0.8
- 默认终端 JDK：GraalVM JDK 21；执行 JDK 17 基线时已显式切换 `JAVA_HOME`
- 默认 Locale：`zh_CN_#Hans`
- 平台编码：UTF-8

建议后续把 Maven 配置从分离的 `source/target` 收敛为 `maven.compiler.release=17`。当前 Maven Compiler Plugin 实际输出已显示 `release 17`，但显式配置 `release` 更能防止误用高版本 JDK API。此项属于构建治理，不属于业务代码等价重构。

### 3.2 干净编译

以下模块在 JDK 17.0.8 下执行 `clean compile` 均成功：

- 根 reactor：`locode-platform-adaptor`、`locode-platform-core`；
- `locode-background-apis`；
- `locode-timed-task-agent`；
- `locode-file-backup`。

根 reactor 实际从零编译 32 + 573 个生产源文件。编译器报告 `DoApiController.java` 存在未经检查或不安全的操作，后续应单独打开 `-Xlint:unchecked` 精确处理；不能用扩大 `@SuppressWarnings` 的方式隐藏问题。

### 3.3 测试

JDK 17 和 JDK 21 下得到相同结果：

- Tests run：202
- Failures：0
- Errors：18
- Skipped：0
- 正常完成：184

18 个错误都发生在 Mockito 初始化阶段，根因是当前执行环境禁止 Byte Buddy 自附加到 JVM，而不是测试断言失败。受影响的测试集中在：

- `DevelopTaskControllerTest`；
- `DevelopTaskManagerImplTest`；
- `OrganizeManagerImplTest`；
- `OptNodeParamUtilExpressionTest` 的 Mockito 用例。

实施重构前，应先通过 Maven Surefire `-javaagent` 或允许 attach 的执行环境恢复全绿基线。否则这 18 个用例不能用于证明重构等价。

### 3.4 JDK 内部和弃用 API

- `jdeps --jdk-internals` 未发现直接使用 JDK 内部 API。
- `jdeprscan` 因项目外部依赖没有完整加入扫描 classpath，产生大量“找不到类”信息，本轮结果不能作为“无弃用 API”的证明。
- 源码扫描没有发现项目自有 `@Deprecated` 声明或明显的 `Thread.stop/suspend/resume`、`Class.newInstance` 调用。

## 4. 全量模式统计

统计是用于定位候选的静态模式结果；同一行可能只是类型判断而没有强制转换，因此必须在实施时人工复核。

| 模式 | 匹配数 | 涉及文件 | 结论 |
| --- | ---: | ---: | --- |
| 旧式 `instanceof Type` | 114 | 37 | 第一优先级，存在大量“判断后立即强转” |
| 已使用的 `instanceof Type value` | 123 | 57 | 项目已有成熟用法，可作为统一风格 |
| 全部 switch | 78 | 57 | 约 43 处仍是传统 switch |
| 已使用的 switch 表达式 | 35 | 28 | 已有可参考写法 |
| switch 箭头 case | 171 | 28 | 项目已部分采用 |
| `Collectors.toList()` | 4 | 2 | 不能直接换成 `Stream.toList()` |
| 所有 `.toList()` | 10 | 5 | 已有不可变结果语义，需要审查调用方 |
| 文本块分隔符 | 66 | 9 | 已采用，新增转换必须验证精确空白 |
| `var` | 9 | 5 | 已采用但不建议扩大使用范围 |
| 匿名类形态 | 51 | 21 | 多数涉及第三方回调，需逐个审查 |
| 传统 IO 构造 | 15 | 6 | 可评估 NIO/新流 API，但不是默认等价 |
| `new File(...)` | 59 | 13 | 多数是第三方 API 边界，不应机械改为 Path |
| 传统日期格式类 | 3 | 1 | 只集中在 `RunTaskJob`，高语义风险 |
| JDK 集合工厂 `of/copyOf` | 120 | 59 | 已广泛使用，需关注不可变/null 语义 |
| `Arrays.asList` | 4 | 4 | 可变性和数组视图语义不同，默认保留 |
| `Files.readString/writeString/walk` 等 | 21 | 4 | 已采用，需检查字符集和资源关闭 |
| `Optional` | 0 | 0 | 不建议为了现代化而引入 |
| record 声明 | 0 | 0 | 严格等价约束下默认不引入 |
| sealed 类型声明 | 0 | 0 | 会改变扩展性，默认不引入 |
| `toArray(new T[0])` | 7 | 4 | 明确的 JDK 11+ 可读性候选 |
| 本地 `StringBuffer` | 1 | 1 | 可使用 JDK 9+ Matcher 的 StringBuilder 重载 |
| 手工流读取/复制循环 | 约 8 | 5 | 有效率机会，但需验证 flush/关闭/异常语义 |

## 5. A 类：建议优先实施的等价可读性重构

### 5.1 `instanceof` 模式匹配

最有价值的方向是把“类型判断 + 同一对象显式强制转换”合并为模式变量。收益主要是：减少重复表达式和 unchecked cast、缩短变量作用域、让分支的类型前提直接可见。

优先文件和位置：

| 文件 | 代表位置 | 说明 |
| --- | --- | --- |
| `DataOptResult.java` | 215 | `ResponseData` 判断后立即强转返回 |
| `OperationLog.java` | 228 | `String` 判断后立即强转返回 |
| `MetaObjectServiceImpl.java` | 313、623、628、1037 | Map/List/JSONObject 判断后重复转换 |
| `TableStruct.java` | 127、129 | 嵌套 List/Map 判断和 unchecked cast |
| `InnerUserUnitFilterCompileEngine.java` | 105、174-228、300-735 | 21 处旧式检查，多处立即强转 |
| `HttpRespondData.java` | 90-180、280-314 | 15 处 JSON/Map/List 判断，可明显缩短代码 |
| `DictionaryMapUtils.java` | 150、194、219-234、259、470 | 10 处旧式检查，部分还伴随 raw type |
| `DataSetOptUtil.java` | 142-205、245、249 | 6 处 Collection/Map 判断 |
| `WrapUpResponseBodyReturnValueHandler.java` | 75、97、100、123、125 | 渲染结果判断后重复强转 |
| `ApplicationVersionManagerImpl.java` | 842、857、862 | String/JSONObject/JSONArray 分支 |
| `AssignmentOperation.java` | 114、116、125、128 | Map/Collection 递归处理 |

实施约束：

- 仅在原代码确实使用强转结果时引入变量；纯布尔判断不为了统一风格强行声明无用变量。
- 保持 raw type 行为不变；泛型清理要作为独立候选，不能借模式匹配顺便扩大类型假设。
- equals、序列化、反射代码中的判断要保留原有 null 和子类接受行为。
- 每个文件单独编译并运行相关测试后再进入下一批。

### 5.2 传统 switch 改为箭头 case 或表达式

约 43 处传统 switch 中，只有不存在有意 fall-through、标签变量跳转和复杂共享状态时才转换。

第一批候选：

- `RedisWriteOperation.java:76`：不同过期单位对应独立 Redis 调用；箭头 case 可消除 break 噪音。
- `TableIndexInfo.java:30`：索引类型分别构建 SQL；可按独立分支处理。
- `HttpRespondData.java:197`：字段名映射到布尔标志，适合箭头 case。
- `PersonalSettingController.java:243`：detail 映射到响应字段，适合箭头 case。
- `DatabaseConfig.java:96`：多个数据库类型共享分支，可用逗号合并 case 标签。
- `CertificateFilterAspect.java:90`：多个角色共享授权逻辑，可合并标签，但需先验证现有 fall-through 是否全部只是分组。

第二批、需更多测试的候选：

- `MetaObjectServiceImpl`、`MetadataQueryOperation`、`HttpServiceOperation`；
- `WriteSqlOperation`、`EsWriteOperation`；
- `CodeRepositoryUtil`、`CodeRepositoryCache`。

这些分支包含事务、IO、SQL 或外部调用。可以提升可读性，但不能只凭语法匹配批量转换。

### 5.3 数组构造器形式的 `Collection.toArray`

以下 7 处可以评估从 `toArray(new String[0])` 改为 `toArray(String[]::new)`：

- `WebSocketConfig.java:70`；
- `PlatformWebMvcConfigurer.java:45`；
- `TaskManagerOperation.java:180`；
- `ExcelExportOperation.java:128`、129、195、196。

JDK 11+ 的数组构造器重载能更直接表达目标类型，不依赖“长度为 0 的模板数组”习惯知识。数组内容、顺序和 null 元素保持不变。实施时仍需用测试确认第三方 API 没有依赖特定数组子类型。

### 5.4 `Matcher` 使用 `StringBuilder`

`TableStructManagerImpl.java:407` 使用局部 `StringBuffer` 配合 `Matcher.appendReplacement/appendTail`。JDK 9 起 Matcher 提供 StringBuilder 重载，可改为 `StringBuilder`：

- 变量只在方法内部使用，不需要 `StringBuffer` 的同步开销；
- 输出字符串和正则替换语义不变；
- 类型更符合项目其他字符串构建代码。

这是同时具有可读性和轻微效率收益的高置信候选。

## 6. B 类：先补测试或基准，再决定是否实施

### 6.1 `Collectors.toList()` 与 `Stream.toList()`

4 处 `Collectors.toList()` 位于：

- `ImMessageSenderImpl.java`：2 处；
- `ApiMetaDataServiceImpl.java`：2 处。

`Stream.toList()` 返回不可修改列表，而旧收集器通常返回可修改列表。即使当前方法没有修改结果，调用方仍可能修改或检查运行时类型。因此只能在调用链证明结果不被修改、API 没有承诺可变性后转换。可读性收益有限，不应作为第一批目标。

### 6.2 手工流复制改用 `transferTo/readAllBytes`

可评估的位置：

- `CheckFileOperation.java:276-282`：手工读入 ByteArrayOutputStream，可评估 `InputStream.readAllBytes()`；
- `ZipUnzipOperation.java:130`、149、188：可评估 `InputStream.transferTo()`；
- `JsonResultUtils.java:330`：手工向响应流复制；
- `UploadDownloadUtils.java:185`：完整流复制；
- `TaskSchedulers.java:206`：为了摘要计算构造 ByteArrayInputStream 后循环读取。

限制：

- `UploadDownloadUtils.java:160` 是限定长度的 Range 传输，不能用无界 `transferTo()` 替换。
- `JsonResultUtils` 和 `UploadDownloadUtils` 当前每个分块都 flush；删除分块 flush 可能提升吞吐，但会改变客户端首字节和异常时机，不属于严格等价修改。
- ZIP entry 的关闭顺序和错误恢复必须保持不变。
- `readAllBytes()` 的内存峰值和超大输入失败方式需要测试。

### 6.3 JDK 17 `HexFormat`

候选位置：

- `TaskSchedulers.java:209`；
- `EncryptOperation.java:150`。

可以评估用 `HexFormat.of().formatHex(bytes)` 替换 Apache Codec 的 `Hex.encodeHex`。默认输出均为小写十六进制，但仍需对空数组、符号字节、大小写和长度做特征测试。`TaskSchedulers` 还可以避免为内存字符串构造输入流，直接对相同字节计算摘要。

此候选减少中间对象和第三方 API 暴露，兼顾可读性和效率；字符集问题必须单独处理，不能顺便把默认 `getBytes()` 改为 UTF-8。

### 6.4 文本块

项目已有 66 个文本块分隔符，说明团队已接受该语法。剩余多行 SQL/JSON 字符串可以逐步评估，但文本块会处理公共缩进和结尾换行。只有对转换前后字符串做精确 `assertEquals` 后才能修改，尤其是 SQL、正则和协议文本。

### 6.5 匿名类改 lambda/方法引用

扫描到 51 个匿名类形态，主要集中在 JGit、数据库、文件和第三方回调代码。lambda 可能改变：

- `this` 的含义；
- 运行时类和序列化形式；
- 重载选择；
- checked exception 适配；
- 对象身份和反射结果。

因此不做批量替换。只处理单方法接口、没有 `this/super`、没有字段状态、没有序列化或反射依赖的局部回调。

## 7. C 类：当前不建议改动

### 7.1 record 和 sealed 类型

项目当前没有 record 或 sealed 声明。大量 PO/DTO 依赖 Lombok、JPA、Spring Bean、Fastjson2、无参构造器、setter 和 Java 序列化。改成 record 会改变 API、可变性、Bean 属性和序列化行为；sealed 会改变继承扩展性。严格等价目标下不引入。

### 7.2 集合工厂和不可变集合

项目已有 120 处 `List.of/Set.of/Map.of/copyOf`。不要把 `new ArrayList`、`Arrays.asList` 或 `Collectors.toList` 机械改成集合工厂，因为以下行为不同：

- 是否允许 null；
- 是否可修改；
- 与原数组是否共享内容；
- 重复键处理；
- 运行时类型和序列化形式。

新增集合工厂仅适合明确的常量集合和明确声明不可变返回值的 API。

### 7.3 `File` 全量迁移到 `Path`

59 处 `new File` 大量位于 JGit、压缩、上传下载和第三方库边界。第三方 API 本身要求 File 时，先转 Path 再转回 File 只会增加噪音。只有纯 JDK 文件操作且能证明符号链接、绝对路径、异常和权限行为等价时才局部迁移。

### 7.4 `Date/Calendar` 全量迁移到 `java.time`

传统日期格式类只在 `RunTaskJob` 扫描到 3 处，但整个项目公共模型广泛使用 `java.util.Date`。迁移会影响 JSON、JDBC、时区、精度和公共 API，不属于当前等价重构范围。

### 7.5 为现代化引入 Optional 或扩大 var

项目没有 Optional 用法，现有规范也明确偏向手工 null 判断。引入 Optional 会改变 API 或增加包装层。`var` 目前只有 9 处；除非初始化表达式已经完全说明类型且能减少噪音，否则显式类型通常更利于维护业务代码。

## 8. 缺陷和兼容性候选（不并入等价重构）

以下问题值得后续单独确认，但当前不能在“语义等价”名义下修改：

### 8.1 默认字符集依赖

扫描到多处无参数 `getBytes()` 或 `new String(bytes)`：

- `DefaultPasswordEncoder.java:57`、68；
- `TaskSchedulers.java:205`；
- `WriteObjectFileOperation.java:71`、75、79；
- `DecipherOperation.java:73`。

密码摘要、任务 MD5、文件内容和解密 JSON 都不应轻易依赖部署机器默认字符集。但显式改为 UTF-8 会改变非 UTF-8 环境的现有结果，必须作为兼容性修复单独评估和迁移数据。

### 8.2 `Files.readString(Path)` 的隐式 UTF-8

`ApplicationVersionManagerImpl` 多处使用无 charset 参数的 `Files.readString`。该 API 固定使用 UTF-8，不是平台默认字符集。需要确认导入/导出的历史文件是否保证 UTF-8；若不能保证，应通过格式约定或显式探测解决，不能简单改回默认编码。

### 8.3 每个分块 flush

`JsonResultUtils.java:332`、`UploadDownloadUtils.java:163/187` 每个读取块都会 flush。它可能降低大文件吞吐，但也影响流式响应时机。应通过下载、Range、断连和大文件基准测试决定，不能仅以“性能优化”删除。

### 8.4 unchecked 操作

干净编译明确提示 `DoApiController.java` 有 unchecked/unsafe 操作。该文件处理动态 Map/List/JSON，类型清理需要补充错误输入测试，避免把原有运行时 `ClassCastException` 时机无意改变。

## 9. 推荐实施批次

### 批次 0：先修复验证基础设施

- 让 202 个测试在 JDK 17 下正常运行；
- Maven Surefire 显式配置 Byte Buddy/Mockito agent，或在允许 attach 的 CI 环境运行；
- 建议显式配置 `maven.compiler.release=17`；
- 为后续 touched code 建立测试选择命令。

### 批次 1：低风险可读性

- `DataOptResult`、`OperationLog` 的模式匹配；
- `HttpRespondData`、`DataSetOptUtil` 的模式匹配；
- 7 处 `toArray(String[]::new)`；
- `TableStructManagerImpl` 的 StringBuilder Matcher 重载。

### 批次 2：集中消除重复强转

- `InnerUserUnitFilterCompileEngine`；
- `DictionaryMapUtils`；
- `MetaObjectServiceImpl`、`TableStruct`；
- `WrapUpResponseBodyReturnValueHandler`；
- `ApplicationVersionManagerImpl` 局部分支。

该批次需专门覆盖 raw Map/List、Fastjson2 对象和错误输入。

### 批次 3：传统 switch

- 先改无 fall-through、无共享副作用的简单分支；
- 再处理 SQL、IO、认证和外部调用分支；
- 每个 switch 转换前明确记录 null、default 和异常行为。

### 批次 4：效率候选

- `HexFormat` 和摘要中间对象消除；
- `readAllBytes/transferTo`；
- 响应流 flush 策略。

此批次必须有特征测试和代表性性能测量。没有数据支撑时，只能宣称代码更简洁，不能宣称性能提升。

## 10. 实施验收标准

每个批次必须满足：

1. JDK 17 干净编译成功，且不新增警告；
2. 202 个测试全部执行，不允许用跳过测试作为验收；
3. 为被修改的无覆盖代码先补特征测试；
4. 公共 API、JSON、SQL、文件内容和异常行为前后对比一致；
5. 不改变集合可变性、null、顺序、字符集、Locale 和时区行为；
6. 并发、事务、认证、缓存和网络代码不夹带语法之外的逻辑调整；
7. 明显逻辑错误使用独立补丁、独立测试和独立说明；
8. 每批规模小、可审查、可回滚。

## 11. 结论

项目已经在部分区域采用了 JDK 17 风格，当前最值得做的不是引入更多新概念，而是统一已有的成熟写法：模式匹配、清晰的 switch 分支、类型安全的数组转换和局部字符串构建。这些改造对维护收益最直接，语义风险也最低。

真正可能提高运行效率的候选主要集中在 IO 复制、分块 flush、摘要计算和中间对象消除，但它们都比纯语法重构更容易改变可观察行为，必须放在可读性批次之后，并用测试和测量证明。
