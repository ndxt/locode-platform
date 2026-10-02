package net.locode.platform.application.service.impl;

import com.alibaba.fastjson2.JSON;
import com.alibaba.fastjson2.JSONObject;
import com.centit.support.algorithm.DatetimeOpt;
import com.centit.support.algorithm.UuidOpt;
import com.centit.support.common.ObjectException;
import net.locode.platform.application.dao.ApplicationInfoDao;
import net.locode.platform.application.po.ApplicationInfo;
import net.locode.platform.application.service.ApplicationConfigurationMigrationManager;
import net.locode.platform.application.utils.ApplicationConfigurationFields;
import net.locode.platform.application.utils.GitConfigCrypto;
import net.locode.platform.application.utils.GitConfigValidator;
import net.locode.platform.framework.certification.SecurityMetadata;
import net.locode.platform.framework.common.I18nSupport;
import net.locode.platform.framework.common.ResponseData;
import net.locode.platform.system.po.UserInfo;
import org.apache.commons.lang3.StringUtils;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.util.ArrayList;
import java.util.Collection;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.Set;
import java.util.TreeMap;

@Service("applicationConfigurationMigrationManager")
@Transactional
public class ApplicationConfigurationMigrationManagerImpl implements ApplicationConfigurationMigrationManager {
    private static final String PREVIEW_IDENTITY = "AAAAAAAAAAAAAAAAAAAAAA";
    private static final Set<String> APPLY_FIELDS = Set.of("fieldOwners", "expectedGitConfigRevision",
            "expectedProjectRevision", "expectedGeneration", "fingerprint");

    @Autowired
    private ApplicationInfoDao applicationInfoDao;

    @Autowired
    private GitConfigCrypto gitConfigCrypto;

    @Override
    @Transactional(readOnly = true)
    public JSONObject preflight(String applicationId, JSONObject fieldOwners, UserInfo user) {
        ApplicationInfo application = requireApplication(applicationInfoDao.getObjectById(applicationId), user);
        return plan(application, owners(fieldOwners)).report(application);
    }

    @Override
    public JSONObject apply(String applicationId, JSONObject request, UserInfo user) {
        if (request == null || !APPLY_FIELDS.containsAll(request.keySet())) throw invalid("invalid_request");
        Long expectedGit = ApplicationConfigurationFields.parseRevision(request, "expectedGitConfigRevision");
        Long expectedProject = ApplicationConfigurationFields.parseRevision(request, "expectedProjectRevision");
        Long expectedGeneration = ApplicationConfigurationFields.parseRevision(request, "expectedGeneration");
        Object requestedFingerprint = request.get("fingerprint");
        if (!(requestedFingerprint instanceof String fingerprint) || !fingerprint.matches("[0-9a-f]{64}")) {
            throw invalid("fingerprint_invalid");
        }
        if (request.get("fieldOwners") != null && !(request.get("fieldOwners") instanceof JSONObject)) {
            throw invalid("invalid_request");
        }
        ApplicationInfo application = requireApplication(applicationInfoDao.getApplicationForUpdate(applicationId), user);
        if (!Objects.equals(expectedGit, application.getGitConfigRevision())
                || !Objects.equals(expectedProject, application.getProjectRevision())
                || !Objects.equals(expectedGeneration, application.getGeneration())) throw invalid("revision_conflict");
        Plan migration = plan(application, owners(request.getJSONObject("fieldOwners")));
        if (!Objects.equals(fingerprint, migration.fingerprint)) throw invalid("fingerprint_changed");
        if (!migration.unclassified.isEmpty()) throw invalid("owner_required");
        JSONObject result = migration.report(application);
        if (!migration.hasChanges()) {
            result.put("applied", false);
            return result;
        }
        String identity = migration.identityMissing ? UuidOpt.getUuidAsString22() : application.getProjectIdentity();
        // 缺失身份时重新按真实新身份生成默认分支；预检的占位值从不入库或返回。
        migration = plan(application, owners(request.getJSONObject("fieldOwners")), identity);
        JSONObject targetGit = migration.gitConfig;
        if (StringUtils.isNotBlank(migration.plaintextToken)) {
            targetGit.put("encryptionVersion", GitConfigCrypto.ENCRYPTION_VERSION);
            targetGit.put("tokenCiphertext", gitConfigCrypto.encrypt(migration.plaintextToken, identity));
        }
        application.setProjectIdentity(identity);
        application.setGitConfig(targetGit);
        application.setAppSetUp(migration.appSetUp);
        if (migration.gitChanged) application.setGitConfigRevision(ApplicationConfigurationFields.nextRevision(expectedGit));
        if (migration.runtimeChanged) {
            application.setProjectRevision(ApplicationConfigurationFields.nextRevision(expectedProject));
            application.setGeneration(ApplicationConfigurationFields.nextRevision(expectedGeneration));
        }
        application.setLastUpdator(user.getUserCode());
        application.setLastUpdateTime(DatetimeOpt.currentUtilDate());
        if (applicationInfoDao.applyConfigurationMigration(application, expectedGit, expectedProject, expectedGeneration) != 1) {
            throw invalid("revision_conflict");
        }
        result.put("applied", true);
        result.put("expectedGitConfigRevision", application.getGitConfigRevision().toString());
        result.put("expectedProjectRevision", application.getProjectRevision().toString());
        result.put("expectedGeneration", application.getGeneration().toString());
        return result;
    }

    private static ApplicationInfo requireApplication(ApplicationInfo application, UserInfo user) {
        if (application == null) throw new ObjectException(ResponseData.ERROR_FIELD_INPUT_NOT_VALID,
                I18nSupport.getMessage("error.604.application_not_found"));
        SecurityMetadata.assertTenantOrSystemAdmin(application.getTopUnit(), user.getUserCode());
        return application;
    }

    private static JSONObject owners(JSONObject value) {
        JSONObject result = value == null ? new JSONObject() : JSON.parseObject(value.toJSONString());
        for (String field : result.keySet()) {
            if (!"RUNTIME".equals(result.get(field))) throw invalid("owner_invalid");
        }
        return result;
    }

    private static Plan plan(ApplicationInfo application, JSONObject fieldOwners) {
        String identity = StringUtils.isBlank(application.getProjectIdentity()) ? PREVIEW_IDENTITY : application.getProjectIdentity();
        return plan(application, fieldOwners, identity);
    }

    private static Plan plan(ApplicationInfo application, JSONObject fieldOwners, String identity) {
        Plan plan = new Plan();
        plan.identityMissing = StringUtils.isBlank(application.getProjectIdentity());
        if (plan.identityMissing && application.getGitConfig() != null
                && application.getGitConfig().containsKey("tokenCiphertext")) throw invalid("encrypted_identity_missing");
        JSONObject originalGit = application.getGitConfig();
        JSONObject remaining = originalGit == null ? new JSONObject() : JSON.parseObject(originalGit.toJSONString());
        JSONObject runtimePatch = new JSONObject();
        JSONObject originalSetup = application.getAppSetUp();
        for (String field : new java.util.TreeSet<>(remaining.keySet())) {
            if (ApplicationConfigurationFields.RUNTIME_FIELDS.contains(field)) {
                plan.runtimeFields.add(field);
                Object value = remaining.remove(field);
                runtimePatch.put(field, value);
                if (originalSetup != null && originalSetup.containsKey(field) && !Objects.equals(value, originalSetup.get(field))) {
                    plan.conflictFields.add(field);
                }
            } else if (!ApplicationConfigurationFields.GIT_FIELDS.contains(field)
                    && !ApplicationConfigurationFields.LEGACY_GIT_FIELDS.contains(field)) {
                plan.unknownFields.add(field);
                if (fieldOwners.containsKey(field)) {
                    runtimePatch.put(field, remaining.remove(field));
                } else {
                    plan.unclassified.add(field);
                    remaining.remove(field); // 预检可继续盘点；存在未归属字段时执行被拒绝。
                }
            }
        }
        if (!plan.unknownFields.containsAll(fieldOwners.keySet())) throw invalid("owner_invalid");
        ApplicationConfigurationFields.assertRuntimeOwnership(runtimePatch);
        plan.appSetUp = runtimePatch.isEmpty() ? originalSetup : ApplicationConfigurationFields.merge(originalSetup, runtimePatch);
        plan.runtimeChanged = !Objects.equals(plan.appSetUp, originalSetup);
        boolean legacy = remaining.keySet().stream().anyMatch(ApplicationConfigurationFields.LEGACY_GIT_FIELDS::contains);
        if (legacy) {
            if (remaining.keySet().stream().anyMatch(ApplicationConfigurationFields.GIT_FIELDS::contains)) throw invalid("mixed_git_contract");
            for (String field : remaining.keySet()) {
                if (remaining.get(field) != null && !(remaining.get(field) instanceof String)) throw invalid("legacy_git_invalid");
            }
            String type = remaining.getString("gitType");
            if (StringUtils.isNotBlank(type) && !"gitlab".equalsIgnoreCase(type) && !"github".equalsIgnoreCase(type)) {
                throw invalid("legacy_git_invalid");
            }
            plan.gitConfig = GitConfigValidator.defaults(identity);
            String url = StringUtils.trimToEmpty(remaining.getString("gitUrl"));
            plan.gitConfig.put("repositoryUrl", url);
            plan.gitConfig.put("enabled", StringUtils.isNotBlank(url));
            if (StringUtils.isNotBlank(remaining.getString("localBranch"))) plan.gitConfig.put("developmentBranch", remaining.getString("localBranch"));
            if (StringUtils.isNotBlank(remaining.getString("remoteBranch"))) plan.gitConfig.put("releaseBranch", remaining.getString("remoteBranch"));
            plan.plaintextToken = remaining.getString("gitToken");
            GitConfigValidator.validatePublic(plan.gitConfig);
        } else if (!remaining.isEmpty()) {
            plan.gitConfig = GitConfigValidator.readStored(remaining, identity);
        }
        plan.gitChanged = !Objects.equals(plan.gitConfig, originalGit);
        plan.fingerprint = fingerprint(JSONObject.of("applicationId", application.getApplicationId(),
                "projectIdentity", application.getProjectIdentity(), "gitConfig", originalGit, "appSetUp", originalSetup,
                "gitConfigRevision", application.getGitConfigRevision(), "projectRevision", application.getProjectRevision(),
                "generation", application.getGeneration(), "fieldOwners", fieldOwners));
        return plan;
    }

    private static String fingerprint(JSONObject snapshot) {
        try {
            byte[] digest = MessageDigest.getInstance("SHA-256").digest(JSON.toJSONString(canonical(snapshot)).getBytes(StandardCharsets.UTF_8));
            return java.util.HexFormat.of().formatHex(digest);
        } catch (NoSuchAlgorithmException error) {
            throw new IllegalStateException(error);
        }
    }

    private static Object canonical(Object value) {
        if (value instanceof Map<?, ?> map) {
            Map<String, Object> sorted = new TreeMap<>();
            for (Map.Entry<?, ?> entry : map.entrySet()) sorted.put(String.valueOf(entry.getKey()), canonical(entry.getValue()));
            return sorted;
        }
        if (value instanceof Collection<?> items) {
            List<Object> result = new ArrayList<>();
            for (Object item : items) result.add(canonical(item));
            return result;
        }
        return value;
    }

    private static ObjectException invalid(String suffix) {
        return new ObjectException(ObjectException.DATA_VALIDATE_ERROR, I18nSupport.getMessage("error.application_config." + suffix));
    }

    private static class Plan {
        private boolean identityMissing;
        private boolean gitChanged;
        private boolean runtimeChanged;
        private String fingerprint;
        private String plaintextToken;
        private JSONObject gitConfig;
        private JSONObject appSetUp;
        private final List<String> runtimeFields = new ArrayList<>();
        private final List<String> conflictFields = new ArrayList<>();
        private final List<String> unknownFields = new ArrayList<>();
        private final List<String> unclassified = new ArrayList<>();

        private boolean hasChanges() { return identityMissing || gitChanged || runtimeChanged; }

        private JSONObject report(ApplicationInfo application) {
            // 禁止在报告和日志中输出旧值、Token或密文，只给字段名、计数和单向摘要。
            return JSONObject.of("applicationId", application.getApplicationId(), "identityMissing", identityMissing,
                    "runtimeFields", runtimeFields, "conflictFields", conflictFields, "unknownFields", unknownFields,
                    "unclassifiedFields", unclassified, "safeToApply", unclassified.isEmpty(), "hasChanges", hasChanges(),
                    "credentialEncryptionRequired", StringUtils.isNotBlank(plaintextToken), "fingerprint", fingerprint,
                    "expectedGitConfigRevision", revision(application.getGitConfigRevision()),
                    "expectedProjectRevision", revision(application.getProjectRevision()),
                    "expectedGeneration", revision(application.getGeneration()));
        }

        private static String revision(Long value) {
            if (value == null || value < 0) throw invalid("schema_required");
            return value.toString();
        }
    }
}
