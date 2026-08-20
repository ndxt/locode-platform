package net.locode.platform.dde.service;

import net.locode.platform.dde.po.OptDataScope;

import java.util.List;

public interface OptDataScopeManager {

    OptDataScope getOptDataScope(String optScopeCode);

    OptDataScope createOptDataScope(OptDataScope optDataScope);

    OptDataScope updateOptDataScope(OptDataScope optDataScope);

    void deleteOptDataScope(String optScopeCode);

    List<OptDataScope> listOptDataScopesByModule(String moduleId);

    /**
     * 列出应用下所有模块的数据权限范围，供角色授权界面选择数据范围。
     * @param applicationId 应用ID
     * @return 数据权限范围列表
     */
    List<OptDataScope> listOptDataScopesByApplication(String applicationId);
}
