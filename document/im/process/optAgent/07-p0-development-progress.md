# 07 P0 开发与验证记录

> 2026-09-16；持续开发分支 `codex/opt-agent`，基于 `d1866830c`。当前为首批实现，P0 整体未验收、未合入 master。

后续进展见 [第二批：契约保存与真实业务复验](./08-p0-contract-persistence.md)。下文的 67 项检查是首批证据，不代表第二批业务验收结果。

## 1. 本轮已完成

| 工作 | 实现与边界 |
| --- | --- |
| 分支规则 | 已写入 [开发计划 §1.1](./04-phased-delivery.md#11-分支与阶段合并规则已确认)；持续使用同一分支，阶段验收后普通合并，不逐阶段 squash |
| 可重复只读预检 | 新增 [p0-preflight.mjs](./scripts/p0-preflight.mjs)，从原测试文档读取凭据、从资源清单读取 ID；只做登录和 GET 元数据检查，不执行 DDE 业务、不发布工件、不改角色 |
| 目录授权统一 | 工具列表、详情、应用目录使用同一角色/租户/已发布且启用/未删除条件；无权和不可用 ID 返回拒绝，不泄露工具详情 |
| 分页及错误 | 默认 50、服务端最多 200 条；SQL 层分页；totalCount 为过滤条件下总数，不因 cursor 缩小；仅有后续页时返回 nextCursor；数据库异常明确报错 |
| 参数兼容及结构 | 支持规范 paramName、Gateway name/label/note、历史参数对象；保留 body、嵌套对象、数组和约束；缺少数组 items 时报告缺口，不再假定 string[] |
| 输入位置与效果 | full 的 `_meta.inputBindings` 记录参数位置；规范 requestBody 对应 `body`；显式 `x-agent.execution.effect=read/write` 可覆盖 HTTP 方法提示。历史方法提示仍不是授权或重试依据 |
| 用户确认的权限调整 | 用户已主动授予 UserB 全部接口访问权；资源清单和预检期望改为试点六个接口全部可见，未撤销或新增授权。禁止自审等业务守卫仍保留 |

接口兼容说明：详情新增可选 `topUnit/applicationId`。原浏览器仅传 ID 的调用可沿用登录会话租户；没有浏览器登录上下文的 token 调用方需显式传租户。此项不等同于已完成 Node Runtime 的可信身份委托。

## 2. 验证证据

### 自动化回归

使用 JDK 17，复用现有 JUnit 5/Mockito。SQL 测试采用隔离 H2，不修改 TestOnt01 业务表。

```powershell
mvn -o -pl locode-platform-core -am test '-Dtest=ApiMetaControllerTest,ApiMetaDataServiceImplTest,McpToolBuilderTest,ExtPropsSupportTest,ApiDocAssemblerTest' '-Dsurefire.failIfNoSpecifiedTests=false' '-DskipTests=false'
```

覆盖：角色、租户、应用、发布/禁用/删除状态，菜单授权与 API 授权区分，重复角色去重，分页及 200 条上限，错误与空结果区分，匿名/伪造用户头，旧参数兼容，嵌套结构、显式只读效果、空模块和 body 参数冲突。**5 个测试类共 31 项测试全部通过，无跳过项**；汇总见同目录验收证据文件。

### 真实 HTTP 只读复验

- 修改前：8080 服务，55 项检查中 19 项通过、36 项未通过；当时预检尚未加入角色回读及完整分页检查，UserB 采用调整前的期望。
- 修改后：使用单独的临时 18080 后端，加载本轮已编译 core/adaptor 类和既有后端依赖；保持 8080 服务运行。临时实例关闭流程定时任务、清理任务及 Quartz 自动启动。
- 按用户确认后的权限矩阵，**67 项中 55 项通过、12 项未通过**。两轮检查范围不同，不能直接据此计算通过率提升。
- 新代码已实测阻断无权、跨租户、应用不匹配和未发布工具详情；A/B/U 的试点列表与最新授权期望一致，有界分页通过。
- 剩余 12 项全部是工件契约缺口：A/B 保存接口的明细结构、六个接口输出结构（部分接口在 A/B 身份下重复检查），以及审批详情的 POST 只读效果声明。未通过项没有改为跳过或通过。
- 后端基础版本来自当前 checkout，但代码包含工作区修改；预检中的 sourceCommit 不表示已部署同名 Git 提交。该临时实例只用于元数据验证，不能作为 Node 身份链或业务写入验收。

本机原始报告在 `locode-platform-core/target/opt-agent-p0-preflight-baseline.json`、`opt-agent-p0-preflight.json`；不保存密码、令牌、完整登录正文或业务明细。版本化摘要见 [首批证据](./acceptance/p0-catalog-2026-09-16.json)。

## 3. 本轮明确保留的未完成项

| 下一项 | 关闭条件 |
| --- | --- |
| 六个工件契约补齐 | 用正式元数据维护路径补请求/响应、明细、成功判断及 effect；检查 Gateway 再保存/发布后仍保留契约；真实请求/响应核验通过 |
| 工具契约版本及执行限制 | 定义摘要覆盖执行定义、契约及发布状态；助手能力范围和限额配置可验证；缺少关键契约的工具不进入业务写模式 |
| Node 可信身份 | 业务会话绑定真实用户/租户/应用，DDE 凭据正确传递；伪造身份头与 anonymous 业务会话被拒绝；补完整链路验证 |
| 导航和最小交互契约 | 三页业务用途/参数映射、当前 UserB 待办解析；冻结 Surface/Action/Result |
| 写操作查证 | 保存草稿幂等/超时查证方案、授权结果读取；当前不自动重试非幂等新建 |
| 统计准备 | 确认本人申请单数/申请量口径，补三个统计 API 及固定样本；全接口访问不等于全单位数据范围 |

这批代码解决了已有可复现问题，但未满足原 P0 的全部退出条件，因此不合入 master、不开放新的助手业务写入口。后续继续在 `codex/opt-agent` 完成上述工作。

## 4. 复验命令与环境说明

```powershell
node document/im/process/optAgent/scripts/p0-preflight.mjs --help
# 默认访问8080；只有部署本轮修复后，才能用它验证新行为。
$env:OPT_AGENT_HTTP_BASE = 'http://127.0.0.1:18080/apis'
node document/im/process/optAgent/scripts/p0-preflight.mjs
```

临时实例在本轮复验后停止，18080 不是长期部署入口。预检登录会建立独立认证会话，固定 loginSource 为 `web-opt-agent-p0-preflight`；普通业务调用、角色调整和旧审批样本的办理不在脚本中。

本轮发现权限编辑器文件存在其他工作产生的修改，已保留；本记录不将其计入业务助手交付范围。
