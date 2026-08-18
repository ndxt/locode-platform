package net.locode.platform.dde.engine.bizopt.data;

import com.alibaba.fastjson2.JSONArray;
import com.alibaba.fastjson2.JSONObject;
import com.centit.support.database.utils.FieldType;
import com.centit.support.database.utils.QueryAndNamedParams;
import net.locode.platform.dde.model.BizModel;
import net.locode.platform.dde.model.DataOptContext;
import net.locode.platform.dde.model.DataPowerFilter;
import net.locode.platform.dde.model.OptNode;
import net.locode.platform.dde.po.OptApiInfo;
import net.locode.platform.dde.service.DataScopePowerManager;
import net.locode.platform.dde.utils.ConstantValue;
import net.locode.platform.framework.common.ResponseData;
import net.locode.platform.resource.service.MetaDataCache;
import net.locode.platform.resource.service.impl.MetaObjectServiceImpl;
import net.locode.platform.resource.transaction.AbstractDBConnectPools;
import net.locode.platform.system.po.UserInfo;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;

import java.sql.Connection;
import java.sql.SQLException;
import java.sql.Statement;
import java.util.Collection;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.concurrent.atomic.AtomicInteger;

import static org.junit.jupiter.api.Assertions.assertEquals;

/**
 * query list 数据范围权限集成测试（工作流 C3）。
 *
 * <p>验证 MetadataQueryOperation list 模式在用户上下文下调用 {@link DataScopePowerManager}
 * 并将过滤条件拼入查询；无用户时跳过权限。用真实 {@link MetaObjectServiceImpl} 连库，
 * DataScopePowerManager 为 stub（覆盖 translateQueryFilter 返回预设 where），证明算子权限调用链。
 */
class DataScopeIntegrationTest extends DdeMysqlIntegrationTestBase {

    private static final String TABLE = "dde_acc_qscope";
    private static final String TABLE_ID = "t_qscope";

    private MetadataQueryOperation operation;

    @BeforeEach
    void setUp() throws SQLException {
        dropTableIfExists(TABLE);
        executeDdl("CREATE TABLE " + TABLE
            + " (id BIGINT AUTO_INCREMENT PRIMARY KEY, name VARCHAR(50), age INT)");
        seed(25);

        MetaDataCache cache = singleTableCache(metaTable(TABLE_ID, TABLE, DEFAULT_SERVICE_ID,
            column("id", FieldType.LONG, true, "A"),
            column("name", FieldType.STRING, false, null),
            column("age", FieldType.INTEGER, false, null)), dataService());
        MetaObjectServiceImpl metaObjectService = inject(new MetaObjectServiceImpl(),
            "metaDataCache", cache);
        operation = inject(new MetadataQueryOperation(), "metaObjectService", metaObjectService);
        inject(operation, "metaDataCache", cache);
    }

    @AfterEach
    void tearDown() {
        dropTableIfExists(TABLE);
    }

    /** 有用户 + 数据范围过滤器：调用 DataScopePowerManager，过滤条件拼入查询，结果受限。 */
    @Test
    void listWithUserAppliesDataScopeFilter() throws Exception {
        AtomicInteger filterCalls = new AtomicInteger();
        DataScopePowerManager stub = new DataScopePowerManager() {
            @Override
            public List<String> listUserDataFiltersByApiId(String topUnit, String sUserCode, String apiId) {
                filterCalls.incrementAndGet();
                return List.of("scope-filter");
            }

            @Override
            public List<String> listRoleDataFiltersByApiId(String topUnit, List<String> roleCodes, String apiId) {
                return null;
            }

            @Override
            public DataPowerFilter createUserDataPowerFilter(UserInfo userInfo, String topUnit, String applicationId) {
                return new DataPowerFilter(topUnit) {
                    @Override
                    public QueryAndNamedParams translateQueryFilterStrictSingleTable(String tableName,
                                                                                      Collection<String> filters) {
                        // 预设一个过滤掉所有行（age 1..25 均 <= 10000）的 where，证明过滤被拼入查询
                        return new QueryAndNamedParams("age > 10000", new HashMap<>());
                    }
                };
            }
        };
        inject(operation, "dataScopePowerManager", stub);

        DataOptContext ctx = contextWithUser("U001");
        BizModel bizModel = new BizModel();
        ResponseData response = runInScope(operation, bizModel, listNode(), ctx);

        assertEquals(ResponseData.RESULT_OK, response.getCode(),
            () -> "查询应成功: " + response.getMessage());
        assertEquals(1, filterCalls.get(), "应调用 listUserDataFiltersByApiId 获取数据范围");
        JSONArray rows = (JSONArray) bizModel.getDataSet("q");
        assertEquals(0, rows.size(), "数据范围 age>10000 应过滤掉所有 25 行");
    }

    /** 无用户：跳过数据范围，返回全部行。 */
    @Test
    void listWithoutUserSkipsDataScope() throws Exception {
        BizModel bizModel = new BizModel();
        ResponseData response = runInScope(operation, bizModel, listNode(), context());

        assertEquals(ResponseData.RESULT_OK, response.getCode());
        JSONArray rows = (JSONArray) bizModel.getDataSet("q");
        assertEquals(25, rows.size(), "无用户时应返回全部 25 行");
    }

    // ======================== 辅助 ========================

    private OptNode listNode() {
        JSONObject callParams = new JSONObject();
        callParams.put("tableId", TABLE_ID);
        callParams.put("queryType", "list");
        JSONObject queryParams = new JSONObject();
        queryParams.put("pageSize", 100);
        callParams.put("queryParams", queryParams);
        return node("q", "query", callParams);
    }

    private DataOptContext contextWithUser(String userCode) {
        DataOptContext ctx = context();
        UserInfo user = new UserInfo();
        user.setUserCode(userCode);
        ctx.setStackData(ConstantValue.SESSION_DATA_TAG, user);
        OptApiInfo apiInfo = new OptApiInfo();
        apiInfo.setOptApiId("api-test");
        apiInfo.setApplicationId("app-test");
        apiInfo.setTopUnit("T0000001");
        ctx.setOptApiInfo(apiInfo);
        return ctx;
    }

    private void seed(int count) throws SQLException {
        try (Connection conn = AbstractDBConnectPools.getDbcpConnect(dataService());
             Statement stmt = conn.createStatement()) {
            for (int i = 1; i <= count; i++) {
                stmt.addBatch("INSERT INTO " + TABLE + "(name, age) VALUES('u" + i + "', " + i + ")");
            }
            stmt.executeBatch();
            conn.commit();
        }
    }
}
