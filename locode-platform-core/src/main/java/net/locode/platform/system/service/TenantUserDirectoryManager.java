package net.locode.platform.system.service;

import com.alibaba.fastjson2.JSONArray;
import net.locode.platform.system.po.TenantUserDirectory;

import java.util.List;

/**
 * 租户用户目录维护服务，不依赖 LDAP、CAS、OIDC 等具体协议。
 */
public interface TenantUserDirectoryManager {

    /**
     * 查询某个租户下的用户目录
     * @param topUnit 租户机构代码
     * @param canLogin 是否可用于登录，null 表示不过滤
     * @return 用户目录列表
     */
    List<TenantUserDirectory> listTenantUserDirectory(String topUnit, Boolean canLogin);

    JSONArray listLoginUserDirectory(String directoryType);

    TenantUserDirectory getTenantUserDirectoryById(String directoryId);

    void saveTenantUserDirectory(TenantUserDirectory userDirectory);

    void updateTenantUserDirectory(TenantUserDirectory userDirectory);

    void deleteTenantUserDirectoryById(String directoryId);
}
