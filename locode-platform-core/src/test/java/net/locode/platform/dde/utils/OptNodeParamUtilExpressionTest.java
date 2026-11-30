package net.locode.platform.dde.utils;

import com.alibaba.fastjson2.JSONArray;
import com.alibaba.fastjson2.JSONObject;
import com.centit.support.common.LeftRightPair;
import net.locode.platform.dde.model.FileDataSet;
import net.locode.platform.dde.model.OptNode;
import net.locode.platform.file.po.FileFolderInfo;
import net.locode.platform.file.po.FileInfo;
import net.locode.platform.file.service.FileFolderManager;
import net.locode.platform.file.service.FileManager;
import net.locode.platform.file.service.impl.FileUploadManagerImpl;
import org.junit.jupiter.api.Test;
import org.springframework.test.util.ReflectionTestUtils;

import java.io.ByteArrayInputStream;
import java.nio.charset.StandardCharsets;
import java.util.List;
import java.util.Map;

import static net.locode.platform.dde.utils.ExpressionTestSupport.*;
import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.*;

class OptNodeParamUtilExpressionTest {

    @Test
    void functionWrapperRemainsLiteralWhileVariableEvaluatesNestedSqlDateParameter() {
        JSONObject wrapper = JSONObject.of("__type__", "function", "value", "currentDatetime()");
        JSONObject literalParams = (JSONObject) param("p", JSONObject.of("now", wrapper));
        assertEquals(wrapper, literalParams.get("now"));
        JSONObject evaluatedParams = (JSONObject) param("p", JSONObject.of("now",
            JSONObject.of("__type__", "variable", "value", "currentDatetime()")));
        assertInstanceOf(java.util.Date.class, evaluatedParams.get("now"));
    }

    @Test
    void indexedFieldBindingsPreserveTheScalarInQueryParams() {
        JSONObject row = JSONObject.of("code", "A1", "name", "Sample");
        JSONArray rows = JSONArray.of(row);
        var model = bizModel();
        model.putDataSet("node_sql", rows);
        OptNode query = node(jsonObject("""
            {"queryParams": {
              "typed": {"__type__": "variable", "value": "${node_sql[0].code}"},
              "formulaTemplate": {"__type__": "template", "value": "=${node_sql[0].code}"},
              "bare": {"__type__": "variable", "value": "node_sql[0].code"},
              "interpolated": {"__type__": "template", "value": "${node_sql[0].code}"}
            }}
            """));

        Map<String, Object> params = OptNodeParamUtil.getMapParam(query, transform(model), "queryParams");
        assertEquals("A1", params.get("typed"));
        assertEquals("A1", params.get("formulaTemplate"));
        assertEquals(rows, params.get("bare"));
        assertEquals(row, JSONObject.parseObject(assertInstanceOf(String.class, params.get("interpolated"))));
    }

    @Test
    void rawConstantsAreReturnedAsIs() {
        assertEquals("literal", param("p", "literal"));
        assertEquals(18, param("p", 18));
        assertEquals(true, param("p", true));
    }

    @Test
    void rawJsonObjectsAndArraysAreProcessedRecursively() {
        Object value = jsonObject("""
            {
              "plain": "constant",
              "fromVariable": {"__type__": "variable", "value": "userName"},
              "list": [
                {"__type__": "template", "value": "=age + 1"},
                "raw"
              ]
            }
            """);

        JSONObject result = (JSONObject) param("p", value);

        assertEquals("constant", result.getString("plain"));
        assertEquals("Alice", result.getString("fromVariable"));
        assertEquals(19L, result.getJSONArray("list").get(0));
        assertEquals("raw", result.getJSONArray("list").get(1));
    }

    @Test
    void stringListParamDoesNotDuplicateJsonArraysOrAppendArrayText() {
        OptNode node = node(JSONObject.of("groupBy", jsonArray("[\"flowCode\",\"createDay\"]")));

        assertEquals(List.of("flowCode", "createDay"),
            OptNodeParamUtil.getStringListParam(node, transform(), "groupBy"));
    }

    @Test
    void templateSupportsStringExpressionJsonPathAndNestedJson() {
        JSONObject template = jsonObject("""
            {
              "__type__": "template",
              "value": {
                "label": "user=${userName}, age=${age}",
                "total": "=price * quantity",
                "nameByPath": "#$.user.name",
                "nested": {
                  "sum": "=column1 + column2",
                  "text": "column=${column3}"
                }
              }
            }
            """);

        JSONObject result = (JSONObject) param("p", template);

        assertEquals("user=Alice, age=18", result.getString("label"));
        assertEquals(50.0, result.getDoubleValue("total"));
        assertEquals("Alice", result.getString("nameByPath"));
        assertNumber(12, result.getJSONObject("nested").get("sum"));
        assertEquals("column=C3", result.getJSONObject("nested").getString("text"));
    }

    @Test
    void templateArrayValuesAreTransformedRecursivelyAndSkipNullElements() {
        JSONObject template = jsonObject("""
            {
              "__type__": "template",
              "value": [
                "${userName}",
                "=age + 2",
                "",
                {"total": "=price * quantity", "city": "${city}"}
              ]
            }
            """);

        JSONArray result = (JSONArray) param("p", template);

        assertEquals(3, result.size());
        assertEquals("Alice", result.getString(0));
        assertEquals(20L, result.get(1));
        assertEquals(50.0, result.getJSONObject(2).getDoubleValue("total"));
        assertEquals("Nanjing", result.getJSONObject(2).getString("city"));
    }

    @Test
    void variableEvaluatesTheWholeValueAsExpression() {
        assertEquals("Alice", param("p", jsonObject("""
            {"__type__": "variable", "value": "userName"}
            """)));
        assertEquals(50.0, param("p", jsonObject("""
            {"__type__": "variable", "value": "price * quantity"}
            """)));

        Object list = param("p", jsonObject("""
            {"__type__": "variable", "value": "userList"}
            """));
        assertInstanceOf(List.class, list);
        assertEquals(2, ((List<?>) list).size());
    }

    @Test
    void variableTemplateTransformsTheObjectReturnedByExpression() {
        Object result = param("p", jsonObject("""
            {
              "__type__": "variable-template",
              "value": "user"
            }
            """));

        assertInstanceOf(Map.class, result);
        assertEquals("Alice", ((Map<?, ?>) result).get("name"));
    }

    @Test
    void variableTemplateTransformsNestedTemplatesInsideReturnedObject() {
        var bizModel = bizModel();
        bizModel.putDataSet("templateObject", jsonObject("""
            {
              "label": "user=${userName}",
              "total": "=price * quantity",
              "nested": {
                "city": "${city}",
                "list": ["${userName}", "=age"]
              }
            }
            """));

        Object result = OptNodeParamUtil.getParam(
            node(JSONObject.of("p", JSONObject.of("__type__", "variable-template", "value", "templateObject"))),
            transform(bizModel),
            "p"
        );

        assertInstanceOf(JSONObject.class, result);
        JSONObject object = (JSONObject) result;
        assertEquals("user=Alice", object.getString("label"));
        assertEquals(50.0, object.getDoubleValue("total"));
        assertEquals("Nanjing", object.getJSONObject("nested").getString("city"));
        assertEquals("Alice", object.getJSONObject("nested").getJSONArray("list").getString(0));
        assertEquals(18, object.getJSONObject("nested").getJSONArray("list").getIntValue(1));
    }

    @Test
    void jsonStringAndJsonStringTemplateAreParsedAndTransformed() {
        Object jsonString = param("p", jsonObject("""
            {"__type__": "json-string", "value": "[{\\"key\\":\\"value\\"}]"}
            """));
        assertInstanceOf(JSONArray.class, jsonString);
        assertEquals("value", ((JSONArray) jsonString).getJSONObject(0).getString("key"));

        Object jsonStringTemplate = param("p", jsonObject("""
            {
              "__type__": "json-string-template",
              "value": "{\\"user\\":\\"${userName}\\",\\"total\\":\\"=price * quantity\\"}"
            }
            """));
        assertInstanceOf(JSONObject.class, jsonStringTemplate);
        assertEquals("Alice", ((JSONObject) jsonStringTemplate).getString("user"));
        assertEquals(50.0, ((JSONObject) jsonStringTemplate).getDoubleValue("total"));
    }

    @Test
    void jsonStringTemplateTransformsNestedObjectsAndArrays() {
        Object result = param("p", jsonObject("""
            {
              "__type__": "json-string-template",
              "value": "{\\"users\\":[{\\"name\\":\\"${userName}\\",\\"age\\":\\"=age\\"}],\\"meta\\":{\\"total\\":\\"=price * quantity\\",\\"label\\":\\"city=${city}\\"}}"
            }
            """));

        JSONObject object = (JSONObject) result;

        assertEquals("Alice", object.getJSONArray("users").getJSONObject(0).getString("name"));
        assertEquals(18, object.getJSONArray("users").getJSONObject(0).getIntValue("age"));
        assertEquals(50.0, object.getJSONObject("meta").getDoubleValue("total"));
        assertEquals("city=Nanjing", object.getJSONObject("meta").getString("label"));
    }

    @Test
    void listAsMapUsesTemplateBeforeValueAndRecursivelyResolvesValue() {
        Object result = param("p", jsonObject("""
            {
              "__type__": "list-as-map",
              "value": [
                {"key": "fieldA", "template": "name=${userName}"},
                {"key": "fieldB", "value": {"__type__": "variable", "value": "age + 1"}},
                {"key": "fieldC", "value": {"deep": {"__type__": "template", "value": "=column1 + column2"}}},
                {"key": "fieldD", "template": "=age", "value": {"__type__": "variable", "value": "userName"}}
              ]
            }
            """));

        JSONObject map = (JSONObject) result;
        assertEquals("name=Alice", map.getString("fieldA"));
        assertEquals(19L, map.get("fieldB"));
        assertNumber(12, map.getJSONObject("fieldC").get("deep"));
        assertEquals(18, map.getIntValue("fieldD"));
    }

    @Test
    void leftValueResolvesCurrentValueAndRejectsStackVariables() {
        OptNode node = node(JSONObject.of(
            "target", JSONObject.of("__type__", "leftValue", "value", "userName")
        ));
        LeftRightPair<String, Object> leftValue = OptNodeParamUtil.getLeftValue(node, transform(), "target");

        assertEquals("userName", leftValue.getLeft());
        assertEquals("Alice", leftValue.getRight());

        OptNode invalidNode = node(JSONObject.of("target", "__request_params"));
        assertThrows(RuntimeException.class,
            () -> OptNodeParamUtil.getLeftValue(invalidNode, transform(), "target"));
    }

    @Test
    void fileValuesSupportInlineFileDataFileIdAndFilePathResolution() throws Exception {
        FileDataSet inline = OptNodeParamUtil.getFileParam(
            node(JSONObject.of("file", JSONObject.of(
                ConstantValue.FILE_NAME, "inline.txt",
                ConstantValue.FILE_CONTENT, "inline content"
            ))),
            transform(),
            mock(FileManager.class),
            "APP1",
            "file"
        );
        assertEquals("inline.txt", inline.getFileName());
        assertEquals("inline content", inline.getFieldValue(ConstantValue.FILE_CONTENT));

        FileManager fileManager = mock(FileManager.class);
        when(fileManager.loadFileContent(eq("T0000001"), eq("FILE-42"))).thenReturn(JSONObject.of(
            ConstantValue.FILE_NAME, "remote.txt",
            ConstantValue.FILE_CONTENT, "remote content"
        ));
        FileDataSet byId = OptNodeParamUtil.getFileParam(
            node(JSONObject.of("file", JSONObject.of("__type__", "fileId", "value", "${fileId}"))),
            transformWithFileFields(),
            fileManager,
            "APP1",
            "file"
        );
        assertEquals("remote.txt", byId.getFileName());
        verify(fileManager).loadFileContent("T0000001", "FILE-42");

        FileInfo fileInfo = new FileInfo();
        fileInfo.setFileId("PATH-ID");
        fileInfo.setFileName("path.txt");
        fileInfo.setFileMd5("MD5-1");
        fileInfo.setFileSize(5L);
        when(fileManager.getLastVersionFileByPath(eq("LIB1"), eq(List.of("folder")), eq("path.txt")))
            .thenReturn(fileInfo);
        when(fileManager.loadFileStream(anyString())).thenReturn(
            new ByteArrayInputStream("path content".getBytes(StandardCharsets.UTF_8)));

        FileDataSet byPath = OptNodeParamUtil.getFileParam(
            node(JSONObject.of("file", JSONObject.of("__type__", "filePath", "value", "${filePath}"))),
            transformWithFileFields(),
            fileManager,
            "DEFAULT_LIB",
            "file"
        );

        assertEquals("path.txt", byPath.getFileName());
        verify(fileManager).getLastVersionFileByPath("LIB1", List.of("folder"), "path.txt");
        verify(fileManager).loadFileStream("MD5-1");
    }

    private BizModelJSONTransform transformWithFileFields() {
        var bizModel = bizModel();
        bizModel.putDataSet("fileId", "FILE-42");
        bizModel.putDataSet("filePath", "LIB1:folder/path.txt");
        return transform(bizModel);
    }

    @Test
    void uploadResponsePathCanBeUsedUnchangedAsTypedFilePathInTheCurrentApplication() throws Exception {
        FileInfo uploaded = new FileInfo();
        uploaded.setFileId("UPLOADED-TEMPLATE");
        uploaded.setLibraryId("APP1");
        uploaded.setFolderId("templates-folder");
        uploaded.setFileName("模板.xlsx");
        uploaded.setFileMd5("template-content");
        uploaded.setFileSize(8L);
        FileFolderInfo folder = new FileFolderInfo();
        folder.setFolderId("templates-folder");
        folder.setLibraryId("APP1");
        FileFolderManager libraries = mock(FileFolderManager.class);
        when(libraries.getFileFolderInfoById("templates-folder")).thenReturn(folder);
        when(libraries.getFileFolderPath(folder)).thenReturn("static/templates");
        FileUploadManagerImpl uploads = new FileUploadManagerImpl();
        ReflectionTestUtils.setField(uploads, "fileFolderManager", libraries);
        JSONObject response = uploads.uploadedFileInfo(uploaded);

        FileManager files = mock(FileManager.class);
        when(files.getLastVersionFileByPath("APP1", List.of("static", "templates"), "模板.xlsx"))
            .thenReturn(uploaded);
        when(files.loadFileStream("template-content"))
            .thenReturn(new ByteArrayInputStream("template".getBytes(StandardCharsets.UTF_8)));
        FileDataSet result = OptNodeParamUtil.getFileParam(
            node(JSONObject.of("templateFile", JSONObject.of("__type__", "filePath", "value", response.getString("path")))),
            transform(), files, "APP1", "templateFile");

        assertEquals("static/templates/模板.xlsx", response.getString("path"));
        assertEquals("模板.xlsx", result.getFileName());
        try (var input = result.getFileInputStream()) {
            assertEquals("template", new String(input.readAllBytes(), StandardCharsets.UTF_8));
        }
        verify(files).getLastVersionFileByPath("APP1", List.of("static", "templates"), "模板.xlsx");
        verify(files, never()).loadFileContent(anyString(), anyString());
    }

    private void assertNumber(double expected, Object actual) {
        assertInstanceOf(Number.class, actual);
        assertEquals(expected, ((Number) actual).doubleValue(), 0.0001);
    }
    @Test
    void emptyMapValuesDoNotBecomeADataEntry() {
        assertNull(OptNodeParamUtil.getMapParam(node(new JSONObject()), transform(), "p"));
        for (Object value : new Object[]{new JSONObject(), new JSONArray(),
                JSONObject.of("__type__", "list-as-map", "value", new JSONArray())}) {
            Map<String, Object> result = OptNodeParamUtil.getMapParam(node(JSONObject.of("p", value)), transform(), "p");
            assertTrue(result.isEmpty(), () -> "Empty map parameter became " + result);
            result.put("callerMayAddAValue", true);
        }
        var model = bizModel();
        model.putDataSet("emptyMapValue", new java.util.ArrayList<>());
        Map<String, Object> result = OptNodeParamUtil.getMapParam(node(JSONObject.of("p",
                JSONObject.of("__type__", "variable", "value", "emptyMapValue"))), transform(model), "p");
        assertTrue(result.isEmpty());
        result.put("callerMayAddAValue", true);
    }

    @Test
    void nonemptyMapsAndTypedMapExpressionsKeepTheirValues() {
        Object value = JSONObject.of("id", JSONObject.of("__type__", "variable", "value", "age"));
        Map<String, Object> literal = OptNodeParamUtil.getMapParam(node(JSONObject.of("p", value)), transform(), "p");
        assertEquals(1, literal.size());
        assertNumber(18, literal.get("id"));
        JSONObject typed = JSONObject.of("__type__", "list-as-map", "value", JSONArray.of(
                JSONObject.of("key", "id", "value", JSONObject.of("__type__", "variable", "value", "age"))));
        Map<String, Object> evaluated = OptNodeParamUtil.getMapParam(node(JSONObject.of("p", typed)), transform(), "p");
        assertEquals(1, evaluated.size());
        assertNumber(18, evaluated.get("id"));
    }

}
