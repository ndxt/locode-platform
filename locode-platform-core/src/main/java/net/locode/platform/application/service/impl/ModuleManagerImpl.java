package net.locode.platform.application.service.impl;

import com.centit.support.algorithm.CollectionsOpt;
import com.centit.support.algorithm.DatetimeOpt;
import com.centit.support.common.ObjectException;
import lombok.extern.slf4j.Slf4j;
import net.locode.platform.application.dao.ApplicationInfoDao;
import net.locode.platform.application.dao.ModuleInfoDao;
import net.locode.platform.application.po.ApplicationInfo;
import net.locode.platform.application.po.ModuleInfo;
import net.locode.platform.application.service.ModuleManager;
import net.locode.platform.dde.dao.RolePowerDao;
import net.locode.platform.dde.po.RolePower;
import net.locode.platform.framework.certification.SecurityMetadata;
import net.locode.platform.framework.common.I18nSupport;
import net.locode.platform.framework.common.ResponseData;
import net.locode.platform.page.po.PageDefine;
import net.locode.platform.page.po.PageDraft;
import net.locode.platform.page.service.PageDefineManager;
import net.locode.platform.system.po.UserInfo;
import org.apache.commons.lang3.StringUtils;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.ArrayList;
import java.util.Date;
import java.util.List;

@Slf4j
@Service
@Transactional
public class ModuleManagerImpl implements ModuleManager {


    @Autowired
    private ModuleInfoDao moduleInfoDao;

    @Autowired
    private ApplicationInfoDao applicationInfoDao;

    @Autowired
    private RolePowerDao rolePowerDao;

    @Autowired
    private PageDefineManager pageDefineManager;

    @Override
    public ModuleInfo createModule(ModuleInfo moduleInfo, UserInfo currentUser) {
        if (StringUtils.isBlank(moduleInfo.getApplicationId())) {
            throw new ObjectException(ResponseData.ERROR_FIELD_INPUT_NOT_VALID, I18nSupport.getMessage("error.611.application_id_blank"));
        }
        if ("C".equals(moduleInfo.getModuleType()) || "A".equals(moduleInfo.getModuleType())
                || StringUtils.equals(moduleInfo.getModuleId(), moduleInfo.getApplicationId() + "_files")
                || StringUtils.equals(moduleInfo.getModuleId(), moduleInfo.getApplicationId() + "_flow")) {
            throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR, "不能创建内部模块；通用模块由应用初始化创建");
        }
        moduleInfo.setPageCode(validatePageBinding(moduleInfo.getApplicationId(), moduleInfo.getPageCode()));
        ModuleInfo existing = StringUtils.isBlank(moduleInfo.getModuleId()) ? null
                : moduleInfoDao.getModuleById(moduleInfo.getModuleId());
        if (existing != null && "C".equals(existing.getModuleType())) {
            throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR,
                    I18nSupport.getMessage("error.611.common_module_identity_collision", moduleInfo.getApplicationId()));
        }
        Date now = DatetimeOpt.currentUtilDate();
        moduleInfo.setCreator(currentUser.getUserCode());
        moduleInfo.setCreateTime(now);
        moduleInfo.setLastUpdator(currentUser.getUserCode());
        moduleInfo.setLastUpdateTime(now);
        moduleInfoDao.saveModuleInfo(moduleInfo);
        return moduleInfo;
    }

    @Override
    public void deleteModule(ModuleInfo moduleInfo) {
        if ("C".equals(moduleInfo.getModuleType())) {
            throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR, "通用模块不能删除");
        }
        ModuleInfo existing = moduleInfoDao.getModuleById(moduleInfo.getModuleId());
        if (existing != null && "C".equals(existing.getModuleType())) {
            throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR, "通用模块不能删除");
        }
        if (moduleInfoDao.hasBusinessDependencies(moduleInfo.getModuleId())) {
            throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR,
                "模块仍有关联接口、数据范围定义、流程上下文或子模块，请先处理业务归属后再删除");
        }
        rolePowerDao.deleteTargetPower(RolePower.POWER_TYPE_MODULE, moduleInfo.getModuleId());
        moduleInfoDao.deleteModule(moduleInfo.getModuleId());
    }

    @Override
    public ModuleInfo getModuleById(String moduleId) {
        return moduleInfoDao.getModuleById(moduleId);
    }

    @Override
    public void updateModuleInfo(ModuleInfo dbModuleInfo, ModuleInfo moduleInfo, UserInfo currentUser) {
        if (StringUtils.isNotBlank(moduleInfo.getApplicationId())
                && !StringUtils.equals(dbModuleInfo.getApplicationId(), moduleInfo.getApplicationId())) {
            throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR, "模块不能移动到其他应用");
        }
        if (StringUtils.isBlank(moduleInfo.getModuleType())) {
            moduleInfo.setModuleType(dbModuleInfo.getModuleType());
        }
        if (!StringUtils.equals(dbModuleInfo.getModuleType(), moduleInfo.getModuleType())
                && ("C".equals(dbModuleInfo.getModuleType()) || "C".equals(moduleInfo.getModuleType())
                    || "A".equals(moduleInfo.getModuleType()))) {
            throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR, "不能修改通用模块类型或创建应用入口模块");
        }
        String pageCode = validatePageBinding(dbModuleInfo.getApplicationId(), moduleInfo.getPageCode());
        dbModuleInfo.setPreModuleId(moduleInfo.getPreModuleId());
        dbModuleInfo.setModuleName(moduleInfo.getModuleName());
        dbModuleInfo.setModuleType(moduleInfo.getModuleType());
        dbModuleInfo.setPageCode(pageCode);
        dbModuleInfo.setIsInToolbar(moduleInfo.getIsInToolbar());
        dbModuleInfo.setOrderInd(moduleInfo.getOrderInd());
        dbModuleInfo.setIconUri(moduleInfo.getIconUri());
        if (moduleInfo.getModuleConfig() != null) {
            dbModuleInfo.setModuleConfig(moduleInfo.getModuleConfig());
        }
        dbModuleInfo.setLastUpdator(currentUser.getUserCode());
        dbModuleInfo.setLastUpdateTime(DatetimeOpt.currentUtilDate());
        moduleInfoDao.updateModuleInfo(dbModuleInfo);
    }


    /** Menu pageCode is an artifact ID, never a workspace node ID or a path. */
    private String validatePageBinding(String applicationId, String pageCode) {
        String id = StringUtils.trimToNull(pageCode);
        if (id == null) {
            return null;
        }
        PageDraft draft = pageDefineManager.getPageDraft(id);
        if (draft != null) {
            if (StringUtils.equals(applicationId, draft.getApplicationId()) && !Boolean.TRUE.equals(draft.isDeleted())) {
                return id;
            }
        } else {
            PageDefine published = pageDefineManager.getPageDefine(id);
            if (published != null && StringUtils.equals(applicationId, published.getApplicationId())
                    && !Boolean.TRUE.equals(published.isDeleted())) {
                return id;
            }
        }
        throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR,
            I18nSupport.getMessage("error.module.invalid_page_binding"));
    }

    @Override
    public List<ModuleInfo> listModulesByApp(String applicationId, boolean onlyInToolbar) {
        List<ModuleInfo> modules = moduleInfoDao.listModulesByApp(applicationId, onlyInToolbar);
        CollectionsOpt.sortAsTree(modules, CollectionsOpt.mapParentAndChild(
                ModuleInfo::getModuleId , ModuleInfo::getPreModuleId));
        return modules;
    }

    @Override
    public List<ModuleInfo> listSubModules(String moduleId, boolean onlyInToolbar) {
        List<ModuleInfo> result = new ArrayList<>();
        List<String> currentLevelIds = new ArrayList<>();
        currentLevelIds.add(moduleId);
        while (!currentLevelIds.isEmpty()) {
            List<ModuleInfo> children = moduleInfoDao.listSubModulesByParentIds(currentLevelIds, false);
            if (children == null || children.isEmpty()) {
                break;
            }
            currentLevelIds = new ArrayList<>();
            for (ModuleInfo child : children) {
                if (!onlyInToolbar || "T".equals(child.getIsInToolbar())) {
                    result.add(child);
                }
                currentLevelIds.add(child.getModuleId());
            }
        }
        CollectionsOpt.sortAsTree(result, CollectionsOpt.mapParentAndChild(
                ModuleInfo::getModuleId, ModuleInfo::getPreModuleId));
        return result;
    }

    @Override
    public void checkModuleDeveloper(String moduleId, String userCode) {
        ModuleInfo moduleInfo = moduleInfoDao.getObjectExcludeLazyById(moduleId);
        if(moduleInfo==null){
            throw new ObjectException(ResponseData.ERROR_FIELD_INPUT_NOT_VALID, I18nSupport.getMessage("error.604.module_not_found"));
        }

        ApplicationInfo applicationInfo = applicationInfoDao.getObjectExcludeLazyById(moduleInfo.getApplicationId());
        if (null == applicationInfo) {
            throw new ObjectException(ResponseData.ERROR_FIELD_INPUT_NOT_VALID, I18nSupport.getMessage("error.604.application_not_found"));
        }
        SecurityMetadata.assertAdminOrDeveloper(applicationInfo.getTopUnit(), moduleInfo.getApplicationId(), userCode);
    }
}
