package net.locode.platform.dde.engine.bizopt.data;

import com.alibaba.fastjson2.JSONArray;
import com.alibaba.fastjson2.JSONObject;
import com.centit.support.common.ObjectException;
import com.centit.support.database.utils.QueryAndNamedParams;
import net.locode.platform.dde.model.BizModel;
import net.locode.platform.dde.model.DataOptContext;
import net.locode.platform.dde.model.DataPowerFilter;
import net.locode.platform.dde.model.OptNode;
import net.locode.platform.dde.po.OptApiInfo;
import net.locode.platform.dde.service.DataScopePowerManager;
import net.locode.platform.dde.utils.ConstantValue;
import net.locode.platform.framework.common.ResponseData;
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

import static org.junit.jupiter.api.Assertions.*;

/**
 * sqlRun 真实 MySQL 集成测试（交叉验证）。
 *
 * <p>覆盖批量路径的三项修复：
 * <ol>
 *   <li>行间 SQL 文本变化（集合参数 in 展开占位符数量不同）时重新 prepare，不再错绑；</li>
 *   <li>批量路径补齐 mergeTranslatedParams——调用方参数与数据范围注入参数同名不同值时拒绝执行；</li>
 *   <li>无效 databaseId 返回数据源未找到错误，而不是裸 NPE。</li>
 * </ol>
 */
class RunSqlOperationIntegrationTest extends DdeMysqlIntegrationTestBase {

    private static final String TABLE = "dde_fix_runsql";

    private RunSqlOperation operation;

    @BeforeEach
    void setUpTable() throws SQLException {
        dropTableIfExists(TABLE);
        executeDdl("CREATE TABLE " + TABLE
            + " (id BIGINT AUTO_INCREMENT PRIMARY KEY, name VARCHAR(50), age INT)");
        seed(5);
        operation = inject(new RunSqlOperation(), "metaDataCache",
            singleTableCache(null, dataService()));
        inject(operation, "messageSource", messageSource());
    }

    @AfterEach
    void dropTable() {
        dropTableIfExists(TABLE);
    }

    /**
     * 非批量 update 冒烟：命名参数绑定，返回受影响行数，物理表更新生效。
     */
    @Test
    void nonBatchUpdateBindsNamedParams() throws Exception {
        JSONObject row = new JSONObject();
        row.put("newName", "renamed");
        row.put("minId", 4);

        JSONObject callParams = new JSONObject();
        callParams.put("databaseId", DEFAULT_SERVICE_ID);
        callParams.put("runSql", "update " + TABLE + " set name = :newName where id >= :minId");
        callParams.put("runParams", row);

        ResponseData response = runInScope(operation, new BizModel(),
            node("r1", "sqlRun", callParams), context());

        assertEquals(ResponseData.RESULT_OK, response.getCode(),
            () -> "更新应成功: " + response.getMessage());
        List<Map<String, Object>> rows = queryAll(TABLE);
        assertEquals(2, rows.stream().filter(r -> "renamed".equals(r.get("name"))).count(),
            "id>=4 的 2 行应被更新");
    }

    /**
     * 批量行间集合参数展开数量不同：第 1 行 in (:ids) 展开 2 个占位符、第 2 行仅 1 个。
     * 修复前复用第 1 行的语句导致第 2 行绑定失败；修复后按行重新 prepare，全部执行成功。
     */
    @Test
    void batchWithPerRowCollectionExpansionExecutesAllRows() throws Exception {
        JSONArray runParams = new JSONArray();
        JSONObject row1 = new JSONObject();
        row1.put("newName", "grp-a");
        row1.put("ids", List.of(1, 2));
        runParams.add(row1);
        JSONObject row2 = new JSONObject();
        row2.put("newName", "grp-b");
        row2.put("ids", List.of(3));
        runParams.add(row2);

        JSONObject callParams = new JSONObject();
        callParams.put("databaseId", DEFAULT_SERVICE_ID);
        callParams.put("runSql", "update " + TABLE + " set name = :newName where id in (:ids)");
        callParams.put("isBatch", true);
        callParams.put("runParams", runParams);

        ResponseData response = runInScope(operation, new BizModel(),
            node("r1", "sqlRun", callParams), context());

        assertEquals(ResponseData.RESULT_OK, response.getCode(),
            () -> "批量更新应成功: " + response.getMessage());
        List<Map<String, Object>> rows = queryAll(TABLE);
        assertEquals(2, rows.stream().filter(r -> "grp-a".equals(r.get("name"))).count(),
            "第 1 行应更新 id 1、2");
        assertEquals(1, rows.stream().filter(r -> "grp-b".equals(r.get("name"))).count(),
            "第 2 行应更新 id 3");
    }

    /**
     * 批量 + 数据范围注入参数（__rs_ 前缀）与调用方参数同名不同值：拒绝执行（fail-close），
     * 与非批量路径的冲突检查对齐。修复前批量路径不做该检查。
     */
    @Test
    void batchRejectsCallerOverrideOfInjectedScopeParam() throws Exception {
        DataScopePowerManager stub = new DataScopePowerManager() {
            @Override
            public List<String> listUserDataFiltersByApiId(String topUnit, String sUserCode, String apiId) {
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
                    public QueryAndNamedParams translateQuery(String queryStatement,
                                                              Collection<String> filters) {
                        // 模拟 strict 注入产出：SQL 追加行级过滤，值以 __rs_ 前缀参数绑定
                        Map<String, Object> params = new HashMap<>();
                        params.put("__rs_a0_f0_unit", "U1");
                        return new QueryAndNamedParams(
                            queryStatement + " and unit_code = :__rs_a0_f0_unit", params);
                    }
                };
            }
        };
        inject(operation, "dataScopePowerManager", stub);

        JSONArray runParams = new JSONArray();
        JSONObject row = new JSONObject();
        row.put("newName", "evil");
        row.put("minId", 1);
        row.put("__rs_a0_f0_unit", "U2"); // 与注入值同名不同值
        runParams.add(row);

        JSONObject callParams = new JSONObject();
        callParams.put("databaseId", DEFAULT_SERVICE_ID);
        callParams.put("runSql", "update " + TABLE + " set name = :newName where id >= :minId");
        callParams.put("isBatch", true);
        callParams.put("runParams", runParams);

        assertThrows(ObjectException.class,
            () -> runInScope(operation, new BizModel(), node("r1", "sqlRun", callParams),
                contextWithUser("U001")));
        assertEquals(0, queryAll(TABLE).stream()
            .filter(r -> "evil".equals(r.get("name"))).count(), "冲突拒绝后不应有任何写入");
    }

    /**
     * 无效 databaseId：返回"数据库信息未找到"错误响应，而不是 fetchConnect 裸 NPE。
     */
    @Test
    void unknownDatabaseIdReturnsErrorInsteadOfNpe() throws Exception {
        RunSqlOperation orphan = inject(new RunSqlOperation(), "metaDataCache",
            singleTableCache(null, null));
        inject(orphan, "messageSource", messageSource());

        JSONObject callParams = new JSONObject();
        callParams.put("databaseId", "no-such-db");
        callParams.put("runSql", "update " + TABLE + " set name = 'x' where id = 1");
        JSONObject row = new JSONObject();
        row.put("placeholder", 1);
        callParams.put("runParams", row);

        ResponseData response = runInScope(orphan, new BizModel(),
            node("r1", "sqlRun", callParams), context());

        assertNotEquals(ResponseData.RESULT_OK, response.getCode(),
            "无效 databaseId 应返回错误");
        assertNotNull(response.getMessage());
    }

    // ======================== 辅助 ========================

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
