package net.locode.platform.application.service.impl;

import com.alibaba.fastjson2.JSON;
import com.alibaba.fastjson2.JSONArray;
import com.alibaba.fastjson2.JSONObject;
import com.centit.support.algorithm.CollectionsOpt;
import com.centit.support.algorithm.DatetimeOpt;
import com.centit.support.algorithm.UuidOpt;
import com.centit.support.common.LeftRightPair;
import com.centit.support.common.ObjectException;
import net.locode.platform.application.dao.ApplicationInfoDao;
import net.locode.platform.application.dao.ApplicationResourcesDao;
import net.locode.platform.application.dao.ModuleInfoDao;
import net.locode.platform.application.po.ApplicationInfo;
import net.locode.platform.application.po.ApplicationResources;
import net.locode.platform.application.po.ModuleInfo;
import net.locode.platform.application.service.ApplicationDocumentManager;
import net.locode.platform.application.service.ExchangeManager;
import net.locode.platform.dde.dao.OptApiDraftDao;
import net.locode.platform.dde.dao.OptApiInfoDao;
import net.locode.platform.dde.po.OptApiDraft;
import net.locode.platform.dde.po.OptApiInfo;
import net.locode.platform.file.dao.FileFolderInfoDao;
import net.locode.platform.file.dao.FileInfoDao;
import net.locode.platform.file.dao.FileStoreInfoDao;
import net.locode.platform.file.po.FileInfo;
import net.locode.platform.framework.dictionary.CodeRepositoryCache;
import net.locode.platform.page.dao.PageDefineDao;
import net.locode.platform.page.dao.PageDraftDao;
import net.locode.platform.page.po.PageDefine;
import net.locode.platform.page.po.PageDraft;
import net.locode.platform.resource.dao.*;
import net.locode.platform.resource.po.*;
import net.locode.platform.workflow.dao.*;
import net.locode.platform.workflow.po.*;
import org.apache.commons.lang3.StringUtils;
import org.apache.commons.lang3.Strings;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.context.MessageSource;
import org.springframework.context.i18n.LocaleContextHolder;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.*;

/**
 * @author codefan@sina.com
 * 所有的应用相关的信息交换（导入导出）接口， 导入导出的格式为json。
 * 内容包括：1 应用配置信息、2 模块定义信息、3 数据与服务信息（这个应该只有导出）、4 数据库元数据、
 * 5 数据字典信息(json)、6 校验规则、7 权限表达式
 * 8 页面定义信息、9 接口定义信息、10 流程配置信息（包括：2 应用和流程数据交换定义信息）
 */
@Service
@Transactional
public class ExchangeManagerImpl implements ExchangeManager {

    @Autowired
    private MessageSource messageSource;

    @Autowired
    private ApplicationInfoDao applicationInfoDao;

    @Autowired
    private ApplicationDocumentManager applicationDocumentManager;
    @Autowired
    private ModuleInfoDao moduleInfoDao;
    @Autowired
    private DataServiceDao dataServiceDao;
    @Autowired
    private ApplicationResourcesDao applicationResourcesDao;
    @Autowired
    private DataCatalogDao dataCatalogDao;
    @Autowired
    private DataDictionaryDao dataDictionaryDao;
    @Autowired
    private TableStructDao tableStructDao;
    @Autowired
    private MetaTableDao metaTableDao;
    @Autowired
    private DataCheckRuleDao dataCheckRuleDao;
    @Autowired
    private RoleFormulaDao roleFormulaDao;
    @Autowired
    private PageDraftDao pageDraftDao;
    @Autowired
    private PageDefineDao pageDefineDao;
    @Autowired
    private OptApiDraftDao optApiDraftDao;
    @Autowired
    private OptApiInfoDao optApiInfoDao;
    @Autowired
    private FlowInfoDao flowInfoDao;
    @Autowired
    private FlowRoleDefineDao flowRoleDefineDao;
    @Autowired
    private FlowOrganizeDefineDao flowOrganizeDefineDao;
    @Autowired
    private FlowStageDefineDao flowStageDefineDao;
    @Autowired
    private FlowVariableDefineDao flowVariableDefineDao;
    @Autowired
    private FileFolderInfoDao fileFolderInfoDao;
    @Autowired
    private FileInfoDao fileInfoDao;
    @Autowired
    private FileStoreInfoDao fileStoreInfoDao;

    /**
     * 导出应用信息
     * 1 and 2 应用配置信息、模块定义信息
     * applicationInfo modules
     *
     * @param appId 应用ID
     * @return JSON
     */
    @Override
    public LeftRightPair<ApplicationInfo, List<ModuleInfo>> exportApplicationInfo(String appId) {
        ApplicationInfo applicationInfo = applicationInfoDao.getObjectById(appId);
        if (applicationInfo == null) return null;
        //设置导入导出跟踪id

        // 模块列表不再携带设计文档大字段（已迁入文档表）
        List<ModuleInfo> modules = moduleInfoDao.listModulesByApp(appId, false);
        for (ModuleInfo module : modules) module.setSourceId(StringUtils.defaultIfBlank(module.getSourceId(), module.getModuleId()));
        //树状排序，确保父模块在子模块之前
        CollectionsOpt.sortAsTree(modules, CollectionsOpt.mapParentAndChild(
                ModuleInfo::getModuleId, ModuleInfo::getPreModuleId));
        return LeftRightPair.of(applicationInfo, modules);
    }

    /**
     * 导入应用信息 1 and 2
     *
     * @param topUnit 租户ID
     * @param appId   应用ID
     * @param json    应用信息 包括 applicationInfo modules
     * @param optUser 操作人
     * @return 模块导入前后 主键的映射关系 importModuleId（old）， dbModuleId（new）
     */
    @Override
    public Map<String, String> importApplicationInfo(String topUnit, String appId, JSONObject json, String optUser) {
        ApplicationInfo applicationInfo = applicationInfoDao.getObjectById(appId);
        if (applicationInfo == null) {
            throw new ObjectException(ObjectException.DATA_NOT_FOUND_EXCEPTION,
                messageSource.getMessage("error.604.application_not_found", null, LocaleContextHolder.getLocale()));
        }
        ApplicationInfo appInfo = json.getObject("applicationInfo", ApplicationInfo.class);
        boolean sameApplication = appId.equals(appInfo.getApplicationId());
        appInfo.setApplicationId(appId);
        //设置不变的量
        appInfo.setAppName(applicationInfo.getAppName());
        appInfo.setLogoFileId(applicationInfo.getLogoFileId());
        //设置操作信息
        appInfo.setLastUpdator(optUser);
        Date toDay = DatetimeOpt.currentUtilDate();
        appInfo.setLastUpdateTime(toDay);
        appInfo.setTopUnit(topUnit);
        applicationInfoDao.updateObject(appInfo);
        JSONArray moduleJsons = json.getJSONArray("modules");
        Map<String, String> moduleIdMap = new HashMap<>();
        if (moduleJsons != null) {
            for (int index = 0; index < moduleJsons.size(); index++) {
                JSONObject moduleJson = moduleJsons.getJSONObject(index);
                ModuleInfo moduleInfo = moduleJson.toJavaObject(ModuleInfo.class);
                moduleInfo.setApplicationId(appId);
                //check moduleId : 这部分代码是一个模式代码，多个模块有点类似但又不完全一样
                String oldModuleId = moduleInfo.getModuleId();
                moduleInfo.setSourceId(StringUtils.defaultIfBlank(moduleInfo.getSourceId(), oldModuleId));
                boolean isNew;
                String newModuleId;
                if ("C".equals(moduleInfo.getModuleType())) {
                    newModuleId = ModuleInfo.commonModuleId(appId);
                    ModuleInfo existingCommon = moduleInfoDao.getObjectById(newModuleId);
                    if (existingCommon != null && (!appId.equals(existingCommon.getApplicationId())
                            || !"C".equals(existingCommon.getModuleType()))) {
                        throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR, "通用模块标识被非通用模块占用");
                    }
                    isNew = existingCommon == null;
                } else {
                    newModuleId = sameApplication ? oldModuleId : moduleInfoDao.findModuleBySourceId(appId, moduleInfo.getSourceId());
                    if (StringUtils.isBlank(newModuleId)) newModuleId = UuidOpt.getUuidAsString22();
                    ModuleInfo existing = moduleInfoDao.getObjectById(newModuleId);
                    if (existing != null && !appId.equals(existing.getApplicationId()))
                        throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR, "模块 ID 属于其他应用");
                    isNew = existing == null;
                    if (ModuleInfo.commonModuleId(appId).equals(newModuleId)) {
                        throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR, "普通模块不能使用通用模块标识");
                    }
                }
                //end of check
                moduleInfo.setModuleId(newModuleId);
                moduleInfo.setLastUpdator(optUser);
                moduleInfo.setLastUpdateTime(toDay);
                //导出的地方排序已经保证了父模块在子模块之前，git文件中也要保持这个顺序
                if (moduleIdMap.containsKey(moduleInfo.getPreModuleId())) {
                    moduleInfo.setPreModuleId(moduleIdMap.get(moduleInfo.getPreModuleId()));
                }
                if (isNew) {
                    moduleInfo.setCreator(optUser);
                    moduleInfo.setCreateTime(toDay);
                    moduleInfoDao.saveNewObject(moduleInfo);
                } else {
                    moduleInfoDao.updateObject(moduleInfo);
                }

                //仅仅记录id变化的对应关系，用于后续的变换
                moduleIdMap.put(oldModuleId, newModuleId);
            }
        }
        //TODO 在页面导入后的工作
        // 1. 需要更改模块入口页面id ModuleInfo::pageCode
        // 2. 替换 tableDesignJson json字段中的 tableId
        return moduleIdMap;
    }

    /**
     * 导出资源信息 3 数据与服务信息（这个应该只有导出）
     * 这个不需要导入，这个导入应用时需要手动配置对应关系，因为一般情况开发环境和正式环境的资源配置完全不一样，导入没有意义。
     *
     * @param appId 应用ID
     * @return services: List of DataService
     */
    @Override
    public JSONObject exportDataService(String appId) {
        JSONObject json = new JSONObject();
        json.put("services", dataServiceDao.listServicesByAppId(appId));
        return json;
    }

    /**
     * 导出元数据 4 导出的是metaTable中和数据库表结构一致的元数据，而不是设计中的表结构
     *
     * @param tableIds 表id列表，这个可以通过 moduleInfo.extraReferenceTables("TV") 获取
     *                 在应用导出时根据模块信息循环获取
     * @return 元数据: List of MetaTable
     * 保存文件时，一个表一个文件
     */
    @Override
    public JSONArray exportMetaData(Collection<String> tableIds) {
        JSONArray json = new JSONArray();
        for (String tableId : tableIds) {
            MetaTable metaTable = metaTableDao.getMetaTableWithColumnsById(tableId);
            metaTableDao.fetchObjectReference(metaTable, "relations");
            json.add(metaTable);
        }
        return json;
    }

    @Autowired
    private net.locode.platform.resource.dao.MetaTableBaselineDao tableBaselineDao;

    /** 草稿包优先读取表设计，保留尚未发布的字段、ORM 配置和关系。 */
    public JSONArray exportTableDesigns(Collection<String> tableIds, boolean published) {
        JSONArray result = new JSONArray();
        Set<String> pending = new LinkedHashSet<>(tableIds);
        Set<String> exported = new HashSet<>();
        while (!pending.isEmpty()) {
            String id = pending.iterator().next(); pending.remove(id);
            if (!exported.add(id)) continue;
            TableStruct draft = published ? null : tableStructDao.getObjectById(id);
            MetaTable table;
            if (!published && draft == null) throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR,
                    net.locode.platform.framework.common.I18nSupport.getMessage("error.metadata.draft_missing", id));
            if (draft != null) table = draft.toTableInfo(com.centit.support.database.utils.DBType.MySql);
            else {
                table = metaTableDao.getMetaTableWithColumnsById(id);
                if (table == null) throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR, "引用表不存在：" + id);
                metaTableDao.fetchObjectReference(table, "relations");
            }
            JSONObject json = net.locode.platform.resource.utils.TableStructureState.snapshot(table);
            json.put("structureSource", published ? "metadata" : "draft");
            if (draft != null) {
                json.put("draftTableId", draft.getTableId());
                json.put("draftDefinition", draft.getMetadataJson());
                json.put("viewSql", draft.getViewSql());
            }
            MetaTable formal = draft == null ? table : metaTableDao.getMetaTableByName(draft.getServiceId(), draft.getTableName());
            if (formal != null) {
                json.put("metadataTableId", formal.getTableId());
                var baseline = tableBaselineDao.getObjectById(formal.getTableId());
                if (baseline != null) json.put("formalBaseline", JSONObject.of("metadataTableId", baseline.getTableId(),
                        "resourceId", baseline.getServiceId(), "tableName", baseline.getTableName(),
                        "definition", baseline.getBaselineJson(), "hash", baseline.getBaselineHash()));
            }
            json.put("sourceId", draft == null ? id : StringUtils.defaultIfBlank(draft.getSourceId(), id));
            result.add(json);
            if (table.getRelations() != null) for (var relation : table.getRelations()) {
                pending.add(relation.getParentTableId()); pending.add(relation.getChildTableId());
            }
        }
        return result;
    }

    /**
     * 导入元数据 4 - 1 更改表结构设计信息
     *
     * @param topUnit   租户ID
     * @param appId     应用ID
     * @param tableJson 元数据: MetaTable with columns and relations ；
     *                  更新前需要映射 resourceId 数据库id
     * @param optUser   操作人
     * @return importTableId（old）， dbTableId（new）
     */
    @Override
    public LeftRightPair<String, String> importTableStruct(String topUnit, String appId, JSONObject tableJson, String optUser) {
        MetaTable metaTable = tableJson.toJavaObject(MetaTable.class);
        String newTableId;
        boolean isNew;
        TableStruct tableStruct = tableStructDao.getObjectById(metaTable.getTableId());
        //这个地方无法精确判断表结构是否更改，统一修改为更改，发布的时候会再次检查的
        if (tableStruct != null) {
            //同一个库 更新
            if (Strings.CS.equals(tableStruct.getServiceId(), metaTable.getServiceId())) {
                isNew = false;
                tableStruct.copyMetaTable(metaTable);
                tableStruct.setPublishStatus("W");
                newTableId = metaTable.getTableId();
            } else { // 不同库 新建
                isNew = true;
                tableStruct = new TableStruct();
                tableStruct.copyMetaTable(metaTable);
                tableStruct.setPublishStatus("N");
                newTableId = UuidOpt.getUuidAsString22();
            }
        } else {
            tableStruct = new TableStruct();
            tableStruct.copyMetaTable(metaTable);
            MetaTable dbMetaTable = metaTableDao.getObjectById(metaTable.getTableId());
            if (dbMetaTable != null) {
                if (Strings.CS.equals(dbMetaTable.getServiceId(), metaTable.getServiceId())) {
                    isNew = true;
                    tableStruct.setPublishStatus("W");
                    newTableId = metaTable.getTableId();
                } else {
                    isNew = true;
                    newTableId = UuidOpt.getUuidAsString22();
                    tableStruct.setPublishStatus("N");
                }
            } else {
                isNew = true;
                newTableId = metaTable.getTableId();
                tableStruct.setPublishStatus("N");
            }
        }
        JSONObject definition = tableJson.getJSONObject("draftDefinition");
        if (definition != null) tableStruct.setMetadataJson(JSON.parseObject(definition.toJSONString()));
        JSONObject origin = tableJson.getJSONObject("formalBaseline");
        if (definition == null && origin != null && origin.getJSONObject("definition") != null) {
            JSONObject metadata = tableStruct.getMetadataJson();
            metadata.put("indexes", origin.getJSONObject("definition").getJSONArray("indexes"));
            metadata.put("viewSql", origin.getJSONObject("definition").getString("viewSql"));
        }
        if (tableJson.containsKey("viewSql")) tableStruct.setViewSql(tableJson.getString("viewSql"));
        // Never install a source database's baseline as verified target physical facts.
        if (origin != null) tableStruct.getMetadataJson().put("importedFormalBaseline", JSON.parseObject(origin.toJSONString()));
        tableStruct.setSourceId(StringUtils.defaultIfBlank(tableJson.getString("sourceId"), metaTable.getTableId()));
        tableStruct.setTableId(newTableId);
        tableJson.put("tableId", newTableId);
        if (isNew) {
            tableStructDao.saveNewObject(tableStruct);
        } else {
            tableStructDao.updateObject(tableStruct);
        }
        return LeftRightPair.of(metaTable.getTableId(), newTableId);
    }

    /**
     * 导入元数据 4 - 2 表结构设计发布后 更新元数据配置信息，确保元数据配置信息与数据库一致
     * 为了保证元数据和数据库一致，只保存ORM相关配置信息
     *
     * @param topUnit   租户ID
     * @param appId     应用ID
     * @param tableJson 元数据: MetaTable with columns and relations
     * @param optUser   操作人
     */
    @Override
    public void importMetaData(String topUnit, String appId, JSONObject tableJson, String optUser) {
        MetaTable metaTable = tableJson.toJavaObject(MetaTable.class);
        metaTableDao.updateOrmConfigField(metaTable);
    }

    /**
     * 导出数据字典 5 ;
     *
     * @param appId 应用ID
     * @return 数据字典: List of DataCatalog with details，
     * 导出到文件时需要一个字典保存到一个文件中，可以以 数据字典名称 为文件名
     */
    @Override
    public JSONArray exportDataDictionary(String appId) {
        dataCatalogDao.updateSourceId(appId);
        List<DataCatalog> dataCatalogs = dataCatalogDao.listCatalogByApp(appId);
        if (dataCatalogs == null || dataCatalogs.isEmpty()) {
            return null;
        }
        JSONArray jsonArray = new JSONArray();
        for (DataCatalog dataCatalog : dataCatalogs) {
            JSONObject json = JSONObject.from(dataCatalog);
            json.put("details", dataDictionaryDao.listDataDictionary(dataCatalog.getCatalogCode()));
            jsonArray.add(json);
        }
        return jsonArray;
    }

    /**
     * 导入单个数据字典 5
     *
     * @param topUnit 租户ID
     * @param appId   应用ID
     * @param json    数据字典: DataCatalog with details
     * @param optUser 操作人
     * @return 数据字典导入前后 主键的映射关系 importCatalogCode（old）， dbCatalogCode（new）
     */
    public LeftRightPair<String, String> importDataDictionary(String topUnit, String appId, JSONObject json, String optUser) {
        DataCatalog dataCatalog = json.toJavaObject(DataCatalog.class);
        List<DataDictionary> dataDictionaries = json.getList("details", DataDictionary.class);
        dataCatalog.setTopUnit(topUnit);
        String oldCatalogCode = dataCatalog.getCatalogCode();
        Date toDay = DatetimeOpt.currentUtilDate();
        boolean isNew;
        String newCatalogCode = dataCatalogDao.findSimilarCatalog(topUnit, dataCatalog.getSourceId(), dataCatalog.getCatalogName());
        if (StringUtils.isBlank(newCatalogCode)) {
            String dbTopUnit = dataCatalogDao.findTopUnit(oldCatalogCode);
            if (StringUtils.isBlank(dbTopUnit)) { // 不存在不用改变id
                isNew = true;
                newCatalogCode = oldCatalogCode;
            } else if (topUnit.equals(dbTopUnit)) { // 存在并且在同一个租户中，覆盖，也不用改变id
                isNew = false;
                newCatalogCode = oldCatalogCode;
            } else { // 存在在其他租户中，新创建
                isNew = true;
                newCatalogCode = UuidOpt.getUuidAsString22();
            }
        } else {
            isNew = false;
        }
        //end of check
        dataCatalog.setCatalogCode(newCatalogCode);
        dataCatalog.setLastUpdator(optUser);
        dataCatalog.setLastUpdateTime(toDay);
        if (isNew) {
            dataCatalog.setCreator(optUser);
            dataCatalog.setCreateTime(toDay);
            dataCatalogDao.saveNewObject(dataCatalog);
        } else {
            dataCatalogDao.updateObject(dataCatalog);
        }
        for (DataDictionary dataDictionary : dataDictionaries) {
            dataDictionary.setCatalogCode(newCatalogCode);
        }
        //merge data dictionaries
        dataDictionaryDao.mergeDictionaries(newCatalogCode, dataDictionaries);
        //update application_resources
        ApplicationResources ar = new ApplicationResources();
        ar.setTopUnit(topUnit);
        ar.setApplicationId(appId);
        ar.setResourceId(newCatalogCode);
        ar.setResourceType("2"); // 数据字典
        ar.setAssociationType("W");
        ar.setAllotTime(toDay);
        ar.setAllotUser(optUser);
        applicationResourcesDao.mergeApplicationResource(ar);
        CodeRepositoryCache.evictCache("DataDictionary", newCatalogCode);
        return LeftRightPair.of(oldCatalogCode, newCatalogCode);
    }

    /**
     * 导入数据字典 5
     *
     * @param topUnit   租户ID
     * @param appId     应用ID
     * @param jsonArray 数据字典: List of DataCatalog with details
     * @param optUser   操作人
     * @return 数据字典导入前后 主键的映射关系 importCatalogCode（old）， dbCatalogCode（new）
     */
    @Override
    public Map<String, String> importDataDictionaries(String topUnit, String appId, JSONArray jsonArray, String optUser) {
        Map<String, String> catalogMap = new HashMap<>();
        for (Object obj : jsonArray) {
            if (obj instanceof JSONObject json) {
                LeftRightPair<String, String> pair = importDataDictionary(topUnit, appId, json, optUser);
                if (!Strings.CS.equals(pair.getLeft(), pair.getRight())) {
                    catalogMap.put(pair.getLeft(), pair.getRight());
                }
            }
        }
        return catalogMap;
    }

    /**
     * 导出数据校验规则 6
     *
     * @param topUnit 租户 ID
     * @return 数据校验规则: List of DataCheckRule
     */
    @Override
    public JSONArray exportDataCheckRules(String topUnit) {
        dataCheckRuleDao.updateSourceId(topUnit);
        List<DataCheckRule> rules = dataCheckRuleDao.listRulesByTopUnit(topUnit);
        if (rules == null || rules.isEmpty()) {
            return null;
        }
        return JSONArray.from(rules);
    }

    /**
     * 导入数据校验规则 6
     *
     * @param topUnit   租户ID
     * @param jsonArray 数据校验规则: List of DataCheckRule
     * @param optUser   操作人
     * @return 数据校验规则导入前后 主键的映射关系 importRuleId（old）， dbRuleId（new）
     */
    @Override
    public Map<String, String> importDataCheckRules(String topUnit, JSONArray jsonArray, String optUser) {
        Map<String, String> ruleIdMap = new HashMap<>();
        for (Object obj : jsonArray) {
            if (obj instanceof JSONObject json) {
                LeftRightPair<String, String> pair = importDataCheckRule(topUnit, json, optUser);
                if (!Strings.CS.equals(pair.getLeft(), pair.getRight())) {
                    ruleIdMap.put(pair.getLeft(), pair.getRight());
                }
            }
        }
        return ruleIdMap;
    }

    /**
     * 导入单个数据校验规则 6
     *
     * @param topUnit 租户ID
     * @param json    数据校验规则: DataCheckRule
     * @param optUser 操作人
     * @return 数据校验规则导入前后 主键的映射关系 importRuleId（old）， dbRuleId（new）
     */
    private LeftRightPair<String, String> importDataCheckRule(String topUnit, JSONObject json, String optUser) {
        DataCheckRule dataCheckRule = json.toJavaObject(DataCheckRule.class);
        dataCheckRule.setTopUnit(topUnit);
        dataCheckRule.setLastUpdator(optUser);
        String oldRuleId = dataCheckRule.getRuleId();
        dataCheckRule.setLastUpdateTime(DatetimeOpt.currentUtilDate());
        boolean isNew;
        String newRuleId = dataCheckRuleDao.findSimilarRule(topUnit, dataCheckRule.getSourceId(), dataCheckRule.getRuleName());
        if (StringUtils.isBlank(newRuleId)) {
            String dbTopUnit = dataCheckRuleDao.findTopUnit(oldRuleId);
            if (StringUtils.isBlank(dbTopUnit)) { // 不存在不用改变id
                isNew = true;
                newRuleId = oldRuleId;
            } else if (topUnit.equals(dbTopUnit)) { // 存在并且在同一个租户中，覆盖，也不用改变id
                isNew = false;
                newRuleId = oldRuleId;
            } else { // 存在在其他租户中，新创建
                isNew = true;
                newRuleId = UuidOpt.getUuidAsString22();
            }
        } else {
            isNew = false;
        }
        //end of check
        dataCheckRule.setRuleId(newRuleId);
        if (isNew) {
            dataCheckRuleDao.saveNewObject(dataCheckRule);
        } else {
            dataCheckRuleDao.updateObject(dataCheckRule);
        }
        return LeftRightPair.of(oldRuleId, newRuleId);
    }

    /**
     * 导出权限表达式 7
     *
     * @param topUnit 租户ID
     * @return 权限表达式: List of RoleFormula
     */
    @Override
    public JSONArray exportRoleFormulas(String topUnit) {
        roleFormulaDao.updateSourceId(topUnit);
        List<RoleFormula> formulas = roleFormulaDao.listFormulasByTopUnit(topUnit);
        if (formulas == null || formulas.isEmpty()) {
            return null;
        }
        return JSONArray.from(formulas);
    }

    /**
     * 导入权限表达式 7
     *
     * @param topUnit   租户ID
     * @param jsonArray 权限表达式: List of RoleFormula
     * @param optUser   操作人
     * @return 权限表达式导入前后 主键的映射关系 importFormulaCode（old）， dbFormulaCode（new）
     */
    @Override
    public Map<String, String> importRoleFormulas(String topUnit, JSONArray jsonArray, String optUser) {
        Map<String, String> formulaCodeMap = new HashMap<>();
        for (Object obj : jsonArray) {
            if (obj instanceof JSONObject json) {
                LeftRightPair<String, String> pair = importRoleFormula(topUnit, json, optUser);
                if (!Strings.CS.equals(pair.getLeft(), pair.getRight())) {
                    formulaCodeMap.put(pair.getLeft(), pair.getRight());
                }
            }
        }
        return formulaCodeMap;
    }

    /**
     * 导入单个权限表达式 7
     *
     * @param topUnit 租户ID
     * @param json    权限表达式: RoleFormula
     * @param optUser 操作人
     * @return 权限表达式导入前后 主键的映射关系 importFormulaCode（old）， dbFormulaCode（new）
     */
    private LeftRightPair<String, String> importRoleFormula(String topUnit, JSONObject json, String optUser) {
        RoleFormula roleFormula = json.toJavaObject(RoleFormula.class);
        roleFormula.setTopUnit(topUnit);
        String oldFormulaCode = roleFormula.getFormulaCode();
        boolean isNew;
        String newFormulaCode = roleFormulaDao.findSimilarFormula(topUnit, roleFormula.getSourceId(), roleFormula.getFormulaName());
        if (StringUtils.isBlank(newFormulaCode)) {
            String dbTopUnit = roleFormulaDao.findTopUnit(oldFormulaCode);
            if (StringUtils.isBlank(dbTopUnit)) { // 不存在不用改变id
                isNew = true;
                newFormulaCode = oldFormulaCode;
            } else if (topUnit.equals(dbTopUnit)) { // 存在并且在同一个租户中，覆盖，也不用改变id
                isNew = false;
                newFormulaCode = oldFormulaCode;
            } else { // 存在在其他租户中，新创建
                isNew = true;
                newFormulaCode = UuidOpt.getUuidAsString22();
            }
        } else {
            isNew = false;
        }
        //end of check
        roleFormula.setFormulaCode(newFormulaCode);
        roleFormula.setLastUpdator(optUser);
        roleFormula.setLastUpdateTime(DatetimeOpt.currentUtilDate());
        if (isNew) {
            roleFormulaDao.saveNewObject(roleFormula);
        } else {
            roleFormulaDao.updateObject(roleFormula);
        }
        return LeftRightPair.of(oldFormulaCode, newFormulaCode);
    }
// --------------------------------------------------------------------------------------------------------------------

    /**
     * 导出页面定义草稿 8-1
     *
     * @param moduleId 应用模块ID
     * @return 页面定义草稿: List of PageDraft
     */
    @Override
    public JSONArray exportPageDraftsByModule(String moduleId) {
        pageDraftDao.updateSourceIdByModule(moduleId);
        pageDefineDao.updateSourceIdByModule(moduleId);
        List<PageDraft> pages = pageDraftDao.listPageWithDefByModuleId(moduleId);
        if (pages == null || pages.isEmpty()) {
            return null;
        }
        return JSONArray.from(pages);
    }

    /**
     * 导入页面定义草稿 8-2
     *
     * @param topUnit   租户ID
     * @param appId     应用ID
     * @param jsonArray 页面定义草稿: List of PageDraft
     * @param optUser   操作人
     *                  moduleIdMap 模块ID映射关系，映射关系在外面一层准备数据时 统一替换
     * @return 页面定义草稿导入前后 主键的映射关系 importPageId（old）， dbPageId（new）
     */
    @Override
    public Map<String, String> importPageDrafts(String topUnit, String appId, JSONArray jsonArray, String optUser) {
        Map<String, String> pageIdMap = new HashMap<>();
        for (Object obj : jsonArray) {
            if (obj instanceof JSONObject json) {
                LeftRightPair<String, String> pair = importPageDraft(topUnit, appId, json, optUser);
                if (!Strings.CS.equals(pair.getLeft(), pair.getRight())) {
                    pageIdMap.put(pair.getLeft(), pair.getRight());
                }
            }
        }
        return pageIdMap;
    }

    private LeftRightPair<String, Boolean> fetchPageDraftId(String appId, String pageId, String sourceId, boolean crossApplication) {
        if (StringUtils.isBlank(pageId)) throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR, "导入工件缺少对象 ID");
        String dbAppId = pageDraftDao.findApplicationId(pageId);
        if (appId.equals(dbAppId)) return LeftRightPair.of(pageId, false);
        String importedId = pageDraftDao.findPageBySourceId(appId, sourceId);
        if (StringUtils.isNotBlank(importedId)) return LeftRightPair.of(importedId, false);
        return LeftRightPair.of(!crossApplication && StringUtils.isBlank(dbAppId) ? pageId : UuidOpt.getUuidAsString22(), true);
    }

    @Override
    public LeftRightPair<String, String> importPageDraft(String topUnit, String appId, JSONObject json, String optUser) {
        PageDraft pageDraft = json.toJavaObject(PageDraft.class);
        boolean crossApplication = StringUtils.isNotBlank(pageDraft.getApplicationId()) && !appId.equals(pageDraft.getApplicationId());
        pageDraft.setTopUnit(topUnit);
        pageDraft.setApplicationId(appId);
        String oldPageId = pageDraft.getPageId();
        pageDraft.setSourceId(StringUtils.defaultIfBlank(pageDraft.getSourceId(), oldPageId));
        Date toDay = DatetimeOpt.currentUtilDate();
        LeftRightPair<String, Boolean> pair = fetchPageDraftId(appId, oldPageId, pageDraft.getSourceId(), crossApplication);
        PageDraft existingPage = pageDraftDao.getObjectById(pair.getLeft());
        if (existingPage != null && Boolean.TRUE.equals(existingPage.isDeleted())) throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR, "导入页面已在回收站，不能自动恢复");
        pageDraft.setPageId(pair.getLeft());
        pageDraft.setLastUpdator(optUser);
        pageDraft.setLastUpdateTime(toDay);
        if (pair.getRight()) {
            pageDraftDao.saveNewObject(pageDraft);
        } else {
            pageDraftDao.updateObject(pageDraft);
        }
        return LeftRightPair.of(oldPageId, pair.getLeft());
    }

    /**
     * 导出页面定义 8-2
     *
     * @param moduleId 应用模块ID
     * @return 页面定义: List of PageDefine
     */
    @Override
    public JSONArray exportPageDefinesByModule(String moduleId) {
        pageDraftDao.updateSourceIdByModule(moduleId);
        pageDefineDao.updateSourceIdByModule(moduleId);
        List<PageDefine> pages = pageDefineDao.listPageWithDefByModuleId(moduleId);
        if (pages == null || pages.isEmpty()) {
            return null;
        }
        return JSONArray.from(pages);
    }

    /**
     * 导出API定义草稿 9-1
     *
     * @param moduleId 应用模块ID
     * @return API定义草稿: List of OptApiDraft
     */
    @Override
    public JSONArray exportOptApiDraftsByModule(String moduleId) {
        optApiDraftDao.updateSourceIdByModule(moduleId);
        optApiInfoDao.updateSourceIdByModule(moduleId);
        List<OptApiDraft> apis = optApiDraftDao.listApiWithDefByModuleId(moduleId);
        if (apis == null || apis.isEmpty()) {
            return null;
        }
        return JSONArray.from(apis);
    }

    /**
     * 导入API定义草稿 9-1
     *
     * @param topUnit   租户ID
     * @param appId     应用ID
     * @param jsonArray API定义草稿: List of OptApiDraft
     * @param optUser   操作人
     *                  moduleIdMap 模块ID映射关系，映射关系在外面一层准备数据时 统一替换
     * @return API定义草稿导入前后 主键的映射关系 importApiId（old）， dbApiId（new）
     */
    @Override
    public Map<String, String> importOptApiDrafts(String topUnit, String appId, JSONArray jsonArray, String optUser) {
        Map<String, String> apiIdMap = new HashMap<>();
        for (Object obj : jsonArray) {
            if (obj instanceof JSONObject json) {
                LeftRightPair<String, String> pair = importOptApiDraft(topUnit, appId, json, optUser);
                if (!Strings.CS.equals(pair.getLeft(), pair.getRight())) {
                    apiIdMap.put(pair.getLeft(), pair.getRight());
                }
            }
        }
        return apiIdMap;
    }

    private LeftRightPair<String, Boolean> fetchOptApiId(String appId, String apiId, String sourceId, boolean crossApplication) {
        if (StringUtils.isBlank(apiId)) throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR, "导入工件缺少对象 ID");
        String dbAppId = optApiDraftDao.findApplicationId(apiId);
        if (appId.equals(dbAppId)) return LeftRightPair.of(apiId, false);
        String importedId = optApiDraftDao.findApiBySourceId(appId, sourceId);
        if (StringUtils.isNotBlank(importedId)) return LeftRightPair.of(importedId, false);
        return LeftRightPair.of(!crossApplication && StringUtils.isBlank(dbAppId) ? apiId : UuidOpt.getUuidAsString22(), true);
    }

    @Override
    public LeftRightPair<String, String> importOptApiDraft(String topUnit, String appId, JSONObject json, String optUser) {
        OptApiDraft apiDraft = json.toJavaObject(OptApiDraft.class);
        boolean crossApplication = StringUtils.isNotBlank(apiDraft.getApplicationId()) && !appId.equals(apiDraft.getApplicationId());
        apiDraft.setApplicationId(appId);
        apiDraft.setTopUnit(topUnit);
        String oldApiId = apiDraft.getOptApiId();
        apiDraft.setSourceId(StringUtils.defaultIfBlank(apiDraft.getSourceId(), oldApiId));
        Date toDay = DatetimeOpt.currentUtilDate();
        LeftRightPair<String, Boolean> pair = fetchOptApiId(appId, oldApiId, apiDraft.getSourceId(), crossApplication);
        OptApiDraft existingApi = optApiDraftDao.getObjectById(pair.getLeft());
        if (existingApi != null && Boolean.TRUE.equals(existingApi.isDeleted())) throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR, "导入接口已在回收站，不能自动恢复");
        apiDraft.setOptApiId(pair.getLeft());
        apiDraft.setLastUpdator(optUser);
        apiDraft.setLastUpdateTime(toDay);
        if (pair.getRight()) {
            apiDraft.setCreator(optUser);
            apiDraft.setCreateTime(toDay);
            optApiDraftDao.saveNewObject(apiDraft);
        } else {
            optApiDraftDao.updateObject(apiDraft);
        }
        return LeftRightPair.of(oldApiId, pair.getLeft());
    }

    /**
     * 导出API定义信息 9-2
     *
     * @param moduleId 应用模块ID
     * @return API定义信息: List of OptApiInfo
     */
    @Override
    public JSONArray exportOptApiInfosByModule(String moduleId) {
        optApiInfoDao.updateSourceIdByModule(moduleId);
        optApiDraftDao.updateSourceIdByModule(moduleId);
        List<OptApiInfo> apis = optApiInfoDao.listApiWithDefByModuleId(moduleId);
        if (apis == null || apis.isEmpty()) {
            return null;
        }
        return JSONArray.from(apis);
    }

    /**
     * 10 流程配置信息（包括：2 应用和流程数据交换定义信息）工作分两部分
     * 1. 导出模块和工作流引擎之间的数据交换定义信息，包括：流程角色定义，流程组织定义，流程阶段定义，流程变量定义，
     * 将它们组装到一个json中，格式为: {flowRoles:[], flowOrganizes:[], flowStages:[], flowVariables:[] }
     * 2. 导出流程定义信息，
     * 导出分两个函数，一个是导出草稿，FlowInfo 对象对应的数据中 flowVersion = 0， 和导出正式版本同一个flowCode中 flowVersion 最大的那一条记录
     * 3. 导入流程定义， 流程定义导入时，只能导入到flowVersion = 0的草稿中
     * 导出工作流数据交换定义信息 10-1
     * 包括：流程角色定义，流程组织定义，流程阶段定义，流程变量定义
     *
     * @param moduleId 应用模块ID
     * @return JSON格式: {flowRoles:[], flowOrganizes:[], flowStages:[], flowVariables:[]}
     */
    @Override
    public void importFlowContextDefines(String moduleId, JSONObject context) {
        flowRoleDefineDao.deleteObjectsByProperties(Map.of("moduleId", moduleId));
        for (Object value : context.getJSONArray("flowRoles")) {
            FlowRoleDefine item = ((JSONObject) value).toJavaObject(FlowRoleDefine.class);
            item.setModuleId(moduleId);
            flowRoleDefineDao.saveNewObject(item);
        }
        flowOrganizeDefineDao.deleteObjectsByProperties(Map.of("moduleId", moduleId));
        for (Object value : context.getJSONArray("flowOrganizes")) {
            FlowOrganizeDefine item = ((JSONObject) value).toJavaObject(FlowOrganizeDefine.class);
            item.setModuleId(moduleId);
            flowOrganizeDefineDao.saveNewObject(item);
        }
        flowStageDefineDao.deleteObjectsByProperties(Map.of("moduleId", moduleId));
        for (Object value : context.getJSONArray("flowStages")) {
            FlowStageDefine item = ((JSONObject) value).toJavaObject(FlowStageDefine.class);
            item.setModuleId(moduleId);
            flowStageDefineDao.saveNewObject(item);
        }
        flowVariableDefineDao.deleteObjectsByProperties(Map.of("moduleId", moduleId));
        for (Object value : context.getJSONArray("flowVariables")) {
            FlowVariableDefine item = ((JSONObject) value).toJavaObject(FlowVariableDefine.class);
            item.setModuleId(moduleId);
            flowVariableDefineDao.saveNewObject(item);
        }
    }

    public JSONObject exportFlowContextDefines(String moduleId) {
        JSONObject result = new JSONObject();
        // 获取应用下所有模块
        result.put("flowRoles", flowRoleDefineDao.listFlowRoleByModule(moduleId));
        result.put("flowOrganizes", flowOrganizeDefineDao.listFlowOrganizeByModule(moduleId));
        result.put("flowStages", flowStageDefineDao.listFlowStageByModule(moduleId));
        result.put("flowVariables", flowVariableDefineDao.listFlowVariableByModule(moduleId));
        return result;
    }

    /**
     * 导出流程定义草稿 10-2
     * 导出flowVersion = 0的草稿版本
     *
     * @param moduleId 应用模块ID
     * @return 流程定义草稿: List of FlowInfo
     * 草稿版本中 导出文件时一个流程一个文件保存，保存到模块目录中
     */
    @Override
    public JSONArray exportFlowDrafts(String moduleId) {
        flowInfoDao.updateSourceIdByModule(moduleId);
        List<?> flows = flowInfoDao.listFlowDraftByModule(moduleId); // D表示草稿状态
        if (flows == null || flows.isEmpty()) {
            return null;
        }
        return JSONArray.from(flows);
    }

    /**
     * 导出流程定义正式版本 10-3
     * 导出每个flowCode中flowVersion最大的那一条记录
     *
     * @param moduleId 应用模块ID
     * @return 流程定义正式版本: List of FlowInfo
     */
    @Override
    public JSONArray exportFlowLastVersion(String moduleId) {
        flowInfoDao.updateSourceIdByModule(moduleId);
        List<?> flows = flowInfoDao.listLastVersionFlowByModule(moduleId); // P表示发布状态
        if (flows == null || flows.isEmpty()) {
            return null;
        }
        return JSONArray.from(flows);
    }

    /**
     * 导入流程定义 10-4
     * 只能导入到flowVersion = 0的草稿中
     *
     * @param topUnit   租户ID
     * @param appId     应用ID
     * @param jsonArray 流程定义: List of FlowInfo
     * @param optUser   操作人
     *                  moduleIdMap 模块ID映射关系，映射关系在外面一层准备数据时 统一替换
     * @return 流程定义导入前后 主键的映射关系 importFlowCode（old）， dbFlowCode（new）
     */
    @Override
    public Map<String, String> importFlowDefines(String topUnit, String appId, JSONArray jsonArray, String optUser) {
        Map<String, String> flowCodeMap = new HashMap<>();
        for (Object obj : jsonArray) {
            if (obj instanceof JSONObject json) {
                LeftRightPair<String, String> pair = importFlowDefine(topUnit, appId, json, optUser);
                if (!Strings.CS.equals(pair.getLeft(), pair.getRight())) {
                    flowCodeMap.put(pair.getLeft(), pair.getRight());
                }
            }
        }
        return flowCodeMap;
    }

    private LeftRightPair<String, Boolean> fetchFlowCode(String appId, String oldFlowCode, String sourceId, boolean crossApplication) {
        if (StringUtils.isBlank(oldFlowCode)) throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR, "导入工件缺少对象 ID");
        String dbAppId = flowInfoDao.findApplicationId(oldFlowCode);
        if (appId.equals(dbAppId)) {
            boolean needsDraft = flowInfoDao.getObjectById(JSONObject.of("flowCode", oldFlowCode, "flowVersion", 0)) == null;
            return LeftRightPair.of(oldFlowCode, needsDraft);
        }
        String importedId = flowInfoDao.findFlowBySourceId(appId, sourceId);
        if (StringUtils.isNotBlank(importedId)) return LeftRightPair.of(importedId, false);
        return LeftRightPair.of(!crossApplication && StringUtils.isBlank(dbAppId) ? oldFlowCode : UuidOpt.getUuidAsString22(), true);
    }

    /**
     * 导入单个流程定义
     *
     * @param topUnit 租户ID
     * @param appId   应用ID
     * @param json    流程定义: FlowInfo
     * @param optUser 操作人
     *                moduleIdMap 模块ID映射关系，映射关系在外面一层准备数据时 统一替换
     * @return 流程定义导入前后 主键的映射关系 importFlowCode（old）， dbFlowCode（new）
     */
    @Override
    public LeftRightPair<String, String> importFlowDefine(String topUnit, String appId, JSONObject json, String optUser) {
        // 这里需要使用FlowInfo的具体类，暂时使用Map处理
        FlowInfo flowInfo = json.toJavaObject(FlowInfo.class);
        boolean crossApplication = StringUtils.isNotBlank(flowInfo.getApplicationId()) && !appId.equals(flowInfo.getApplicationId());
        String oldFlowCode = flowInfo.getFlowCode();
        flowInfo.setSourceId(StringUtils.defaultIfBlank(flowInfo.getSourceId(), oldFlowCode));
        flowInfo.setTopUnit(topUnit);
        flowInfo.setApplicationId(appId);
        flowInfo.setLastUpdator(optUser);
        flowInfo.setLastUpdateTime(DatetimeOpt.currentUtilDate());
        // 检查流程是否已存在
        LeftRightPair<String, Boolean> pair = fetchFlowCode(appId, oldFlowCode, flowInfo.getSourceId(), crossApplication);
        FlowInfo existingFlow = flowInfoDao.getObjectById(JSONObject.of("flowCode", pair.getLeft(), "flowVersion", 0));
        if (existingFlow != null && Boolean.TRUE.equals(existingFlow.isDeleted())) throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR, "导入流程已在回收站，不能自动恢复");
        flowInfo.setFlowCode(pair.getLeft());
        flowInfo.setFlowVersion(0);
        if (pair.getRight()) {
            flowInfoDao.saveNewObject(flowInfo);
        } else {
            flowInfoDao.updateObject(flowInfo);
        }
        return LeftRightPair.of(oldFlowCode, pair.getLeft());
    }

    /**
     * 导出文件文件夹信息 11-1
     * 导出应用的文件文件夹信息列表（通过文件库关联）
     *
     * @param appId 应用ID
     * @return 文件夹信息: List of FileFolderInfo
     */
    @Override
    public JSONArray exportFileFolders(String appId) {
        return JSONArray.from(fileFolderInfoDao.listObjectsByProperties(Map.of("libraryId", appId)));
    }

    /**
     * 导出文件信息列表 11-2
     * 导出应用的文件信息列表（不包括文件内容，只包括元数据）
     *
     * @param appId 应用ID
     * @return 文件信息: List of FileInfo
     */
    @Override
    public JSONArray exportFileList(String appId) {
        List<FileInfo> files = fileInfoDao.listFilesByLibraryAndCatalogAB(appId);
        return JSONArray.from(files);
    }



}
