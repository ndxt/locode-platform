# 导入保留项统计分类验收

日期：2026-10-29。范围：将界面中的“保留目标”拆成三类汇总及可展开明细，不修改实际导入规则。

## 展示合同

预检、操作结果与完成会话共用服务端 `retention` 分类：

| 分类 | 本次 TestOnt02 → TestImport01 的对象 | 数量 |
| --- | --- | ---: |
| 保留目标配置 | 应用定义、workspace 容器、通用模块 | 3 |
| 绑定已有资源 | H2 数据库服务、public 角色 | 2 |
| 仅作来源上下文 | 应用资源关联、正式本体辅助记录 | 2 |

默认只显示数量，展开后显示冻结来源名称、完整原生身份、原因，以及存在的真实目标绑定。正常保留规则无需逐项确认。对应的普通 INFO 提示由分类明细承接，不重复铺陈；其他 INFO、WARN、ERROR 保持原有可见性和执行语义。

完整明细保存在已有会话规划中；操作回执仅保存三类计数和经过核对的会话 ID，继续遵守 RESULT_JSON 的 256 KiB 上限。回执展开时通过现有会话读取命令加载明细，核对操作 ID，读取失败可重试。未增加表、迁移或历史兼容代码，内部 `KEEP_TARGET` 决策、冻结指纹和身份映射均未改变。

## 自动检查

后台命令：

```powershell
mvn -o -pl locode-platform-core '-DskipTests=false' '-Dtest=ProjectImportRetentionReportTest,ProjectImportPlanManagerTest,ProjectImportConvertedContentPlanTest,ProjectImportApplyManagerH2Test,ProjectImportSessionStagesH2Test,ApplicationVersionOperationManagerTest' test -B
```

结果：68 项通过，失败、错误、跳过均为 0；2026-10-29 09:59:53（北京时间）结束。覆盖三分类 3/2/2、无实际绑定的资源不标为已绑定、非 KEEP_TARGET 动作不计入、1 万项的回执摘要大小，以及预检、应用、幂等重放和缺失源包时的会话报告一致性。测试日志位于 `locode-platform-core/target/surefire-reports/` 的对应六个报告。

前端 86 个不同用例通过：工作台 44、诊断 7、保留项组件 8、导入会话 24、结构分类 3。工作台/诊断首轮 50/51 通过，新增回执测试将已有会话自动回读误计为明细加载，校正为相对调用次数断言后，10:10:15 定向重跑通过；未修改业务代码来适应断言。组件/会话/分类 35 项于 10:04:19 开始运行，51.06 秒通过。两个前端包类型检查、修改文件格式和差异检查通过。

```powershell
pnpm --filter @shenbi/preview test src/project-version-workbench.test.tsx src/project-version-diagnostics.test.tsx --maxWorkers=1 --testTimeout=15000
pnpm --filter @shenbi/preview test src/project-import-retention.test.tsx src/project-import-session.test.tsx src/project-import-review.test.tsx
pnpm --filter @shenbi/preview test src/project-version-workbench.test.tsx -t 'uses the same explicit retention' --maxWorkers=1 --testTimeout=15000
pnpm --filter @shenbi/editor-plugin-app-settings type-check
pnpm --filter @shenbi/preview type-check
```

## 构建与服务

先核对并停止旧 8080 后台，依次运行 core/reactor install 与 API package（均带 `-o -DskipTests -Dmaven.jar.forceCreation=true -B`），分别于 10:03:19、10:04:43 成功。按默认公司配置启动 API，PID 8252；5173、3100、8890 原前端服务保持运行，未启动定时任务代理。执行 `pnpm install --frozen-lockfile` 成功，57 个 workspace 已同步。打包跳过测试不计入上述测试结果。

## Computer-use 界面复验

复用前次真实导出的 TestOnt02 全量包，在 TestImport01 创建会话 `TNKf-QgcTBmv6xGrR1qzkQ`。准备操作 `fSAS_oHVRKOE9W1CiDJS2w` 已完成，核验已有三张物理表及元数据，没有重新执行 DDL。

预检显示新增 0、更新 0、复用 105、明确跳过 0；三类分别为 3、2、2，默认折叠。展开核实了全部七项名称/原键/原因及真实绑定，两个流程版本风险警告仍可见，已被分类解释的普通 INFO 不再重复出现。证据：[摘要截图](assets/2026-10-29-import-retention/preflight-summary.jpg)、[摘要文字](assets/2026-10-29-import-retention/preflight-summary.txt)、[七项明细](assets/2026-10-29-import-retention/preflight-details.txt)。

内容操作 `4esoo0S4S2WuorBmVVNfRQ` 显示“已完成”“原回执已核对，项目内容无变化”，仍为复用 105、其余新增/更新/跳过均为 0，分类 3/2/2。完成会话也显示同样分类。顶端轻量回执首次展开显示“正在读取分类明细”，随后取得原操作的七项明细；其余分类展开复用该报告。证据：[完成摘要截图](assets/2026-10-29-import-retention/completed-summary.jpg)、[完成界面文字](assets/2026-10-29-import-retention/completed-summary.txt)、[回执展开明细](assets/2026-10-29-import-retention/receipt-details.txt)。

执行期间遇到文件选择等待及开发热更新重置页面，刷新后通过同一持久会话继续，没有重新创建或重放设计操作。本次没有执行新的DDL或领域发布，不将部分核验说明解释为业务运行已验证。最终审查将原因中的“数据库服务”泛化为“服务资源”，覆盖非数据库服务；10:29:47 定向回归该集成用例通过（23.59 秒，其余43项按过滤条件未执行，不重复计入总数），随后在完成回执实测重新读取更新后的七项说明。[最终默认汇总界面](assets/2026-10-29-import-retention/final-summary.jpg)保留原操作身份和3/2/2统计。
