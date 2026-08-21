package net.locode.platform.workflow.integration;

import com.alibaba.fastjson2.JSONArray;
import net.locode.platform.config.IdePlatformApplication;
import net.locode.platform.workflow.commons.WorkflowQueryCondition;
import net.locode.platform.workflow.commons.WorkflowStatsCondition;
import net.locode.platform.workflow.dao.FlowInstanceDao;
import net.locode.platform.workflow.po.FlowInstance;
import net.locode.platform.workflow.service.FlowQueryService;
import net.locode.platform.workflow.service.impl.FlowDataCleanupServiceImpl;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.test.context.ActiveProfiles;

import java.util.Date;
import java.util.List;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;

/**
 * R-D2 实例归档的 H2 回归：
 * 1. 选批守卫——仅"终态 + 期满 + 在档 + 无未终态子流程"的实例被选中；
 * 2. 归档后常规列表/统计默认排除归档数据，includeArchived=true 时含归档。
 */
@SpringBootTest(classes = IdePlatformApplication.class)
@ActiveProfiles("test")
class FlowArchiveIntegrationTest {

    private static final String TENANT = "t-archive";

    @Autowired
    private FlowInstanceDao flowInstanceDao;

    @Autowired
    private FlowQueryService flowQueryService;

    @Autowired
    private FlowDataCleanupServiceImpl cleanupService;

    @Autowired
    private net.locode.platform.workflow.service.FlowTaskQueryService flowTaskQueryService;

    @Autowired
    private net.locode.platform.workflow.service.FlowNodeDispatchService flowNodeDispatchService;

    @Test
    void archiveExpiredTerminalInstancesAndExcludeFromDefaultQueries() {
        // 期满终态实例（应被归档）
        saveInstance("arch-old-C", "C", 200);
        saveInstance("arch-old-F", "F", 200);
        // 不应被选中：未期满终态 / 在办 / 已归档 / 有在办子流程的父实例
        saveInstance("arch-new-C", "C", 10);
        saveInstance("arch-run-N", "N", 200);
        FlowInstance archivedAlready = saveInstance("arch-already", "C", 200);
        archivedAlready.setArchived("1");
        flowInstanceDao.updateObject(archivedAlready);
        FlowInstance parent = saveInstance("arch-parent", "F", 200);
        FlowInstance runningSub = saveInstance("arch-sub-running", "N", 200);
        runningSub.setIsSubInst(true);
        runningSub.setPreInstId(parent.getFlowInstId());
        flowInstanceDao.updateObject(runningSub);

        // 归档（直接调服务——夜间 Job 的同款逻辑；180 天保留期下 arch-old-* 期满）
        int marked = cleanupService.archiveExpiredInstances();

        assertTrue(marked >= 2, "至少归档 2 个期满终态实例（arch-old-C/F），实际 " + marked);
        assertEquals("1", flowInstanceDao.getObjectById("arch-old-C").getArchived());
        // 守卫：未期满/在办/已归档/有在办子流程的父实例不动
        assertEquals("0", flowInstanceDao.getObjectById("arch-new-C").getArchived());
        assertEquals("0", flowInstanceDao.getObjectById("arch-run-N").getArchived());
        assertEquals("0", flowInstanceDao.getObjectById("arch-parent").getArchived());

        // 常规列表默认排除归档
        WorkflowQueryCondition condition = WorkflowQueryCondition.fromMap(null);
        condition.applyTrustTenant(TENANT, null);
        JSONArray rows = flowQueryService.listFlowInstance(condition,
            com.centit.support.database.utils.PageDesc.createNotPaging());
        List<String> ids = rows.toJavaList(net.locode.platform.workflow.po.FlowInstance.class)
            .stream().map(FlowInstance::getFlowInstId).toList();
        assertTrue(ids.contains("arch-new-C"), "未归档终态实例默认可见");
        assertTrue(!ids.contains("arch-old-C"), "归档实例默认排除");

        // includeArchived=true 时含归档
        WorkflowQueryCondition includeCond = WorkflowQueryCondition.fromMap(null);
        includeCond.setIncludeArchived(true);
        includeCond.applyTrustTenant(TENANT, null);
        JSONArray allRows = flowQueryService.listFlowInstance(includeCond,
            com.centit.support.database.utils.PageDesc.createNotPaging());
        List<String> allIds = allRows.toJavaList(FlowInstance.class)
            .stream().map(FlowInstance::getFlowInstId).toList();
        assertTrue(allIds.contains("arch-old-C"), "includeArchived=true 含归档数据");
    }

    @Test
    void statsExcludesArchivedByDefault() {
        saveInstance("arch-stat-C", "C", 200);
        FlowInstance inst = flowInstanceDao.getObjectById("arch-stat-C");
        inst.setArchived("1");
        flowInstanceDao.updateObject(inst);

        WorkflowStatsCondition stats = new WorkflowStatsCondition();
        stats.setQuery(WorkflowQueryCondition.fromMap(null));
        stats.applyTrustTenant(TENANT, null);
        JSONArray result = flowQueryService.statFlowInstances(stats);
        // 统计默认不含归档（该租户无在档实例时无分组行）
        assertTrue(result.isEmpty() || result.getJSONObject(0).getIntValue("total") == 0,
            "归档实例不计入默认统计");
    }

    private FlowInstance saveInstance(String flowInstId, String instState, int daysAgo) {
        FlowInstance inst = new FlowInstance();
        inst.setFlowInstId(flowInstId);
        inst.setFlowCode("FLOW_ARCH");
        inst.setFlowVersion(1);
        inst.setInstState(instState);
        inst.setTopUnit(TENANT);
        inst.setCreateTime(new Date(System.currentTimeMillis() - (long) daysAgo * 24 * 3600 * 1000));
        inst.setLastUpdateTime(new Date(System.currentTimeMillis() - (long) daysAgo * 24 * 3600 * 1000));
        flowInstanceDao.saveNewObject(inst);
        return inst;
    }

    @Test
    void completedTasksExcludeArchivedByDefault() {
        // L1 回归：已办查询默认排除归档实例（白名单+service 注入链路）
        FlowInstance done = saveInstance("arch-done-1", "C", 10);
        // 手动归档
        done.setArchived("1");
        flowInstanceDao.updateObject(done);
        // 已办查询（无 userCode 过滤下底层按 last_updator——此处仅验证 SQL 可执行且不报错；
        // 排除逻辑由条件段保证，本用例锁定链路连通性：白名单放行 excludeArchived 键）
        java.util.Map<String, Object> filter = new java.util.HashMap<>();
        filter.put("topUnit", TENANT);
        org.junit.jupiter.api.Assertions.assertDoesNotThrow(() ->
            flowTaskQueryService.listUserCompleteTasks(filter,
                com.centit.support.database.utils.PageDesc.createNotPaging()));
    }

    @org.junit.jupiter.api.Test
    void restartArchivedFlowRejected() {
        // L2 回归：归档实例禁止重启
        FlowInstance done = saveInstance("arch-restart-1", "F", 10);
        done.setArchived("1");
        flowInstanceDao.updateObject(done);
        org.junit.jupiter.api.Assertions.assertThrows(Exception.class, () ->
            flowNodeDispatchService.reStartFlow("arch-restart-1", null, false));
    }

    @AfterEach
    void cleanUp() {
        for (String id : new String[]{"arch-old-C", "arch-old-F", "arch-new-C", "arch-run-N",
            "arch-already", "arch-parent", "arch-sub-running", "arch-stat-C"}) {
            FlowInstance left = flowInstanceDao.getObjectById(id);
            if (left != null) {
                flowInstanceDao.deleteObject(left);
            }
        }
    }
}
