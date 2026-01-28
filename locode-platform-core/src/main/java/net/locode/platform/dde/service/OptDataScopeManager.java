package net.locode.platform.dde.service;

import net.locode.platform.dde.po.OptDataScope;

import java.util.List;

public interface OptDataScopeManager {

    OptDataScope getOptDataScope(String optScopeCode);

    OptDataScope createOptDataScope(OptDataScope optDataScope);

    OptDataScope updateOptDataScope(OptDataScope optDataScope);

    void deleteOptDataScope(String optScopeCode);

    List<OptDataScope> listOptDataScopesByModule(String moduleId);
}
