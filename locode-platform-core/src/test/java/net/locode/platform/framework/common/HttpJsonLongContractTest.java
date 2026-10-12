package net.locode.platform.framework.common;

import com.alibaba.fastjson2.JSON;
import com.alibaba.fastjson2.JSONArray;
import com.alibaba.fastjson2.JSONFactory;
import com.alibaba.fastjson2.JSONObject;
import com.alibaba.fastjson2.filter.SimplePropertyPreFilter;
import com.alibaba.fastjson2.support.spring6.http.converter.FastJsonHttpMessageConverter;
import net.locode.platform.framework.controller.WrapUpResponseBody;
import net.locode.platform.framework.controller.WrapUpResponseBodyReturnValueHandler;
import org.junit.jupiter.api.Assertions;
import org.junit.jupiter.api.Test;
import org.springframework.core.MethodParameter;
import org.springframework.mock.web.MockHttpServletRequest;
import org.springframework.mock.web.MockHttpServletResponse;
import org.springframework.web.context.request.ServletWebRequest;
import org.springframework.web.method.support.ModelAndViewContainer;

import java.math.BigDecimal;
import java.util.Date;
import java.util.List;

class HttpJsonLongContractTest {

    private static final long MAX_SAFE_INTEGER = 9_007_199_254_740_991L;
    private static final long OBSERVED_ID = 2_109_701_955_474_575_360L;

    @Test
    void actualWrappedHttpHandlerPreservesMetadataPrimaryKeys() throws Exception {
        JSONObject record = row();
        ResponseData body = ResponseData.makeResponseData(
            JSONObject.of("objList", JSONArray.of(record), "pageDesc", JSONObject.of("totalRows", 1L)));
        MockHttpServletResponse response = new MockHttpServletResponse();
        WrapUpResponseBodyReturnValueHandler handler = new WrapUpResponseBodyReturnValueHandler(
            new FastJsonHttpMessageConverter());
        MethodParameter returnType = new MethodParameter(
            WrappedController.class.getMethod("wrapped"), -1);
        handler.handleReturnValue(body, returnType, new ModelAndViewContainer(),
            new ServletWebRequest(new MockHttpServletRequest(), response));

        JSONObject actual = JSON.parseObject(response.getContentAsString());
        Assertions.assertEquals(0, actual.getIntValue("code"));
        assertRow(actual.getJSONObject("data").getJSONArray("objList").getJSONObject(0));
        Assertions.assertInstanceOf(Number.class,
            actual.getJSONObject("data").getJSONObject("pageDesc").get("totalRows"));
        Assertions.assertEquals(OBSERVED_ID, record.get("id"));
    }

    @Test
    void actualRawDdeJsonExitPreservesMapsArraysAndPrimitiveAndBoxedBeanFields() throws Exception {
        for (Object body : List.of(row(), ResponseData.makeResponseData(row()))) {
            MockHttpServletResponse response = new MockHttpServletResponse();
            JsonResultUtils.writeOriginalObject(body, response);
            JSONObject actual = JSON.parseObject(response.getContentAsString());
            assertRow(body instanceof ResponseData ? actual.getJSONObject("data") : actual);
        }
    }

    @Test
    void filteredWrappedAndSingleDataHttpOutputsPreserveExistingNullAndFilterContract() throws Exception {
        SimplePropertyPreFilter filter = new SimplePropertyPreFilter();
        filter.getExcludes().add("privateField");
        JSONObject record = row();
        JSONObject wrapped = JSON.parseObject(ResponseData.makeResponseData(record).toJSONString(filter));
        assertFilteredRow(wrapped.getJSONObject("data"));

        MockHttpServletResponse response = new MockHttpServletResponse();
        JsonResultUtils.writeSingleDataJson(record, response, filter);
        assertFilteredRow(JSON.parseObject(response.getContentAsString()).getJSONObject("data"));
        Assertions.assertEquals("kept in business object", record.get("privateField"));
    }

    @Test
    void safeIntegerBoundariesAndLongExtremesHaveExactWireTypes() throws Exception {
        JSONObject values = JSONObject.of(
            "positiveSafe", MAX_SAFE_INTEGER,
            "positiveUnsafe", MAX_SAFE_INTEGER + 1,
            "negativeSafe", -MAX_SAFE_INTEGER,
            "negativeUnsafe", -MAX_SAFE_INTEGER - 1,
            "minimum", Long.MIN_VALUE,
            "maximum", Long.MAX_VALUE);
        MockHttpServletResponse response = new MockHttpServletResponse();
        JsonResultUtils.writeOriginalJson(values, response);
        JSONObject actual = JSON.parseObject(response.getContentAsString());
        for (String key : List.of("positiveSafe", "negativeSafe")) {
            Assertions.assertInstanceOf(Number.class, actual.get(key));
            Assertions.assertEquals(values.get(key), actual.getLong(key));
        }
        for (String key : List.of("positiveUnsafe", "negativeUnsafe", "minimum", "maximum")) {
            Assertions.assertInstanceOf(String.class, actual.get(key));
            Assertions.assertEquals(values.get(key).toString(), actual.get(key));
        }
    }

    @Test
    void scalarHttpLongAndBoxedAndPrimitiveArraysRemainExact() throws Exception {
        MockHttpServletResponse response = new MockHttpServletResponse();
        JsonResultUtils.writeOriginalObject(OBSERVED_ID, response);
        Assertions.assertEquals(Long.toString(OBSERVED_ID), JSON.parse(response.getContentAsString()));

        JSONObject arrays = JSON.parseObject(HttpJsonSerializer.toJSONString(JSONObject.of(
            "boxed", new Long[] { OBSERVED_ID, 1L, null },
            "primitive", new long[] { OBSERVED_ID, 1L, -OBSERVED_ID }), null));
        for (String key : List.of("boxed", "primitive")) {
            JSONArray actual = arrays.getJSONArray(key);
            Assertions.assertEquals(Long.toString(OBSERVED_ID), actual.get(0));
            Assertions.assertInstanceOf(Number.class, actual.get(1));
        }
        Assertions.assertNull(arrays.getJSONArray("boxed").get(2));
        Assertions.assertEquals(Long.toString(-OBSERVED_ID), arrays.getJSONArray("primitive").get(2));
    }

    @Test
    void httpProviderDoesNotChangeOrdinaryJsonOrSafeNumbersDatesAndDecimals() {
        JSONObject record = JSONObject.of("id", OBSERVED_ID, "integer", 7, "safeLong", 8L,
            "double", 1.25D, "decimal", new BigDecimal("1234.50"), "date", new Date(1_234_567L));
        Object defaultLongWriter = JSONFactory.getDefaultObjectWriterProvider().getObjectWriter(Long.class);
        String ordinaryBefore = JSON.toJSONString(record);
        String http = HttpJsonSerializer.toJSONString(record, null);
        JSONObject ordinary = JSON.parseObject(ordinaryBefore);
        JSONObject actual = JSON.parseObject(http);
        for (String key : List.of("integer", "safeLong", "double", "decimal", "date")) {
            Assertions.assertEquals(ordinary.get(key), actual.get(key), key);
        }
        Assertions.assertInstanceOf(Number.class, actual.get("integer"));
        Assertions.assertInstanceOf(Number.class, actual.get("safeLong"));
        Assertions.assertInstanceOf(Number.class, actual.get("double"));
        Assertions.assertInstanceOf(Number.class, actual.get("decimal"));
        Assertions.assertEquals(Long.toString(OBSERVED_ID), actual.get("id"));
        Assertions.assertEquals(OBSERVED_ID, record.get("id"));
        Assertions.assertEquals(ordinaryBefore, JSON.toJSONString(record));
        Assertions.assertSame(defaultLongWriter,
            JSONFactory.getDefaultObjectWriterProvider().getObjectWriter(Long.class));
    }

    private JSONObject row() {
        JSONObject row = JSONObject.of("id", OBSERVED_ID, "quantity", 1,
            "privateField", "kept in business object", "bean", new LongFields(),
            "keys", JSONArray.of(OBSERVED_ID, -OBSERVED_ID, MAX_SAFE_INTEGER));
        row.put("decision", null);
        return row;
    }

    private void assertFilteredRow(JSONObject row) {
        assertRow(row);
        Assertions.assertFalse(row.containsKey("privateField"));
    }

    private void assertRow(JSONObject row) {
        Assertions.assertEquals(Long.toString(OBSERVED_ID), row.get("id"));
        Assertions.assertInstanceOf(String.class, row.get("id"));
        Assertions.assertEquals(1, row.getIntValue("quantity"));
        Assertions.assertInstanceOf(Number.class, row.get("quantity"));
        Assertions.assertTrue(row.containsKey("decision"));
        Assertions.assertNull(row.get("decision"));
        JSONArray keys = row.getJSONArray("keys");
        Assertions.assertEquals(Long.toString(OBSERVED_ID), keys.get(0));
        Assertions.assertEquals(Long.toString(-OBSERVED_ID), keys.get(1));
        Assertions.assertInstanceOf(Number.class, keys.get(2));
        JSONObject bean = row.getJSONObject("bean");
        Assertions.assertEquals(Long.toString(OBSERVED_ID), bean.get("primitive"));
        Assertions.assertEquals(Long.toString(-OBSERVED_ID), bean.get("boxed"));
        Assertions.assertInstanceOf(Number.class, bean.get("safe"));
    }

    public static class LongFields {
        public long getPrimitive() {
            return OBSERVED_ID;
        }

        public Long getBoxed() {
            return -OBSERVED_ID;
        }

        public long getSafe() {
            return MAX_SAFE_INTEGER;
        }
    }

    public static class WrappedController {
        @WrapUpResponseBody
        public ResponseData wrapped() {
            return ResponseData.successResponse;
        }
    }
}
