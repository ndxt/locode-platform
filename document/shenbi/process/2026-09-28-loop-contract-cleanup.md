# 循环契约旧字段删除（CONTRACT-2）

`BizOptFlowImpl` 仅从 `loopObject` 读取 forEach / traverseTree 的遍历对象。
原 Gateway 契约却同时提供 `source`，前端 backend-flow 与后端 WorkspaceGatewayCodec
双向复制两个字段，导致新增工件也携带重复配置。本批直接删除旧属性和双向别名，不增加迁移代码。

同步更新 canonical 契约、算子参数 fixture、技能参考、配置面板测试与前后端共用编解码 fixture。
共用 fixture 的七处循环配置只保留 `loopObject`，现有往返测试核对输出不会重新生成旧字段。
图连线的 `source` 是独立的正式字段，不受本批影响。没有批量改写已有业务工件。

验证：

- Schema 21 文件、3492/3492；Gateway 27 文件、206/206，通过。
- Schema 与 Gateway 类型检查通过。
- JDK 17 下 `WorkspaceGatewayCodecTest` 6/6，未跳过。
- `pnpm dde:operators:check` 四源检查通过；`pnpm skills:check-contracts` 342份参考内容一致。
- 回归发现已有 Model/Modal 键快照遗漏 `loadingVariant` / `centered`，按已存在的源码与契约
  补齐两行，没有更改运行行为或放松断言。

测试命令的第一轮 `pnpm ... test -- <file>` 实际运行了全包；后续显式运行完整包并通过。
首轮 Maven 被根 POM 的 `skipTests=true` 跳过，仅证明编译；使用
`-DskipTests=false -Dmaven.test.skip=false` 重跑后才作为六项测试证据。
Maven 默认 Java 8 的问题通过当前命令的 JAVA_HOME 指向已安装 JDK 17 解决，没有修改系统设置。

本批未重启服务；同步过远端后若需重启，仍必须执行 AGENTS.md 的 core/backend 重建与
前端 frozen-lockfile 安装流程。其他旧别名、安装器迁移逻辑和真实模型评测继续保留在待办。
