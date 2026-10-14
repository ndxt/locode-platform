# 本体验证与复验

所属领域：ontology。状态：当前实现与契约。更新日期：2026-10-14。
代码核验：2026-10-14；文档清理基线 `b9177d40d`。

## 自动化资源

共享真源：[三份定义夹具](../../../locode-platform-core/src/test/resources/ontology/fixtures/)、[隔离业务统计oracle](../../../locode-platform-core/src/test/resources/ontology/acceptance/scenario.fixture.json)、[需求及回执](../../../locode-platform-core/src/test/resources/ontology/acceptance/)、[需求DOCX](../../../locode-platform-core/src/test/resources/ontology/source/oil-warehouse-mag.docx)。OntologyCloseoutTest/ManualTest及前端SemanticDetails读取同一真源。

工具：[core test/scripts/ontology](../../../locode-platform-core/src/test/scripts/ontology/)。离线node validate-ontology-acceptance-fixture.mjs及对应node --test覆盖金额/ID/孤儿明细/合法旅程/时区/异常/聚合去重，只证明oracle一致性，不调用业务。

Run-OntologyTests.ps1默认既有本体回归；-MySql要求ONTOLOGY_TEST_MYSQL_URL/USER/PASSWORD且URL必须专用test库；-Stage5显式启用共用DDE专库配置；-LiveSources要求ONTOLOGY_PILOT_READONLY_URL/USER/PASSWORD。HTTP验收使用ONTOLOGY_HTTP_BASE、ONTOLOGY_ADMIN_USERNAME/PASSWORD及D/A/B/U/M/O角色ONTOLOGY_<角色>_USERNAME/PASSWORD。私有注入，缺字段拒绝运行，不解析Markdown。

## 人工复核与不可重放条件

TestOnt01油品案例：数量两位小数、升、产品规格手填、申请人取会话身份、UserB审批且禁自审、通过只表单据通过不扣库存；领用用途手填必填非空白。最新批准模型文档a3db79f0f83b4ae99163cb354d858302位于/出库申请/GF-05-06需求变更。分开登录申请/审批人，办理URL带真实任务参数。

已有通过/驳回单据已终态，只读复核；清理不重新提交/发布/授权。自审探针曾临时替换申请人，先确认恢复；回滚探针保持未发布。HTTP写入及角色工具不属于清理验证，重开先核对checkpoint/实例/业务真实状态。

关联身份和SHA见 [交付证据](../../../locode-platform-core/src/test/resources/ontology/acceptance/ontology-delivery-evidence.json) 与approval-recovery等最小回执，target不是永久真源。门户/大明细/历史详情/收益限制见 [backlog](../backlog.md)。
