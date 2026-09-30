package net.locode.platform.dde.utils;

import org.junit.jupiter.api.Test;

import java.nio.charset.StandardCharsets;
import java.util.Date;
import java.util.Map;
import java.util.regex.Pattern;

import static net.locode.platform.dde.utils.ExpressionTestSupport.expression;
import static org.junit.jupiter.api.Assertions.*;

class ExpressionFunctionTest {

    @Test
    void nativeNodeIdentityGuardEvaluatesObservedJoinedFields() {
        var model = ExpressionTestSupport.bizModel();
        model.putDataSet("node_load_node", com.alibaba.fastjson2.JSON.parseArray(
            "[{\"nodeInstId\":\"original-instance\",\"nodeCode\":\"review\",\"flowInstId\":\"original-flow\"}]"));
        model.putStackData(ConstantValue.REQUEST_BODY_TAG,
            Map.of("nodeInstId", "original-instance"));
        var transform = new BizModelJSONTransform(model);
        assertAll(
            () -> assertEquals(true, transform.attainExpressionValue("size(node_load_node) == 1"), "cardinality"),
            () -> assertEquals("original-instance", transform.attainExpressionValue("${node_load_node[0].nodeInstId}"), "instance field"),
            () -> assertEquals("original-instance", transform.attainExpressionValue("__request_body.nodeInstId"), "body field"),
            () -> assertEquals(true, transform.attainExpressionValue("${node_load_node[0].nodeInstId} == __request_body.nodeInstId"), "identity"),
            () -> assertEquals(true, transform.attainExpressionValue("${node_load_node[0].nodeCode} == 'review'"), "definition code"),
            () -> assertEquals(true, transform.attainExpressionValue("isnotempty(${node_load_node[0].flowInstId})"), "flow reference"),
            () -> assertInstanceOf(com.alibaba.fastjson2.JSONArray.class,
                transform.attainExpressionValue("node_load_node[0].nodeCode == 'review'"), "bare index silently leaves trailing expression unevaluated"),
            () -> assertEquals(true, transform.attainExpressionValue("size(node_load_node) == 1 && ${node_load_node[0].nodeInstId} == __request_body.nodeInstId && ${node_load_node[0].nodeCode} == 'review' && isnotempty(${node_load_node[0].flowInstId})"))
        );
    }

    @Test
    void nonBlankGuardPreservesRegexEscapesThroughExpressionParsing() {
        String pattern = "'[\\\\s\\\\S]*\\\\S[\\\\s\\\\S]*'";
        assertEquals(true, expression("regexmatch(" + pattern + ", 'P2WRITEc7e39445eece')"));
        assertEquals(true, expression("regexmatch(" + pattern + ", '设备维护领用')"));
        assertEquals(false, expression("regexmatch(" + pattern + ", '   ')"));
        assertEquals(false, expression("regexmatch(" + pattern + ", '')"));
    }

    @Test
    void valueAndConditionFunctionsEvaluateCorrectly() {
        assertEquals("B", expression("getat(1, \"A\", \"B\", \"C\")"));
        assertEquals("Alice", expression("attr(user, \"name\")"));
        assertEquals("fallback", expression("nvl(missingValue, \"fallback\")"));
        assertEquals("pass", expression("if(score > 80, \"pass\", \"fail\")"));
        assertEquals(true, expression("isempty(missingValue)"));
        assertEquals(true, expression("isnotempty(userName)"));
        assertEquals(true, expression("regexmatch(\"^A.*\", userName)"));
        assertEquals("Alice", expression("regexmatchvalue(\"name=(\\\\w+)\", \"name=Alice\", 1)"));
    }

    @Test
    void mathAndAggregateFunctionsEvaluateCorrectly() {
        assertNumber(10, expression("max(1, 10, 3)"));
        assertNumber(1, expression("min(1, 10, 3)"));
        assertNumber(6, expression("sum(1, 2, 3)"));
        assertNumber(2, expression("ave(1, 2, 3)"));
        assertNumber(3, expression("count(1, null, \"\")"));
        assertNumber(2, expression("countnotnull(1, null, \"x\")"));
        assertNumber(1, expression("countnull(1, null, \"x\")"));
        assertNumber(3.14, expression("round(3.14159, 2)"));
        assertNumber(3, expression("floor(3.9)"));
        assertNumber(4, expression("ceil(3.1)"));
        assertNumber(4, expression("sqrt(16)"));
        assertNumber(8, expression("exp(2, 3)"));
        assertNumber(2, expression("log(100)"));
    }

    @Test
    void stringFunctionsEvaluateCorrectly() {
        assertNumber(5, expression("strlen(\"hello\")"));
        assertEquals("abc", expression("concat(\"a\", \"b\", \"c\")"));
        assertEquals("ABC", expression("upcase(\"abc\")"));
        assertEquals("abc", expression("lowcase(\"ABC\")"));
        assertEquals("ell", expression("substr(\"hello\", 1, 3)"));
        assertEquals("0012", expression("lpad(\"12\", 4, \"0\")"));
        assertEquals("1200", expression("rpad(\"12\", 4, \"0\")"));
        assertNumber(1, expression("find(\"hello\", \"ell\")"));
        assertArrayEquals(new String[]{"a", "b"}, (String[]) expression("split(\"a,b\", \",\")"));
        assertEquals("hello java", expression("replace(\"hello world\", \"world\", \"java\")"));
        assertEquals("ORD0001", expression("capital(\"ord0001\")"));
    }

    @Test
    void dateAndTypeConversionFunctionsEvaluateCorrectly() {
        assertInstanceOf(Date.class, expression("today()"));
        assertInstanceOf(Date.class, expression("currentDate()"));
        assertInstanceOf(Date.class, expression("currentDatetime()"));
        assertNotNull(expression("currentTimestamp()"));

        Object date = expression("toDate(\"2026-06-23\")");
        assertInstanceOf(Date.class, date);
        assertEquals("2026-06-23", expression("formatdate(toDate(\"2026-06-23\"), \"yyyy-MM-dd\")"));
        assertEquals("2026-06-24", expression("formatdate(adddays(toDate(\"2026-06-23\"), 1), \"yyyy-MM-dd\")"));
        assertEquals("2026-07-23", expression("formatdate(addmonths(toDate(\"2026-06-23\"), 1), \"yyyy-MM-dd\")"));
        assertEquals("2027-06-23", expression("formatdate(addyears(toDate(\"2026-06-23\"), 1), \"yyyy-MM-dd\")"));
        assertNumber(2026, expression("year(toDate(\"2026-06-23\"))"));
        assertNumber(6, expression("month(toDate(\"2026-06-23\"))"));
        assertNumber(23, expression("day(toDate(\"2026-06-23\"))"));

        assertEquals("123", expression("toString(123)"));
        assertNumber(123, expression("toNumber(\"123\")"));
        assertInstanceOf(Map.class, expression("toObject(\"{\\\"a\\\":1}\")"));
        assertEquals("{\"a\":1}", expression("toJsonString(toObject(\"{\\\"a\\\":1}\"))"));
        assertArrayEquals("abc".getBytes(StandardCharsets.UTF_8), (byte[]) expression("toByteArray(\"abc\")"));
    }

    @Test
    void encodingUtilityAndAdjacentValueFunctionsEvaluateCorrectly() {
        assertNotNull(expression("random()"));
        Object randomInt = expression("random(10)");
        assertInstanceOf(Number.class, randomInt);
        assertTrue(((Number) randomInt).intValue() >= 0);
        assertTrue(((Number) randomInt).intValue() < 10);

        assertEquals(124L, expression("nextValue(123)"));
        assertEquals(122L, expression("prevValue(123)"));
        assertEquals(4.14, ((Number) expression("nextValue(3.14)")).doubleValue(), 0.0001);
        assertEquals("000BAAA", expression("nextValue(\"000AZZZ\")"));
        assertEquals("ORD0002", expression("nextValue(\"ORD0001\")"));
        assertEquals("ORD0001", expression("prevValue(\"ORD0002\")"));
        assertEquals("2026-06-24", expression("formatdate(nextValue(toDate(\"2026-06-23\")), \"yyyy-MM-dd\")"));
        assertEquals("2026-06-22", expression("formatdate(prevValue(toDate(\"2026-06-23\")), \"yyyy-MM-dd\")"));
        assertNull(expression("nextValue(null)"));
        assertNull(expression("prevValue(null)"));

        assertNumber(12, expression("eval(\"column1 + column2\")"));
        assertEquals("616263", expression("encode(\"abc\", \"HEX\")"));
        assertArrayEquals("abc".getBytes(StandardCharsets.UTF_8), (byte[]) expression("decode(\"616263\", \"HEX\")"));
        assertNotNull(expression("hash(\"abc\", \"MD5\", \"HEX\")"));
        assertEquals(
            "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad",
            expression("sha256(\"abc\")"));
        assertTrue(Pattern.matches("[0-9a-fA-F]{32}", (String) expression("uuid()")));
        assertNumber(4, expression("size(numbers)"));
        assertNumber(4, expression("size(user)"));
        assertNumber(2, expression("size(split(\"a,b\", \",\"))"));
        assertNumber(1, expression("size(userName)"));
        assertNumber(0, expression("size(missingValue)"));
        assertInstanceOf(String.class, expression("fileToText(textFile)"));
    }

    private void assertNumber(double expected, Object actual) {
        assertInstanceOf(Number.class, actual);
        assertEquals(expected, ((Number) actual).doubleValue(), 0.0001);
    }
}
