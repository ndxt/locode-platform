package net.locode.platform.application.utils;

import com.alibaba.fastjson2.JSON;
import com.alibaba.fastjson2.JSONArray;
import com.alibaba.fastjson2.JSONObject;
import com.centit.support.common.ObjectException;
import org.junit.jupiter.api.Assertions;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.NullSource;
import org.junit.jupiter.params.provider.ValueSource;

class ProjectDocumentArchiveFormatTest {
    @ParameterizedTest
    @ValueSource(strings = {"plan", "requirement"})
    void markdownContentRemainsTheOriginalStringIncludingWhitespace(String type) {
        String text = "# 文档\r\n  {unfinished JSON}\r\n\r\n";
        JSONObject nativeBody = document(type, text);
        JSONObject archived = ProjectDocumentArchiveFormat.toArchive(nativeBody);
        Assertions.assertEquals(text, archived.get("docContent"));
        Assertions.assertEquals(nativeBody, ProjectDocumentArchiveFormat.toDatabase(archived));
    }

    @ParameterizedTest
    @ValueSource(strings = {" { \"key\": [1, null, true], \"label\": \"名字\" } ", " [1, {\"id\":2}] ", "true", "12.5", "\"a JSON scalar string\""})
    void nonMarkdownContentIsEmbeddedJsonAndDecodesAtTheDatabaseBoundary(String text) {
        JSONObject nativeBody = document("document", text);
        JSONObject archived = ProjectDocumentArchiveFormat.toArchive(nativeBody);
        Assertions.assertEquals(JSON.parse(text), archived.get("docContent"));
        JSONObject decoded = ProjectDocumentArchiveFormat.toDatabase(archived);
        Assertions.assertInstanceOf(String.class, decoded.get("docContent"));
        Assertions.assertEquals(JSON.parse(text), JSON.parse(decoded.getString("docContent")));
        Assertions.assertEquals(text, nativeBody.getString("docContent"));
        if (JSON.parse(text) instanceof JSONObject) Assertions.assertInstanceOf(JSONObject.class, archived.get("docContent"));
        if (JSON.parse(text) instanceof JSONArray) Assertions.assertInstanceOf(JSONArray.class, archived.get("docContent"));
    }

    @ParameterizedTest
    @NullSource
    @ValueSource(strings = {"null", " \r\n null \t"})
    void databaseNullAndJsonNullNormalizeToDatabaseNull(String text) {
        JSONObject archived = ProjectDocumentArchiveFormat.toArchive(document("tableDesign", text));
        Assertions.assertTrue(archived.containsKey("docContent"));
        Assertions.assertNull(archived.get("docContent"));
        Assertions.assertNull(ProjectDocumentArchiveFormat.toDatabase(archived).get("docContent"));
    }

    @ParameterizedTest
    @ValueSource(strings = {"", " \r\n ", "not json", "{unfinished", "{\"a\":1,\"a\":2}", "{} trailing", "//comment\n{}", "{\"number\":NaN}"})
    void invalidDatabaseJsonBlocksTheArchiveInsteadOfRepairingUserContent(String text) {
        JSONObject nativeBody = document("ontology", text);
        Assertions.assertThrows(ObjectException.class, () -> ProjectDocumentArchiveFormat.toArchive(nativeBody));
        Assertions.assertEquals(text, nativeBody.getString("docContent"));
    }

    @Test
    void archiveScalarStringsAreValuesAndAreNeverParsedAsAnotherJsonLayer() {
        JSONObject archived = document("document", "{\"looksLikeJson\":true}");
        String stored = ProjectDocumentArchiveFormat.toDatabase(archived).getString("docContent");
        Assertions.assertEquals(archived.getString("docContent"), JSON.parse(stored));
        Assertions.assertNotEquals(archived.getString("docContent"), stored);
    }

    private static JSONObject document(String type, String text) {
        JSONObject body = JSONObject.of("docId", "native-document", "applicationId", "app", "docType", type);
        body.put("docContent", text);
        return body;
    }
}
