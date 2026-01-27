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

    List<ModuleInfo> listModulesByApp(String applicationId);
}
