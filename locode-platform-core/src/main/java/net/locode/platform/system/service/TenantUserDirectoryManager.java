package net.locode.platform.system.service;

import com.alibaba.fastjson2.JSONArray;
import net.locode.platform.system.po.TenantUserDirectory;

import java.util.List;

/**
 * 租户用户目录维护服务，不依赖 LDAP、CAS、OIDC 等具体协议。
 */
public interface TenantUserDirectoryManager {

    List<TenantUserDirectory> listTenantUserDirectory(String topUnit);

    JSONArray listLoginUserDirectory(String directoryType);

    TenantUserDirectory getTenantUserDirectoryById(String directoryId);

    void saveTenantUserDirectory(TenantUserDirectory userDirectory);

    void updateTenantUserDirectory(TenantUserDirectory userDirectory);

    void deleteTenantUserDirectoryById(String directoryId);
}
