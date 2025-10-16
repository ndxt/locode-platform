package net.locode.platform.system.service.impl;

import com.centit.support.algorithm.CollectionsOpt;
import com.centit.support.algorithm.DatetimeOpt;
import com.centit.support.database.utils.PageDesc;
import net.locode.platform.system.dao.WorkGroupDao;
import net.locode.platform.system.po.WorkGroup;
import net.locode.platform.system.service.WorkGroupManager;
import org.apache.commons.lang3.StringUtils;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.List;

@Service
@Transactional
public class WorkGroupManagerImpl implements WorkGroupManager {

    @Autowired
    protected WorkGroupDao workGroupDao;

    @Override
    public WorkGroup getMember(String groupId, String userCode) {
        return workGroupDao.getObjectById(
                CollectionsOpt.createHashMap("groupId", groupId,
                        "userCode", userCode));
    }

    @Override
    public void createGroupMember(WorkGroup workGroup) {
        workGroupDao.saveNewObject(workGroup);
    }

    @Override
    public void updateGroupMember(WorkGroup workGroup) {
        workGroupDao.updateObject(workGroup);
    }

    @Override
    public void leaderHandOver(WorkGroup workGroup, String grantor, String replaceRole) {
        WorkGroup grantorMember = getMember(workGroup.getGroupId(), grantor);
        if(grantorMember==null) return;
        workGroup.setRoleCode(grantorMember.getRoleCode());
        workGroup.setAuthParams(grantorMember.getAuthParams());
        workGroup.setCreator(grantor);
        workGroup.setCreateTime(DatetimeOpt.currentUtilDate());
        workGroupDao.mergeObject(workGroup);

        if(StringUtils.isBlank(replaceRole)){
            workGroupDao.deleteObject(grantorMember);
        }else {
            grantorMember.setRoleCode(replaceRole);
            workGroupDao.updateObject(grantorMember);
        }
    }

    @Override
    public void deleteGroupMember(String groupId, String userCode) {
        workGroupDao.deleteObjectById(CollectionsOpt.createHashMap("groupId", groupId,
                "userCode", userCode));
    }

    @Override
    public List<WorkGroup> listMembers(String groupId, PageDesc pageDesc) {
        return workGroupDao.listObjectsByProperties(
                CollectionsOpt.createHashMap("groupId", groupId), pageDesc);
    }


}
