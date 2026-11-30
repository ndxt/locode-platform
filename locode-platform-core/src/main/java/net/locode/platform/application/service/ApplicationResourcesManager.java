package net.locode.platform.application.service;

import com.alibaba.fastjson2.JSONObject;
import com.centit.support.database.utils.PageDesc;
import net.locode.platform.application.po.ApplicationResources;
import net.locode.platform.system.po.UserInfo;

import java.util.List;
import java.util.Map;

public interface ApplicationResourcesManager {

    void assertDataServicePower(String resourceId, String userCode);

    /**
     * 8. 配置项目资源（不包括国际化资源）。
     * 绑定数据库资源（resourceType=1 且 DataService 为数据库类型）时，
     * 同一事务内自动创建应用级 tableDesign 文档（MODULE_ID 为空，
     * DOC_NAME=数据库名，docContent.resourceId 为资源与文档的权威关联）；
     * 应用首个绑定的数据库资源自动置为默认库（asDefault='T'）。
     */
    void configureApplicationResources(ApplicationResources applicationResources, String expectedGeneration, UserInfo currentUser);

    /** 校验应用内置 H2 的已保存身份，并幂等补齐绑定及应用级表设计文档；不连接或创建物理库。 */
    void ensureBuiltInH2Resources(String applicationId, String expectedGeneration, UserInfo currentUser);

    /** 在原资源管理员权限范围内读取配置写入所需的项目代数。 */
    JSONObject getResourceConfigurationState(String applicationId, UserInfo currentUser);

    /**
     * 9. 获取应用资源列表
     */
    List<ApplicationResources> listApplicationResources(String applicationId, String resourceType, PageDesc pageDesc);


    /**
     * 10. 删除应用资源。解绑数据库资源（resourceType=1）时，
     * 同一事务内级联删除 docContent.resourceId 匹配的应用级 tableDesign 文档；
     * 业务模块下的 tableDesign 文档、DataService 资源本体与表结构（TableStruct）不受影响。
     *
     * @param applicationId 应用ID
     * @param resourceId 资源ID
     */
    void deleteApplicationResource(String applicationId, String resourceId, String expectedGeneration, UserInfo currentUser);

    /**
     * 11. 统计应用中的模块和接口信息
     */
    Map<String, Object> getApplicationStatistics(String applicationId);
}
