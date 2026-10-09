package net.locode.platform.application.utils;

import com.alibaba.fastjson2.JSON;
import com.alibaba.fastjson2.JSONObject;
import com.centit.support.common.ObjectException;
import net.locode.platform.application.dto.GitConfigUpdateRequest;
import org.junit.jupiter.api.Assertions;
import org.junit.jupiter.api.Test;

class GitConfigValidatorTest {
    @Test
    void defaultsUseProjectRepositoryBranchesWithoutIdentityPrefixes() {
        JSONObject defaults = GitConfigValidator.defaults("0123456789abcdefghijAB");
        Assertions.assertEquals("development", defaults.getString("developmentBranch"));
        Assertions.assertEquals("release", defaults.getString("releaseBranch"));
        Assertions.assertEquals("v", defaults.getString("tagPrefix"));
        Assertions.assertEquals(defaults, GitConfigValidator.defaults("abcdefghij0123456789AB"));
        GitConfigUpdateRequest request = new GitConfigUpdateRequest();
        request.setEnabled(false);
        Assertions.assertEquals(defaults, GitConfigValidator.normalize(request, "0123456789abcdefghijAB"));
        JSONObject configured = new JSONObject(defaults);
        configured.put("developmentBranch", "team/work");
        configured.put("releaseBranch", "team/publish");
        configured.put("tagPrefix", "version-");
        Assertions.assertEquals(configured, GitConfigValidator.readStored(configured, "0123456789abcdefghijAB"));
    }

    @Test
    void rejectsNumericRevisionUnknownFieldsAndSecretEcho() {
        JSONObject body = JSONObject.of("enabled", false, "expectedConfigRevision", 3, "credentialAction", "KEEP");
        Assertions.assertThrows(ObjectException.class, () -> GitConfigUpdateRequest.fromJson(body));
        body.put("expectedConfigRevision", "9007199254740993");
        Assertions.assertEquals(9007199254740993L, GitConfigValidator.parseRevision(GitConfigUpdateRequest.fromJson(body).getExpectedConfigRevision()));
        body.put("token", "test-only-token");
        Assertions.assertEquals("test-only-token", GitConfigUpdateRequest.fromJson(body).getToken());
        body.put("topUnit", "forged-tenant");
        Assertions.assertThrows(ObjectException.class, () -> GitConfigUpdateRequest.fromJson(body));
        GitConfigUpdateRequest request = new GitConfigUpdateRequest(); request.setToken("test-only-token");
        Assertions.assertFalse(JSON.toJSONString(request).contains("test-only-token"));
        Assertions.assertFalse(request.toString().contains("test-only-token"));
        for (String revision : new String[]{"01", "-1", "1.0", "9223372036854775808"})
            Assertions.assertThrows(ObjectException.class, () -> GitConfigValidator.parseRevision(revision));
    }

    @Test
    void onlyCredentialFreeHttpCloneUrlsAndGitRefs() {
        GitConfigValidator.validateRepositoryUrl("http://git.example.test:8080/group/repo.git");
        for (String url : new String[]{"git@git.example.test:group/repo.git", "ssh://git.example.test/repo", "file:///repo",
                "https://user:secret@git.example.test/repo.git", "https://git.example.test/repo?token=secret", "https://git.example.test/repo#secret"})
            Assertions.assertThrows(ObjectException.class, () -> GitConfigValidator.validateRepositoryUrl(url));
        JSONObject config = GitConfigValidator.defaults("0123456789abcdefghijAB");
        config.put("developmentBranch", "bad..branch");
        Assertions.assertThrows(ObjectException.class, () -> GitConfigValidator.validatePublic(config));
        Assertions.assertThrows(ObjectException.class, () -> GitConfigValidator.readStored(JSONObject.of("unknownField", "unknown-value"), "0123456789abcdefghijAB"));
    }
}
