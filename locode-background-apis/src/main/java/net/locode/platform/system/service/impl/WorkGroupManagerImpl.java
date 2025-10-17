package net.locode.platform.system.service.impl;

import com.centit.support.algorithm.CollectionsOpt;
import com.centit.support.database.utils.PageDesc;
import net.locode.platform.system.dao.WorkGroupDao;
import net.locode.platform.system.po.WorkGroup;
import net.locode.platform.system.service.WorkGroupManager;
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
        return workGroupDao.getMember(groupId, userCode);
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
        workGroupDao.leaderHandOver(workGroup, grantor, replaceRole);
    }

    @Override
    public void deleteGroupMember(String groupId, String userCode) {
        workGroupDao.deleteMember(groupId, userCode);
    }

    @Override
    public List<WorkGroup> listMembers(String groupId, PageDesc pageDesc) {
        return workGroupDao.listObjectsByProperties(
                CollectionsOpt.createHashMap("groupId", groupId), pageDesc);
    }


}
