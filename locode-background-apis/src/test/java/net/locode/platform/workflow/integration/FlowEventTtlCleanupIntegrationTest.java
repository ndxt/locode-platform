package net.locode.platform.workflow.integration;

import net.locode.platform.config.IdePlatformApplication;
import net.locode.platform.workflow.dao.FlowEventDao;
import net.locode.platform.workflow.po.FlowEventInfo;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.test.context.ActiveProfiles;

import java.util.Date;

import static org.junit.jupiter.api.Assertions.assertEquals;

/**
 * R-D1 事件 TTL 清理的 H2 回归：终态行（S/F/E）按保留期删除，
 * 未到期行、待处理（N）与处理中（P）行不删。
 */
@SpringBootTest(classes = IdePlatformApplication.class)
@ActiveProfiles("test")
class FlowEventTtlCleanupIntegrationTest {

    @Autowired
    private FlowEventDao flowEventDao;

    @Test
    void deleteTerminalEventsBeforeRemovesOnlyExpiredTerminalRows() {
        Date expired = new Date(System.currentTimeMillis() - 100L * 24 * 3600 * 1000);
        saveEvent("ttl-evt-S", "S", expired);
        saveEvent("ttl-evt-F", "F", expired);
        saveEvent("ttl-evt-E", "E", expired);
        saveEvent("ttl-evt-S-new", "S", new Date());
        saveEvent("ttl-evt-N", "N", expired);
        saveEvent("ttl-evt-P", "P", expired);

        int deleted = flowEventDao.deleteTerminalEventsBefore(
            new Date(System.currentTimeMillis() - 90L * 24 * 3600 * 1000), 100);

        assertEquals(3, deleted, "仅过期的终态行（S/F/E）被删除");
        assertEquals(null, flowEventDao.getObjectById("ttl-evt-S"));
        assertEquals(null, flowEventDao.getObjectById("ttl-evt-F"));
        assertEquals(null, flowEventDao.getObjectById("ttl-evt-E"));
        // 未到期终态、待处理与处理中行保留
        assertEquals("S", flowEventDao.getObjectById("ttl-evt-S-new").getOptState());
        assertEquals("N", flowEventDao.getObjectById("ttl-evt-N").getOptState());
        assertEquals("P", flowEventDao.getObjectById("ttl-evt-P").getOptState());
    }

    @org.junit.jupiter.api.AfterEach
    void cleanUp() {
        // 防止测试数据污染同库的其他事件用例（recoverStaleClaims 会扫全表 P 态行）
        for (String id : new String[]{"ttl-evt-S-new", "ttl-evt-N", "ttl-evt-P"}) {
            FlowEventInfo left = flowEventDao.getObjectById(id);
            if (left != null) {
                flowEventDao.deleteObject(left);
            }
        }
    }

    private void saveEvent(String id, String optState, Date optTime) {
        FlowEventInfo event = new FlowEventInfo();
        event.setFlowEventId(id);
        event.setFlowInstId("ttl-flow-1");
        event.setEventName("ttl");
        event.setOptState(optState);
        event.setOptTime(optTime);
        flowEventDao.saveNewObject(event);
    }

}
