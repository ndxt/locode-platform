package net.locode.platform.application.service.impl;

import com.alibaba.fastjson2.JSONObject;
import com.alibaba.fastjson2.JSONWriter;
import net.locode.platform.application.dto.ProjectImportBindingIndex.TypedKey;
import net.locode.platform.application.po.ApplicationInfo;
import net.locode.platform.application.service.ArtifactModuleResolver;
import net.locode.platform.application.service.ProjectImportApplyManager.Decision;
import net.locode.platform.application.service.ProjectImportReferenceManager.ConvertedDefinition;
import net.locode.platform.application.service.ProjectWriteGateManager;
import net.locode.platform.dde.dao.OptApiDraftDao;
import net.locode.platform.dde.po.OptApiDraft;
import net.locode.platform.dde.service.impl.OptApiInfoManagerImpl;
import net.locode.platform.system.po.UserInfo;
import org.junit.jupiter.api.Assertions;
import org.junit.jupiter.api.Test;
import org.mockito.ArgumentCaptor;
import org.mockito.Mockito;
import org.springframework.test.util.ReflectionTestUtils;

class ProjectImportApiDescriptionTest {
    @Test
    void newImportedBodyAndItsExpectedDigestUseTheSameDescriptionProjection() {
        OptApiDraftDao drafts = Mockito.mock(OptApiDraftDao.class);
        ArtifactModuleResolver modules = Mockito.mock(ArtifactModuleResolver.class);
        Mockito.when(modules.resolveApiModule("app", "module")).thenReturn("module");
        OptApiInfoManagerImpl apis = new OptApiInfoManagerImpl();
        ReflectionTestUtils.setField(apis, "optApiDraftDao", drafts);
        ReflectionTestUtils.setField(apis, "artifactModuleResolver", modules);
        ProjectImportDraftWriter writer = new ProjectImportDraftWriter();
        ReflectionTestUtils.setField(writer, "apis", apis);
        ReflectionTestUtils.setField(writer, "gate", Mockito.mock(ProjectWriteGateManager.class));
        String full = "a".repeat(255) + "😀tail";
        String script = "full script".repeat(100);
        JSONObject body = JSONObject.of("optApiId", "api", "applicationId", "app", "topUnit", "tenant", "moduleId", "module", "optDesc", full,
                "schemaProps", JSONObject.of("meta", JSONObject.of("optDesc", full), "gatewayEditorDocument",
                        JSONObject.of("meta", JSONObject.of("optDesc", full))),
                "dataOptDescJson", JSONObject.of("scriptText", script),
                "extProps", JSONObject.of("requestBody", JSONObject.of("description", full)));
        TypedKey key = TypedKey.of("api", JSONObject.of("optApiId", "api"));
        ConvertedDefinition definition = new ConvertedDefinition(key, key, "DRAFT", "0", "DRAFT_ONLY",
                OptApiDraft.class.getName(), body.toJSONString());
        String expected = ProjectImportDraftWriter.expectedDraftDigest(definition);
        ApplicationInfo app = new ApplicationInfo(); app.setApplicationId("app"); app.setTopUnit("tenant");
        UserInfo user = new UserInfo(); user.setUserCode("author");
        writer.write(app, definition, Decision.CREATE, null, user);
        ArgumentCaptor<OptApiDraft> saved = ArgumentCaptor.forClass(OptApiDraft.class);
        Mockito.verify(drafts).saveNewObject(saved.capture());
        Assertions.assertEquals("a".repeat(255), saved.getValue().getOptDesc());
        Assertions.assertEquals(script, saved.getValue().getDataOptDescJson().getString("scriptText"));
        Assertions.assertEquals(full, saved.getValue().getExtProps().getJSONObject("requestBody").getString("description"));
        ConvertedDefinition projected = new ConvertedDefinition(key, key, "DRAFT", "0", "DRAFT_ONLY",
                OptApiDraft.class.getName(), ProjectImportNativeKeys.entity(saved.getValue()).toJSONString(JSONWriter.Feature.WriteMapNullValue));
        Assertions.assertEquals(expected, ProjectImportDraftWriter.expectedDraftDigest(projected));
        Assertions.assertEquals(full, definition.body().getString("optDesc"));
    }
}
