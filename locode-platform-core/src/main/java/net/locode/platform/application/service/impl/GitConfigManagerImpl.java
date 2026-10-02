package net.locode.platform.application.service.impl;

import com.alibaba.fastjson2.JSONObject;
import com.centit.support.common.ObjectException;
import net.locode.platform.application.dao.ApplicationInfoDao;
import net.locode.platform.application.dto.GitConfigUpdateRequest;
import net.locode.platform.application.dto.GitConfigView;
import net.locode.platform.application.dto.GitConnectionTestResult;
import net.locode.platform.application.po.ApplicationInfo;
import net.locode.platform.application.service.GitConfigManager;
import net.locode.platform.application.service.GitRepoManager;
import net.locode.platform.application.utils.GitConfigCrypto;
import net.locode.platform.application.utils.GitConfigValidator;
import net.locode.platform.framework.certification.SecurityMetadata;
import net.locode.platform.framework.common.I18nSupport;
import net.locode.platform.framework.dictionary.ConstValueRepo;
import net.locode.platform.system.po.UserInfo;
import org.apache.commons.lang3.StringUtils;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import java.nio.charset.StandardCharsets;

@Service("gitConfigManager")
@Transactional
public class GitConfigManagerImpl implements GitConfigManager {
    @Autowired private ApplicationInfoDao applicationInfoDao;
    @Autowired private GitConfigCrypto crypto;
    @Autowired private GitRepoManager gitRepoManager;

    @Override
    @Transactional(readOnly = true)
    public GitConfigView getGitConfig(String applicationId, UserInfo user) {
        ApplicationInfo app = authorize(applicationInfoDao.getObjectById(applicationId), user);
        return view(app, GitConfigValidator.readStored(app.getGitConfig(), app.getProjectIdentity()));
    }

    @Override
    public GitConfigView updateGitConfig(String applicationId, GitConfigUpdateRequest request, UserInfo user) {
        long expected = GitConfigValidator.parseRevision(request == null ? null : request.getExpectedConfigRevision());
        ApplicationInfo app = authorize(applicationInfoDao.getApplicationForUpdate(applicationId), user);
        if (app.getGitConfigRevision() == null || app.getGitConfigRevision() != expected || expected == Long.MAX_VALUE)
            throw GitConfigValidator.error("revision_conflict");
        JSONObject config = prepare(app, request);
        if (applicationInfoDao.updateGitConfiguration(app.getApplicationId(), expected, config, user.getUserCode()) != 1)
            throw GitConfigValidator.error("revision_conflict");
        app.setGitConfig(config); app.setGitConfigRevision(expected + 1);
        return view(app, config);
    }

    @Override
    @Transactional(propagation = org.springframework.transaction.annotation.Propagation.NOT_SUPPORTED)
    public GitConnectionTestResult testGitConnection(String applicationId, UserInfo user) {
        ApplicationInfo app = authorize(applicationInfoDao.getObjectById(applicationId), user);
        JSONObject config = GitConfigValidator.readStored(app.getGitConfig(), app.getProjectIdentity());
        return gitRepoManager.testConnection(config, app.getProjectIdentity(), String.valueOf(app.getGitConfigRevision()));
    }

    private JSONObject prepare(ApplicationInfo app, GitConfigUpdateRequest request) {
        JSONObject current = GitConfigValidator.readStored(app.getGitConfig(), app.getProjectIdentity());
        JSONObject result = GitConfigValidator.normalize(request, app.getProjectIdentity());
        String action = request.getCredentialAction();
        if ("KEEP".equals(action)) {
            if (StringUtils.isNotEmpty(request.getToken())) throw GitConfigValidator.error("invalid_credential_action");
            if (StringUtils.isNotBlank(current.getString("tokenCiphertext"))) {
                if (!GitConfigCrypto.ENCRYPTION_VERSION.equals(current.getString("encryptionVersion")))
                    throw GitConfigValidator.error("credential_unavailable");
                result.put("tokenCiphertext", current.getString("tokenCiphertext"));
                result.put("encryptionVersion", GitConfigCrypto.ENCRYPTION_VERSION);
            }
        } else if ("REPLACE".equals(action)) {
            result.put("tokenCiphertext", crypto.encrypt(request.getToken(), app.getProjectIdentity()));
            result.put("encryptionVersion", GitConfigCrypto.ENCRYPTION_VERSION);
        } else if ("CLEAR".equals(action)) {
            if (StringUtils.isNotEmpty(request.getToken())) throw GitConfigValidator.error("invalid_credential_action");
        } else throw GitConfigValidator.error("invalid_credential_action");
        if (result.getBooleanValue("enabled") && StringUtils.isBlank(result.getString("tokenCiphertext")))
            throw GitConfigValidator.error("credential_required");
        if (result.toJSONString().getBytes(StandardCharsets.UTF_8).length > 65535)
            throw GitConfigValidator.error("config_too_large");
        return result;
    }

    private ApplicationInfo authorize(ApplicationInfo app, UserInfo user) {
        if (app == null) throw GitConfigValidator.error("application_not_found");
        if (user == null || StringUtils.isBlank(user.getUserCode())) throw GitConfigValidator.error("user_required");
        SecurityMetadata.assertAdminOrDeveloper(app.getTopUnit(), app.getApplicationId(), user.getUserCode());
        if (!ConstValueRepo.DATA_VALID_STATUS_TRUE.equals(app.getAppStatus()))
            throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR,
                    I18nSupport.getMessage("error.611.application_deleted_or_unavailable"));
        if (app.getGitConfigRevision() == null || app.getGitConfigRevision() < 0)
            throw GitConfigValidator.error("migration_required");
        return app;
    }

    private GitConfigView view(ApplicationInfo app, JSONObject config) {
        GitConfigView result = new GitConfigView();
        result.setConfigVersion(GitConfigValidator.CONFIG_VERSION);
        result.setConfigRevision(String.valueOf(app.getGitConfigRevision())); result.setProjectIdentity(app.getProjectIdentity());
        result.setEnabled(config.getBooleanValue("enabled")); result.setRepositoryUrl(config.getString("repositoryUrl"));
        result.setAuthType("TOKEN"); result.setDevelopmentBranch(config.getString("developmentBranch"));
        result.setReleaseBranch(config.getString("releaseBranch")); result.setTagPrefix(config.getString("tagPrefix"));
        result.setAuthorName(config.getString("authorName")); result.setAuthorEmail(config.getString("authorEmail"));
        result.setHasCredential(StringUtils.isNotBlank(config.getString("tokenCiphertext")));
        return result;
    }
}
