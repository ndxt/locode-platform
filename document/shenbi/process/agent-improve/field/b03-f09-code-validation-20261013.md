# B03/F09 原生归属、测试正文与发布合同修复验证

日期：2026-10-13。工作树基线 `abfda11dc`。本记录是部署前代码检查，实际第一次 F09 2/4 失败及后续现场验证分别保留，不以单元测试替代现场结果。

## 改动

- MCP 普通文档传递并冻结显式 moduleId，验证实际模块属于当前应用；复制/重命名沿用原生模块。
- workspace 普通文档新建校验模块应用，现有归属不可变；声明其它应用在覆盖 applicationId 前拒绝。
- 稀疏 API/page/flow 引用水合原生名称、身份和模块。保存 API/page 用例克隆原生 draft，仅替换 tests；运行结果持久化继续使用原生 CAS，避免图转换重写名称或其它字段。
- POST/PUT 开发调用从原生 published/draft 的 extProps 读取契约。精确 GET `/dde/info/published/{id}` 返回真实已发布对象，并校验引用、当前活动应用、发布租户及当前成员开发权限。PAT 不开放 `/dde/meta` 或 `/dde/meta/mcp-tools`，published 子树不允许其它方法或附加路径。
- 四个 Stage5 源文件固定 LF，工作树源码与原 Git blob 字节保持一致；原始 gold/hash 不变。

## 实际检查

所有 Java 命令显式使用 `C:/Program Files/Eclipse Adoptium/jdk-17.0.18.8-hotspot`，并显式 `-DskipTests=false`。

| 检查 | 实际结果 | 范围/日志 |
| --- | --- | --- |
| 文档/本体相关 9 个类 | 69 总计，67 通过，2 MySQL 跳过 | `locode-b03-java-retest-20261013-0348.log`（本机 TEMP） |
| 新 WorkspaceDocumentModuleH2Test | 13/13 | 已包含于上一行，不重复累加 |
| OntologyStage5IntegrationTest 修正 LF 后重验 | 2 总计，1 通过，1 MySQL 跳过 | `locode-stage5-lf-retest-20261013.log`（本机 TEMP） |
| 发布合同/资源身份/PAT/角色/回收/发布 6 个类 | 78/78，无跳过 | `locode-f09-java-contract-retest-20261013.log`（本机 TEMP） |
| 新 PublishedApiContractControllerH2Test | 16/16 | 已包含于上一行，真实 H2 manager/MockMvc/授权链 |
| MCP 最终全量 `pnpm test` | 920 总计，919 通过，1 跳过，0 失败 | `locode-exact-native-identity-mcp-20261013.log`（本机 TEMP） |
| 新 artifactNativeIdentity/gatewayDeveloperContract | 28/28、18/18 | 已包含于 MCP 全量，不重复累加 |
| MCP TypeScript noEmit / Prettier / git diff --check | exit 0 | 受影响包源码与测试 |
| `pnpm --filter @local/claude-code-agent-locode-mcp build` | exit 0 | 根代理在最终 gateway 修复后重新构建当前本地 stdio dist |

早期发布合同测试误以为错误响应 data 为 null，实际 BaseController 返回 originMessage；测试已按原生 wire 改为业务 code 非零且不泄露原生 optApiId/extProps。生产错误包装未被修改。首次 76/78 失败日志保留，不冒充通过。

独立审查发现 native helper 在身份字段缺失时仍会进入转换，已改为原生 ID 和 applicationId 必须精确相等，在名称/正文转换之前拒绝。新增九项覆盖缺失 ID/应用及带空白 ID；旧模拟原生 DTO 补齐应用字段，原断言不放宽。此前 911 项结果是中间检查，最终 920 项覆盖该收敛修复。

## 现场边界

首次部署实际暴露循环依赖，构建成功不是启动成功。现只在文档管理器注入 `ProjectWriteTargetResolver` 处加 `@Lazy`，不改全局 Spring 循环开关。新增 `WorkspaceDocumentDependencyStartupTest` 用真实三服务、`allowCircularReferences=false`、实际事务代理和 H2 DAO，两种注册次序 **2/2** 通过；该启动链实际创建正确模块文档，并拒绝 foreign/missing 模块且零写。与上述文档/本体/Stage5 11 类联合重验 **73 总计、70 通过、3 MySQL 跳过、零失败**，日志 `locode-b03-startup-tests-20261013.log`。这是重新运行的相关组，不能与此前 69/Stage5 结果重复累加。实际重新部署另记。

UserD 申请人角色加入与刷新后本人列表读取已经独立记录。B03 空设计文档尚未创建，F09 修复后的四用例尚未重跑；后台部署与保护接口验证另记。没有 provider 请求、3100 重启、成功 CREATE 写入、DDL 或 Bubble MCP 扩展。独立 UserB 登录和真实模型分支仍待原外部条件。
