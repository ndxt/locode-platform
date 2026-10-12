package net.locode.platform.application.service;

import net.locode.platform.application.dto.MenuMutationRequest;
import net.locode.platform.application.dto.MenuSnapshot;
import net.locode.platform.application.po.ModuleInfo;
import net.locode.platform.system.po.UserInfo;

import java.util.List;

public interface ModuleManager {

    MenuSnapshot getMenuSnapshot(String applicationId);

    /** Requires the current application's CONTENT write scope and transaction. */
    MenuSnapshot mutateMenus(String applicationId, MenuMutationRequest request, UserInfo currentUser);

    ModuleInfo createModule(ModuleInfo moduleInfo, UserInfo currentUser);

    void deleteModule(ModuleInfo moduleInfo);

    ModuleInfo getModuleById(String moduleId);

    void updateModuleInfo(ModuleInfo dbModuleInfo, ModuleInfo moduleInfo, UserInfo currentUser);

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
