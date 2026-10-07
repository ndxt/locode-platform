package net.locode.platform.application.service.impl;

import com.alibaba.fastjson2.JSONObject;
import com.centit.support.common.ObjectException;
import net.locode.platform.application.dao.ApplicationInfoDao;
import net.locode.platform.application.po.ApplicationInfo;
import net.locode.platform.application.utils.GitConfigCrypto;
import net.locode.platform.application.utils.GitConfigValidator;
import net.locode.platform.framework.certification.SecurityMetadata;
import org.junit.jupiter.api.Assertions;
import org.junit.jupiter.api.Test;
import org.mockito.MockedStatic;
import org.mockito.Mockito;
import org.springframework.test.util.ReflectionTestUtils;

import java.util.Base64;

class ApplicationConfigurationMigrationTest {
    @Test
    void runtimeFieldsMoveWithLegacyPriorityWhileExtensionsSurviveAndRerunIsNoOp() {
        ApplicationInfo application = ApplicationConfigurationSafetyTest.application();
        application.setProjectIdentity(null);
        application.setGitConfig(JSONObject.of("useCss", true, "cssCode", "private-script", "logLevel", "3"));
        application.getAppSetUp().put("useCss", false);
        ApplicationInfoDao dao = dao(application);
        ApplicationConfigurationMigrationManagerImpl manager = manager(dao);
        try (MockedStatic<SecurityMetadata> security = Mockito.mockStatic(SecurityMetadata.class)) {
            JSONObject preview = manager.preflight("app", null, ApplicationConfigurationSafetyTest.user());
            security.verify(() -> SecurityMetadata.assertTenantOrSystemAdmin("real-tenant", "user"));
            Assertions.assertTrue(preview.getBooleanValue("safeToApply"));
            Assertions.assertTrue(preview.getJSONArray("conflictFields").contains("useCss"));
            Assertions.assertFalse(preview.toJSONString().contains("private-script"));
            JSONObject result = manager.apply("app", request(preview, null), ApplicationConfigurationSafetyTest.user());
            Assertions.assertTrue(result.getBooleanValue("applied"));
            Assertions.assertNull(application.getGitConfig());
            Assertions.assertEquals(true, application.getAppSetUp().get("useCss"));
            Assertions.assertEquals("private-script", application.getAppSetUp().getString("cssCode"));
            Assertions.assertEquals("retained", application.getAppSetUp().getJSONObject("im").getString("extension"));
            Assertions.assertEquals("unknown-value", application.getAppSetUp().getString("unknownExtension"));
            Assertions.assertTrue(application.getProjectIdentity().matches("[A-Za-z0-9_-]{22}"));
            Assertions.assertEquals(8L, application.getGitConfigRevision());
            Assertions.assertEquals(6L, application.getProjectRevision()); Assertions.assertEquals(4L, application.getGeneration());
            JSONObject rerun = manager.preflight("app", null, ApplicationConfigurationSafetyTest.user());
            Assertions.assertFalse(rerun.getBooleanValue("hasChanges"));
            Assertions.assertFalse(manager.apply("app", request(rerun, null), ApplicationConfigurationSafetyTest.user()).getBooleanValue("applied"));
        }
        Mockito.verify(dao, Mockito.times(1)).applyConfigurationMigration(Mockito.any(), Mockito.eq(7L), Mockito.eq(5L), Mockito.eq(3L));
    }

    @Test
    void unknownOwnershipIsExplicitAndDryRunNeverWritesValues() {
        ApplicationInfo application = ApplicationConfigurationSafetyTest.application();
        application.setGitConfig(JSONObject.of("futureField", JSONObject.of("nested", "private-value")));
        ApplicationInfoDao dao = dao(application);
        ApplicationConfigurationMigrationManagerImpl manager = manager(dao);
        try (MockedStatic<SecurityMetadata> ignored = Mockito.mockStatic(SecurityMetadata.class)) {
            JSONObject preview = manager.preflight("app", null, ApplicationConfigurationSafetyTest.user());
            Assertions.assertFalse(preview.getBooleanValue("safeToApply"));
            Assertions.assertFalse(preview.toJSONString().contains("private-value"));
            Assertions.assertThrows(ObjectException.class, () -> manager.apply("app", request(preview, null), ApplicationConfigurationSafetyTest.user()));
            Mockito.verify(dao, Mockito.never()).applyConfigurationMigration(Mockito.any(), Mockito.any(), Mockito.any(), Mockito.any());
            JSONObject owners = JSONObject.of("futureField", "RUNTIME");
            JSONObject classified = manager.preflight("app", owners, ApplicationConfigurationSafetyTest.user());
            manager.apply("app", request(classified, owners), ApplicationConfigurationSafetyTest.user());
            Assertions.assertEquals("private-value", application.getAppSetUp().getJSONObject("futureField").getString("nested"));
        }
    }

    @Test
    void sourceMutationAndStaleCountersBlockApplyWithoutWrites() {
        ApplicationInfo application = ApplicationConfigurationSafetyTest.application();
        application.setGitConfig(JSONObject.of("useCss", true));
        ApplicationInfoDao dao = dao(application);
        ApplicationConfigurationMigrationManagerImpl manager = manager(dao);
        try (MockedStatic<SecurityMetadata> ignored = Mockito.mockStatic(SecurityMetadata.class)) {
            JSONObject preview = manager.preflight("app", null, ApplicationConfigurationSafetyTest.user());
            application.getGitConfig().put("cssCode", "changed-after-preflight");
            Assertions.assertThrows(ObjectException.class, () -> manager.apply("app", request(preview, null), ApplicationConfigurationSafetyTest.user()));
            JSONObject fresh = manager.preflight("app", null, ApplicationConfigurationSafetyTest.user());
            JSONObject stale = request(fresh, null); stale.put("expectedProjectRevision", "4");
            Assertions.assertThrows(ObjectException.class, () -> manager.apply("app", stale, ApplicationConfigurationSafetyTest.user()));
            stale.put("expectedProjectRevision", 5);
            Assertions.assertThrows(ObjectException.class, () -> manager.apply("app", stale, ApplicationConfigurationSafetyTest.user()));
        }
        Mockito.verify(dao, Mockito.never()).applyConfigurationMigration(Mockito.any(), Mockito.any(), Mockito.any(), Mockito.any());
    }

    @Test
    void nativeCredentialSurvivesRuntimeMigrationAndNeverAppearsInReports() {
        ApplicationInfo application = ApplicationConfigurationSafetyTest.application();
        GitConfigCrypto crypto = crypto();
        String ciphertext = crypto.encrypt("synthetic-test-token", application.getProjectIdentity());
        JSONObject gitConfig = GitConfigValidator.defaults(application.getProjectIdentity());
        gitConfig.put("enabled", true);
        gitConfig.put("repositoryUrl", "https://git.example.invalid/team/repo.git");
        gitConfig.put("developmentBranch", "develop");
        gitConfig.put("releaseBranch", "release");
        gitConfig.put("encryptionVersion", GitConfigCrypto.ENCRYPTION_VERSION);
        gitConfig.put("tokenCiphertext", ciphertext);
        JSONObject originalGit = JSONObject.parseObject(gitConfig.toJSONString());
        gitConfig.put("useCss", true);
        application.setGitConfig(gitConfig);
        ApplicationInfoDao dao = dao(application);
        ApplicationConfigurationMigrationManagerImpl manager = manager(dao);
        try (MockedStatic<SecurityMetadata> ignored = Mockito.mockStatic(SecurityMetadata.class)) {
            JSONObject preview = manager.preflight("app", null, ApplicationConfigurationSafetyTest.user());
            Assertions.assertFalse(preview.toJSONString().contains("synthetic-test-token"));
            Assertions.assertFalse(preview.toJSONString().contains(ciphertext));
            JSONObject result = manager.apply("app", request(preview, null), ApplicationConfigurationSafetyTest.user());
            Assertions.assertFalse(result.toJSONString().contains("synthetic-test-token"));
            Assertions.assertFalse(result.toJSONString().contains("tokenCiphertext"));
            Assertions.assertEquals(originalGit, application.getGitConfig());
            Assertions.assertEquals(true, application.getAppSetUp().get("useCss"));
            Assertions.assertEquals("develop", application.getGitConfig().getString("developmentBranch"));
            Assertions.assertEquals("release", application.getGitConfig().getString("releaseBranch"));
            Assertions.assertEquals("synthetic-test-token", crypto.decrypt(ciphertext, application.getProjectIdentity()));
            JSONObject rerun = manager.preflight("app", null, ApplicationConfigurationSafetyTest.user());
            Assertions.assertFalse(rerun.getBooleanValue("hasChanges"));
            manager.apply("app", request(rerun, null), ApplicationConfigurationSafetyTest.user());
            Assertions.assertEquals(ciphertext, application.getGitConfig().getString("tokenCiphertext"));
        }
        Mockito.verify(dao, Mockito.times(1)).applyConfigurationMigration(Mockito.any(), Mockito.any(), Mockito.any(), Mockito.any());
    }

    @Test
    void invalidNativeUrlOrMissingEncryptedIdentityLeavesOriginalConfigurationUntouched() {
        ApplicationInfo application = ApplicationConfigurationSafetyTest.application();
        JSONObject original = GitConfigValidator.defaults(application.getProjectIdentity());
        original.put("enabled", true);
        original.put("repositoryUrl", "git@git.example.invalid:team/repo.git");
        original.put("encryptionVersion", GitConfigCrypto.ENCRYPTION_VERSION);
        original.put("tokenCiphertext", "synthetic-ciphertext");
        application.setGitConfig(original); ApplicationInfoDao dao = dao(application);
        ApplicationConfigurationMigrationManagerImpl manager = manager(dao);
        try (MockedStatic<SecurityMetadata> ignored = Mockito.mockStatic(SecurityMetadata.class)) {
            Assertions.assertThrows(ObjectException.class, () -> manager.preflight("app", null, ApplicationConfigurationSafetyTest.user()));
            Assertions.assertEquals(original, application.getGitConfig());
            Assertions.assertEquals(7L, application.getGitConfigRevision());
            original.put("repositoryUrl", "https://git.example.invalid/team/repo.git");
            application.setProjectIdentity(null);
            Assertions.assertThrows(ObjectException.class, () -> manager.preflight("app", null, ApplicationConfigurationSafetyTest.user()));
            Assertions.assertEquals(original, application.getGitConfig());
            Assertions.assertEquals(7L, application.getGitConfigRevision());
        }
        Mockito.verify(dao, Mockito.never()).applyConfigurationMigration(Mockito.any(), Mockito.any(), Mockito.any(), Mockito.any());
    }

    @Test
    void adminAuthorizationUsesStoredTenantAndDeniedUserCannotPreview() {
        ApplicationInfo application = ApplicationConfigurationSafetyTest.application(); application.setGitConfig(null);
        ApplicationInfoDao dao = dao(application);
        ApplicationConfigurationMigrationManagerImpl manager = manager(dao);
        try (MockedStatic<SecurityMetadata> security = Mockito.mockStatic(SecurityMetadata.class)) {
            security.when(() -> SecurityMetadata.assertTenantOrSystemAdmin("real-tenant", "user"))
                    .thenThrow(new ObjectException(ObjectException.DATA_VALIDATE_ERROR, "forbidden"));
            Assertions.assertThrows(ObjectException.class, () -> manager.preflight("app", null, ApplicationConfigurationSafetyTest.user()));
            Mockito.verify(dao, Mockito.never()).applyConfigurationMigration(Mockito.any(), Mockito.any(), Mockito.any(), Mockito.any());
        }
    }

    private static JSONObject request(JSONObject preview, JSONObject owners) {
        return JSONObject.of("fieldOwners", owners, "fingerprint", preview.getString("fingerprint"),
                "expectedGitConfigRevision", preview.getString("expectedGitConfigRevision"),
                "expectedProjectRevision", preview.getString("expectedProjectRevision"), "expectedGeneration", preview.getString("expectedGeneration"));
    }
    private static ApplicationInfoDao dao(ApplicationInfo application) {
        ApplicationInfoDao dao = Mockito.mock(ApplicationInfoDao.class);
        Mockito.when(dao.getObjectById("app")).thenReturn(application);
        Mockito.when(dao.getApplicationForUpdate("app")).thenReturn(application);
        Mockito.when(dao.applyConfigurationMigration(Mockito.any(), Mockito.any(), Mockito.any(), Mockito.any())).thenReturn(1);
        return dao;
    }
    private static ApplicationConfigurationMigrationManagerImpl manager(ApplicationInfoDao dao) {
        ApplicationConfigurationMigrationManagerImpl manager = new ApplicationConfigurationMigrationManagerImpl();
        ReflectionTestUtils.setField(manager, "applicationInfoDao", dao);
        return manager;
    }
    private static GitConfigCrypto crypto() { return new GitConfigCrypto(Base64.getEncoder().encodeToString(new byte[32])); }
}
