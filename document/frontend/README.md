# 前端宿主与编辑器

所属领域：frontend。状态：当前实现导航。问题报告专项更新与核验：2026-10-24；其他内容核验：2026-10-14。

本领域维护前端应用装配、编辑器宿主、插件协议、文件会话、跨包交互和性能边界。页面 Schema、ActionChain 与页面运行引擎见 [page](../page/README.md)；Gateway、工作流和 ER 插件的业务合同归各自领域。

建议依次阅读 [架构](Description/architecture.md)、[宿主与插件合同](Description/contracts.md)、[开发](Description/development.md)、[测试](Description/testing.md)。专项见 [属性条件](Description/setter-conditions.md)、[性能与内存](Description/performance.md)、[界面规则](Description/ui-guidelines.md)、[手机 Agent 残存服务](Description/mobile-agent.md)。未完成事项仅记在 [backlog](backlog.md)。

包内 API 与实现细节优先查 [前端 README](../../locode-www/README.md)、[schema](../../locode-www/packages/schema/README.md)、[engine](../../locode-www/packages/engine/README.md)、[editor-core](../../locode-www/packages/editor-core/README.md)、[editor-ui](../../locode-www/packages/editor-ui/README.md)、[插件协议](../../locode-www/packages/editor-plugins/api/README.md)。

已实施专项：[页面、接口、流程控制台问题页签设计与验收记录](process/editor-problems-design.md)。统一报告、定位和保存发布非阻断合同见 [宿主与插件合同](Description/contracts.md#页面接口流程的问题报告)。

AI 读取当前文件报告见 [按路径读取问题的方案与验收](process/ai-file-problems-design.md)。页面、接口、流程、表结构与本体均复用原报告，未打开时正常打开；本体来源为“校验与发布”。
