package net.locode.platform.application.service.impl;

import com.alibaba.fastjson2.JSON;
import com.alibaba.fastjson2.JSONObject;
import com.centit.support.common.ObjectException;
import net.locode.platform.application.dao.ApplicationInfoDao;
import net.locode.platform.application.dto.GitConfigUpdateRequest;
import net.locode.platform.application.dto.GitConfigView;
import net.locode.platform.application.po.ApplicationInfo;
import net.locode.platform.application.service.GitRepoManager;
import net.locode.platform.application.utils.GitConfigCrypto;
import net.locode.platform.application.utils.GitConfigValidator;
import net.locode.platform.framework.certification.SecurityMetadata;
import net.locode.platform.system.po.UserInfo;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.Assertions;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.mockito.MockedStatic;
import org.mockito.Mockito;
import org.springframework.test.util.ReflectionTestUtils;

class GitConfigManagerImplTest {
    private GitConfigManagerImpl manager;
    private ApplicationInfoDao dao;
    private GitRepoManager repos;
    private ApplicationInfo app;
    private UserInfo user;
    private GitConfigCrypto crypto;
    private MockedStatic<SecurityMetadata> security;

    @BeforeEach
    void setup() {
        dao = Mockito.mock(ApplicationInfoDao.class); repos = Mockito.mock(GitRepoManager.class);
        crypto = new GitConfigCrypto();
        manager = new GitConfigManagerImpl();
        ReflectionTestUtils.setField(manager, "applicationInfoDao", dao);
        ReflectionTestUtils.setField(manager, "gitRepoManager", repos);
        ReflectionTestUtils.setField(manager, "crypto", crypto);
        app = new ApplicationInfo(); app.setApplicationId("custom-project-id"); app.setTopUnit("real-tenant");
        app.setAppStatus("T");
        app.setProjectIdentity("0123456789abcdefghijAB"); app.setGitConfigRevision(0L);
        app.setProjectRevision(12L); app.setGeneration(4L);
        user = new UserInfo(); user.setUserCode("developer");
        Mockito.when(dao.getObjectById(app.getApplicationId())).thenReturn(app);
        Mockito.when(dao.getApplicationForUpdate(app.getApplicationId())).thenReturn(app);
        Mockito.when(dao.updateGitConfiguration(Mockito.eq(app.getApplicationId()), Mockito.anyLong(), Mockito.any(), Mockito.eq("developer"))).thenReturn(1);
        security = Mockito.mockStatic(SecurityMetadata.class);
    }

    @AfterEach void cleanup() { security.close(); }

    private GitConfigUpdateRequest request(String action, boolean enabled) {
        GitConfigUpdateRequest request = new GitConfigUpdateRequest();
        request.setEnabled(enabled); request.setExpectedConfigRevision(String.valueOf(app.getGitConfigRevision()));
        request.setRepositoryUrl("https://git.example.test/group/repo.git"); request.setCredentialAction(action);
        return request;
    }

    @Test
    void encryptsCredentialAndOnlyIncrementsConfigRevisionWithRealTenantAuthorization() {
        GitConfigUpdateRequest request = request("REPLACE", true); request.setToken("test-only-token");
        GitConfigView result = manager.updateGitConfig(app.getApplicationId(), request, user);
        Assertions.assertEquals("1", result.getConfigRevision()); Assertions.assertTrue(result.isHasCredential());
        Assertions.assertEquals(12L, app.getProjectRevision()); Assertions.assertEquals(4L, app.getGeneration());
        Assertions.assertEquals("test-only-token", crypto.decrypt(app.getGitConfig().getString("tokenCiphertext")));
        Assertions.assertFalse(JSON.toJSONString(result).contains("tokenCiphertext"));
        Assertions.assertFalse(JSON.toJSONString(result).contains("projectIdentity"));
        for (String field : new String[]{"developmentBranch", "releaseBranch", "tagPrefix"}) {
            Assertions.assertFalse(app.getGitConfig().containsKey(field));
            Assertions.assertFalse(JSON.toJSONString(result).contains(field));
        }
        Assertions.assertFalse(JSON.toJSONString(manager.getGitConfig(app.getApplicationId(), user)).contains("test-only-token"));
        security.verify(() -> SecurityMetadata.assertAdminOrDeveloper("real-tenant", "custom-project-id", "developer"), Mockito.times(2));
    }

    @Test
    void invalidTokenRejectsNewCredentialWithoutWriting() {
        GitConfigUpdateRequest request = request("REPLACE", true);
        request.setToken("invalid\r\n-token");
        Assertions.assertThrows(ObjectException.class, () -> manager.updateGitConfig(app.getApplicationId(), request, user));
        Assertions.assertNull(app.getGitConfig());
        Assertions.assertEquals(0L, app.getGitConfigRevision());
        Mockito.verify(dao, Mockito.never()).updateGitConfiguration(Mockito.anyString(), Mockito.anyLong(), Mockito.any(), Mockito.anyString());
        Mockito.verifyNoInteractions(repos);
    }

    @Test
    void keepsCiphertextExactlyAndClearRequiresDisabledConfiguration() {
        GitConfigUpdateRequest first = request("REPLACE", true); first.setToken("test-only-token");
        manager.updateGitConfig(app.getApplicationId(), first, user);
        String ciphertext = app.getGitConfig().getString("tokenCiphertext");
        manager.updateGitConfig(app.getApplicationId(), request("KEEP", true), user);
        Assertions.assertEquals(ciphertext, app.getGitConfig().getString("tokenCiphertext"));
        Assertions.assertThrows(ObjectException.class, () -> manager.updateGitConfig(app.getApplicationId(), request("CLEAR", true), user));
        GitConfigView cleared = manager.updateGitConfig(app.getApplicationId(), request("CLEAR", false), user);
        Assertions.assertFalse(cleared.isHasCredential()); Assertions.assertFalse(app.getGitConfig().containsKey("tokenCiphertext"));
        Assertions.assertFalse(app.getGitConfig().containsKey("encryptionVersion"));
    }

    @Test
    void obsoleteCredentialCannotBeKeptButCanBeExplicitlyReplaced() {
        JSONObject original = GitConfigValidator.defaults(app.getProjectIdentity());
        original.put("encryptionVersion", "AES_GCM_V1"); original.put("tokenCiphertext", "obsolete-ciphertext");
        app.setGitConfig(original);
        GitConfigView publicView = manager.getGitConfig(app.getApplicationId(), user);
        Assertions.assertTrue(publicView.isHasCredential());
        Assertions.assertFalse(JSON.toJSONString(publicView).contains("obsolete-ciphertext"));
        for (boolean enabled : new boolean[]{true, false})
            Assertions.assertThrows(ObjectException.class,
                    () -> manager.updateGitConfig(app.getApplicationId(), request("KEEP", enabled), user));
        Assertions.assertEquals(original, app.getGitConfig()); Assertions.assertEquals(0L, app.getGitConfigRevision());
        Mockito.verify(dao, Mockito.never()).updateGitConfiguration(Mockito.anyString(), Mockito.anyLong(), Mockito.any(), Mockito.anyString());
        GitConfigUpdateRequest replaced = request("REPLACE", true); replaced.setToken("new-test-token");
        GitConfigView result = manager.updateGitConfig(app.getApplicationId(), replaced, user);
        Assertions.assertEquals("1", result.getConfigRevision());
        Assertions.assertEquals(GitConfigCrypto.ENCRYPTION_VERSION, app.getGitConfig().getString("encryptionVersion"));
        Assertions.assertEquals("new-test-token", crypto.decrypt(app.getGitConfig().getString("tokenCiphertext")));
        Assertions.assertFalse(JSON.toJSONString(result).contains("new-test-token"));
        Assertions.assertFalse(JSON.toJSONString(result).contains("tokenCiphertext"));
        Mockito.verifyNoInteractions(repos);
    }

    @Test
    void obsoleteCredentialCanBeClearedWithoutDecryption() {
        JSONObject original = GitConfigValidator.defaults(app.getProjectIdentity());
        original.put("encryptionVersion", "AES_GCM_V1"); original.put("tokenCiphertext", "obsolete-ciphertext");
        app.setGitConfig(original);
        GitConfigCrypto unusedCrypto = Mockito.mock(GitConfigCrypto.class);
        ReflectionTestUtils.setField(manager, "crypto", unusedCrypto);
        GitConfigView result = manager.updateGitConfig(app.getApplicationId(), request("CLEAR", false), user);
        Assertions.assertFalse(result.isHasCredential());
        Assertions.assertFalse(app.getGitConfig().containsKey("tokenCiphertext"));
        Assertions.assertFalse(app.getGitConfig().containsKey("encryptionVersion"));
        Assertions.assertEquals(12L, app.getProjectRevision()); Assertions.assertEquals(4L, app.getGeneration());
        Mockito.verifyNoInteractions(unusedCrypto, repos);
    }

    @Test
    void rejectsStaleRevisionAndInputMismatchWithoutWritingOrTestingConnection() {
        app.setGitConfigRevision(2L);
        GitConfigUpdateRequest stale = request("KEEP", false); stale.setExpectedConfigRevision("1");
        Assertions.assertThrows(ObjectException.class, () -> manager.updateGitConfig(app.getApplicationId(), stale, user));
        GitConfigUpdateRequest injected = request("KEEP", false); injected.setToken("test-only-token");
        Assertions.assertThrows(ObjectException.class, () -> manager.updateGitConfig(app.getApplicationId(), injected, user));
        Mockito.verify(dao, Mockito.never()).updateGitConfiguration(Mockito.anyString(), Mockito.anyLong(), Mockito.any(), Mockito.anyString());
        Mockito.verifyNoInteractions(repos);
    }

    @Test
    void savedConfigurationDiagnosisDoesNotPersistOrMutateConfiguration() {
        app.setGitConfig(GitConfigValidator.defaults(app.getProjectIdentity()));
        String original = app.getGitConfig().toJSONString();
        manager.testGitConnection(app.getApplicationId(), user);
        Assertions.assertEquals(original, app.getGitConfig().toJSONString()); Assertions.assertEquals(0L, app.getGitConfigRevision());
        Mockito.verify(dao, Mockito.never()).updateGitConfiguration(Mockito.anyString(), Mockito.anyLong(), Mockito.any(), Mockito.anyString());
        Mockito.verify(repos).testConnection(Mockito.argThat(config -> !config.containsKey("token")), Mockito.eq(app.getProjectIdentity()), Mockito.eq("0"));
    }

    @Test
    void deletedApplicationCannotReadSaveOrDiagnose() {
        app.setAppStatus("F");
        Assertions.assertThrows(ObjectException.class, () -> manager.getGitConfig(app.getApplicationId(), user));
        Assertions.assertThrows(ObjectException.class, () -> manager.updateGitConfig(app.getApplicationId(), request("KEEP", false), user));
        Assertions.assertThrows(ObjectException.class, () -> manager.testGitConnection(app.getApplicationId(), user));
        Mockito.verifyNoInteractions(repos);
        Mockito.verify(dao, Mockito.never()).updateGitConfiguration(Mockito.anyString(), Mockito.anyLong(), Mockito.any(), Mockito.anyString());
    }

    @Test
    void forgedTenantCannotBypassActualProjectPermission() {
        security.when(() -> SecurityMetadata.assertAdminOrDeveloper("real-tenant", "custom-project-id", "developer"))
                .thenThrow(new ObjectException("denied"));
        Assertions.assertThrows(ObjectException.class, () -> manager.getGitConfig(app.getApplicationId(), user));
        Mockito.verifyNoInteractions(repos);
    }
}
