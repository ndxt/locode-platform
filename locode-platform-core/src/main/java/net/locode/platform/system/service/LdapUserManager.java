package net.locode.platform.system.service;

import jakarta.servlet.http.HttpServletRequest;
import net.locode.platform.system.dto.LoginDto;
import net.locode.platform.system.po.TenantUserDirectory;
import net.locode.platform.system.po.UserInfo;
import org.apache.commons.lang3.tuple.Pair;

public interface LdapUserManager {

    /**
     * 同步用户目录， 同步用户和机构
     * @param userDirectory 目录ID
     * @return 同步的用户数量
     */
    int synchroniseUserDirectory(TenantUserDirectory userDirectory);

    UserInfo enterpriseLogin(LoginDto loginInfo, HttpServletRequest request);

    Pair<UserInfo, String> validateLdapCredential(LoginDto loginInfo);
}
