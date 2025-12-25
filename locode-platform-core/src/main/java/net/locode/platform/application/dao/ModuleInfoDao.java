package net.locode.platform.application.dao;

import com.centit.framework.jdbc.dao.BaseDaoImpl;
import com.centit.support.algorithm.CollectionsOpt;
import net.locode.platform.application.po.ModuleInfo;
import org.springframework.stereotype.Repository;

@Repository("moduleInfoDao")
public class ModuleInfoDao extends BaseDaoImpl<ModuleInfo, String> {

    public ModuleInfo getModuleById(String moduleId) {
        return this.getObjectById(moduleId);
    }
    public ModuleInfo getModuleByName(String applicationId, String moduleName) {
        return this.getObjectByProperties(CollectionsOpt.createHashMap(
                "applicationId", applicationId, "moduleName", moduleName));
    }

}
