package net.locode.platform.application.service.impl;

import com.alibaba.fastjson2.JSON;
import com.alibaba.fastjson2.JSONObject;
import net.locode.platform.application.dto.GitConnectionTestResult;
import net.locode.platform.application.utils.GitConfigCrypto;
import net.locode.platform.application.utils.GitConfigValidator;
import net.locode.platform.config.ApplicationProperties;
import org.eclipse.jgit.api.errors.TransportException;
import org.eclipse.jgit.lib.ObjectId;
import org.eclipse.jgit.lib.ObjectIdRef;
import org.eclipse.jgit.lib.Ref;
import org.eclipse.jgit.transport.CredentialsProvider;
import org.junit.jupiter.api.Assertions;
import org.junit.jupiter.api.Test;
import org.springframework.test.util.ReflectionTestUtils;
import java.util.Base64;
import java.util.Collection;
import java.util.List;

class GitConnectionTest {
    private final String identity = "0123456789abcdefghijAB";
    private final GitConfigCrypto crypto = new GitConfigCrypto(Base64.getEncoder().encodeToString(new byte[32]));

    private JSONObject config() {
        JSONObject config = GitConfigValidator.defaults(identity);
        config.put("enabled", true); config.put("repositoryUrl", "https://git.example.test/group/repo.git");
        config.put("encryptionVersion", GitConfigCrypto.ENCRYPTION_VERSION);
        config.put("tokenCiphertext", crypto.encrypt("test-only-token", identity));
        return config;
    }

    @Test
    void reportsReadEvidenceAndNeverClaimsWritePermissionWithoutLocalRepository() {
        GitRepoManagerImpl manager = new GitRepoManagerImpl(new ApplicationProperties()) {
            @Override protected Collection<Ref> readRemoteRefs(String url, CredentialsProvider credentials) {
                return List.of(new ObjectIdRef.Unpeeled(Ref.Storage.NETWORK, "refs/heads/locode/" + identity + "/development", ObjectId.fromString("1".repeat(40))));
            }
        };
        ReflectionTestUtils.setField(manager, "gitConfigCrypto", crypto);
        GitConnectionTestResult result = manager.testConnection(config(), identity, "9007199254740993");
        Assertions.assertEquals("VERIFIED", result.getReadStatus()); Assertions.assertEquals("NOT_VERIFIED", result.getWriteStatus());
        Assertions.assertEquals(1, result.getBranchCount()); Assertions.assertTrue(result.isDevelopmentBranchExists());
        Assertions.assertFalse(result.isReleaseBranchExists()); Assertions.assertFalse(result.isEmptyRepository());
        Assertions.assertEquals("9007199254740993", result.getConfigRevision());
        Assertions.assertFalse(JSON.toJSONString(result).contains("test-only-token"));
    }

    @Test
    void emptyRepositoryIsVerifiedAndTransportErrorsAreSanitized() {
        GitRepoManagerImpl empty = new GitRepoManagerImpl(new ApplicationProperties()) {
            @Override protected Collection<Ref> readRemoteRefs(String url, CredentialsProvider credentials) { return List.of(); }
        };
        ReflectionTestUtils.setField(empty, "gitConfigCrypto", crypto);
        Assertions.assertTrue(empty.testConnection(config(), identity, "0").isEmptyRepository());
        GitRepoManagerImpl failed = new GitRepoManagerImpl(new ApplicationProperties()) {
            @Override protected Collection<Ref> readRemoteRefs(String url, CredentialsProvider credentials) throws TransportException {
                throw new TransportException("untrusted response test-only-token");
            }
        };
        ReflectionTestUtils.setField(failed, "gitConfigCrypto", crypto);
        GitConnectionTestResult result = failed.testConnection(config(), identity, "0");
        Assertions.assertEquals("FAILED", result.getReadStatus()); Assertions.assertEquals("NOT_VERIFIED", result.getWriteStatus());
        Assertions.assertFalse(JSON.toJSONString(result).contains("untrusted response"));
        Assertions.assertFalse(JSON.toJSONString(result).contains("test-only-token"));
    }
}
