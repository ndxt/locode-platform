package net.locode.platform.dde.engine.bizopt.data;

import com.alibaba.fastjson2.JSONArray;
import com.alibaba.fastjson2.JSONObject;
import com.centit.support.database.utils.PageDesc;
import net.locode.platform.dde.model.BizModel;
import net.locode.platform.dde.model.DataOptContext;
import net.locode.platform.dde.model.OptNode;
import net.locode.platform.dde.po.OptApiInfo;
import net.locode.platform.framework.common.PageQueryResult;
import net.locode.platform.framework.common.ResponseData;
import net.locode.platform.framework.dictionary.CodeRepositoryUtil;
import net.locode.platform.framework.dictionary.DictionaryMapColumn;
import net.locode.platform.resource.service.MetaDataCache;
import net.locode.platform.resource.service.MetaObjectService;
import org.junit.jupiter.api.Test;
import org.mockito.MockedStatic;
import org.springframework.test.util.ReflectionTestUtils;

import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyLong;
import static org.mockito.ArgumentMatchers.anyMap;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.ArgumentMatchers.isNull;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.mockStatic;
import static org.mockito.Mockito.when;

class MetadataQueryOperationDictionaryTest {

    @Test
    void getReturnsNormalUserAndUnitDescriptions() throws Exception {
        MetaObjectService metaObjectService = mock(MetaObjectService.class);
        when(metaObjectService.getObjectWithChildren(
                eq("table-1"), anyMap(), eq(1), anyLong()))
            .thenReturn(row());
        when(metaObjectService.fetchDictionaryMapColumns("table-1"))
            .thenReturn(dictionaryMappings());

        BizModel model = new BizModel();
        try (MockedStatic<CodeRepositoryUtil> repository = dictionaryValues()) {
            ResponseData response = operation(metaObjectService).runOpt(
                model, queryNode("get", false), context());

            assertEquals(ResponseData.RESULT_OK, response.getCode());
            assertMapped(castRow(model.getDataSet("query-result")));
        }
    }

    @Test
    void listReturnsNormalUserAndUnitDescriptions() throws Exception {
        MetaObjectService metaObjectService = listService(false);
        BizModel model = new BizModel();

        try (MockedStatic<CodeRepositoryUtil> repository = dictionaryValues()) {
            ResponseData response = operation(metaObjectService).runOpt(
                model, queryNode("list", false), context());

            assertEquals(ResponseData.RESULT_OK, response.getCode());
            JSONArray rows = (JSONArray) model.getDataSet("query-result");
            assertEquals(1, rows.size());
            assertMapped(castRow(rows.get(0)));
        }
    }

    @Test
    void pagedListReturnsNormalUserAndUnitDescriptions() throws Exception {
        MetaObjectService metaObjectService = listService(true);
        BizModel model = new BizModel();

        try (MockedStatic<CodeRepositoryUtil> repository = dictionaryValues()) {
            ResponseData response = operation(metaObjectService).runOpt(
                model, queryNode("list", true), context());

            assertEquals(ResponseData.RESULT_OK, response.getCode());
            PageQueryResult<?> page = (PageQueryResult<?>) model.getDataSet("query-result");
            assertEquals(1, page.getPageDesc().getTotalRows());
            assertEquals(1, page.getObjList().size());
            assertMapped(castRow(page.getObjList().iterator().next()));
        }
    }

    private static MetaObjectService listService(boolean returnPageInfo) {
        MetaObjectService service = mock(MetaObjectService.class);
        when(service.fetchDictionaryMapColumns("table-1"))
            .thenReturn(dictionaryMappings());
        when(service.pageQueryObjects(eq("table-1"), isNull(), anyMap(), isNull(),
                any(PageDesc.class), anyLong(), eq(returnPageInfo)))
            .thenAnswer(invocation -> {
                PageDesc pageDesc = invocation.getArgument(4);
                pageDesc.setTotalRows(1);
                JSONArray rows = new JSONArray();
                rows.add(new JSONObject(row()));
                return rows;
            });
        return service;
    }

    private static MetadataQueryOperation operation(MetaObjectService metaObjectService) {
        MetadataQueryOperation operation = new MetadataQueryOperation();
        ReflectionTestUtils.setField(operation, "metaObjectService", metaObjectService);
        ReflectionTestUtils.setField(operation, "metaDataCache", mock(MetaDataCache.class));
        return operation;
    }

    private static DataOptContext context() {
        DataOptContext context = new DataOptContext(Locale.CHINA);
        OptApiInfo apiInfo = new OptApiInfo();
        apiInfo.setTopUnit("tenant-1");
        context.setOptApiInfo(apiInfo);
        return context;
    }

    private static OptNode queryNode(String queryType, boolean returnPageInfo) {
        JSONObject callParams = new JSONObject();
        callParams.put("tableId", "table-1");
        callParams.put("queryType", queryType);
        callParams.put("queryParams", JSONObject.of("id", "ROW-1"));
        callParams.put("pageNo", 1);
        callParams.put("pageSize", 20);
        callParams.put("isReturnPageInfo", returnPageInfo);
        return new OptNode(JSONObject.of(
            "id", "query-result",
            "type", "query",
            "name", "query",
            "callParams", callParams));
    }

    private static Map<String, Object> row() {
        Map<String, Object> row = new LinkedHashMap<>();
        row.put("status", "A");
        row.put("creator", "P1");
        row.put("ownUnit", "U1");
        return row;
    }

    private static List<DictionaryMapColumn> dictionaryMappings() {
        return List.of(
            new DictionaryMapColumn("status", "statusDesc", "OrderStatus"),
            new DictionaryMapColumn("creator", "creatorDesc", "userCode"),
            new DictionaryMapColumn("ownUnit", "ownUnitDesc", "unitCode"));
    }

    private static MockedStatic<CodeRepositoryUtil> dictionaryValues() {
        MockedStatic<CodeRepositoryUtil> repository = mockStatic(CodeRepositoryUtil.class);
        repository.when(() -> CodeRepositoryUtil.getValue(
                "tenant-1", "OrderStatus", "A", null))
            .thenReturn("已生效");
        repository.when(() -> CodeRepositoryUtil.getValue(
                "tenant-1", "userCode", "P1", null))
            .thenReturn("张三");
        repository.when(() -> CodeRepositoryUtil.getValue(
                "tenant-1", "unitCode", "U1", null))
            .thenReturn("总部");
        return repository;
    }

    private static void assertMapped(Map<String, Object> row) {
        assertEquals("已生效", row.get("statusDesc"));
        assertEquals("张三", row.get("creatorDesc"));
        assertEquals("总部", row.get("ownUnitDesc"));
    }

    @SuppressWarnings("unchecked")
    private static Map<String, Object> castRow(Object value) {
        return (Map<String, Object>) value;
    }
}
