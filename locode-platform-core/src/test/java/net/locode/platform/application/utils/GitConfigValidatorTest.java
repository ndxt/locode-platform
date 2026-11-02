package net.locode.platform.application.utils;

import com.alibaba.fastjson2.JSON;
import com.alibaba.fastjson2.JSONObject;
import com.centit.support.common.ObjectException;
import net.locode.platform.application.dto.GitConfigUpdateRequest;
import org.junit.jupiter.api.Assertions;
import org.junit.jupiter.api.Test;

class GitConfigValidatorTest {
    @Test
    void branchAndTagConventionsAreConstantsOutsidePersistedConfiguration() {
        JSONObject defaults = GitConfigValidator.defaults("0123456789abcdefghijAB");
        Assertions.assertEquals("development", GitConfigValidator.DEVELOPMENT_BRANCH);
        Assertions.assertEquals("release", GitConfigValidator.RELEASE_BRANCH);
        Assertions.assertEquals("V", GitConfigValidator.TAG_PREFIX);
        Assertions.assertFalse(defaults.containsKey("developmentBranch"));
        Assertions.assertFalse(defaults.containsKey("releaseBranch"));
        Assertions.assertFalse(defaults.containsKey("tagPrefix"));
        Assertions.assertEquals(defaults, GitConfigValidator.defaults("abcdefghij0123456789AB"));
        GitConfigUpdateRequest request = new GitConfigUpdateRequest();
        request.setEnabled(false);
        Assertions.assertEquals(defaults, GitConfigValidator.normalize(request, "0123456789abcdefghijAB"));
        Assertions.assertEquals(defaults, GitConfigValidator.readStored(defaults, "0123456789abcdefghijAB"));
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

    @Test
    void requestsAndStoredConfigurationsRejectAllConventionFieldsEvenAtTheirFixedValues() {
        for (boolean enabled : new boolean[]{false, true}) {
            JSONObject conventions = JSONObject.of("developmentBranch", GitConfigValidator.DEVELOPMENT_BRANCH,
                    "releaseBranch", GitConfigValidator.RELEASE_BRANCH, "tagPrefix", GitConfigValidator.TAG_PREFIX);
            for (String field : conventions.keySet()) {
                JSONObject body = JSONObject.of("enabled", enabled, "repositoryUrl", enabled ? "https://git.example.test/project.git" : "");
                body.put(field, conventions.get(field));
                Assertions.assertThrows(ObjectException.class, () -> GitConfigUpdateRequest.fromJson(body));
                JSONObject stored = GitConfigValidator.defaults("0123456789abcdefghijAB");
                stored.put("enabled", enabled); stored.put("repositoryUrl", body.get("repositoryUrl"));
                stored.put(field, conventions.get(field));
                Assertions.assertThrows(ObjectException.class,
                        () -> GitConfigValidator.readStored(stored, "0123456789abcdefghijAB"));
            }
        }
    }
}
