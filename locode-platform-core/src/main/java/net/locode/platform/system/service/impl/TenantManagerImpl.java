package net.locode.platform.system.service.impl;

import com.alibaba.fastjson2.JSONArray;
import com.alibaba.fastjson2.JSONObject;
import com.centit.framework.jdbc.dao.DatabaseOptUtils;
import com.centit.support.algorithm.DatetimeOpt;
import com.centit.support.common.ObjectException;
import com.centit.support.database.utils.PageDesc;
import net.locode.platform.application.dao.ApplicationInfoDao;
import net.locode.platform.config.ApplicationProperties;
import net.locode.platform.framework.certification.SecurityMetadata;
import net.locode.platform.framework.common.I18nSupport;
import net.locode.platform.framework.dictionary.CodeRepositoryCache;
import net.locode.platform.framework.dictionary.ConstValueRepo;
import net.locode.platform.framework.logbook.OperationLog;
import net.locode.platform.framework.logbook.OperationLogCenter;
import net.locode.platform.resource.dao.DataCatalogDao;
import net.locode.platform.resource.dao.DataDictionaryDao;
import net.locode.platform.resource.dao.DataServiceDao;
import net.locode.platform.resource.po.DataCatalog;
import net.locode.platform.resource.po.DataDictionary;
import net.locode.platform.system.dao.TenantInfoDao;
import net.locode.platform.system.dao.UnitInfoDao;
import net.locode.platform.system.dao.UserUnitDao;
import net.locode.platform.system.dao.WorkGroupDao;
import net.locode.platform.system.po.TenantInfo;
import net.locode.platform.system.po.UnitInfo;
import net.locode.platform.system.po.UserUnit;
import net.locode.platform.system.po.WorkGroup;
import net.locode.platform.system.service.TenantManager;
import org.apache.commons.lang3.StringUtils;
import org.apache.commons.lang3.Strings;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.List;
import java.util.Map;

@Service
@Transactional
public class TenantManagerImpl implements TenantManager {

    @Autowired
    private ApplicationProperties applicationProperties;

    @Autowired
    private TenantInfoDao tenantInfoDao;

    @Autowired
    private WorkGroupDao workGroupDao;

    @Autowired
    private UnitInfoDao unitInfoDao;

    @Autowired
    private UserUnitDao userUnitDao;

    @Autowired
    private DataCatalogDao dataCatalogDao;

    @Autowired
    private DataDictionaryDao dataDictionaryDao;

    @Autowired
    private ApplicationInfoDao applicationInfoDao;

    @Autowired
    private DataServiceDao dataServiceDao;

    @Override
    public List<TenantInfo> listTenants(Map<String, Object> filterMap, PageDesc pageDesc) {
        // 查询所有租户信息，支持分页
        return tenantInfoDao.listObjectsByProperties(filterMap, pageDesc);
    }

    @Override
    public JSONArray listTenantsName(Map<String, Object> filterMap, PageDesc pageDesc) {
        return DatabaseOptUtils.listObjectsByParamsDriverSqlAsJson(tenantInfoDao,
               "select top_unit, tenant_name, tenant_desc from f_tenant_info" +
                       " where 1=1 [ :(like)tenantName | and tenant_name like :tenantName] " +
                       "[ :(like)tenantDesc | and tenant_desc like :tenantDesc]",
                filterMap, pageDesc);
    }

    @Override
    public JSONArray listUserTenants(String userCode) {
        return tenantInfoDao.listUserTenants(userCode);
    }

    @Override
    public int countUserCreateTenant(String userCode) {
        return tenantInfoDao.countUserCreateTenant(userCode);
    }

    private UnitInfo saveUnitInfoByTenantInfo(TenantInfo tenantInfo) {
        UnitInfo unitInfo = new UnitInfo();
        unitInfo.setCreateTime(tenantInfo.getCreateTime());
        unitInfo.setCreator(tenantInfo.getCreator());
        unitInfo.setUnitStatus("T");
        unitInfo.setTopUnit(tenantInfo.getTopUnit());
        unitInfo.setUnitCode(tenantInfo.getTopUnit());
        unitInfo.setUnitWord(tenantInfo.getTopUnit());
        unitInfo.setUnitName(tenantInfo.getTenantName());
        unitInfo.setUnitOrder(1L);
        unitInfo.setUnitType("A");
        unitInfoDao.saveNewUnitInfo(unitInfo);
        return unitInfo;
    }
    private void saveUserUnitByTenantAndUnit(String userCode, UnitInfo unitInfo) {
        UserUnit userUnit = new UserUnit();
        userUnit.setUserCode(userCode);
        userUnit.setUserOrder(1L);
        userUnit.setUnitCode(unitInfo.getUnitCode());
        userUnit.setTopUnit(unitInfo.getTopUnit());
        userUnit.setLastUpdateTime(unitInfo.getCreateTime());
        userUnit.setLastUpdator(userCode);
        userUnit.setUserStation("PT");
        userUnit.setUserRank("YG");
        userUnit.setPostRank("A0");
        userUnit.setRelType("T");
        userUnitDao.saveNewObject(userUnit);
    }

    private void saveDataDictionary(String catalogCode, String dataCode, String dataValue) {
        DataDictionary dataDictionary = new DataDictionary();
        dataDictionary.setCatalogCode(catalogCode);
        dataDictionary.setDataCode(dataCode);
        dataDictionary.setDataValue(dataValue);
        dataDictionary.setDataStyle("S");
        dataDictionary.setDataStatus(ConstValueRepo.DATA_VALID_STATUS_TRUE);
        dataDictionary.setDataOrder(1);
        dataDictionaryDao.saveNewObject(dataDictionary);
    }

    private DataCatalog defaultDataCatalog(String createUser, String topUnitCode,
                                           String catalogCodeSuffix, String catalogName, String catalogDesc) {
        DataCatalog dataCatalog = new DataCatalog();
        dataCatalog.setCreator(createUser);
        dataCatalog.setCatalogName(catalogName);
        dataCatalog.setTopUnit(topUnitCode);
        dataCatalog.setCatalogCode(topUnitCode + catalogCodeSuffix);
        dataCatalog.setCatalogDesc(catalogDesc);
        dataCatalog.setCatalogType("L");
        dataCatalog.setCatalogStyle("F");//固定的数据字典，不可以删除
        dataCatalog.setFieldDesc(JSONObject.parseObject("""
                {"dataCode":{"isUse":"T","value":"编码"},
                "dataOrder":{"isUse":"T","value":"排序"},
                "dataValue":{"isUse":"T","value":"%s"},
                "dataTag":{"isUse":"T","value":"启用"},
                "dataDesc":{"isUse":"T","value":"描述"},
                "extraCode":{"isUse":"F","value":"扩展编码"}}""".formatted(catalogName)));
        dataCatalog.setCreateTime(DatetimeOpt.currentUtilDate());
        dataCatalogDao.saveNewObject(dataCatalog);
        return dataCatalog;
    }

    private void initTenantDictionary(String topUnit, String userCode) {
        //机构类型数据字典unitType
        DataCatalog unitTypeDataCatalog = defaultDataCatalog(userCode, topUnit,
                ConstValueRepo.DATA_CATALOG_UNIT_TYPE_SUFFIX, "机构类别", "平台内置的字典，用于创建子机构时指定");
        saveDataDictionary(unitTypeDataCatalog.getCatalogCode(), "A", "一般机构");
        //用户职务类型字典 RankType
        DataCatalog rankTypeDataCatalog = defaultDataCatalog(userCode, topUnit,
                ConstValueRepo.DATA_CATALOG_RANK_SUFFIX, "行政职务", "平台内置的字典，用于关联用户和单位时指定");
        saveDataDictionary(rankTypeDataCatalog.getCatalogCode(), "YG", "普通员工");
        //用户岗位类型字典 stationType
        DataCatalog stationTypeDataCatalog = defaultDataCatalog(userCode, topUnit,
                ConstValueRepo.DATA_CATALOG_STATION_SUFFIX, "用户岗位", "平台内置的字典，用于关联用户和单位时指定");
        saveDataDictionary(stationTypeDataCatalog.getCatalogCode(), "PT", "日常岗位");
        //初始化职级字典 PostRank
        DataCatalog postRankDataCatalog = defaultDataCatalog(userCode, topUnit,
                ConstValueRepo.DATA_CATALOG_POSTRANK_SUFFIX, "职级", "平台内置的字典，用于关联用户和单位时指定");
        saveDataDictionary(postRankDataCatalog.getCatalogCode(), "A0", "普通等级");
        //初始化关联关系字典 REL_TYPE
        DataCatalog relTypeDataCatalog = defaultDataCatalog(userCode, topUnit,
                ConstValueRepo.DATA_CATALOG_REL_TYPE_SUFFIX,"用户机构关系", "平台内置的字典，用于关联用户和单位时指定");
        saveDataDictionary(relTypeDataCatalog.getCatalogCode(), "T", "从属关系");
        saveDataDictionary(relTypeDataCatalog.getCatalogCode(), "F", "工作关系");
    }

    @Override
    public void createTenant(TenantInfo tenantInfo) {
        // 设置创建时间
        tenantInfo.setCreateTime(DatetimeOpt.currentUtilDate());
        // 设置租户状态为正常
        if (tenantInfo.getTenantStatus() == null) {
            tenantInfo.setTenantStatus("T"); // T表示正常状态
        }
        // 配置资源信息
        if(tenantInfo.getUseLimitTime()==null){
            tenantInfo.setUseLimitTime(DatetimeOpt.addDays(DatetimeOpt.currentUtilDate(),
                    applicationProperties.getDefaultValues().getTenant().getUseLimitDays()));
        }
        if(tenantInfo.getUserNumberLimit()==null){
            tenantInfo.setUserNumberLimit(applicationProperties.getDefaultValues().getTenant().getUserNumberLimit());
        }
        if(tenantInfo.getServiceNumberLimit()==null){
            tenantInfo.setServiceNumberLimit(applicationProperties.getDefaultValues().getTenant().getServiceNumberLimit());
        }
        if(tenantInfo.getAppNumberLimit()==null){
            tenantInfo.setAppNumberLimit(applicationProperties.getDefaultValues().getTenant().getAppNumberLimit());
        }
        if(tenantInfo.getFileSpaceLimit()==null){
            tenantInfo.setFileSpaceLimit(applicationProperties.getDefaultValues().getTenant().getFileSpaceLimit());
        }
        if(tenantInfo.getDataSpaceLimit()==null){
            tenantInfo.setDataSpaceLimit(applicationProperties.getDefaultValues().getTenant().getDataSpaceLimit());
        }
        if(tenantInfo.getUnitNumberLimit()==null){
            tenantInfo.setUnitNumberLimit(applicationProperties.getDefaultValues().getTenant().getUnitNumberLimit());
        }
        // 保存租户信息
        if(StringUtils.isNotBlank(tenantInfo.getTopUnit())){
            if (tenantInfoDao.isExistTopUnit(tenantInfo.getTopUnit())) {
                throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR,
                        I18nSupport.getMessage("error.702.topunit_already_exists", tenantInfo.getTopUnit()));
            }
        }
        tenantInfoDao.saveNewObject(tenantInfo);
        WorkGroup workGroup = new WorkGroup();
        workGroup.setTopUnit(tenantInfo.getTopUnit());
        workGroup.setGroupId(tenantInfo.getTopUnit());
        workGroup.setUserCode(tenantInfo.getOwnUser());
        workGroup.setRoleCode(ConstValueRepo.GROUP_ROLE_TENANT_OWNER);
        workGroup.setCreateTime(DatetimeOpt.currentUtilDate());
        workGroup.setCreator(tenantInfo.getCreator());
        workGroup.setUserOrder(1);
        workGroup.setAuthDesc("创建租户时指定");
        workGroupDao.saveNewObject(workGroup);
        SecurityMetadata.evictUserPowerInfo(tenantInfo.getOwnUser());
        UnitInfo unitInfo = saveUnitInfoByTenantInfo(tenantInfo);
        saveUserUnitByTenantAndUnit(tenantInfo.getOwnUser(), unitInfo);
        initTenantDictionary(tenantInfo.getTopUnit(), tenantInfo.getOwnUser());
        // 刷新新建租户的机构与用户机构缓存（鉴权 isTenantUser 走 userUnitsMap、机构查询走 unitInfoRepo）。
        // 注：内置字典 catalogCode 为 topUnit+suffix（全新 key，缓存中不存在），无需刷 DataDictionary。
        CodeRepositoryCache.evictCache("UnitInfo", tenantInfo.getTopUnit());
        CodeRepositoryCache.evictCache("UserUnit", tenantInfo.getTopUnit());
    }

    @Override
    public void setTenantAdmin(WorkGroup workGroup) {
        workGroup.setCreateTime(DatetimeOpt.currentUtilDate());
        // 不能指定OWNER
        if(ConstValueRepo.GROUP_ROLE_TENANT_OWNER.equals(workGroup.getRoleCode())){
            workGroup.setRoleCode(ConstValueRepo.GROUP_ROLE_TENANT_ADMIN);
        }
        workGroupDao.mergeObject(workGroup);
        SecurityMetadata.evictUserPowerInfo(workGroup.getUserCode());
    }

    @Override
    public List<WorkGroup> listTenantAdmin(String topUnit, Map<String, Object> filterMap, PageDesc pageDesc) {
        filterMap.put("topUnit", topUnit);
        filterMap.put("groupId", topUnit);
        return workGroupDao.listObjectsByProperties(filterMap, pageDesc);
    }


    @Override
    public void deleteTenantAdmin(String topUnit, String userCode) {
        // 删除租户管理员，即将租户的ownUser字段置空
        WorkGroup workGroup = workGroupDao.getMember(topUnit, userCode);
        if(ConstValueRepo.GROUP_ROLE_TENANT_OWNER.equals(workGroup.getRoleCode())){
            return;// 不能删除所有者
        }
        workGroupDao.deleteMember(topUnit, userCode);
        SecurityMetadata.evictUserPowerInfo(userCode);
    }

    @Override
    public void transferTenant(String topUnit, String ownerUser, String newOwnerUser) {
        WorkGroup workGroup = workGroupDao.getMember(topUnit, newOwnerUser);
        if(workGroup== null){
            workGroup = new WorkGroup();
            workGroup.setTopUnit(topUnit);
            workGroup.setGroupId(topUnit);
            workGroup.setUserCode(newOwnerUser);
            workGroup.setRoleCode(ConstValueRepo.GROUP_ROLE_TENANT_OWNER);
            workGroup.setCreateTime(DatetimeOpt.currentUtilDate());
            workGroup.setCreator(ownerUser);
            workGroup.setUserOrder(1);
            workGroup.setAuthDesc("租户转移时指定");
        }
        workGroupDao.leaderHandOver(workGroup, ownerUser, ConstValueRepo.GROUP_ROLE_TENANT_ADMIN);
        SecurityMetadata.evictUserPowerInfo(ownerUser);
        SecurityMetadata.evictUserPowerInfo(newOwnerUser);
        OperationLogCenter.log(
                OperationLog.create().level(OperationLog.LEVEL_INFO)
                        .user(ownerUser)//.getString("userCode"))
                        .unit(topUnit)
                        .topUnit(ConstValueRepo.SYSTEM_TENANT_TOP_UNIT)
                        //.correlation(WebOptUtils.getCorrelationId(request))
                        .module("tenant").tag(topUnit).method("transfer")
                        .application("system")
                        .content("租户转移: "+ownerUser+" 将租户转移给 "+ownerUser+"。").newObject(newOwnerUser)
                        .oldObject(ownerUser));
    }

    @Override
    public void deregisterTenant(String topUnit) {
        throw new ObjectException(ObjectException.FUNCTION_NOT_SUPPORT,
                I18nSupport.getMessage("error.611.deregister_tenant_not_supported"));
        // 注销租户，将租户状态设置为已注销
        /*TenantInfo tenantInfo = tenantInfoDao.getObjectById(topUnit);
        if (tenantInfo != null) {
            tenantInfo.setTenantStatus(ConstValueRepo.DATA_VALID_STATUS_FALSE); // F表示已注销状态
            // 更新最后修改时间
            tenantInfo.setLastUpdateTime(DatetimeOpt.currentUtilDate());
            // 保存更新
            tenantInfoDao.updateObject(tenantInfo);
        }*/
    }

    @Override
    public TenantInfo getTenant(String topUnit) {
        return tenantInfoDao.getObjectById(topUnit);
    }

    @Override
    public void updateTenant(TenantInfo tenantInfo) {
        TenantInfo dbTenant = tenantInfoDao.getObjectById(tenantInfo.getTopUnit());
        if (dbTenant == null) {
            throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR,
                    I18nSupport.getMessage("error.604.tenant_not_found", tenantInfo.getTopUnit()));
        }
        tenantInfo.setLastUpdateTime(DatetimeOpt.currentUtilDate());
        tenantInfoDao.updateObject(new String[]{
                "tenantName", "tenantDesc", "logoFileId", "lastUpdator", "lastUpdateTime"},
                tenantInfo);
        if (StringUtils.isNotBlank(tenantInfo.getTenantName())
                && !Strings.CS.equals(dbTenant.getTenantName(), tenantInfo.getTenantName())) {
            UnitInfo unitInfo = unitInfoDao.getObjectById(dbTenant.getTopUnit());
            if (unitInfo != null) {
                unitInfo.setUnitName(tenantInfo.getTenantName());
                unitInfoDao.updateObject(new String[]{"unitName"} ,unitInfo);
            }
        }
    }

    @Override
    public void configureResources(TenantInfo tenantInfo) {
        tenantInfoDao.updateObject(new String[]{
                "userNumberLimit", "unitNumberLimit", "serviceNumberLimit", "appNumberLimit",
                        "fileSpaceLimit", "dataSpaceLimit", "useLimitTime"},
                tenantInfo );
    }

    //资源类型 A 应用  S :数据服务源  U: 用户  D :机构
    @Override
    public void assertCanCreateResource(String topUnit, String resourceType) {
        TenantInfo tenantInfo = tenantInfoDao.getObjectById(topUnit);
        if(tenantInfo==null){
            throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR,
                    I18nSupport.getMessage("error.604.tenant_not_found", topUnit));
        }
        switch (resourceType){
            case "A":{
                if(tenantInfo.getAppNumberLimit() <= applicationInfoDao.countApplicationByTopUnit(topUnit)){
                    throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR,
                            I18nSupport.getMessage("error.611.tenant_app_limit_reached", tenantInfo.getAppNumberLimit()));
                }
            }
            break;
            case "S":{
                if(tenantInfo.getServiceNumberLimit() <= dataServiceDao.countServicesByUnit(topUnit)){
                    throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR,
                            I18nSupport.getMessage("error.611.tenant_db_limit_reached", tenantInfo.getServiceNumberLimit()));
                }
            }
            break;
            case "U":{
                if(tenantInfo.getUserNumberLimit() <= userUnitDao.countUserByTopUnit(topUnit)){
                    throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR,
                            I18nSupport.getMessage("error.611.tenant_user_limit_reached", tenantInfo.getUserNumberLimit()));
                }
            }
            break;
            case "D":{
                if(tenantInfo.getUnitNumberLimit() <= unitInfoDao.countUnitByTopUnit(topUnit)){
                    throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR,
                            I18nSupport.getMessage("error.611.tenant_unit_limit_reached", tenantInfo.getUnitNumberLimit()));
                }
            }
            break;
        }
    }

    @Override
    public JSONObject getTenantStat(String topUnit) {
        TenantInfo tenantInfo = tenantInfoDao.getObjectById(topUnit);
        if (tenantInfo == null) {
            throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR,
                    I18nSupport.getMessage("error.604.tenant_not_found", topUnit));
        }
        // 租户基本信息（含 fileSpaceSize/fileSpaceLimit/fileSpaceStatTime 等文件空间字段）
        JSONObject stat = JSONObject.from(tenantInfo);
        stat.put("unitCount", unitInfoDao.countUnitByTopUnit(topUnit));
        stat.put("userCount", userUnitDao.countUserByTopUnit(topUnit));
        stat.put("appCount", applicationInfoDao.countApplicationByTopUnit(topUnit));
        stat.put("serviceCount", dataServiceDao.countServicesByUnit(topUnit));
        return stat;
    }

}
