package net.locode.platform.workflow.service.impl;

import com.alibaba.fastjson2.JSONArray;
import com.alibaba.fastjson2.JSONObject;
import com.centit.support.algorithm.DatetimeOpt;
import com.centit.support.algorithm.StringBaseOpt;
import com.centit.support.algorithm.UuidOpt;
import com.centit.support.common.ObjectException;
import com.centit.support.database.utils.PageDesc;
import net.locode.platform.framework.common.I18nSupport;
import net.locode.platform.framework.dictionary.CodeRepositoryUtil;
import net.locode.platform.workflow.dao.RoleRelegateDao;
import net.locode.platform.workflow.po.RoleRelegate;
import net.locode.platform.workflow.service.RoleRelegateService;
import org.apache.commons.lang3.StringUtils;
import org.apache.commons.lang3.Strings;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.Collections;
import java.util.List;
import java.util.Map;

/**
 * 流程任务委托服务实现：方法体原样迁移自 FlowTaskManagerImpl。
 */
@Service
public class RoleRelegateServiceImpl implements RoleRelegateService {

    @Autowired
    private RoleRelegateDao roleRelegateDao;

    private void pretreatment(RoleRelegate roleRelegate) {
        if (roleRelegate.getRelegateTime() == null) {
            roleRelegate.setRelegateTime(DatetimeOpt.currentUtilDate());
        }
        if (StringUtils.isBlank(roleRelegate.getRoleType() )) {
            if(StringUtils.isBlank(roleRelegate.getModuleId())) {
                roleRelegate.setRoleType("XZ");
            } else {
                roleRelegate.setRoleType("OP");
                roleRelegate.setRoleCode(null);
                roleRelegate.setUnitCode(null);
            }
        } else {
            roleRelegate.setModuleId(null);
        }
        if (roleRelegate.getRelegateStatus() == null) {
            roleRelegate.setRelegateStatus("T");
        }
    }

    private void assertRelegateTenant(RoleRelegate roleRelegate) {
        if (roleRelegate == null || StringUtils.isBlank(roleRelegate.getRelegateId())
                || StringUtils.isBlank(roleRelegate.getTopUnit())) {
            throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR,
                I18nSupport.getMessage("workflow.611.relegate_tenant_or_id_required"));
        }
        RoleRelegate existing = roleRelegateDao.getObjectById(roleRelegate.getRelegateId());
        if (existing == null || !Strings.CS.equals(roleRelegate.getTopUnit(), existing.getTopUnit())) {
            throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR,
                I18nSupport.getMessage("workflow.403.relegate_not_belong_to_tenant"));
        }
    }

    @Override
    @Transactional
    public void saveRelegate(RoleRelegate roleRelegate) {
        pretreatment(roleRelegate);
        roleRelegate.setLastUpdateTime(DatetimeOpt.currentUtilDate());
        roleRelegateDao.saveObject(roleRelegate);
    }

    @Override
    @Transactional
    public void updateRelegate(RoleRelegate roleRelegate) {
        assertRelegateTenant(roleRelegate);
        pretreatment(roleRelegate);
        roleRelegate.setLastUpdateTime(DatetimeOpt.currentUtilDate());
        roleRelegateDao.updateObject(new String[]{
            "grantor", "grantee", "relegateStatus", "roleType", "roleCode",
            "unitCode", "moduleId", "expireTime", "relegateTime", "grantDesc",
            "lastUpdator", "lastUpdateTime", "topUnit"
        }, roleRelegate);
    }

    @Override
    public JSONArray listRelegateListByUser(Map<String, Object> filterMap, PageDesc pageDesc) {
        String topUnit = filterMap == null ? null : StringBaseOpt.castObjectToString(filterMap.get("topUnit"));
        if (StringUtils.isBlank(topUnit)) {
            throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR,
                I18nSupport.getMessage("workflow.611.relegate_query_topunit_required"));
        }
        JSONArray relegateList = roleRelegateDao.listRelegateListByUser(filterMap, pageDesc);
        if(relegateList!=null && !relegateList.isEmpty()){
            for(Object obj : relegateList){
                if(obj instanceof JSONObject jsonObject){
                    String unitCode = jsonObject.getString("unitCode");
                    if(StringUtils.isNotBlank(unitCode)){
                        jsonObject.put("unitName",
                            CodeRepositoryUtil.getValue(topUnit, CodeRepositoryUtil.UNIT_CODE_TAG, unitCode, "zh_CN"));
                    }

                    String roleCode = jsonObject.getString("roleCode");
                    if(StringUtils.isNotBlank(roleCode) && StringUtils.isNotBlank(topUnit)){
                        jsonObject.put("roleName",
                            CodeRepositoryUtil.getValue(topUnit,
                                    topUnit+"-RT", roleCode, "zh_CN"));
                    }
                }
            }
        }
        return relegateList == null ? new JSONArray() : relegateList;
    }

    @Override
    public List<RoleRelegate> listRoleRelegates(Map<String, Object> filterMap, PageDesc pageDesc) {
        if (filterMap == null || StringUtils.isBlank(StringBaseOpt.castObjectToString(filterMap.get("topUnit")))) {
            throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR,
                I18nSupport.getMessage("workflow.611.relegate_query_topunit_required"));
        }
        List<RoleRelegate> result = roleRelegateDao.listObjectsByProperties(filterMap, pageDesc);
        return result == null ? Collections.emptyList() : result;
    }

    @Override
    public int checkGrantee(String topUnit, String grantorUser, String granteeUser,
                            String unitCode, String roleCode) {
        return roleRelegateDao.checkGrantee(topUnit, grantorUser, granteeUser, unitCode, roleCode);
    }

    @Override
    public void deleteRoleRelegate(String topUnit, String relegateNo) {
        RoleRelegate roleRelegate = roleRelegateDao.getObjectById(relegateNo);
        if (roleRelegate == null) {
            return;
        }
        if (StringUtils.isBlank(topUnit) || !Strings.CS.equals(topUnit, roleRelegate.getTopUnit())) {
            throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR,
                I18nSupport.getMessage("workflow.403.relegate_not_belong_to_tenant"));
        }
        roleRelegateDao.deleteObjectById(relegateNo);
    }

    @Override
    public void changeRelegateValid(RoleRelegate roleRelegate) {
        String valid = roleRelegate.getRelegateStatus();
        RoleRelegate relegate = roleRelegateDao.getObjectById(roleRelegate.getRelegateId());
        if(relegate == null) return;
        if (StringUtils.isBlank(roleRelegate.getTopUnit())
                || !Strings.CS.equals(roleRelegate.getTopUnit(), relegate.getTopUnit())) {
            throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR,
                I18nSupport.getMessage("workflow.403.relegate_not_belong_to_tenant"));
        }
        String isValid = relegate.getRelegateStatus();
        if (!isValid.equalsIgnoreCase(valid)) {
            relegate.setRelegateStatus(valid);
            relegate.setLastUpdateTime(DatetimeOpt.currentUtilDate());
            roleRelegateDao.updateObject(new String[]{"relegateStatus", "lastUpdateTime"},relegate);
        }
    }

    @Override
    public void batchRelegateByModule(RoleRelegate roleRelegate, String relateType, List<String> moduleIds) {
        roleRelegateDao.deleteOptRelegate(roleRelegate.getTopUnit(),
            roleRelegate.getGrantor(), roleRelegate.getGrantee());
        if("all".equalsIgnoreCase(relateType)){
            roleRelegate.setModuleId(null);
            roleRelegate.setRelegateId(UuidOpt.getUuidAsString22());
            roleRelegateDao.saveObject(roleRelegate);
        } else {
            for(String moduleId : moduleIds){
                roleRelegate.setModuleId(moduleId);
                roleRelegate.setRelegateId(UuidOpt.getUuidAsString22());
                roleRelegateDao.saveObject(roleRelegate);
            }
        }
    }

    @Override
    public RoleRelegate getRoleRelegateById(String relegateNo) {
        return roleRelegateDao.getObjectById(relegateNo);
    }
}
