package net.locode.platform.system.service.impl;

import com.alibaba.fastjson2.JSONArray;
import net.locode.platform.system.dao.TenantUserDirectoryDao;
import net.locode.platform.system.po.TenantUserDirectory;
import net.locode.platform.system.service.TenantUserDirectoryManager;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.List;

@Service
@Transactional
public class TenantUserDirectoryManagerImpl implements TenantUserDirectoryManager {

    @Autowired
    private TenantUserDirectoryDao tenantUserDirectoryDao;

    @Override
    public List<TenantUserDirectory> listTenantUserDirectory(String topUnit, Boolean canLogin) {
        return tenantUserDirectoryDao.listTenantUserDirectory(topUnit, canLogin);
    }

    @Override
    public JSONArray listLoginUserDirectory(String directoryType) {
        return tenantUserDirectoryDao.listLoginUserDirectory(directoryType);
    }

    @Override
    public TenantUserDirectory getTenantUserDirectoryById(String directoryId) {
        return tenantUserDirectoryDao.getObjectById(directoryId);
    }

    @Override
    public void saveTenantUserDirectory(TenantUserDirectory userDirectory) {
        tenantUserDirectoryDao.saveNewObject(userDirectory);
    }

    @Override
    public void updateTenantUserDirectory(TenantUserDirectory userDirectory) {
        tenantUserDirectoryDao.updateObject(userDirectory);
    }

    @Override
    public void deleteTenantUserDirectoryById(String directoryId) {
        tenantUserDirectoryDao.deleteObjectById(directoryId);
    }
}
