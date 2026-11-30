package net.locode.platform.template.service.impl;

import com.alibaba.fastjson2.JSONObject;
import com.centit.support.common.ObjectException;
import net.locode.platform.application.dao.ApplicationInfoDao;
import net.locode.platform.application.dao.ApplicationVersionDao;
import net.locode.platform.application.dao.ApplicationVersionOperationDao;
import net.locode.platform.application.po.ApplicationInfo;
import net.locode.platform.application.po.ApplicationVersion;
import net.locode.platform.application.po.ApplicationVersionOperation;
import net.locode.platform.application.service.GitRepoManager;
import net.locode.platform.application.utils.GitConfigValidator;
import net.locode.platform.framework.dictionary.ConstValueRepo;
import net.locode.platform.template.po.ApplicationTemplate;
import org.eclipse.jgit.lib.ObjectId;
import org.eclipse.jgit.lib.ObjectIdRef;
import org.eclipse.jgit.lib.Ref;
import org.junit.jupiter.api.Assertions;
import org.junit.jupiter.api.Test;
import org.mockito.Mockito;
import org.springframework.test.util.ReflectionTestUtils;

import java.util.Date;
import java.util.List;
import java.util.Map;

class TemplateReleaseProofTest {
    private static final String REPOSITORY = "https://git.example.org/demo/project.git";
    private static final String PROJECT = "p".repeat(22);
    private static final String COMMIT = "1".repeat(40);
    private static final String TAG = "2".repeat(40);
    private static final String DIGEST = "3".repeat(64);
    private static final String REPOSITORY_KEY = "4".repeat(64);

    @Test
    void readsSourceFromAssociatedApplicationAndRequiresItsConfiguredRemote() {
        ApplicationInfo app = application();
        ApplicationTemplate template = new ApplicationTemplate();
        template.setRelApplicationId("app");
        template.setGitUrl(REPOSITORY);

        ApplicationInfoDao applications = Mockito.mock(ApplicationInfoDao.class);
        Mockito.when(applications.getObjectById("app")).thenReturn(app);
        TemplateReleaseProof proof = new TemplateReleaseProof();
        ReflectionTestUtils.setField(proof, "applications", applications);

        Assertions.assertSame(app, proof.source(template));
        app.getGitConfig().put("repositoryUrl", "https://git.example.org/demo/replacement.git");
        Assertions.assertThrows(ObjectException.class, () -> proof.source(template));
    }

    @Test
    void requiresRemotePublicationAndExactAdvertisedTag() {
        ApplicationInfo app = application();

        ApplicationVersion version = new ApplicationVersion();
        version.setApplicationId("app");
        version.setTopUnit("owner-tenant");
        version.setProjectIdentity(PROJECT);
        version.setAppVersionId("version");
        version.setOperationId("operation");
        version.setGitCommitId(COMMIT);
        version.setTagName("V1");
        version.setTagObjectId(TAG);
        version.setContentDigest(DIGEST);
        version.setRepositoryKey(REPOSITORY_KEY);
        version.setReleaseTime(new Date());

        ApplicationVersionOperation operation = new ApplicationVersionOperation();
        operation.setOperationType("RELEASE");
        operation.setOperationState("SUCCEEDED");
        operation.setOperationPhase("COMPLETED");
        operation.setApplicationId("app");
        operation.setTopUnit("owner-tenant");
        operation.setProjectIdentity(PROJECT);
        operation.setContentDigest(DIGEST);
        operation.setFrozenInputJson(JSONObject.of("versionId", "version", "repositoryKey", REPOSITORY_KEY, "tagName", "V1"));
        operation.setCheckpointJson(JSONObject.of("commitId", COMMIT, "tagObjectId", TAG, "remoteVerified", true));
        operation.setResultJson(JSONObject.of("remoteVerified", false));

        ApplicationVersionDao versions = Mockito.mock(ApplicationVersionDao.class);
        Mockito.when(versions.listObjectsByProperties(Mockito.anyMap())).thenReturn(List.of(version));
        ApplicationVersionOperationDao operations = Mockito.mock(ApplicationVersionOperationDao.class);
        Mockito.when(operations.getObjectById("operation")).thenReturn(operation);
        GitRepoManager repositories = Mockito.mock(GitRepoManager.class);
        Mockito.when(repositories.repositoryKey(app)).thenReturn(REPOSITORY_KEY);
        TemplateReleaseProof proof = new TemplateReleaseProof();
        ReflectionTestUtils.setField(proof, "versions", versions);
        ReflectionTestUtils.setField(proof, "operations", operations);
        ReflectionTestUtils.setField(proof, "repositories", repositories);

        Assertions.assertThrows(ObjectException.class, () -> proof.eligibleRepository(app));
        operation.getResultJson().put("remoteVerified", true);
        Assertions.assertEquals(REPOSITORY, proof.eligibleRepository(app));
        Assertions.assertThrows(ObjectException.class, () -> proof.release(app, COMMIT, Map.of()));

        String tagRef = "refs/tags/V1";
        Ref advertised = new ObjectIdRef.Unpeeled(Ref.Storage.NETWORK, tagRef, ObjectId.fromString(TAG));
        Assertions.assertSame(version, proof.release(app, COMMIT, Map.of(tagRef, advertised)));
        Mockito.verify(versions, Mockito.times(2)).listObjectsByProperties(Mockito.argThat(filter -> COMMIT.equals(filter.get("gitCommitId"))
                && REPOSITORY_KEY.equals(filter.get("repositoryKey")) && "owner-tenant".equals(filter.get("topUnit"))
                && "RELEASED".equals(filter.get("releaseState"))));
    }

    private static ApplicationInfo application() {
        ApplicationInfo app = new ApplicationInfo();
        app.setApplicationId("app");
        app.setTopUnit("owner-tenant");
        app.setAppStatus(ConstValueRepo.DATA_VALID_STATUS_TRUE);
        app.setProjectIdentity(PROJECT);
        JSONObject config = GitConfigValidator.defaults(PROJECT);
        config.put("repositoryUrl", REPOSITORY);
        config.put("enabled", true);
        app.setGitConfig(config);
        return app;
    }
}
