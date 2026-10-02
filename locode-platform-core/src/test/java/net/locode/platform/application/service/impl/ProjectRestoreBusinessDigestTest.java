package net.locode.platform.application.service.impl;

import com.alibaba.fastjson2.JSONObject;
import net.locode.platform.application.dto.ProjectImportBindingIndex.TypedKey;
import net.locode.platform.application.dto.ProjectImportDefinition;
import net.locode.platform.application.utils.ProjectArchiveSupport;
import org.junit.jupiter.api.Assertions;
import org.junit.jupiter.api.Test;

import java.text.SimpleDateFormat;
import java.nio.charset.StandardCharsets;
import java.util.Date;
import java.util.List;

class ProjectRestoreBusinessDigestTest {
    private static final long PUBLISHED_AT = 1_700_000_000_000L;

    @Test
    void onlyDeclaredApiSchedulingReceiptsAreExcludedIncludingNullAndNonNullValues() {
        JSONObject original = apiBody();
        String expected = digest("api", "DRAFT", original);
        for (JSONObject receipts : List.of(JSONObject.of("lastRunTime", null, "nextRunTime", null),
                JSONObject.of("lastRunTime", 123L), JSONObject.of("nextRunTime", 456L),
                JSONObject.of("lastRunTime", 123L, "nextRunTime", 456L))) {
            JSONObject current = new JSONObject(original); current.putAll(receipts);
            Assertions.assertEquals(expected, digest("api", "DRAFT", current));
        }
    }

    @Test
    void declaredPublicationDatesUseTheSameNativeValueForDraftAndPublishedDefinitions() {
        String archiveText = new SimpleDateFormat("yyyy-MM-dd HH:mm:ss").format(new Date(PUBLISHED_AT));
        for (String kind : List.of("api", "page", "flow")) for (String state : List.of("DRAFT", "PUBLISHED")) {
            String field = "flow".equals(kind) ? "flowPublishTime" : "publishTime";
            Assertions.assertEquals(digest(kind, state, JSONObject.of(field, archiveText)),
                    digest(kind, state, JSONObject.of(field, PUBLISHED_AT)), kind + "/" + state);
        }
    }

    @Test
    void publicationDatesRemainSemanticAndNullIsNotCollapsedIntoAnAbsentField() {
        for (String kind : List.of("api", "page", "flow")) {
            String field = "flow".equals(kind) ? "flowPublishTime" : "publishTime";
            Assertions.assertNotEquals(digest(kind, "DRAFT", JSONObject.of(field, PUBLISHED_AT)),
                    digest(kind, "DRAFT", JSONObject.of(field, PUBLISHED_AT + 1L)));
            Assertions.assertNotEquals(digest(kind, "DRAFT", new JSONObject()),
                    digest(kind, "DRAFT", JSONObject.of(field, null)));
        }
    }

    @Test
    void receiptAndDateNamesInOtherKindsRemainOrdinaryProtectedContent() {
        for (String field : List.of("lastRunTime", "nextRunTime", "publishTime", "flowPublishTime")) {
            Assertions.assertNotEquals(digest("module", "CURRENT", new JSONObject()),
                    digest("module", "CURRENT", JSONObject.of(field, null)));
            Assertions.assertNotEquals(digest("module", "CURRENT", JSONObject.of(field, "2023-11-14 22:13:20")),
                    digest("module", "CURRENT", JSONObject.of(field, PUBLISHED_AT)));
        }
    }

    @Test
    void unknownNonDateAndNestedFieldsRemainStrict() {
        for (String field : List.of("lastRunTimeExtra", "nextRunTimeExtra", "unknownTime", "optDesc")) {
            Assertions.assertNotEquals(digest("api", "DRAFT", apiBody()),
                    digest("api", "DRAFT", with(apiBody(), field, null)));
        }
        for (String field : List.of("lastRunTime", "nextRunTime", "publishTime", "flowPublishTime")) {
            Assertions.assertNotEquals(digest("api", "DRAFT", with(apiBody(), "extProps", JSONObject.of(field, 123L))),
                    digest("api", "DRAFT", with(apiBody(), "extProps", JSONObject.of(field, 456L))));
        }
        Assertions.assertNotEquals(digest("api", "DRAFT", with(apiBody(), "optName", "Original")),
                digest("api", "DRAFT", with(apiBody(), "optName", "Changed")));
    }

    @Test
    void sourceIdentityProjectionStillDistinguishesAnExplicitDifferentLineage() {
        Assertions.assertEquals(digest("api", "DRAFT", with(apiBody(), "sourceId", null)),
                digest("api", "DRAFT", with(apiBody(), "sourceId", "original-api")));
        Assertions.assertNotEquals(digest("api", "DRAFT", with(apiBody(), "sourceId", null)),
                digest("api", "DRAFT", with(apiBody(), "sourceId", "different-lineage")));
    }

    @Test
    void comparisonCannotRewriteFrozenNativeBodyBytesOrLoosenNativeTargetProofs() {
        ProjectImportDefinition original = definition("api", "DRAFT", with(apiBody(), "publishTime", "2023-11-14 22:13:20"));
        String frozen = original.bodyJson();
        ProjectRestoreApplyManagerImpl.businessDigest(original);
        Assertions.assertEquals(frozen, original.bodyJson());
        for (String field : List.of("sourceId", "optName", "unknownTime")) {
            ProjectImportDefinition changed = definition("api", "DRAFT", with(original.body(), field, "concurrent-change"));
            Assertions.assertNotEquals(ProjectImportNativeTargetLoader.portableDigest("api", List.of(original)),
                    ProjectImportNativeTargetLoader.portableDigest("api", List.of(changed)));
        }
    }

    private static JSONObject apiBody() { return JSONObject.of("optApiId", "original-api", "optName", "Original API"); }
    private static JSONObject with(JSONObject body, String field, Object value) { JSONObject result = new JSONObject(body); result.put(field, value); return result; }
    private static String digest(String kind, String state, JSONObject body) { return ProjectRestoreApplyManagerImpl.businessDigest(definition(kind, state, body)); }
    private static ProjectImportDefinition definition(String kind, String state, JSONObject body) {
        String key = switch (kind) { case "api" -> "optApiId"; case "page" -> "pageId"; case "flow" -> "flowCode"; default -> "moduleId"; };
        return new ProjectImportDefinition(TypedKey.of(kind, JSONObject.of(key, "original-" + kind)), state,
                "DRAFT".equals(state) ? "0" : "1", "PROJECT", null,
                new String(ProjectArchiveSupport.canonicalBytes(body), StandardCharsets.UTF_8));
    }
}
