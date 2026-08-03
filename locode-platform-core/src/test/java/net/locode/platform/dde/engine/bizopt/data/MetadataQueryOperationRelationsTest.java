package net.locode.platform.dde.engine.bizopt.data;

import com.alibaba.fastjson2.JSONArray;
import com.alibaba.fastjson2.JSONObject;
import com.centit.support.database.utils.FieldType;
import net.locode.platform.dde.model.BizModel;
import net.locode.platform.dde.model.OptNode;
import net.locode.platform.framework.common.ResponseData;
import net.locode.platform.resource.po.DataService;
import net.locode.platform.resource.po.MetaRelation;
import net.locode.platform.resource.po.MetaTable;
import net.locode.platform.resource.service.MetaDataCache;
import net.locode.platform.resource.service.impl.MetaObjectServiceImpl;
import net.locode.platform.resource.transaction.AbstractDBConnectPools;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;

import java.sql.Connection;
import java.sql.SQLException;
import java.sql.Statement;
import java.util.HashMap;
import java.util.Map;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertTrue;

/**
 * query relations 真实元数据级联集成测试（工作流 C2 查询部分）。
 *
 * <p>用真实 {@link MetaObjectServiceImpl}（仅注入 MetaDataCache）在物理父子表上验证
 * {@code getObjectWithRelations} 按 relationDetail 外键映射嵌套查询子记录。
 * 对照 phase1-batch relations 真实级联回归。
 */
class MetadataQueryOperationRelationsTest extends DdeMysqlIntegrationTestBase {

    private static final String ORDER_TABLE = "dde_acc_order";
    private static final String ITEM_TABLE = "dde_acc_order_item";
    private static final String ORDER_TID = "t_order";
    private static final String ITEM_TID = "t_item";

    private MetadataQueryOperation operation;

    @BeforeEach
    void setUp() throws SQLException {
        dropTableIfExists(ORDER_TABLE);
        dropTableIfExists(ITEM_TABLE);
        executeDdl("CREATE TABLE " + ORDER_TABLE
            + " (id BIGINT AUTO_INCREMENT PRIMARY KEY, name VARCHAR(50))");
        executeDdl("CREATE TABLE " + ITEM_TABLE
            + " (id BIGINT AUTO_INCREMENT PRIMARY KEY, order_id BIGINT, item_name VARCHAR(50))");
        seedData();

        DataService ds = dataService();
        MetaTable orderTable = metaTable(ORDER_TID, ORDER_TABLE, DEFAULT_SERVICE_ID,
            column("id", FieldType.LONG, true, "A"),
            column("name", FieldType.STRING, false, null));
        MetaTable itemTable = metaTable(ITEM_TID, ITEM_TABLE, DEFAULT_SERVICE_ID,
            column("id", FieldType.LONG, true, "A"),
            column("order_id", FieldType.LONG, false, null),
            column("item_name", FieldType.STRING, false, null));
        // order.id -> item.order_id
        orderTable.setRelations(java.util.List.of(
            relation("items", ITEM_TID, "id", "order_id")));

        MetaDataCache cache = multiTableCache(new HashMap<>(Map.of(ORDER_TID, orderTable, ITEM_TID, itemTable)), ds);

        MetaObjectServiceImpl metaObjectService = inject(new MetaObjectServiceImpl(),
            "metaDataCache", cache);
        // getObjectWithRelations 不触发字段校验规则，dataCheckRuleDao 可留 null

        operation = inject(new MetadataQueryOperation(), "metaObjectService", metaObjectService);
        inject(operation, "metaDataCache", cache);
        // 不注入 dataScopePowerManager：get 模式不查数据范围（list 模式才查）
    }

    @AfterEach
    void tearDown() {
        dropTableIfExists(ORDER_TABLE);
        dropTableIfExists(ITEM_TABLE);
    }

    /** get + relations=["items"]：返回 order 主对象，items 嵌套 2 条子记录。 */
    @Test
    void getObjectWithRelationsReturnsNestedChildren() throws Exception {
        JSONObject callParams = new JSONObject();
        callParams.put("tableId", ORDER_TID);
        callParams.put("queryType", "get");
        callParams.put("relations", new JSONArray().fluentAdd("items"));
        JSONObject queryParams = new JSONObject();
        queryParams.put("id", 1);
        callParams.put("queryParams", queryParams);

        BizModel bizModel = new BizModel();
        ResponseData response = runInScope(operation, bizModel,
            node("q", "query", callParams), context());

        assertEquals(ResponseData.RESULT_OK, response.getCode(),
            () -> "relations 查询应成功: " + response.getMessage());
        Object data = bizModel.getDataSet("q");
        assertTrue(data instanceof Map, "get 模式应返回对象");
        @SuppressWarnings("unchecked")
        Map<String, Object> order = (Map<String, Object>) data;
        assertEquals(1L, ((Number) order.get("id")).longValue());
        Object items = order.get("items");
        assertNotNull(items, "items 子记录应嵌套返回");
        assertTrue(items instanceof java.util.List, "items 应为列表");
        assertEquals(2, ((java.util.List<?>) items).size(), "order_id=1 应有 2 条 item");
    }

    /** relations=[] 只返回根对象，不级联子记录。 */
    @Test
    void emptyRelationsReturnsRootOnly() throws Exception {
        JSONObject callParams = new JSONObject();
        callParams.put("tableId", ORDER_TID);
        callParams.put("queryType", "get");
        callParams.put("relations", new JSONArray());
        JSONObject queryParams = new JSONObject();
        queryParams.put("id", 1);
        callParams.put("queryParams", queryParams);

        BizModel bizModel = new BizModel();
        ResponseData response = runInScope(operation, bizModel,
            node("q", "query", callParams), context());

        assertEquals(ResponseData.RESULT_OK, response.getCode());
        @SuppressWarnings("unchecked")
        Map<String, Object> order = (Map<String, Object>) bizModel.getDataSet("q");
        assertEquals(1L, ((Number) order.get("id")).longValue());
        assertTrue(order.get("items") == null,
            "relations=[] 时不应级联子记录");
    }

    // ======================== 辅助 ========================

    private static MetaRelation relation(String name, String childTableId,
                                         String parentColumn, String childColumn) {
        MetaRelation r = new MetaRelation();
        r.setRelationName(name);
        r.setChildTableId(childTableId);
        JSONObject detail = new JSONObject();
        detail.put(parentColumn, childColumn);
        r.setRelationDetail(detail);
        return r;
    }

    private static MetaDataCache multiTableCache(Map<String, MetaTable> tables, DataService ds) {
        return new MetaDataCache() {
            @Override
            public DataService getDataService(String serviceId) {
                return ds;
            }

            @Override
            public MetaTable getTableInfo(String tableId) {
                return tables.get(tableId);
            }

            @Override
            public MetaTable getTableInfoWithRelations(String tableId) {
                return tables.get(tableId);
            }

            @Override
            public MetaTable getTableInfoWithParents(String tableId) {
                return tables.get(tableId);
            }

            @Override
            public MetaTable getTableInfoAll(String tableId) {
                return tables.get(tableId);
            }

            @Override
            public void evictTableInfo(String tableId) {
            }

            @Override
            public void evictDataService(String serviceId) {
            }

            @Override
            public void evictAll() {
            }
        };
    }

    private void seedData() throws SQLException {
        try (Connection conn = AbstractDBConnectPools.getDbcpConnect(dataService());
             Statement stmt = conn.createStatement()) {
            stmt.execute("INSERT INTO " + ORDER_TABLE + "(id, name) VALUES(1, 'order1')");
            stmt.execute("INSERT INTO " + ITEM_TABLE + "(order_id, item_name) VALUES(1, 'item1')");
            stmt.execute("INSERT INTO " + ITEM_TABLE + "(order_id, item_name) VALUES(1, 'item2')");
            conn.commit();
        }
    }
}
