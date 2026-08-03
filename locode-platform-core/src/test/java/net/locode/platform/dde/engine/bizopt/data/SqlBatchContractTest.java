package net.locode.platform.dde.engine.bizopt.data;

import com.alibaba.fastjson2.JSONArray;
import com.centit.support.common.ObjectException;
import org.junit.jupiter.api.Test;

import java.util.Map;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

class SqlBatchContractTest {

    @Test
    void sqlQueryRejectsWriteStatementsAndMultipleStatements() {
        assertThrows(ObjectException.class,
            () -> QuerySqlOperation.validateReadOnlySql("update t_user set name=:name"));
        assertThrows(ObjectException.class,
            () -> QuerySqlOperation.validateReadOnlySql("select * from t_user; delete from t_user"));
        assertThrows(ObjectException.class,
            () -> QuerySqlOperation.validateReadOnlySql("with changed as (select 1) update t_user set name='x'"));
        QuerySqlOperation.validateReadOnlySql("select 'update' as label from t_user");
    }

    @Test
    void sqlQueryRejectsConflictingOutputModes() {
        assertThrows(ObjectException.class,
            () -> QuerySqlOperation.validateOutputModes(true, false, true, false));
        assertThrows(ObjectException.class,
            () -> QuerySqlOperation.validateOutputModes(false, true, true, false));
        assertThrows(ObjectException.class,
            () -> QuerySqlOperation.validateOutputModes(false, false, false, true));
    }

    @Test
    void sqlQueryExtraFiltersAcceptFieldKeysButRejectSqlFragments() {
        QuerySqlOperation.validateExtraFilters(Map.of("status_eq", "active"));
        assertThrows(ObjectException.class,
            () -> QuerySqlOperation.validateExtraFilters(Map.of("status or 1=1", "active")));
    }

    @Test
    void sqlQueryExplicitLimitTrimsOnlyThePublishedRows() {
        JSONArray rows = JSONArray.of(1, 2, 3);

        boolean truncated = QuerySqlOperation.applyExplicitLimit(
            rows, new QuerySqlOperation.SqlReadOptions(-1, 2, -1));

        assertTrue(truncated);
        assertEquals(JSONArray.of(1, 2), rows);
    }

    @Test
    void sqlWriteBatchSizeKeepsTheExistingDefaultAndHasAnUpperBound() {
        assertEquals(1000, WriteSqlOperation.resolveBatchSize(1000));
        assertEquals(1, WriteSqlOperation.resolveBatchSize(1));
        assertThrows(ObjectException.class, () -> WriteSqlOperation.resolveBatchSize(0));
        assertThrows(ObjectException.class, () -> WriteSqlOperation.resolveBatchSize(10001));
    }
}
