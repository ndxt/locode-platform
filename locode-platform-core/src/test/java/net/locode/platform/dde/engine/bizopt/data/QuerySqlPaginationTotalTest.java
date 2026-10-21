package net.locode.platform.dde.engine.bizopt.data;

import com.alibaba.fastjson2.JSONArray;
import com.alibaba.fastjson2.JSONObject;
import com.centit.support.database.utils.DBType;
import com.centit.support.database.utils.PageDesc;
import net.locode.platform.dde.model.BizModel;
import net.locode.platform.dde.model.DataOptContext;
import net.locode.platform.dde.model.OptNode;
import net.locode.platform.resource.po.DataService;
import net.locode.platform.resource.service.MetaDataCache;
import net.locode.platform.resource.transaction.AbstractSourceConnectThreadHolder;
import org.junit.jupiter.api.Test;
import org.mockito.Mockito;
import org.springframework.context.support.StaticMessageSource;
import org.springframework.test.util.ReflectionTestUtils;

import javax.sql.rowset.RowSetMetaDataImpl;
import javax.sql.rowset.RowSetProvider;
import java.sql.Connection;
import java.sql.PreparedStatement;
import java.sql.ResultSet;
import java.sql.Types;
import java.util.Locale;

import static org.junit.jupiter.api.Assertions.assertEquals;

/** Exercise the JDBC query/count path without creating tables or accessing business data. */
class QuerySqlPaginationTotalTest {
    private ResultSet rows(int count, int value) throws Exception {
        var rows = RowSetProvider.newFactory().createCachedRowSet();
        var metadata = new RowSetMetaDataImpl();
        metadata.setColumnCount(1);
        metadata.setColumnName(1, "ID");
        metadata.setColumnLabel(1, "ID");
        metadata.setColumnType(1, Types.INTEGER);
        rows.setMetaData(metadata);
        for (int i = 0; i < count; i++) {
            rows.moveToInsertRow(); rows.updateInt(1, value); rows.insertRow();
        }
        rows.moveToCurrentRow(); rows.beforeFirst();
        return rows;
    }

    private void verifyPage(int pageNo, int size, int returned, int expectedTotal, int queries) throws Exception {
        for (DBType type : new DBType[]{DBType.Oracle, DBType.MySql}) {
            var database = Mockito.mock(DataService.class);
            Mockito.when(database.getDBType()).thenReturn(type);
            var connection = Mockito.mock(Connection.class);
            var statement = Mockito.mock(PreparedStatement.class);
            Mockito.when(connection.prepareStatement(Mockito.anyString())).thenReturn(statement);
            Mockito.when(statement.executeQuery()).thenReturn(rows(returned, 1), rows(1, expectedTotal));
            var cache = Mockito.mock(MetaDataCache.class);
            Mockito.when(cache.getDataService("pagination-fixture")).thenReturn(database);
            var operation = new QuerySqlOperation();
            ReflectionTestUtils.setField(operation, "metaDataCache", cache);
            ReflectionTestUtils.setField(operation, "messageSource", new StaticMessageSource());
            var config = JSONObject.of("databaseId", "pagination-fixture", "querySql", "select id from fixture order by id",
                "isPaging", true, "isReturnPageInfo", true, "pageNo", pageNo, "pageSize", size);
            var node = new OptNode(JSONObject.of("id", "query", "type", "sqlQuery", "callParams", config));
            var model = new BizModel();
            try (var connections = Mockito.mockStatic(AbstractSourceConnectThreadHolder.class)) {
                connections.when(() -> AbstractSourceConnectThreadHolder.fetchConnect(database)).thenReturn(connection);
                operation.runOpt(model, node, new DataOptContext(Locale.CHINA));
            }
            var result = (JSONObject) model.getDataSet("query");
            assertEquals(returned, ((JSONArray) result.get("objList")).size());
            assertEquals(expectedTotal, ((PageDesc) result.get("pageDesc")).getTotalRows(), type.toString());
            Mockito.verify(statement, Mockito.times(queries)).executeQuery();
        }
    }

    @Test void pageBeyondEndCountsActualRows() throws Exception { verifyPage(1000, 5, 0, 384, 2); }
    @Test void emptyFilteredLaterPageReportsZero() throws Exception { verifyPage(2, 5, 0, 0, 2); }
    @Test void emptyFirstPageDoesNotNeedCount() throws Exception { verifyPage(1, 5, 0, 0, 1); }
    @Test void partialLastPageKeepsCountOptimization() throws Exception { verifyPage(3, 10, 3, 23, 1); }
    @Test void fullPageCountsActualRows() throws Exception { verifyPage(2, 5, 5, 384, 2); }
}
