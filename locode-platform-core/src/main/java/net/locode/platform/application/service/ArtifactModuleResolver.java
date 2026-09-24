package net.locode.platform.application.service;

import com.centit.support.common.ObjectException;
import com.alibaba.fastjson2.JSONObject;
import net.locode.platform.application.dao.ModuleInfoDao;
import net.locode.platform.application.po.ModuleInfo;
import net.locode.platform.framework.common.I18nSupport;
import org.apache.commons.lang3.StringUtils;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Component;

/** 业务归属与文件路径无关；API 可默认通用模块，流程必须有明确业务上下文。 */
@Component
public class ArtifactModuleResolver {
    @Autowired
    private ModuleInfoDao moduleInfoDao;

    public String resolveApiModule(String applicationId, String moduleId) {
        return resolveApiModule(applicationId, moduleId, null);
    }

    public String resolveApiModule(String applicationId, String moduleId, String existingModuleId) {
        return resolveModule(applicationId, moduleId, existingModuleId, true);
    }

    public String requireFlowModule(String applicationId, String moduleId) {
        return requireFlowModule(applicationId, moduleId, null);
    }

    public String requireFlowModule(String applicationId, String moduleId, String existingModuleId) {
        return resolveModule(applicationId, moduleId, existingModuleId, false);
    }

    private String resolveModule(String applicationId, String moduleId, String existingModuleId, boolean useCommon) {
        if (StringUtils.isBlank(applicationId)) {
            throw invalid("ARTIFACT_APPLICATION_REQUIRED", "application_required", applicationId, moduleId);
        }
        String candidate = StringUtils.defaultIfBlank(moduleId, existingModuleId);
        // Old offline clients can replay the retired storage-module identity even after
        // the server migrated the artifact. Never overwrite an existing business owner.
        if (isLegacyModule(applicationId, candidate)) {
            if (StringUtils.isNotBlank(existingModuleId) && !isLegacyModule(applicationId, existingModuleId)) {
                ModuleInfo existing = moduleInfoDao.getModuleById(existingModuleId);
                if (existing != null && applicationId.equals(existing.getApplicationId())) {
                    return existing.getModuleId();
                }
            }
            return commonModule(applicationId, candidate);
        }
        ModuleInfo module;
        if (StringUtils.isBlank(candidate)) {
            if (!useCommon) {
                throw invalid("ARTIFACT_MODULE_REQUIRED", "flow_module_required", applicationId, candidate);
            }
            return commonModule(applicationId, candidate);
        } else {
            module = moduleInfoDao.getModuleById(candidate);
        }
        if (module == null || !applicationId.equals(module.getApplicationId())) {
            throw invalid("ARTIFACT_MODULE_INVALID", "module_invalid", applicationId, candidate);
        }
        return module.getModuleId();
    }

    private boolean isLegacyModule(String applicationId, String moduleId) {
        return (applicationId + "_files").equals(moduleId) || (applicationId + "_flow").equals(moduleId);
    }

    private String commonModule(String applicationId, String requestedModuleId) {
        ModuleInfo common = moduleInfoDao.getCommonModule(applicationId);
        if (common == null || !applicationId.equals(common.getApplicationId())
                || !ModuleInfo.commonModuleId(applicationId).equals(common.getModuleId())
                || !"C".equals(common.getModuleType())) {
            throw invalid("ARTIFACT_COMMON_MODULE_MISSING", "common_module_missing", applicationId, requestedModuleId);
        }
        return common.getModuleId();
    }

    private ObjectException invalid(String code, String messageKey, String applicationId, String moduleId) {
        JSONObject details = JSONObject.of("code", code, "category", "validation", "retryable", false,
            "applicationId", applicationId, "moduleId", moduleId, "field", "moduleId");
        return new ObjectException(details, ObjectException.DATA_VALIDATE_ERROR,
            I18nSupport.getMessage("error.611.artifact_" + messageKey));
    }
}
