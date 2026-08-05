package net.locode.platform.application.service.impl;

import com.alibaba.fastjson2.JSON;
import com.alibaba.fastjson2.JSONObject;
import com.centit.support.algorithm.CollectionsOpt;
import com.centit.support.algorithm.DatetimeOpt;
import com.centit.support.common.ObjectException;
import lombok.extern.slf4j.Slf4j;
import net.locode.platform.application.dao.ApplicationInfoDao;
import net.locode.platform.application.dao.ModuleInfoDao;
import net.locode.platform.application.po.ApplicationInfo;
import net.locode.platform.application.po.ModuleInfo;
import net.locode.platform.application.service.ModuleManager;
import net.locode.platform.framework.certification.SecurityMetadata;
import net.locode.platform.framework.common.I18nSupport;
import net.locode.platform.framework.common.ResponseData;
import net.locode.platform.system.po.UserInfo;
import org.apache.commons.lang3.StringUtils;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.ArrayList;
import java.util.Date;
import java.util.List;
import java.util.Objects;

@Slf4j
@Service
@Transactional
public class ModuleManagerImpl implements ModuleManager {

    @Autowired
    private ModuleInfoDao moduleInfoDao;

    @Autowired
    private ApplicationInfoDao applicationInfoDao;

    @Override
    public ModuleInfo createModule(ModuleInfo moduleInfo, UserInfo currentUser) {
        if (StringUtils.isBlank(moduleInfo.getApplicationId())) {
            throw new ObjectException(ResponseData.ERROR_FIELD_INPUT_NOT_VALID, I18nSupport.getMessage("error.611.application_id_blank"));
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
        moduleInfoDao.deleteModule(moduleInfo.getModuleId());
    }

    @Override
    public ModuleInfo getModuleById(String moduleId) {
        return moduleInfoDao.getModuleById(moduleId);
    }

    @Override
    public void updateModuleInfo(ModuleInfo dbModuleInfo, ModuleInfo moduleInfo, UserInfo currentUser) {
        dbModuleInfo.setPreModuleId(moduleInfo.getPreModuleId());
        dbModuleInfo.setModuleName(moduleInfo.getModuleName());
        dbModuleInfo.setModuleType(moduleInfo.getModuleType());
        dbModuleInfo.setPageCode(moduleInfo.getPageCode());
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

    @Override
    public String getModuleRequirementDesc(String moduleId) {
        return moduleInfoDao.getModuleRequirementDesc(moduleId);
    }

    @Override
    public void updateModuleRequirementDesc(ModuleInfo moduleInfo, String requirementDesc, UserInfo currentUser) {
        moduleInfo.setRequirementDesc(requirementDesc);
        moduleInfo.setLastUpdator(currentUser.getUserCode());
        moduleInfo.setLastUpdateTime(DatetimeOpt.currentUtilDate());
        moduleInfoDao.updateModuleRequirementDesc(moduleInfo);
    }

    @Override
    public JSONObject getModuleTableDesignJson(String moduleId) {
        return moduleInfoDao.getModuleTableDesignJson(moduleId);
    }

    @Override
    public void updateModuleTableDesignJson(ModuleInfo moduleInfo, JSONObject tableDesignJson, UserInfo currentUser) {
        JSONObject lockedTableDesign = moduleInfoDao.getModuleTableDesignJsonForUpdate(moduleInfo.getModuleId());
        JSONObject nextTableDesign = tableDesignJson == null
                ? new JSONObject()
                : JSON.parseObject(tableDesignJson.toJSONString());
        JSONObject lockedLocodeIde = parseObject(lockedTableDesign.get("locodeIde"));
        JSONObject workspaceSync = parseObject(lockedLocodeIde.get("workspaceSync"));
        if ("v2".equalsIgnoreCase(workspaceSync.getString("mode"))) {
            JSONObject incomingLocodeIde = parseObject(nextTableDesign.get("locodeIde"));
            JSONObject nextLocodeIde = parseObject(lockedLocodeIde);
            nextLocodeIde.putAll(incomingLocodeIde);
            if (incomingLocodeIde.containsKey("fileTree") &&
                    !Objects.equals(incomingLocodeIde.get("fileTree"),
                            lockedLocodeIde.get("fileTree"))) {
                throw new ObjectException(409,
                        "WORKSPACE_SYNC_V2_REQUIRED: V2 项目必须通过工作区提交接口修改文件清单");
            }
            nextLocodeIde.put("fileTree", lockedLocodeIde.get("fileTree"));
            nextLocodeIde.put("workspaceSync", workspaceSync);
            nextTableDesign.put("locodeIde", nextLocodeIde);
        }
        moduleInfo.setTableDesignJson(nextTableDesign);
        moduleInfo.setLastUpdator(currentUser.getUserCode());
        moduleInfo.setLastUpdateTime(DatetimeOpt.currentUtilDate());
        moduleInfoDao.updateModuleTableDesignJson(moduleInfo);
    }

    private JSONObject parseObject(Object value) {
        if (value instanceof JSONObject jsonObject) {
            return JSON.parseObject(jsonObject.toJSONString());
        }
        if (value instanceof String text && StringUtils.isNotBlank(text)) {
            try {
                return JSON.parseObject(text);
            } catch (RuntimeException ignored) {
                return new JSONObject();
            }
        }
        return new JSONObject();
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
