package net.locode.platform.application.service.impl;

import com.alibaba.fastjson2.JSONObject;
import net.locode.platform.application.dto.ProjectImportDefinition;
import org.junit.jupiter.api.Assertions;
import org.junit.jupiter.api.Test;

class ProjectRestoreDigestTest {
    private ProjectImportDefinition api(JSONObject body) {
        body.put("optApiId", "api-original");
        return ProjectImportDefinition.of("api", JSONObject.of("optApiId", "api-original"),
                "DRAFT", null, "PROJECT", null, body);
    }

    @Test
    void dateComparisonDoesNotConvertOrValidateOtherBusinessFields() {
        ProjectImportDefinition definition = api(JSONObject.of("publishTime", "2026-10-08T10:20:30+08:00",
                "schemaProps", "unfinished editor value"));
        Assertions.assertDoesNotThrow(() -> ProjectRestoreApplyManagerImpl.businessDigest(definition));
        Assertions.assertEquals("unfinished editor value", definition.body().get("schemaProps"));
        Assertions.assertEquals("2026-10-08T10:20:30+08:00", definition.body().get("publishTime"));
    }

    @Test
    void equivalentNativeDateRepresentationsHaveTheSameDigest() {
        ProjectImportDefinition text = api(JSONObject.of("publishTime", "2026-10-08T10:20:30+08:00"));
        ProjectImportDefinition epoch = api(JSONObject.of("publishTime", 1791426030000L));
        Assertions.assertEquals(ProjectRestoreApplyManagerImpl.businessDigest(text),
                ProjectRestoreApplyManagerImpl.businessDigest(epoch));
    }

    @Test
    void unrecognizedDateIsRetainedAsComparisonContent() {
        ProjectImportDefinition first = api(JSONObject.of("publishTime", "raw-date-one"));
        ProjectImportDefinition second = api(JSONObject.of("publishTime", "raw-date-two"));
        Assertions.assertNotEquals(ProjectRestoreApplyManagerImpl.businessDigest(first),
                ProjectRestoreApplyManagerImpl.businessDigest(second));
        Assertions.assertEquals("raw-date-one", first.body().get("publishTime"));
    }
}
