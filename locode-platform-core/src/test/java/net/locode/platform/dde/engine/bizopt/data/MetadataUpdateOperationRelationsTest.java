package net.locode.platform.dde.engine.bizopt.data;

import com.alibaba.fastjson2.JSONArray;
import com.alibaba.fastjson2.JSONObject;
import com.centit.support.database.utils.FieldType;
import net.locode.platform.dde.model.BizModel;
import net.locode.platform.framework.common.ResponseData;
import net.locode.platform.resource.po.DataService;
import net.locode.platform.resource.po.MetaRelation;
import net.locode.platform.resource.po.MetaTable;
import net.locode.platform.resource.service.MetaDataCache;
import net.locode.platform.resource.service.impl.MetaObjectServiceImpl;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;

import java.util.HashMap;
import java.util.List;
import java.util.Map;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNotNull;

/**
 * update relations 真实级联写入集成测试（工作流 C2 写入部分）。
 *
 * <p>用真实 {@link MetaObjectServiceImpl} 的 {@code saveObjectWithChildren} 验证
 * {@code relations} 精确路径模式下，主对象与选中子对象的级联写入及 generated keys 回填。
 */
class MetadataUpdateOperationRelationsTest extends DdeMysqlIntegrationTestBase {

    private static final String ORDER_TABLE = "dde_acc_order2";
    private static final String ITEM_TABLE = "dde_acc_order2_item";
    private static final String ORDER_TID = "t_order2";
    private static final String ITEM_TID = "t_item2";

    private MetadataUpdateOperation operation;

    @BeforeEach
    void setUp() {
        dropTableIfExists(ORDER_TABLE);
        dropTableIfExists(ITEM_TABLE);
        executeDdl("CREATE TABLE " + ORDER_TABLE
            + " (id BIGINT AUTO_INCREMENT PRIMARY KEY, name VARCHAR(50))");
        executeDdl("CREATE TABLE " + ITEM_TABLE
            + " (id BIGINT AUTO_INCREMENT PRIMARY KEY, order_id BIGINT, item_name VARCHAR(50))");

        DataService ds = dataService();
        MetaTable orderTable = metaTable(ORDER_TID, ORDER_TABLE, DEFAULT_SERVICE_ID,
            column("id", FieldType.LONG, true, "A"),
            column("name", FieldType.STRING, false, null));
        MetaTable itemTable = metaTable(ITEM_TID, ITEM_TABLE, DEFAULT_SERVICE_ID,
            column("id", FieldType.LONG, true, "A"),
            column("order_id", FieldType.LONG, false, null),
            column("item_name", FieldType.STRING, false, null));
        itemTable.setTableType("T"); // saveObjectWithChildren 级联要求子表 tableType="T"
        orderTable.setRelations(List.of(relation("items", ITEM_TID, "id", "order_id")));

        MetaDataCache cache = multiTableCache(
            new HashMap<>(Map.of(ORDER_TID, orderTable, ITEM_TID, itemTable)), ds);
        MetaObjectServiceImpl metaObjectService = inject(new MetaObjectServiceImpl(),
            "metaDataCache", cache);

        operation = inject(new MetadataUpdateOperation(), "metaObjectService", metaObjectService);
        inject(operation, "metaDataCache", cache);
        inject(operation, "messageSource", messageSource());
        // 不设 __session_user → getCurrentUser()=null → 跳过数据范围校验
    }

    @AfterEach
    void tearDown() {
        dropTableIfExists(ORDER_TABLE);
        dropTableIfExists(ITEM_TABLE);
    }

    /** new + relations=["items"]：主对象与 2 条子对象级联写入，generated keys 回填。 */
    @Test
    void newWithRelationsCascadesAndFillsGeneratedKeys() throws Exception {
        Map<String, Object> item1 = new HashMap<>();
        item1.put("itemName", "i1");
        Map<String, Object> item2 = new HashMap<>();
        item2.put("itemName", "i2");
        Map<String, Object> order = new HashMap<>();
        order.put("name", "newOrder");
        order.put("items", List.of(item1, item2));

        BizModel bizModel = new BizModel();
        bizModel.putDataSet("rows", List.of(order));

        JSONObject callParams = new JSONObject();
        callParams.put("tableId", ORDER_TID);
        callParams.put("updateType", "new");
        callParams.put("relations", new JSONArray().fluentAdd("items"));
        callParams.put("data", dataVariable("rows"));

        ResponseData response = runInScope(operation, bizModel,
            node("u", "update", callParams), context());

        assertEquals(ResponseData.RESULT_OK, response.getCode(),
            () -> "级联写入应成功: " + response.getMessage());
        assertEquals(1, countRows(ORDER_TABLE), "主表应写入 1 行");
        assertEquals(2, countRows(ITEM_TABLE), "子表应写入 2 行");
        // generated keys 回填到原对象
        assertNotNull(order.get("id"), "主对象自增主键应回填");
        assertNotNull(item1.get("id"), "子对象1 自增主键应回填");
        assertNotNull(item2.get("id"), "子对象2 自增主键应回填");
    }

    // ======================== 辅助（与 C2 query 一致） ========================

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
            public void evictDataServiceMetadata(String serviceId) { }

            @Override
            public void evictAll() {
            }
        };
    }
}
