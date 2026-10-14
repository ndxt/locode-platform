# 文档整理结果与验证范围

完成日期：2026-10-14。整理基线：提交 `b9177d40d`。该提交先保存目录设计、清理规则、详细计划及归档运行Schema迁移，随后按计划逐领域整理。

## 整理结果

文档中心形成17个领域，每领域有README与唯一遗留入口；总体架构汇总功能/实现并链接领域真源。机器Schema、SQL、自动化模板/夹具、有效评测工具与测试输入迁入代码，普通说明不打包进服务。

逐文件处置覆盖基线2,158项（文档目录及后台docs/scripts，含9份ignored日志），未分类和未完成跨域交接均为0。9份ignored日志已逐字节核对存在于原受跟踪ZIP，不以不存在的Git日志原件作为回溯依据。

| 类型 | 结果 |
| --- | --- |
| 机器资产归位 | 209项迁入或归并到代码：运行/命令Schema、bootstrap/部署SQL、迁移工具、算子清单与AI描述、测试夹具/PDF、评测输入与工具 |
| 领域调整 | frontpage→frontend/page；metadata→resource；model-design→ontology；版本→application；业务助手从IM拆出；帮助→guides；宣传→product；环境/部署→operations |
| 过程材料 | 全部process文件已提炼、转遗留、迁代码或删除，空目录移除；无新archive/history副本 |
| 状态保真 | 公司/本机样例、B批次当期收口、strict全场景、业务案例交付及npm/部署各自独立；未知回执与禁止重放信息留backlog |
| 导航 | 根README、模块README、总体架构、包README/代码注释同步；新文档本地链接无缺失目标 |

清理减量的最终文件/Markdown/字节数见 [目录维护结果](documentation-structure.md#本轮整理结果)。上述209项属于资产归位，不能算作内容消除；Git历史继续保存被删过程原件，工作区减量不等于Git仓库体积同比下降。

## 本轮验证

| 范围 | 结果与边界 |
| --- | --- |
| 归档运行Schema先行迁移 | 原字节与classpath不变；Java归档63项通过；另一符号链接用例因Windows权限未完成验证 |
| 版本/迁移工作台 | S01 JS89断言、DDL约束23断言、请假准备8项、迁移工作台5组检查通过；没有执行真实迁移/审批 |
| 算子/前端Schema/PDF | 四源门禁通过；schema3,576项及实际构建PDF3项通过；共享PDF SHA保持 |
| DDE/workflow/ontology资产 | 17项Java通过、2项专库分支按条件跳过；场景Node10项、SemanticDetails7项通过；bootstrap+seed在隔离H2内存库执行成功 |
| Agent/Pilot夹具 | Java12项通过、2项现场观察按未设置属性跳过；16份冻结/Pilot JSON原字节保留、预期缺席文件保持 |
| Agent评测/历史工具 | Node30项及本体相关13项通过；严格TS/语法/格式检查通过；工具改为显式环境配置，未调用HTTP业务/模型 |
| 运维工具 | 镜像发布纯函数5项、rollout8项、readiness patch9项通过；没有登录registry/Kubernetes或发布 |
| 测试中心E2E | 2通过、1现有窄屏断言失败：800px断言隐藏主分隔线，当前CSS仅小于640px隐藏；未改业务样式/断言，登记frontend FE-02 |

Maven生产/测试源以JDK17编译。初次默认JDK8尝试的编译错误单列，不计代码测试失败；skipTests构建不计测试。以上是各定向窗口，不能累加宣传为全仓/全场景通过；长时middle-platform、真实业务模型调用和数据库/远端验收没有为文档整理启动。

## 运行与恢复边界

本轮没有Git拉取/同步/切分支、服务重启、数据库迁移、镜像或npm发布；当前服务继续使用已有制品。运行Schema源已归core/main/resources，后台bootstrap归background/main/resources，部署DDL/运维工具与自动化输入归代码。Maven资源处理和各加载测试已验证新路径，生产读取链与文档目录分离。

后台docs两篇纯说明收编到system/operations；scripts保留有效启动/部署/测试代码，README只指向运维入口。应用数据库中已发布工件、历史业务数据、用户会话和私有配置未随仓库示例迁移而改变。

后续代码或部署事项从各领域backlog恢复；历史证据用Git `b9177d40d:<原路径>`读取，必要私有现场材料按原任务归档获取。该历史材料不是重放成功/未知写入、修改用户数据或继续旧暂停功能任务的授权。
