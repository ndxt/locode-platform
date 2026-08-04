package net.locode.platform.dde.engine.bizopt.analysis;

import com.alibaba.fastjson2.JSONObject;
import net.locode.platform.dde.model.BizModel;
import net.locode.platform.dde.model.DataOptContext;
import net.locode.platform.dde.model.OptNode;
import net.locode.platform.framework.common.ResponseData;
import org.junit.jupiter.api.Test;
import org.springframework.context.MessageSource;
import org.springframework.context.support.ResourceBundleMessageSource;

import java.util.Locale;

import static org.junit.jupiter.api.Assertions.*;

class SqlAnalyzeOperationContractTest {

    @Test
    void publishesDialectAndDefaultSchemaAsNonExecutingMetadata() throws Exception {
        JSONObject params = new JSONObject();
        params.put("sql", "select a from customer where id = :id");
        params.put("dialect", "mysql");
        params.put("defaultSchema", "project_data");

        BizModel model = new BizModel();
        ResponseData response = new SqlAnalyzeOperation(messageSource())
            .runOpt(model, node("sqlAnalyze", params), new DataOptContext(Locale.CHINA));

        assertEquals(ResponseData.RESULT_OK, response.getCode());
        JSONObject result = (JSONObject) model.getDataSet("sqlAnalyze-node");
        assertEquals("mysql", result.getString("dialect"));
        assertEquals("project_data", result.getString("defaultSchema"));
        assertTrue(result.getBooleanValue("parseSuccess"));
        assertEquals("customer", result.getJSONArray("sourceTables").getJSONObject(0).getString("name"));
    }

    @Test
    void rejectsOversizedSqlBeforeParsing() throws Exception {
        JSONObject params = new JSONObject();
        params.put("sql", "select " + "x".repeat(256 * 1024));

        BizModel model = new BizModel();
        ResponseData response = new SqlAnalyzeOperation(messageSource())
            .runOpt(model, node("sqlAnalyze", params), new DataOptContext(Locale.CHINA));

        assertNotEquals(ResponseData.RESULT_OK, response.getCode());
        assertNull(model.getDataSet("sqlAnalyze-node"));
    }

    private static OptNode node(String type, JSONObject callParams) {
        JSONObject node = new JSONObject();
        node.put("id", type + "-node");
        node.put("type", type);
        node.put("name", type);
        node.put("exceptionAsError", true);
        node.put("callParams", callParams);
        return new OptNode(node);
    }

    private static MessageSource messageSource() {
        ResourceBundleMessageSource source = new ResourceBundleMessageSource();
        source.setBasename("i18n/dde");
        source.setDefaultEncoding("UTF-8");
        return source;
    }
}
