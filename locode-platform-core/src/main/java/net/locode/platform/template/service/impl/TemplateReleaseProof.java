package net.locode.platform.template.service.impl;

import com.alibaba.fastjson2.JSONObject;
import com.centit.support.common.ObjectException;
import net.locode.platform.application.dao.ApplicationInfoDao;
import net.locode.platform.application.dao.ApplicationVersionDao;
import net.locode.platform.application.dao.ApplicationVersionOperationDao;
import net.locode.platform.application.dto.ProjectArchivePackage;
import net.locode.platform.application.po.ApplicationInfo;
import net.locode.platform.application.po.ApplicationVersion;
import net.locode.platform.application.po.ApplicationVersionOperation;
import net.locode.platform.application.service.GitRepoManager;
import net.locode.platform.application.utils.GitConfigValidator;
import net.locode.platform.framework.dictionary.ConstValueRepo;
import net.locode.platform.template.po.ApplicationTemplate;
import org.apache.commons.lang3.StringUtils;
import org.eclipse.jgit.lib.Ref;
import org.eclipse.jgit.lib.Repository;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Component;

import java.util.Comparator;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Objects;

/** Reuses the source project's durable version and publication evidence before distributing it through templates. */
@Component
public class TemplateReleaseProof {
    @Autowired private ApplicationInfoDao applications;
    @Autowired private ApplicationVersionDao versions;
    @Autowired private ApplicationVersionOperationDao operations;
    @Autowired private GitRepoManager repositories;

    String eligibleRepository(ApplicationInfo source) {
        String url = repositoryUrl(source);
        if (releases(source, null).stream().noneMatch(this::hasVerifiedPublication))
            throw TemplateSnapshotFiles.error("release");
        return url;
    }

    /** Verified versions from the active repository, newest release first. */
    public List<ApplicationVersion> verifiedReleases(ApplicationInfo source) {
        repositoryUrl(source);
        return releases(source, null).stream().filter(this::hasVerifiedPublication)
                .sorted(Comparator.comparing(ApplicationVersion::getReleaseTime)
                        .thenComparing(ApplicationVersion::getAppVersionId).reversed()).toList();
    }

    ApplicationInfo source(ApplicationTemplate template) {
        String applicationId = template.getRelApplicationId();
        if (StringUtils.isBlank(applicationId)) throw TemplateSnapshotFiles.error("source");
        ApplicationInfo source = applications.getObjectById(applicationId);
        if (!repositoryUrl(source).equals(template.getGitUrl())) throw TemplateSnapshotFiles.error("source");
        return source;
    }

    ApplicationVersion release(ApplicationInfo source, String releaseCommit, Map<String, Ref> advertised) {
        if (!sha(releaseCommit)) throw TemplateSnapshotFiles.error("release");
        return releases(source, releaseCommit).stream().filter(this::hasVerifiedPublication)
                .filter(version -> version.getTagObjectId().equals(TemplateGitReader.objectId(
                        advertised.get(tagRef(version)))))
                .max(Comparator.comparing(ApplicationVersion::getReleaseTime)
                        .thenComparing(ApplicationVersion::getAppVersionId))
                .orElseThrow(() -> TemplateSnapshotFiles.error("release"));
    }

    public void verifyArchive(ApplicationInfo source, ApplicationVersion version, ProjectArchivePackage archive) {
        JSONObject manifest = archive.manifest();
        if (!"FULL".equals(manifest.getString("packageScope")) || !"RELEASE".equals(manifest.getString("snapshotType"))
                || !matchesArchiveSource(source, manifest)
                || !version.getContentDigest().equals(manifest.getString("contentDigest")))
            throw TemplateSnapshotFiles.error("release");
    }

    static boolean matchesArchiveSource(ApplicationInfo source, JSONObject manifest) {
        return source != null && Objects.equals(source.getApplicationId(), manifest.getString("sourceApplicationId"))
                && Objects.equals(source.getTopUnit(), manifest.getString("sourceTopUnit"))
                && Objects.equals(source.getProjectIdentity(), manifest.getString("sourceProjectIdentity"));
    }

    static String tagRef(ApplicationVersion version) {
        return "refs/tags/" + version.getTagName();
    }

    ApplicationVersion latestVerifiedRelease(ApplicationInfo source) {
        try {
            repositoryUrl(source);
        } catch (ObjectException unavailable) {
            return null;
        }
        return releases(source, null).stream().filter(this::hasVerifiedPublication)
                .max(Comparator.comparing(ApplicationVersion::getReleaseTime)
                        .thenComparing(ApplicationVersion::getAppVersionId))
                .orElse(null);
    }

    String versionLabel(String applicationVersionId) {
        if (StringUtils.isBlank(applicationVersionId)) return null;
        ApplicationVersion version = versions.getObjectById(applicationVersionId);
        return version == null ? null : StringUtils.defaultIfBlank(version.getVersionLabel(), version.getTagName());
    }

    private String repositoryUrl(ApplicationInfo source) {
        if (source == null || !ConstValueRepo.DATA_VALID_STATUS_TRUE.equals(source.getAppStatus())
                || StringUtils.isBlank(source.getTopUnit()))
            throw TemplateSnapshotFiles.error("source");
        JSONObject config = GitConfigValidator.readStored(source.getGitConfig(), source.getProjectIdentity());
        if (!config.getBooleanValue("enabled")) throw TemplateSnapshotFiles.error("source");
        return config.getString("repositoryUrl");
    }

    private List<ApplicationVersion> releases(ApplicationInfo source, String commit) {
        Map<String, Object> filter = new HashMap<>();
        filter.put("applicationId", source.getApplicationId());
        filter.put("topUnit", source.getTopUnit());
        filter.put("projectIdentity", source.getProjectIdentity());
        filter.put("repositoryKey", repositories.repositoryKey(source));
        filter.put("formatVersion", 2);
        filter.put("releaseState", ApplicationVersion.ReleaseState.RELEASED.name());
        if (commit != null) filter.put("gitCommitId", commit);
        return versions.listObjectsByProperties(filter);
    }

    private boolean hasVerifiedPublication(ApplicationVersion version) {
        if (!sha(version.getGitCommitId()) || !sha(version.getTagObjectId()) || version.getTagName() == null
                || !version.getTagName().startsWith(GitConfigValidator.TAG_PREFIX)
                || !Repository.isValidRefName(tagRef(version))
                || version.getAppVersionId() == null || version.getOperationId() == null || version.getReleaseTime() == null
                || version.getContentDigest() == null || !version.getContentDigest().matches("[0-9a-f]{64}")) return false;
        ApplicationVersionOperation operation = operations.getObjectById(version.getOperationId());
        if (operation == null || !"RELEASE".equals(operation.getOperationType()) || !"SUCCEEDED".equals(operation.getOperationState())
                || !"COMPLETED".equals(operation.getOperationPhase())
                || !Objects.equals(operation.getApplicationId(), version.getApplicationId())
                || !Objects.equals(operation.getTopUnit(), version.getTopUnit())
                || !Objects.equals(operation.getProjectIdentity(), version.getProjectIdentity())
                || !Objects.equals(operation.getContentDigest(), version.getContentDigest())) return false;
        JSONObject input = operation.getFrozenInputJson(), checkpoint = operation.getCheckpointJson(), result = operation.getResultJson();
        return input != null && checkpoint != null && result != null
                && version.getAppVersionId().equals(input.getString("versionId"))
                && Objects.equals(version.getRepositoryKey(), input.getString("repositoryKey"))
                && version.getTagName().equals(input.getString("tagName"))
                && version.getGitCommitId().equals(checkpoint.getString("commitId"))
                && version.getTagObjectId().equals(checkpoint.getString("tagObjectId"))
                && Boolean.TRUE.equals(checkpoint.get("remoteVerified"))
                && Boolean.TRUE.equals(result.get("remoteVerified"));
    }

    private static boolean sha(String value) {
        return value != null && value.matches("[0-9a-f]{40}");
    }
}
