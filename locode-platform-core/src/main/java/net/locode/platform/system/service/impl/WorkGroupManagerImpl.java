package net.locode.platform.system.service.impl;

import com.centit.support.algorithm.CollectionsOpt;
import com.centit.support.algorithm.DatetimeOpt;
import com.centit.support.common.ObjectException;
import com.centit.support.database.utils.PageDesc;
import net.locode.platform.application.dao.ApplicationInfoDao;
import net.locode.platform.application.po.ApplicationInfo;
import net.locode.platform.file.dao.FileLibraryInfoDao;
import net.locode.platform.file.po.FileLibraryInfo;
import net.locode.platform.framework.certification.SecurityMetadata;
import net.locode.platform.framework.common.I18nSupport;
import net.locode.platform.framework.common.ResponseData;
import net.locode.platform.framework.dictionary.ConstValueRepo;
import net.locode.platform.system.dao.TenantInfoDao;
import net.locode.platform.system.dao.UserUnitDao;
import net.locode.platform.system.dao.WorkGroupDao;
import net.locode.platform.system.po.TenantInfo;
import net.locode.platform.system.po.UserInfo;
import net.locode.platform.system.po.WorkGroup;
import net.locode.platform.system.service.WorkGroupManager;
import org.apache.commons.lang3.StringUtils;
import org.apache.commons.lang3.Strings;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.List;

@Service
@Transactional
public class WorkGroupManagerImpl implements WorkGroupManager {
    @Autowired
    protected WorkGroupDao workGroupDao;
    @Autowired
    private FileLibraryInfoDao fileLibraryInfoDao;
    @Autowired
    private ApplicationInfoDao applicationInfoDao;
    @Autowired
    private TenantInfoDao tenantInfoDao;
    @Autowired
    private UserUnitDao userUnitDao;

    @Override
    public WorkGroup getMember(String groupId, String userCode) {
        return workGroupDao.getMember(groupId, userCode);
    }

    @Override
    public WorkGroup createGroupMember(WorkGroup member, UserInfo currentUser) {
        GroupContext group = lockGroup(member.getGroupId(), member.getTopUnit());
        requireActor(group, currentUser, group.tenantGroup());
        if (group.tenantGroup()) {
            requireTenantRole(member.getRoleCode());
        } else if (StringUtils.isNotBlank(member.getRoleCode())
                && !ConstValueRepo.GROUP_ROLE_MEMBER.equals(member.getRoleCode())) {
            throw invalid("error.611.workgroup_invitation_role");
        } else {
            member.setRoleCode(ConstValueRepo.GROUP_ROLE_MEMBER);
        }
        requireLibraryParameters(group, member);
        requireActiveTenantUser(group.topUnit(), member.getUserCode());
        WorkGroup existing = findMember(group, member.getUserCode());
        if (existing != null) {
            requireMemberTenant(group, existing);
            if (!group.tenantGroup()) requireCurrentRole(existing.getRoleCode());
            return existing;
        }
        member.setTopUnit(group.topUnit());
        member.setCreator(currentUser.getUserCode());
        member.setCreateTime(DatetimeOpt.currentUtilDate());
        workGroupDao.saveNewObject(member);
        SecurityMetadata.evictUserPowerInfoAfterCommit(member.getUserCode());
        return member;
    }

    @Override
    public void updateGroupMember(WorkGroup member, UserInfo currentUser) {
        GroupContext group = lockGroup(member.getGroupId(), member.getTopUnit());
        requireActor(group, currentUser, true);
        WorkGroup existing = requireTarget(group, member.getUserCode());
        if (group.tenantGroup()) {
            requireTenantRole(member.getRoleCode());
        } else {
            requireCurrentRole(existing.getRoleCode());
            requireCurrentRole(member.getRoleCode());
            if (ConstValueRepo.GROUP_ROLE_MANAGER.equals(existing.getRoleCode())
                    && !ConstValueRepo.GROUP_ROLE_MANAGER.equals(member.getRoleCode())) {
                requireAnotherManager(group);
            }
            if (ConstValueRepo.GROUP_ROLE_MANAGER.equals(member.getRoleCode())) {
                requireActiveTenantUser(group.topUnit(), member.getUserCode());
            }
        }
        requireLibraryParameters(group, member);
        existing.setRoleCode(member.getRoleCode());
        existing.setAuthParams(member.getAuthParams());
        existing.setUserOrder(member.getUserOrder());
        existing.setAuthDesc(member.getAuthDesc());
        workGroupDao.updateObject(existing);
        SecurityMetadata.evictUserPowerInfoAfterCommit(existing.getUserCode());
    }

    @Override
    public void leaderHandOver(WorkGroup member, UserInfo currentUser) {
        GroupContext group = lockGroup(member.getGroupId(), member.getTopUnit());
        WorkGroup previous = requireActor(group, currentUser, true);
        if (group.tenantGroup()) throw forbidden("error.403.workgroup_manager_required");
        if (Strings.CS.equals(previous.getUserCode(), member.getUserCode())) return;
        WorkGroup next = requireTarget(group, member.getUserCode());
        if (!ConstValueRepo.GROUP_ROLE_MEMBER.equals(next.getRoleCode())) {
            throw invalid("error.611.workgroup_handover_member");
        }
        requireActiveTenantUser(group.topUnit(), next.getUserCode());
        next.setRoleCode(ConstValueRepo.GROUP_ROLE_MANAGER);
        previous.setRoleCode(ConstValueRepo.GROUP_ROLE_MEMBER);
        workGroupDao.updateObject(next);
        workGroupDao.updateObject(previous);
        SecurityMetadata.evictUserPowerInfoAfterCommit(previous.getUserCode());
        SecurityMetadata.evictUserPowerInfoAfterCommit(next.getUserCode());
    }

    @Override
    public WorkGroup deleteGroupMember(String groupId, String userCode, UserInfo currentUser) {
        GroupContext group = lockGroup(groupId, null);
        requireActor(group, currentUser, true);
        WorkGroup member = requireTarget(group, userCode);
        if (!group.tenantGroup()) {
            requireCurrentRole(member.getRoleCode());
            if (ConstValueRepo.GROUP_ROLE_MANAGER.equals(member.getRoleCode())) requireAnotherManager(group);
        }
        workGroupDao.deleteMember(groupId, userCode);
        SecurityMetadata.evictUserPowerInfoAfterCommit(userCode);
        return member;
    }

    @Override
    public List<WorkGroup> listAccessibleMembers(String groupId, UserInfo currentUser, PageDesc pageDesc) {
        GroupContext group = lockGroup(groupId, null);
        if (group.tenantGroup()) {
            SecurityMetadata.assertTenantUser(group.topUnit(), currentUser.getUserCode());
        } else {
            requireActor(group, currentUser, false);
        }
        List<WorkGroup> members = group.members().stream()
                .filter(member -> Strings.CS.equals(group.topUnit(), member.getTopUnit())).toList();
        if (pageDesc == null || pageDesc.getPageSize() <= 0) return members;
        pageDesc.setTotalRows(members.size());
        int start = Math.min(members.size(), Math.max(0, pageDesc.getRowStart()));
        int end = (int) Math.min(members.size(), (long) start + pageDesc.getPageSize());
        return members.subList(start, end);
    }

    @Override
    public List<WorkGroup> listMembersByRole(String groupId, String role) {
        return workGroupDao.listObjectsByProperties(CollectionsOpt.createHashMap("groupId", groupId, "roleCode", role));
    }

    private GroupContext lockGroup(String groupId, String claimedTenant) {
        String topUnit;
        boolean tenantGroup = false;
        boolean libraryGroup = false;
        TenantInfo tenant = tenantInfoDao.getObjectById(groupId);
        if (tenant != null) {
            topUnit = tenant.getTopUnit();
            tenantGroup = true;
        } else {
            ApplicationInfo application = applicationInfoDao.getApplicationForUpdate(groupId);
            if (application != null) {
                topUnit = application.getTopUnit();
            } else {
                FileLibraryInfo library = fileLibraryInfoDao.getLibraryForUpdate(groupId);
                if (library == null || Boolean.TRUE.equals(library.getIsDeleted())) {
                    throw new ObjectException(ResponseData.ERROR_NOT_FOUND, I18nSupport.getMessage("error.404.not_found"));
                }
                if (!"G".equals(library.getLibraryType())) {
                    throw invalid("error.611.file_library_group_unsupported");
                }
                topUnit = library.getTopUnit();
                libraryGroup = true;
            }
        }
        if (StringUtils.isBlank(topUnit) || claimedTenant != null && !Strings.CS.equals(topUnit, claimedTenant)) {
            throw forbidden("error.403.workgroup_tenant_mismatch");
        }
        return new GroupContext(topUnit, tenantGroup, libraryGroup, workGroupDao.listGroupMembersForUpdate(groupId));
    }

    private WorkGroup requireActor(GroupContext group, UserInfo actor, boolean managerRequired) {
        requireActiveTenantUser(group.topUnit(), actor.getUserCode());
        WorkGroup current = requireTarget(group, actor.getUserCode());
        if (group.tenantGroup()) {
            if (!Strings.CS.equalsAny(current.getRoleCode(), ConstValueRepo.GROUP_ROLE_TENANT_ADMIN, ConstValueRepo.GROUP_ROLE_TENANT_OWNER)) {
                throw forbidden("error.403.permission_denied");
            }
        } else if (managerRequired) {
            if (!ConstValueRepo.GROUP_ROLE_MANAGER.equals(current.getRoleCode())) {
                throw forbidden("error.403.workgroup_manager_required");
            }
        } else if (!Strings.CS.equalsAny(current.getRoleCode(), ConstValueRepo.GROUP_ROLE_MANAGER, ConstValueRepo.GROUP_ROLE_MEMBER)) {
            throw forbidden("error.403.workgroup_member_required");
        }
        return current;
    }

    private WorkGroup findMember(GroupContext group, String userCode) {
        return group.members().stream().filter(member -> Strings.CS.equals(userCode, member.getUserCode())).findFirst().orElse(null);
    }

    private WorkGroup requireTarget(GroupContext group, String userCode) {
        WorkGroup member = findMember(group, userCode);
        if (member == null) throw forbidden("error.403.workgroup_member_required");
        requireMemberTenant(group, member);
        return member;
    }

    private void requireMemberTenant(GroupContext group, WorkGroup member) {
        if (!Strings.CS.equals(group.topUnit(), member.getTopUnit())) throw forbidden("error.403.workgroup_tenant_mismatch");
    }

    private void requireActiveTenantUser(String topUnit, String userCode) {
        if (StringUtils.isBlank(userCode) || !userUnitDao.hasActiveTenantMembership(topUnit, userCode)) {
            throw forbidden("error.403.workgroup_tenant_member_required");
        }
    }

    private void requireCurrentRole(String role) {
        if (!Strings.CS.equalsAny(role, ConstValueRepo.GROUP_ROLE_MANAGER, ConstValueRepo.GROUP_ROLE_MEMBER)) {
            throw invalid("error.611.workgroup_role_invalid");
        }
    }

    private void requireTenantRole(String role) {
        if (!Strings.CS.equalsAny(role, ConstValueRepo.GROUP_ROLE_TENANT_OWNER, ConstValueRepo.GROUP_ROLE_TENANT_ADMIN,
                ConstValueRepo.GROUP_ROLE_ORGANIZE_ADMIN, ConstValueRepo.GROUP_ROLE_RESOURCE_ADMIN, ConstValueRepo.GROUP_ROLE_TENANT_MEMBER)) {
            throw invalid("error.611.workgroup_role_invalid");
        }
    }

    private void requireLibraryParameters(GroupContext group, WorkGroup member) {
        if (group.libraryGroup()) {
            if (StringUtils.isNotBlank(member.getAuthParams())) throw invalid("error.611.workgroup_library_auth_params");
            member.setAuthParams(null);
        }
    }

    private void requireAnotherManager(GroupContext group) {
        long managers = group.members().stream().filter(member -> Strings.CS.equals(group.topUnit(), member.getTopUnit())
                && ConstValueRepo.GROUP_ROLE_MANAGER.equals(member.getRoleCode())).count();
        if (managers <= 1) throw invalid("error.611.workgroup_last_manager");
    }

    private ObjectException forbidden(String messageKey) {
        return new ObjectException(ResponseData.ERROR_FORBIDDEN, I18nSupport.getMessage(messageKey));
    }

    private ObjectException invalid(String messageKey) {
        return new ObjectException(ObjectException.DATA_VALIDATE_ERROR, I18nSupport.getMessage(messageKey));
    }

    private record GroupContext(String topUnit, boolean tenantGroup, boolean libraryGroup, List<WorkGroup> members) {}
}
