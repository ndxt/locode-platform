# 应用与版本验证

历史验收分为workspace组织P0–P7与原生版本S01–S15，分母和时间窗口分开。workspace组织的开发库切换、真实MySQL附件/来源/引用/回收往返已有证据，不能扩成所有角色和所有生产环境已验收。

## 原生版本当期范围

2026-10-03一期必要代表路径已完成：Restore明确null/LOB、草稿V1与正式V2、独立ZIP CREATE/REUSE/typed UPDATE、dirty拒绝/clean刷新、原receipt/Done、A/B四次只读允许/拒绝。S15仍PARTIAL，不称全一期交付。

历史Restore六类Java56项与前端61项为独立窗口；后续页面对象增强Java37类325项、MVC4项、Shell86项、MCP638通过/1 Windows跳过各自独立，不累计成全仓绿。页面对象追加增强已有本地测试，现场部署验证没有由代码检查自动补齐。

## 本轮资产归位检查

归档Schema原字节不变，原classpath位置不变；此前Java归档63项通过，另一个符号链接用例缺Windows权限。S01脚本89断言、DDL约束脚本23断言、请假prepare8项通过。准备夹具artifactDocumentsReady/runnable仍false，不能拿准备验证当业务可运行。

校验脚本位于 `core/src/test/scripts/project-version`，输入位于 `core/src/test/resources/project-version-v2`。运行真实Git/恢复/导入须使用独立目标与新授权，不重放 [backlog](../backlog.md) 中原成功/未知操作。
