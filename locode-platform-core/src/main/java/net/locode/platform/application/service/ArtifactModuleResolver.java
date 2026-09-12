package net.locode.platform.application.service;

import com.centit.support.common.ObjectException;
import net.locode.platform.application.dao.ModuleInfoDao;
import net.locode.platform.application.po.ModuleInfo;
import org.apache.commons.lang3.StringUtils;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Component;

/** 业务归属与文件路径无关；API 可默认通用模块，流程必须有明确业务上下文。 */
@Component
public class ArtifactModuleResolver {
    @Autowired
    private ModuleInfoDao moduleInfoDao;

    public String resolveApiModule(String applicationId, String moduleId) {
        return resolveModule(applicationId, moduleId, true);
    }

    public String requireFlowModule(String applicationId, String moduleId) {
        return resolveModule(applicationId, moduleId, false);
    }

    private String resolveModule(String applicationId, String moduleId, boolean useCommon) {
        if (StringUtils.isBlank(applicationId)) {
            throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR, "业务对象必须归属应用");
        }
        ModuleInfo module;
        if (StringUtils.isBlank(moduleId)) {
            if (!useCommon) {
                throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR, "请选择流程所属业务模块");
            }
            module = moduleInfoDao.getCommonModule(applicationId);
        } else {
            module = moduleInfoDao.getModuleById(moduleId);
        }
        if (module == null || !applicationId.equals(module.getApplicationId())) {
            throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR, "归属模块不存在或不属于当前应用");
        }
        if ((applicationId + "_files").equals(module.getModuleId())
                || (applicationId + "_flow").equals(module.getModuleId())) {
            throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR, "内部文件模块已停用，请选择业务模块");
        }
        return module.getModuleId();
    }
}
