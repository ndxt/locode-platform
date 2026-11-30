package net.locode.platform.application.service.impl;

import com.alibaba.fastjson2.JSON;
import com.alibaba.fastjson2.JSONObject;
import com.centit.support.common.ObjectException;
import net.locode.platform.application.controller.ApplicationController;
import net.locode.platform.application.dao.ApplicationInfoDao;
import net.locode.platform.application.dao.ModuleInfoDao;
import net.locode.platform.application.po.ApplicationInfo;
import net.locode.platform.application.service.ProjectWriteGateManager;
import net.locode.platform.application.utils.ApplicationConfigurationFields;
import net.locode.platform.file.service.FileLibraryManager;
import net.locode.platform.file.service.FileFolderManager;
import net.locode.platform.framework.certification.SecurityMetadata;
import net.locode.platform.im.dao.ImGroupDao;
import net.locode.platform.system.dao.WorkGroupDao;
import net.locode.platform.system.po.UserInfo;
import net.locode.platform.system.service.TenantManager;
import org.junit.jupiter.api.Assertions;
import org.junit.jupiter.api.Test;
import org.mockito.ArgumentCaptor;
import org.mockito.MockedStatic;
import org.mockito.Mockito;
import org.springframework.test.util.ReflectionTestUtils;

import java.util.List;

class ApplicationConfigurationSafetyTest {
    @Test
    void ordinarySerializationHidesEntireGitConfigurationAndKeepsDecimalCounters() {
        ApplicationInfo application = application();
        application.setGitConfig(JSONObject.of("tokenCiphertext", "private-ciphertext", "repositoryUrl", "https://private-repository.invalid/repo.git"));
        application.setProjectRevision(9007199254740993L);
        JSONObject response = JSON.parseObject(JSON.toJSONString(application));
        Assertions.assertFalse(response.containsKey("gitConfig"));
        Assertions.assertFalse(response.toJSONString().contains("private-"));
        Assertions.assertFalse(application.toString().contains("private-"));
        Assertions.assertEquals("9007199254740993", response.get("projectRevision"));
        Assertions.assertEquals("7", response.get("gitConfigRevision"));
        Assertions.assertEquals("3", response.get("generation"));
    }

    @Test
    void httpPatchRequiresOriginalStringRevisionAndIgnoresProtectedColumns() {
        JSONObject input = JSONObject.of("applicationId", "app", "projectRevision", "5", "appName", "Changed",
                "gitConfig", JSONObject.of("tokenCiphertext", "untrusted"), "projectIdentity", "attacker",
                "generation", "0", "gitConfigRevision", "0", "topUnit", "attacker-tenant");
        ApplicationInfo patch = ReflectionTestUtils.invokeMethod(ApplicationController.class, "applicationPatch", input);
        Assertions.assertEquals(5L, patch.getProjectRevision());
        Assertions.assertNull(patch.getGitConfig());
        Assertions.assertNull(patch.getProjectIdentity());
        Assertions.assertNull(patch.getGeneration());
        Assertions.assertNull(patch.getGitConfigRevision());
        Assertions.assertNull(patch.getTopUnit());
        for (Object value : new Object[]{5L, "05", "-1", "9223372036854775808"}) {
            input.put("projectRevision", value);
            Assertions.assertThrows(ObjectException.class,
                    () -> ReflectionTestUtils.invokeMethod(ApplicationController.class, "applicationPatch", input));
        }
        input.remove("projectRevision");
        Assertions.assertThrows(ObjectException.class,
                () -> ReflectionTestUtils.invokeMethod(ApplicationController.class, "applicationPatch", input));
    }

    @Test
    void ordinarySaveUsesActualTenantAndPreservesGitIdentityAndNestedExtensions() {
        ApplicationInfo stored = application();
        ApplicationInfoDao dao = Mockito.mock(ApplicationInfoDao.class);
        Mockito.when(dao.getApplicationForUpdate("app")).thenReturn(stored);
        Mockito.when(dao.updateApplicationInfoFields(Mockito.any(), Mockito.anyList(), Mockito.eq(5L))).thenReturn(1);
        ApplicationManagerImpl manager = manager(dao);
        ApplicationInfo patch = new ApplicationInfo();
        patch.setApplicationId("app"); patch.setTopUnit("untrusted-tenant"); patch.setProjectRevision(5L);
        patch.setAppName("Changed"); patch.setProjectIdentity("untrusted-identity"); patch.setGeneration(0L);
        patch.setGitConfig(JSONObject.of("enabled", false)); patch.setGitConfigRevision(0L);
        patch.setAppSetUp(JSONObject.of("useCss", true, "im", JSONObject.of("mode", "new")));
        try (MockedStatic<SecurityMetadata> security = Mockito.mockStatic(SecurityMetadata.class)) {
            manager.updateApplicationInfo(patch, "3", user());
            security.verify(() -> SecurityMetadata.assertAdminOrDeveloper("real-tenant", "app", "user"));
        }
        ArgumentCaptor<List<String>> fields = ArgumentCaptor.forClass(List.class);
        Mockito.verify(dao).updateApplicationInfoFields(Mockito.same(stored), fields.capture(), Mockito.eq(5L));
        Assertions.assertEquals(List.of("appName", "appSetUp"), fields.getValue());
        Assertions.assertEquals("AAAAAAAAAAAAAAAAAAAAAA", stored.getProjectIdentity());
        Assertions.assertEquals(7L, stored.getGitConfigRevision()); Assertions.assertEquals(3L, stored.getGeneration());
        Assertions.assertEquals("cipher", stored.getGitConfig().getString("tokenCiphertext"));
        Assertions.assertEquals("retained", stored.getAppSetUp().getJSONObject("im").getString("extension"));
        Assertions.assertEquals("new", stored.getAppSetUp().getJSONObject("im").getString("mode"));
        Assertions.assertEquals("unknown-value", stored.getAppSetUp().getString("unknownExtension"));
        Assertions.assertEquals(6L, patch.getProjectRevision());
    }

    @Test
    void staleMissingAndDeletedSavesNeverReachSqlUpdate() {
        ApplicationInfo stored = application();
        ApplicationInfoDao dao = Mockito.mock(ApplicationInfoDao.class);
        Mockito.when(dao.getApplicationForUpdate("app")).thenReturn(stored);
        ApplicationManagerImpl manager = manager(dao);
        ApplicationInfo patch = new ApplicationInfo(); patch.setApplicationId("app"); patch.setAppName("Changed");
        try (MockedStatic<SecurityMetadata> ignored = Mockito.mockStatic(SecurityMetadata.class)) {
            Assertions.assertThrows(ObjectException.class, () -> manager.updateApplicationInfo(patch, "3", user()));
            patch.setProjectRevision(4L);
            Assertions.assertThrows(ObjectException.class, () -> manager.updateApplicationInfo(patch, "3", user()));
            patch.setProjectRevision(5L); stored.setAppStatus("F");
            Assertions.assertThrows(ObjectException.class, () -> manager.updateApplicationInfo(patch, "3", user()));
        }
        Mockito.verify(dao, Mockito.never()).updateApplicationInfoFields(Mockito.any(), Mockito.anyList(), Mockito.anyLong());
    }

    @Test
    void runtimePatchRejectsGitSecretsAtAnyDepthAndInvalidKnownFieldTypes() {
        for (JSONObject patch : new JSONObject[]{JSONObject.of("useCss", "true"), JSONObject.of("logLevel", 7),
                JSONObject.of("cssCode", new JSONObject()), JSONObject.of("im", JSONObject.of("tokenCiphertext", "x"))}) {
            Assertions.assertThrows(ObjectException.class, () -> ApplicationConfigurationFields.validateRuntimePatch(patch));
        }
        JSONObject original = JSONObject.of("im", JSONObject.of("mode", "old", "extension", 1), "future", JSONObject.of("x", 2));
        JSONObject merged = ApplicationConfigurationFields.merge(original, JSONObject.of("im", JSONObject.of("mode", "new")));
        Assertions.assertEquals("old", original.getJSONObject("im").getString("mode"));
        Assertions.assertEquals(1, merged.getJSONObject("im").getIntValue("extension"));
        Assertions.assertEquals(2, merged.getJSONObject("future").getIntValue("x"));
        Assertions.assertThrows(ObjectException.class, () -> ApplicationConfigurationFields.nextRevision(Long.MAX_VALUE));
    }

    @Test
    void createGeneratesIdentityAndCountersAndDiscardsClientGitFields() {
        ApplicationInfoDao dao = Mockito.mock(ApplicationInfoDao.class);
        ApplicationManagerImpl manager = manager(dao);
        ReflectionTestUtils.setField(manager, "moduleInfoDao", Mockito.mock(ModuleInfoDao.class));
        ReflectionTestUtils.setField(manager, "workGroupDao", Mockito.mock(WorkGroupDao.class));
        ReflectionTestUtils.setField(manager, "imGroupDao", Mockito.mock(ImGroupDao.class));
        ReflectionTestUtils.setField(manager, "tenantManager", Mockito.mock(TenantManager.class));
        ReflectionTestUtils.setField(manager, "fileLibraryManager", Mockito.mock(FileLibraryManager.class));
        ReflectionTestUtils.setField(manager, "fileFolderManager", Mockito.mock(FileFolderManager.class));
        ApplicationInfo request = application(); request.setProjectManager("manager");
        request.setProjectIdentity("attacker"); request.setProjectRevision(999L); request.setImGroupId("attacker-group");
        try (MockedStatic<SecurityMetadata> ignored = Mockito.mockStatic(SecurityMetadata.class)) {
            manager.createApplication(request, user());
        }
        Mockito.verify(dao).saveNewObject(Mockito.same(request));
        Assertions.assertTrue(request.getProjectIdentity().matches("[A-Za-z0-9_-]{22}"));
        Assertions.assertNull(request.getGitConfig()); Assertions.assertNull(request.getImGroupId());
        Assertions.assertEquals(0L, request.getProjectRevision()); Assertions.assertEquals(0L, request.getGitConfigRevision());
        Assertions.assertEquals(0L, request.getGeneration());
    }

    private static ApplicationManagerImpl manager(ApplicationInfoDao dao) {
        ApplicationManagerImpl manager = new ApplicationManagerImpl();
        ReflectionTestUtils.setField(manager, "fileLibraryManager", Mockito.mock(FileLibraryManager.class));
        ReflectionTestUtils.setField(manager, "fileFolderManager", Mockito.mock(FileFolderManager.class));
        ReflectionTestUtils.setField(manager, "applicationInfoDao", dao);
        ReflectionTestUtils.setField(manager, "runtimePageValidator", new ApplicationRuntimePageValidator());
        ProjectWriteGateManager gate = Mockito.mock(ProjectWriteGateManager.class);
        Mockito.lenient().when(gate.execute(Mockito.anyString(), Mockito.anyString(), Mockito.any(), Mockito.any(), Mockito.any()))
                .thenAnswer(call -> ((java.util.function.Supplier<?>) call.getArgument(4)).get());
        Mockito.lenient().when(gate.projectState("app")).thenReturn(JSONObject.of("projectRevision", "6", "generation", "3"));
        ReflectionTestUtils.setField(manager, "projectWriteGateManager", gate);
        return manager;
    }

    static ApplicationInfo application() {
        ApplicationInfo application = new ApplicationInfo();
        application.setApplicationId("app"); application.setTopUnit("real-tenant"); application.setAppName("Original");
        application.setAppStatus("T"); application.setProjectIdentity("AAAAAAAAAAAAAAAAAAAAAA");
        application.setGitConfigRevision(7L); application.setProjectRevision(5L); application.setGeneration(3L);
        application.setGitConfig(JSONObject.of("tokenCiphertext", "cipher"));
        application.setAppSetUp(JSONObject.of("im", JSONObject.of("mode", "old", "extension", "retained"), "unknownExtension", "unknown-value"));
        return application;
    }

    static UserInfo user() { UserInfo user = new UserInfo(); user.setUserCode("user"); return user; }
}
