package net.locode.platform.dde.service.impl;

import com.centit.support.algorithm.DatetimeOpt;
import lombok.extern.slf4j.Slf4j;
import net.locode.platform.application.po.ModuleInfo;
import net.locode.platform.application.service.ModuleManager;
import net.locode.platform.dde.dao.OptDataScopeDao;
import net.locode.platform.dde.po.OptDataScope;
import net.locode.platform.dde.service.OptDataScopeManager;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.ArrayList;
import java.util.List;
import java.util.Map;

@Slf4j
@Service("optDataScopeManager")
@Transactional
public class OptDataScopeManagerImpl implements OptDataScopeManager {

    @Autowired
    private OptDataScopeDao optDataScopeDao;

    @Autowired
    private ModuleManager moduleManager;

    @Autowired
    private DataScopeExpressionValidator dataScopeExpressionValidator;

    @Override
    public OptDataScope getOptDataScope(String optScopeCode) {
        return optDataScopeDao.getObjectById(optScopeCode);
    }

    @Override
    public OptDataScope createOptDataScope(OptDataScope optDataScope) {
        dataScopeExpressionValidator.validateFilterCondition(optDataScope);
        optDataScope.setLastUpdateTime(DatetimeOpt.currentUtilDate());
        optDataScopeDao.saveNewObject(optDataScope);
        return optDataScope;
    }

    @Override
    public OptDataScope updateOptDataScope(OptDataScope optDataScope) {
        dataScopeExpressionValidator.validateFilterCondition(optDataScope);
        optDataScope.setLastUpdateTime(DatetimeOpt.currentUtilDate());
        optDataScopeDao.updateObject(optDataScope);
        return optDataScope;
    }

    @Override
    public void deleteOptDataScope(String optScopeCode) {
        optDataScopeDao.deleteObjectById(optScopeCode);
    }

    @Override
    public List<OptDataScope> listOptDataScopesByModule(String moduleId) {
        return optDataScopeDao.listObjectsByProperties(Map.of("moduleId", moduleId));
    }

    /**
     * 列出应用下所有模块的数据权限范围，供角色授权界面选择。
     */
    @Override
    public List<OptDataScope> listOptDataScopesByApplication(String applicationId) {
        List<ModuleInfo> modules = moduleManager.listModulesByApp(applicationId, false);
        if (modules == null || modules.isEmpty()) {
            return List.of();
        }
        List<String> moduleIds = new ArrayList<>(modules.size());
        for (ModuleInfo module : modules) {
            moduleIds.add(module.getModuleId());
        }
        return optDataScopeDao.listDataScopesByModuleIds(moduleIds);
    }
}
