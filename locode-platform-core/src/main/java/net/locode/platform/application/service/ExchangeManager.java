package net.locode.platform.application.service;

import com.alibaba.fastjson2.JSONArray;
import com.alibaba.fastjson2.JSONObject;
import com.centit.support.common.LeftRightPair;
import net.locode.platform.application.po.ApplicationInfo;
import net.locode.platform.application.po.ModuleInfo;

import java.util.Collection;
import java.util.List;
import java.util.Map;

/**
 * @author codefan@sina.com
 * 所有的应用相关的信息交换（导入导出）接口， 导入导出的格式为json。
 * 内容包括：1 应用配置信息、2 模块定义信息、3 数据与服务信息（这个应该只有导出）、4 数据库元数据、
 *          5 数据字典信息(json)、6 校验规则、7 权限表达式
 *          8 页面定义信息、9 接口定义信息、10 流程配置信息（包括：2 应用和流程数据交换定义信息）
 */
public interface ExchangeManager {

    /**
     * 导出应用信息
     * 1 and 2 应用配置信息、模块定义信息
     * applicationInfo modules
     * @param appId 应用ID
     * @return JSON
     */
    LeftRightPair<ApplicationInfo, List<ModuleInfo>> exportApplicationInfo(String appId);

    /**
     * 导入应用信息 1 and 2
     * @param topUnit 租户ID
     * @param appId 应用ID
     * @param json  应用信息 包括 applicationInfo modules
     * @param optUser 操作人
     * @return 模块导入前后 主键的映射关系 importModuleId（old）， dbModuleId（new）
     */
    Map<String, String> importApplicationInfo(String topUnit, String appId, JSONObject json, String optUser);

    /**
     * 更新模块设计文档 2-2 更新模块的设计文档
     * @param moduleInfo 模块信息
     * @param optUser    操作人
     */
    void updateModuleDesignDoc(ModuleInfo moduleInfo, String optUser);
    /**
     * 导出资源信息 3 数据与服务信息（这个应该只有导出）
     * 这个不需要导入，这个导入应用时需要手动配置对应关系，因为一般情况开发环境和正式环境的资源配置完全不一样，导入没有意义。
     * @param appId 应用ID
     * @return resources: List of ResourceInfo
     */
    JSONObject exportResourceInfo(String appId);

    /**
     * 导出元数据 4 数据库元数据
     * @param tableIds 数据表IDs 需要用Set String 排重
     * @return 数据库元数据: List of MetaTable with details
     */
    JSONArray exportMetaData(Collection<String> tableIds);

    /**
     * 导入元数据 4 - 1 更改表结构设计信息
     * @param topUnit 租户ID
     * @param appId 应用ID
     * @param tableJson 元数据: MetaTable with columns and relations
     * @param optUser 操作人
     * @return importTableId（old）， dbTableId（new）
     */
    LeftRightPair<String, String> importTableStruct(String topUnit, String appId, JSONObject tableJson, String optUser);

    /**
     * 导入元数据 4 - 2 表结构设计发布后 更新元数据配置信息，确保元数据配置信息与数据库一致
     * @param topUnit 租户ID
     * @param appId 应用ID
     * @param tableJson 数据表信息
     * @param optUser 操作人
     */
    void importMetaData(String topUnit, String appId, JSONObject tableJson, String optUser);
    /**
     * 导出数据字典 5 ;
     * @param appId 应用ID
     * @return 数据字典: List of DataCatalog with details，
     *          导出到文件时需要一个字典保存到一个文件中，可以以 数据字典名称 为文件名
     */
    JSONArray exportDataDictionary(String appId);

    /**
     * 导入单个数据字典 5
     * @param topUnit 租户ID
     * @param appId 应用ID
     * @param json 数据字典: DataCatalog with details
     * @param optUser 操作人
     * @return 数据字典导入前后 主键的映射关系 importCatalogCode（old）， dbCatalogCode（new）
     */
    LeftRightPair<String, String> importDataDictionary(String topUnit, String appId, JSONObject json, String optUser);

    /**
     * 导入数据字典 5
     * @param topUnit 租户ID
     * @param appId 应用ID
     * @param jsonArray 数据字典: List of DataCatalog with details
     * @param optUser 操作人
     * @return 数据字典导入前后 主键的映射关系 importCatalogCode（old）， dbCatalogCode（new）
     */
    Map<String, String> importDataDictionaries(String topUnit, String appId, JSONArray jsonArray, String optUser);

    /**
     * 导出数据校验规则 6
     * @param topUnit 租户ID
     * @return 数据校验规则: List of DataCheckRule
     */
    JSONArray exportDataCheckRules(String topUnit);

    /**
     * 导入数据校验规则 6
     * @param topUnit 租户ID
     * @param jsonArray 数据校验规则: List of DataCheckRule
     * @param optUser 操作人
     * @return 数据校验规则导入前后 主键的映射关系 importRuleId（old）， dbRuleId（new）
     */
    Map<String, String> importDataCheckRules(String topUnit, JSONArray jsonArray, String optUser);

    /**
     * 导出权限表达式 7
     * @param topUnit 租户ID
     * @return 权限表达式: List of RoleFormula
     */
    JSONArray exportRoleFormulas(String topUnit);

    /**
     * 导入权限表达式 7
     * @param topUnit 租户ID
     * @param jsonArray 权限表达式: List of RoleFormula
     * @param optUser 操作人
     * @return 权限表达式导入前后 主键的映射关系 importFormulaCode（old）， dbFormulaCode（new）
     */
    Map<String, String> importRoleFormulas(String topUnit, JSONArray jsonArray, String optUser);

    /**
     * 导出页面定义草稿 8-1
     * @param moduleId 应用模块ID
     * @return 页面定义草稿: List of PageDraft
     */
    JSONArray exportPageDraftsByModule(String moduleId);
    /**
     * 导入页面定义草稿 8-1
     * @param topUnit 租户ID
     * @param appId 应用ID
     * @param jsonArray 页面定义草稿: List of PageDraft
     * @param optUser 操作人
     *     moduleIdMap 模块ID映射关系，映射关系在外面一层准备数据时 统一替换
     * @return 页面定义草稿导入前后 主键的映射关系 importPageId（old）， dbPageId（new）
     */
    Map<String, String> importPageDrafts(String topUnit, String appId, JSONArray jsonArray, String optUser);

    /**
     * 导入页面定义草稿 8-1
     * @param topUnit 租户ID
     * @param appId 应用ID
     * @param json 页面定义草稿: PageDraft
     * @param optUser 操作人
     *     moduleIdMap 模块ID映射关系，映射关系在外面一层准备数据时 统一替换
     * @return 页面定义草稿导入前后 主键的映射关系 importPageId（old）， dbPageId（new）
     */
    LeftRightPair<String, String> importPageDraft(String topUnit, String appId, JSONObject json, String optUser);

    /**
     * 导出页面定义 8-2
     * @param moduleId 应用模块ID
     * @return 页面定义: List of PageDefine
     */
    JSONArray exportPageDefinesByModule(String moduleId);


    /**
     * 导出API定义草稿 9-1
     * @param moduleId 应用模块ID
     * @return API定义草稿: List of OptApiDraft
     */
    JSONArray exportOptApiDraftsByModule(String moduleId);

    /**
     * 导入API定义草稿 9-1
     * @param topUnit 租户ID
     * @param appId 应用ID
     * @param jsonArray API定义草稿: List of OptApiDraft
     * @param optUser 操作人
     *     moduleIdMap 模块ID映射关系，映射关系在外面一层准备数据时 统一替换
     * @return API定义草稿导入前后 主键的映射关系 importApiId（old）， dbApiId（new）
     */
    Map<String, String> importOptApiDrafts(String topUnit, String appId, JSONArray jsonArray, String optUser);

    /**
     * 导入API定义草稿 9-1
     * @param topUnit 租户ID
     * @param appId 应用ID
     * @param json API定义草稿: OptApiDraft
     * @param optUser 操作人
     *     moduleIdMap 模块ID映射关系，映射关系在外面一层准备数据时 统一替换
     * @return API定义草稿导入前后 主键的映射关系 importApiId（old）， dbApiId（new）
     */
    LeftRightPair<String, String> importOptApiDraft(String topUnit, String appId, JSONObject json, String optUser);

    /**
     * 导出API定义信息 9-2
     * @param moduleId 应用模块ID
     * @return API定义信息: List of OptApiInfo
     */
    JSONArray exportOptApiInfosByModule(String moduleId);

    /**
     * 导出工作流数据交换定义信息 10-1
     * 包括：流程角色定义，流程组织定义，流程阶段定义，流程变量定义
     * @param moduleId 应用模块ID
     * @return JSON格式: {flowRoles:[], flowOrganizes:[], flowStages:[], flowVariables:[]}
     */
    JSONObject exportFlowContextDefines(String moduleId);

    /**
     * 导出流程定义草稿 10-2
     * 导出flowVersion = 0的草稿版本
     * @param moduleId 应用模块ID
     * @return 流程定义草稿: List of FlowInfo
     */
    JSONArray exportFlowDrafts(String moduleId);

    /**
     * 导出流程定义正式版本 10-3
     * 导出每个flowCode中flowVersion最大的那一条记录
     * @param moduleId 应用模块ID
     * @return 流程定义正式版本: List of FlowInfo
     */
    JSONArray exportFlowLastVersion(String moduleId);

    /**
     * 导入流程定义 10-4
     * 只能导入到flowVersion = 0的草稿中
     * @param topUnit 租户ID
     * @param appId 应用ID
     * @param jsonArray 流程定义: List of FlowInfo
     * @param optUser 操作人
     *     moduleIdMap 模块ID映射关系，映射关系在外面一层准备数据时 统一替换
     * @return 流程定义导入前后 主键的映射关系 importFlowCode（old）， dbFlowCode（new）
     */
    Map<String, String> importFlowDefines(String topUnit, String appId, JSONArray jsonArray, String optUser);

    /**
     * 导入单个流程定义
     * @param topUnit 租户ID
     * @param appId 应用ID
     * @param json 流程定义: FlowInfo
     * @param optUser 操作人
     *     moduleIdMap 模块ID映射关系，映射关系在外面一层准备数据时 统一替换
     * @return 流程定义导入前后 主键的映射关系 importFlowCode（old）， dbFlowCode（new）
     */
    LeftRightPair<String, String> importFlowDefine(String topUnit, String appId, JSONObject json, String optUser);

    /**
     * 导出文件文件夹信息 11-1
     * 导出应用的文件文件夹信息列表
     * @param appId 应用ID
     * @return 文件夹信息: List of FileFolderInfo
     */
    JSONArray exportFileFolders(String appId);

    /**
     * 导出文件信息列表 11-2
     * 导出应用的文件信息列表（不包括文件内容，只包括元数据）
     * @param appId 应用ID
     * @return 文件信息: List of FileInfo
     */
    JSONArray exportFileList(String appId);

}
