package net.locode.platform.application.service;

import net.locode.platform.application.dto.GitConfigUpdateRequest;
import net.locode.platform.application.dto.GitConfigView;
import net.locode.platform.application.dto.GitConnectionTestResult;
import net.locode.platform.system.po.UserInfo;

public interface GitConfigManager {
    GitConfigView getGitConfig(String applicationId, UserInfo user);
    GitConfigView updateGitConfig(String applicationId, GitConfigUpdateRequest request, UserInfo user);
    GitConnectionTestResult testGitConnection(String applicationId, UserInfo user);
}
