package net.locode.platform.application.utils;

import com.alibaba.fastjson2.JSON;
import com.alibaba.fastjson2.JSONArray;
import com.alibaba.fastjson2.JSONObject;
import net.locode.platform.application.dto.ProjectArchivePackage;
import org.junit.jupiter.api.Assertions;
import org.junit.jupiter.api.Test;

import java.nio.charset.StandardCharsets;
import java.util.LinkedHashMap;
import java.util.Map;

class ProjectArchiveModelTest {
    @Test
    void freezesNestedManifestAndFileBytesAtEveryBoundaryIncludingExplicitNull() {
        JSONObject manifest = JSONObject.of("definitions", JSONArray.of(JSONObject.of("state", "CURRENT", "version", null)));
        byte[] bytes = "original\n".getBytes(StandardCharsets.UTF_8);
        Map<String, byte[]> files = new LinkedHashMap<>(); files.put("workspace/source.ts", bytes);
        ProjectArchivePackage archive = new ProjectArchivePackage(manifest, files);
        manifest.getJSONArray("definitions").getJSONObject(0).put("state", "MUTATED"); bytes[0] = 'X'; files.clear();
        archive.manifest().getJSONArray("definitions").getJSONObject(0).remove("version");
        archive.files().get("workspace/source.ts")[0] = 'Y';
        Assertions.assertEquals("CURRENT", archive.manifest().getJSONArray("definitions").getJSONObject(0).getString("state"));
        Assertions.assertTrue(archive.manifest().getJSONArray("definitions").getJSONObject(0).containsKey("version"));
        Assertions.assertNull(archive.manifest().getJSONArray("definitions").getJSONObject(0).get("version"));
        Assertions.assertEquals("original\n", new String(archive.files().get("workspace/source.ts"), StandardCharsets.UTF_8));
        Assertions.assertThrows(UnsupportedOperationException.class, () -> archive.files().put("new", new byte[0]));
    }

    @Test
    void typedPortableIdentityKeepsScalarsAndHashesCompleteCompoundLongAndReservedKeys() {
        Assertions.assertEquals("p1", ProjectArchiveSupport.portableKey("page", JSONObject.of("pageId", "p1")));
        JSONObject tuple = JSONObject.of("moduleId", "a/b|module", "roleCode", "x".repeat(160));
        String expected = "sha256:" + ProjectArchiveSupport.sha256("{\"kind\":\"flow-role\",\"sourceKey\":{\"moduleId\":\"a/b|module\",\"roleCode\":\"".concat("x".repeat(160)).concat("\"}}").getBytes(StandardCharsets.UTF_8));
        Assertions.assertEquals(expected, ProjectArchiveSupport.portableKey("flow-role", tuple));
        Assertions.assertEquals(71, expected.length());
        Assertions.assertNotEquals(ProjectArchiveSupport.portableKey("flow-role", tuple), ProjectArchiveSupport.portableKey("flow-organize", tuple));
        Assertions.assertTrue(ProjectArchiveSupport.portableKey("file-node", JSONObject.of("id", "n".repeat(160))).startsWith("sha256:"));
        Assertions.assertNotEquals("sha256:literal", ProjectArchiveSupport.portableKey("page", JSONObject.of("pageId", "sha256:literal")));
    }

    @Test
    void canonicalDigestSortsObjectsPreservesArraysAndIgnoresOnlySpecifiedAuditFields() {
        JSONObject first = JSON.parseObject("{\"z\":null,\"a\":{\"b\":2,\"a\":1},\"items\":[2,1]}");
        JSONObject second = JSON.parseObject("{\"items\":[2,1],\"a\":{\"a\":1,\"b\":2},\"z\":null}");
        Assertions.assertArrayEquals(ProjectArchiveSupport.canonicalBytes(first), ProjectArchiveSupport.canonicalBytes(second));
        Assertions.assertEquals("{\"a\":{\"a\":1,\"b\":2},\"items\":[2,1],\"z\":null}", new String(ProjectArchiveSupport.canonicalBytes(first), StandardCharsets.UTF_8));
        String digest = ProjectArchiveSupport.contentDigest(first);
        first.put("createdAt", "now"); first.put("createdBy", "actor"); first.put("captureRevision", "9223372036854775807"); first.put("contentDigest", "arbitrary");
        Assertions.assertEquals(digest, ProjectArchiveSupport.contentDigest(first));
        first.put("items", JSONArray.of(1, 2));
        Assertions.assertNotEquals(digest, ProjectArchiveSupport.contentDigest(first));
    }
}
