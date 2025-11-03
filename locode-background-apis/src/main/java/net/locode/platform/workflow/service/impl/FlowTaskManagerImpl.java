package net.locode.platform.workflow.service.impl;

import com.alibaba.fastjson2.JSONArray;
import com.alibaba.fastjson2.JSONObject;
import com.centit.support.algorithm.StringBaseOpt;
import com.centit.support.algorithm.UuidOpt;
import com.centit.support.database.utils.PageDesc;
import lombok.extern.slf4j.Slf4j;
import net.locode.platform.framework.dicitionary.CodeRepositoryUtil;
import net.locode.platform.workflow.dao.RoleRelegateDao;
import net.locode.platform.workflow.po.RoleRelegate;
import net.locode.platform.workflow.service.FlowTaskManager;
import org.apache.commons.lang3.StringUtils;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.Date;
import java.util.List;
import java.util.Map;

/**
 * @author codefan@sina.com
 * @description 角色委托、任务转移、待办和任务列表
 * @create 2021-05-24 16:27
 */
@Service
@Slf4j
public class FlowTaskManagerImpl implements FlowTaskManager {

    @Autowired
    private RoleRelegateDao roleRelegateDao;

    private void pretreatment(RoleRelegate roleRelegate) {
        if (roleRelegate.getRelegateTime() == null) {
            roleRelegate.setRelegateTime(new Date());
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
    @Override
    @Transactional
    public void saveRelegate(RoleRelegate roleRelegate) {
        pretreatment(roleRelegate);
        roleRelegate.setLastUpdateTime(new Date());
        roleRelegateDao.saveNewObject(roleRelegate);
    }

    @Override
    @Transactional
    public void updateRelegate(RoleRelegate roleRelegate) {
        pretreatment(roleRelegate);
        roleRelegateDao.updateObject(new String[]{
            "grantor", "grantee", "isValid", "roleType", "roleCode",
            "unitCode", "moduleId", "expireTime", "relegateTime", "recordDate",
            "grantDesc"
        }, roleRelegate);
    }

    @Override
    public JSONArray listRelegateListByUser(Map<String, Object> filterMap, PageDesc pageDesc) {
        String topUnit = StringBaseOpt.castObjectToString(filterMap.get("topUnit"));
        JSONArray relegateList = roleRelegateDao.listRelegateListByUser(filterMap, pageDesc);
        if(relegateList!=null && !relegateList.isEmpty()){
            for(Object obj : relegateList){
                if(obj instanceof JSONObject jsonObject){
                    String unitCode = jsonObject.getString("unitCode");
                    if(StringUtils.isNotBlank(unitCode)){
                        jsonObject.put("unitName",
                            CodeRepositoryUtil.getValue(CodeRepositoryUtil.UNIT_CODE_TAG, unitCode));
                    }

                    String roleCode = jsonObject.getString("roleCode");
                    if(StringUtils.isNotBlank(roleCode) && StringUtils.isNotBlank(topUnit)){
                        jsonObject.put("roleName",
                            CodeRepositoryUtil.getValue(
                                topUnit+"-RT", roleCode));
                    }
                }
            }
        }
        return relegateList;
    }

    //审批角色列表
    @Override
    public List<RoleRelegate> listRoleRelegates(Map<String, Object> filterMap, PageDesc pageDesc) {
        return roleRelegateDao.listObjectsByProperties(filterMap, pageDesc);
    }

    @Override
    public void deleteRoleRelegate(String relegateNo) {
        roleRelegateDao.deleteObjectById(relegateNo);
    }

    @Override
    public void changeRelegateValid(RoleRelegate roleRelegate) {
        String valid = roleRelegate.getRelegateStatus();
        RoleRelegate relegate = roleRelegateDao.getObjectById(roleRelegate.getRelegateId());
        String isValid = relegate.getRelegateStatus();
        if (!isValid.equalsIgnoreCase(valid)) {
            relegate.setRelegateStatus(valid);
            roleRelegateDao.updateObject(new String[]{"isValid"},relegate);
        }
    }

    public void batchRelegateByModule(RoleRelegate roleRelegate, String relateType, List<String> moduleIds) {
        roleRelegateDao.deleteOptRelegate(roleRelegate.getGrantor(), roleRelegate.getGrantee());
        if("all".equalsIgnoreCase(relateType)){
            roleRelegate.setModuleId(null);
            roleRelegate.setRelegateId(UuidOpt.getUuidAsString22());
            roleRelegateDao.saveNewObject(roleRelegate);
        } else {
            for(String moduleId : moduleIds){
                roleRelegate.setModuleId(moduleId);
                roleRelegate.setRelegateId(UuidOpt.getUuidAsString22());
                roleRelegateDao.saveNewObject(roleRelegate);
            }
        }
    }
}
