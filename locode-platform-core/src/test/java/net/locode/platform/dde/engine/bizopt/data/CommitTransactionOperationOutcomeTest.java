package net.locode.platform.dde.engine.bizopt.data;

import com.alibaba.fastjson2.JSONObject;
import net.locode.platform.dde.model.BizModel;
import net.locode.platform.dde.model.DataOptContext;
import net.locode.platform.dde.model.OptNode;
import net.locode.platform.framework.common.ResponseData;
import net.locode.platform.resource.po.DataService;
import net.locode.platform.resource.service.MetaDataCache;
import net.locode.platform.resource.transaction.AbstractDBConnectPools;
import net.locode.platform.resource.transaction.AbstractSourceConnectThreadHolder;
import net.locode.platform.resource.transaction.TransactionOutcomeException;
import net.locode.platform.resource.transaction.TransactionScope;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.Test;
import org.springframework.test.util.ReflectionTestUtils;

import java.lang.reflect.Field;
import java.lang.reflect.InvocationTargetException;
import java.lang.reflect.Proxy;
import java.sql.Connection;
import java.sql.SQLException;
import java.util.List;
import java.util.Map;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

class CommitTransactionOperationOutcomeTest {

    @AfterEach
    void cleanup() {
        AbstractDBConnectPools.closeAllDataSources();
    }

    @Test
    void listCommitWithoutAnActiveConnectionIsNotReportedAsSuccess() {
        DataService service = h2Service("dde-fix-no-active");
        MetaDataCache cache = mock(MetaDataCache.class);
        when(cache.getDataService(service.getServiceId())).thenReturn(service);
        CommitTransactionOperation operation = new CommitTransactionOperation();
        ReflectionTestUtils.setField(operation, "metaDataCache", cache);

        TransactionOutcomeException exception = assertThrows(TransactionOutcomeException.class,
            () -> operation.runOpt(new BizModel(), node("list", List.of(service.getServiceId())),
                new DataOptContext(java.util.Locale.CHINA)));

        assertEquals("NO_ACTIVE_TRANSACTION", exception.getOutcome().getStatus());
        assertTrue(exception.getOutcome().getAttemptedResources()
            .contains(service.getServiceId()));
    }

    @Test
    void listCommitFailureContainsInDoubtAndCommittedResources() throws Exception {
        DataService ok = h2Service("dde-fix-commit-ok");
        DataService failed = h2Service("dde-fix-commit-failed");
        MetaDataCache cache = mock(MetaDataCache.class);
        when(cache.getDataService(ok.getServiceId())).thenReturn(ok);
        when(cache.getDataService(failed.getServiceId())).thenReturn(failed);
        CommitTransactionOperation operation = new CommitTransactionOperation();
        ReflectionTestUtils.setField(operation, "metaDataCache", cache);

        TransactionScope scope = AbstractSourceConnectThreadHolder.beginScope();
        Connection okConnection = AbstractSourceConnectThreadHolder.fetchConnect(ok);
        Connection failedDelegate = AbstractSourceConnectThreadHolder.fetchConnect(failed);
        replaceConnection(failed.getDatabaseCode(), failingCommitConnection(failedDelegate));
        try {
            TransactionOutcomeException exception = assertThrows(TransactionOutcomeException.class,
                () -> operation.runOpt(new BizModel(), node("list",
                    List.of(ok.getServiceId(), failed.getServiceId())),
                    new DataOptContext(java.util.Locale.CHINA)));

            assertTrue(exception.getOutcome().getStatus().equals("PARTIALLY_COMMITTED")
                || exception.getOutcome().getStatus().equals("COMMIT_FAILED"));
            assertFalse(exception.getOutcome().getAttemptedResources().isEmpty());
            assertFalse(exception.getOutcome().getInDoubtResources().isEmpty());
            assertTrue(exception.getOutcome().getCommittedResources().isEmpty()
                || exception.getOutcome().getCommittedResources().contains(ok.getDatabaseCode()));
        } finally {
            scope.rollback(null);
            scope.close();
        }
        assertNotNull(okConnection);
    }

    private static OptNode node(String databaseType, List<String> codes) {
        JSONObject params = new JSONObject();
        params.put("optType", "commit");
        params.put("databaseType", databaseType);
        params.put("databaseCodes", codes);
        return new OptNode(JSONObject.of("id", "commit", "type", "commit",
            "callParams", params));
    }

    private static DataService h2Service(String id) {
        DataService service = new DataService();
        service.setServiceId(id);
        service.setServiceName(id);
        service.setServiceType(DataService.TYPE_DATABASE);
        service.setServiceUrl("jdbc:h2:mem:" + id + ";DB_CLOSE_DELAY=-1");
        service.setUsername("sa");
        service.setPassword("");
        service.setExtProps(JSONObject.of("minIdle", 0, "maxActive", 2,
            "connectionTimeout", 500));
        return service;
    }

    private static Connection failingCommitConnection(Connection delegate) {
        return (Connection) Proxy.newProxyInstance(
            CommitTransactionOperationOutcomeTest.class.getClassLoader(),
            new Class[]{Connection.class}, (proxy, method, args) -> {
                if ("commit".equals(method.getName())) {
                    throw new SQLException("injected list commit failure");
                }
                try {
                    return method.invoke(delegate, args);
                } catch (InvocationTargetException exception) {
                    throw exception.getCause();
                }
            });
    }

    @SuppressWarnings("unchecked")
    private static void replaceConnection(String serviceId, Connection connection) throws Exception {
        Field threadLocalField = AbstractSourceConnectThreadHolder.class.getDeclaredField("threadLocal");
        threadLocalField.setAccessible(true);
        Object threadLocal = threadLocalField.get(null);
        java.lang.reflect.Method peek = threadLocal.getClass().getDeclaredMethod("peek");
        peek.setAccessible(true);
        Object wrapper = peek.invoke(threadLocal);
        Field poolField = wrapper.getClass().getDeclaredField("connectPools");
        poolField.setAccessible(true);
        Map<String, Object> resources = (Map<String, Object>) poolField.get(wrapper);
        resources.put("D:" + serviceId, connection);
    }
}
