package net.locode.platform.system.service.impl;

import com.alibaba.fastjson2.JSONArray;
import com.centit.framework.jdbc.dao.DatabaseOptUtils;
import com.centit.support.algorithm.DatetimeOpt;
import com.centit.support.algorithm.UuidOpt;
import com.centit.support.common.ObjectException;
import com.centit.support.database.utils.PageDesc;
import net.locode.platform.config.ApplicationProperties;
import net.locode.platform.framework.dictionary.ConstValueRepo;
import net.locode.platform.framework.logbook.OperationLog;
import net.locode.platform.framework.logbook.OperationLogCenter;
import net.locode.platform.system.dao.TenantInfoDao;
import net.locode.platform.system.dao.WorkGroupDao;
import net.locode.platform.system.po.TenantInfo;
import net.locode.platform.system.po.WorkGroup;
import net.locode.platform.system.service.TenantManager;
import org.apache.commons.lang3.StringUtils;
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
    public int countOwnerTenant(String userCode) {
        return tenantInfoDao.countOwnerTenant(userCode);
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
        if(tenantInfo.getDatabaseNumberLimit()==null){
            tenantInfo.setDatabaseNumberLimit(applicationProperties.getDefaultValues().getTenant().getDatabaseNumberLimit());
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
        if(StringUtils.isBlank(tenantInfo.getTopUnit())){
            tenantInfo.setTopUnit(UuidOpt.getUuidAsString22());
        } else {
            if (tenantInfoDao.isExistTopUnit(tenantInfo.getTopUnit())) {
                throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR,
                        "租户代码topUnit已存在：" + tenantInfo.getTopUnit());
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
    }

    @Override
    public void setTenantAdmin(WorkGroup workGroup) {
        workGroup.setCreateTime(DatetimeOpt.currentUtilDate());
        // 不能指定OWNER
        if(ConstValueRepo.GROUP_ROLE_TENANT_OWNER.equals(workGroup.getRoleCode())){
            workGroup.setRoleCode(ConstValueRepo.GROUP_ROLE_TENANT_ADMIN);
        }
        workGroupDao.mergeObject(workGroup);
    }

    @Override
    public void deleteTenantAdmin(String topUnit, String userCode) {
        // 删除租户管理员，即将租户的ownUser字段置空
        WorkGroup workGroup = workGroupDao.getMember(topUnit, userCode);
        if(ConstValueRepo.GROUP_ROLE_TENANT_OWNER.equals(workGroup.getRoleCode())){
            return;// 不能删除所有者
        }
        workGroupDao.deleteMember(topUnit, userCode);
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
        // 注销租户，将租户状态设置为已注销
        TenantInfo tenantInfo = tenantInfoDao.getObjectById(topUnit);
        if (tenantInfo != null) {
            tenantInfo.setTenantStatus(ConstValueRepo.DATA_VALID_STATUS_FALSE); // F表示已注销状态
            // 更新最后修改时间
            tenantInfo.setLastUpdateTime(DatetimeOpt.currentUtilDate());
            // 保存更新
            tenantInfoDao.updateObject(tenantInfo);
        }
    }

    @Override
    public TenantInfo getTenant(String topUnit) {
        // 查询特定租户信息
        return tenantInfoDao.getObjectById(topUnit);
    }

    @Override
    public void configureResources(TenantInfo tenantInfo) {
        tenantInfoDao.updateObject(new String[]{
                "userNumberLimit","unitNumberLimit","databaseNumberLimit","appNumberLimit",
                        "fileSpaceLimit","dataSpaceLimit", "useLimitTime"},
                tenantInfo );
    }

}
