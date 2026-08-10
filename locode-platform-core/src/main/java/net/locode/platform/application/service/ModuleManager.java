package net.locode.platform.application.service;

import com.alibaba.fastjson2.JSONObject;
import net.locode.platform.application.po.ModuleInfo;
import net.locode.platform.system.po.UserInfo;

import java.util.List;

public interface ModuleManager {

    ModuleInfo createModule(ModuleInfo moduleInfo, UserInfo currentUser);

    void deleteModule(ModuleInfo moduleInfo);

    ModuleInfo getModuleById(String moduleId);

    void updateModuleInfo(ModuleInfo dbModuleInfo, ModuleInfo moduleInfo, UserInfo currentUser);

    String getModuleRequirementDesc(String moduleId);

    void updateModuleRequirementDesc(ModuleInfo moduleInfo, String requirementDesc, UserInfo currentUser);

    JSONObject getModuleTableDesignJson(String moduleId);

    void updateModuleTableDesignJson(ModuleInfo moduleInfo, JSONObject tableDesignJson, UserInfo currentUser);

    JSONObject getApplicationMap(String applicationId);

    JSONObject updateApplicationMap(ModuleInfo fileModule, JSONObject requestJson, UserInfo currentUser);

    JSONObject confirmApplicationMapBaseline(ModuleInfo fileModule, JSONObject requestJson, UserInfo currentUser);

    List<ModuleInfo> listModulesByApp(String applicationId, boolean onlyInToolbar);

    List<ModuleInfo> listSubModules(String moduleId, boolean onlyInToolbar);
    /**
     * 检查应用是否存在并验证用户权限
     * @param moduleId 应用模块ID
     * @param userCode 用户代码
     * //return 应用信息
     * @throws com.centit.support.common.ObjectException 如果应用不存在或用户无权限
     */
    void checkModuleDeveloper(String moduleId, String userCode);

}
