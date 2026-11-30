package net.locode.platform.file.service.impl;

import com.alibaba.fastjson2.JSONObject;
import com.alibaba.fastjson2.JSONArray;
import com.centit.support.algorithm.CollectionsOpt;
import com.centit.support.algorithm.DatetimeOpt;
import com.centit.support.algorithm.UuidOpt;
import com.centit.support.common.ObjectException;
import net.locode.platform.application.dao.ApplicationInfoDao;
import net.locode.platform.application.po.ApplicationInfo;
import net.locode.platform.file.dao.FileFolderInfoDao;
import net.locode.platform.file.dao.FileInfoDao;
import net.locode.platform.file.dao.FileLibraryInfoDao;
import net.locode.platform.file.po.FileFolderInfo;
import net.locode.platform.file.po.FileLibraryInfo;
import net.locode.platform.file.service.FileLibraryManager;
import net.locode.platform.file.service.FileFolderManager;
import net.locode.platform.file.utils.FileLibraryGroupRoles;
import net.locode.platform.framework.certification.SecurityMetadata;
import net.locode.platform.framework.common.I18nSupport;
import net.locode.platform.framework.common.ResponseData;
import net.locode.platform.framework.dictionary.ConstValueRepo;
import net.locode.platform.framework.dictionary.CodeRepositoryUtil;
import net.locode.platform.system.po.UserUnit;
import net.locode.platform.system.dao.TenantInfoDao;
import net.locode.platform.system.dao.UnitInfoDao;
import net.locode.platform.system.dao.UserInfoDao;
import net.locode.platform.system.dao.UserUnitDao;
import net.locode.platform.system.dao.WorkGroupDao;
import net.locode.platform.system.po.WorkGroup;
import net.locode.platform.system.service.WorkGroupManager;
import net.locode.platform.system.po.TenantInfo;
import net.locode.platform.system.po.UnitInfo;
import net.locode.platform.system.po.UserInfo;
import org.apache.commons.lang3.StringUtils;
import org.apache.commons.lang3.Strings;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.ArrayList;
import java.util.Date;
import java.util.List;
import java.util.Map;

/**
 * 文件库生命周期、库级权限与容量统计。
 * 删除文件夹/库时通过 {@link FileFolderManager} 级联删除其下文件，依赖方向为单向：本类 → FileFolderManager。
 */
@Service("fileLibraryManager")
@Transactional
public class FileLibraryManagerImpl implements FileLibraryManager {

    @Autowired
    private FileLibraryInfoDao fileLibraryInfoDao;

    @Autowired
    private FileFolderInfoDao fileFolderInfoDao;

    @Autowired
    private FileInfoDao fileInfoDao;

    @Autowired
    private TenantInfoDao tenantInfoDao;

    @Autowired
    private ApplicationInfoDao applicationInfoDao;

    @Autowired
    private UnitInfoDao unitInfoDao;

    @Autowired
    private UserUnitDao userUnitDao;

    @Autowired
    private UserInfoDao userInfoDao;

    @Autowired
    private FileFolderManager fileFolderManager;

    @Autowired
    private WorkGroupDao workGroupDao;

    @Autowired
    private WorkGroupManager workGroupManager;

    @Override
    public FileLibraryInfo getFileLibraryInfoById(String libraryId) {
        return fileLibraryInfoDao.getObjectById(libraryId);
    }

    @Override
    public void createFileLibraryInfo(FileLibraryInfo fileLibraryInfo) {
        if (!Strings.CS.equalsAny(fileLibraryInfo.getLibraryType(), "P", "U", "I", "G")
                || "P".equals(fileLibraryInfo.getLibraryType()) && !Strings.CS.equals(fileLibraryInfo.getLibraryId(), fileLibraryInfo.getOwnUser())
                || "U".equals(fileLibraryInfo.getLibraryType()) && !Strings.CS.equals(fileLibraryInfo.getLibraryId(), fileLibraryInfo.getOwnUnit())) {
            throw error(ObjectException.DATA_VALIDATE_ERROR, "error.611.file_library_identity_conflict");
        }
        createFileLibraryWithRoot(fileLibraryInfo, "W", "W");
    }

    private void createFileLibraryWithRoot(FileLibraryInfo fileLibraryInfo, String readPower, String writePower) {
        Date currentTime = DatetimeOpt.currentUtilDate();
        fileLibraryInfo.setLastUpdateTime(currentTime);
        fileLibraryInfo.setCreateTime(currentTime);
        fileLibraryInfoDao.saveNewObject(fileLibraryInfo);
        FileFolderInfo rootFolder = new FileFolderInfo();
        rootFolder.setFolderId(fileLibraryInfo.getLibraryId());
        rootFolder.setLibraryId(fileLibraryInfo.getLibraryId());
        rootFolder.setFolderName("root");
        rootFolder.setParentFolder("/");
        rootFolder.setReadPower(readPower);
        rootFolder.setWritePower(writePower);
        rootFolder.setCreator(fileLibraryInfo.getCreator());
        rootFolder.setLastUpdator(fileLibraryInfo.getCreator());
        rootFolder.setLastUpdateTime(currentTime);
        rootFolder.setCreateTime(currentTime);
        fileFolderInfoDao.saveNewObject(rootFolder);
    }

    @Override
    public JSONObject ensurePersonalLibrary(String applicationId, UserInfo userInfo) {
        if (StringUtils.isBlank(applicationId) || userInfo == null || StringUtils.isBlank(userInfo.getUserCode())) {
            throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR,
                    I18nSupport.getMessage("error.611.file_personal_context_required"));
        }
        ApplicationInfo application = applicationInfoDao.getObjectById(applicationId);
        if (application == null || !"T".equals(application.getAppStatus())
                || StringUtils.isBlank(application.getTopUnit())) {
            throw new ObjectException(ResponseData.ERROR_NOT_FOUND,
                    I18nSupport.getMessage("error.604.application_not_available"));
        }
        String userCode = userInfo.getUserCode();
        // Only the authenticated identity can own this library. No institution job or
        // administrator role is required for personal storage. Lock an existing user
        // row so concurrent first opens reread and reuse the winner's library.
        UserInfo currentUser = userInfoDao.getUserForUpdate(userCode);
        if (currentUser == null || !"T".equals(currentUser.getUserStatus())) {
            throw new ObjectException(ResponseData.ERROR_FORBIDDEN,
                    I18nSupport.getMessage("error.403.user_not_found_or_disabled"));
        }
        List<FileLibraryInfo> matches = fileLibraryInfoDao.listPersonalLibrariesForUpdate(userCode);
        List<FileLibraryInfo> active = new ArrayList<>();
        if (matches != null) {
            for (FileLibraryInfo match : matches) {
                if (!Boolean.TRUE.equals(match.getIsDeleted())) active.add(match);
            }
        }
        if (active.size() > 1 || (active.isEmpty() && matches != null && !matches.isEmpty())) {
            throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR,
                    I18nSupport.getMessage("error.611.file_personal_library_conflict"));
        }
        if (!active.isEmpty() && (!Strings.CS.equals(active.get(0).getLibraryId(), userCode)
                || !Strings.CS.equals(active.get(0).getOwnUser(), userCode))) {
            throw error(ObjectException.DATA_VALIDATE_ERROR, "error.611.file_personal_library_conflict");
        }
        if (active.isEmpty() && fileLibraryInfoDao.getLibraryForUpdate(userCode) != null) {
            throw error(ObjectException.DATA_VALIDATE_ERROR, "error.611.file_personal_library_conflict");
        }
        boolean created = active.isEmpty();
        FileLibraryInfo library;
        if (created) {
            library = new FileLibraryInfo();
            library.setLibraryId(userCode);
            library.setLibraryName(I18nSupport.getMessage("file.personal_library_name"));
            library.setLibraryType("P");
            library.setTopUnit(application.getTopUnit());
            library.setOwnUser(userCode);
            library.setIsDeleted(Boolean.FALSE);
            library.setCreator(userCode);
            library.setLastUpdator(userCode);
            // The user code is the chosen ID. Database constraints report any
            // unexpected duplicate; do not probe unrelated ID namespaces or replace it.
            createFileLibraryWithRoot(library, "O", "O");
        } else {
            library = active.get(0);
        }
        FileFolderInfo root = fileFolderInfoDao.getObjectById(library.getLibraryId());
        if (root == null || !Strings.CS.equals(root.getLibraryId(), library.getLibraryId())
                || !"/".equals(root.getParentFolder())) {
            throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR,
                    I18nSupport.getMessage("error.611.file_personal_root_invalid"));
        }
        return new JSONObject().fluentPut("libraryInfo", library)
                .fluentPut("rootFolder", root).fluentPut("created", created);
    }

    @Override
    public JSONObject ensureOrganizationLibrary(String applicationId, String unitCode, UserInfo userInfo) {
        if (StringUtils.isBlank(applicationId) || StringUtils.isBlank(unitCode)
                || userInfo == null || StringUtils.isBlank(userInfo.getUserCode())) {
            throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR,
                    I18nSupport.getMessage("error.611.file_organization_context_required"));
        }
        ApplicationInfo application = applicationInfoDao.getObjectById(applicationId);
        if (application == null || !"T".equals(application.getAppStatus())
                || StringUtils.isBlank(application.getTopUnit())) {
            throw new ObjectException(ResponseData.ERROR_NOT_FOUND,
                    I18nSupport.getMessage("error.604.application_not_available"));
        }
        String topUnit = application.getTopUnit();
        // The existing institution row is the cross-process serialization point. Library
        // reads below are locking/current reads, including under MySQL REPEATABLE READ.
        UnitInfo unit = unitInfoDao.getUnitByIdForUpdate(unitCode);
        if (unit == null || !Strings.CS.equals(unit.getTopUnit(), topUnit)
                || !"T".equals(unit.getUnitStatus())
                || !userUnitDao.lockDirectMembership(topUnit, userInfo.getUserCode(), unitCode)) {
            throw new ObjectException(ResponseData.ERROR_FORBIDDEN,
                    I18nSupport.getMessage("error.403.file_organization_membership_required"));
        }
        List<FileLibraryInfo> matches = fileLibraryInfoDao.listOrganizationLibrariesForUpdate(topUnit, unitCode);
        List<FileLibraryInfo> active = new ArrayList<>();
        if (matches != null) {
            for (FileLibraryInfo match : matches) {
                if (!Boolean.TRUE.equals(match.getIsDeleted())) active.add(match);
            }
        }
        if (active.size() > 1 || (active.isEmpty() && matches != null && !matches.isEmpty())) {
            throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR,
                    I18nSupport.getMessage("error.611.file_organization_library_conflict"));
        }
        if (active.size() == 1) {
            if (!Strings.CS.equals(active.get(0).getLibraryId(), unitCode)
                    || !Strings.CS.equals(active.get(0).getOwnUnit(), unitCode)) {
                throw error(ObjectException.DATA_VALIDATE_ERROR, "error.611.file_organization_library_conflict");
            }
            return organizationLibraryResult(active.get(0), false);
        }
        // The candidate ID shares namespaces with library roots and application/tenant
        // libraries. Never replace or attach an occupied ID to another institution.
        if (fileLibraryInfoDao.getObjectById(unitCode) != null
                || fileFolderInfoDao.getObjectById(unitCode) != null
                || applicationInfoDao.getObjectById(unitCode) != null
                || tenantInfoDao.getObjectById(unitCode) != null) {
            throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR,
                    I18nSupport.getMessage("error.611.file_organization_id_reserved"));
        }
        FileLibraryInfo library = new FileLibraryInfo();
        library.setLibraryId(unitCode);
        library.setLibraryName(unit.getUnitName());
        library.setLibraryType("U");
        library.setTopUnit(topUnit);
        library.setOwnUnit(unitCode);
        library.setOwnUser(null);
        library.setIsDeleted(Boolean.FALSE);
        library.setCreator(userInfo.getUserCode());
        library.setLastUpdator(userInfo.getUserCode());
        createFileLibraryWithRoot(library, "D", "D");
        return organizationLibraryResult(library, true);
    }

    private JSONObject organizationLibraryResult(FileLibraryInfo library, boolean created) {
        FileFolderInfo root = fileFolderInfoDao.getObjectById(library.getLibraryId());
        if (root == null || !Strings.CS.equals(root.getLibraryId(), library.getLibraryId())
                || !"/".equals(root.getParentFolder())) {
            throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR,
                    I18nSupport.getMessage("error.611.file_organization_root_invalid"));
        }
        // Existing permissions remain authoritative; ensure never resets roots, creates
        // group memberships or grants management authority to the first visitor.
        return new JSONObject().fluentPut("libraryInfo", library)
                .fluentPut("rootFolder", root).fluentPut("created", created);
    }

    private void updateFileLibraryInfo(FileLibraryInfo fileLibraryInfo) {
        fileLibraryInfo.setLastUpdateTime(DatetimeOpt.currentUtilDate());
        fileLibraryInfoDao.updateObject(fileLibraryInfo);
    }

    private void removeLibraryData(String libraryId) {
        FileLibraryInfo libraryInfo = fileLibraryInfoDao.getObjectById(libraryId);
        if (libraryInfo == null) {
            return;
        }
        fileFolderManager.deleteFileFolder(libraryId);
        fileLibraryInfoDao.deleteObjectById(libraryId);
    }

    @Override
    @Transactional(readOnly = true)
    public List<FileLibraryInfo> listAccessibleLibraries(String applicationId, UserInfo userInfo, String libraryType) {
        ApplicationInfo application = requireApplication(applicationId);
        SecurityMetadata.assertTenantUser(application.getTopUnit(), userInfo.getUserCode());
        if (StringUtils.isNotBlank(libraryType) && !Strings.CS.equalsAny(libraryType, "P", "U", "I", "G")) {
            throw error(ObjectException.DATA_VALIDATE_ERROR, "error.611.file_library_type_invalid");
        }
        Map<String, Object> filterMap = CollectionsOpt.createHashMap("topUnit", application.getTopUnit());
        if (StringUtils.isNotBlank(libraryType)) filterMap.put("libraryType", libraryType);
        List<FileLibraryInfo> libraries = fileLibraryInfoDao.listObjectsByProperties(filterMap);
        List<FileLibraryInfo> accessible = new ArrayList<>();
        if (libraries != null) {
            for (FileLibraryInfo library : libraries) {
                if (!Boolean.TRUE.equals(library.getIsDeleted()) && Strings.CS.equalsAny(library.getLibraryType(), "P", "U", "I", "G")
                        && checkWebAccessLibraryPower(userInfo, library)) accessible.add(library);
            }
        }
        if (StringUtils.isBlank(libraryType) || "P".equals(libraryType)) {
            FileLibraryInfo personal = fileLibraryInfoDao.getObjectById(userInfo.getUserCode());
            if (personal != null && "P".equals(personal.getLibraryType()) && !Boolean.TRUE.equals(personal.getIsDeleted())
                    && Strings.CS.equals(personal.getOwnUser(), userInfo.getUserCode())
                    && accessible.stream().noneMatch(library -> Strings.CS.equals(library.getLibraryId(), personal.getLibraryId()))) {
                accessible.add(personal);
            }
        }
        return accessible;
    }

    @Override
    public boolean checkWebAccessLibraryPower(UserInfo userInfo, FileLibraryInfo libraryInfo) {
        if (libraryInfo == null || userInfo == null) {
            return false;
        }
        if (Boolean.TRUE.equals(libraryInfo.getIsDeleted())) return false;
        String topUnit = libraryInfo.getTopUnit();
        String userCode = userInfo.getUserCode();
        if ("P".equals(libraryInfo.getLibraryType())) {
            return Strings.CS.equals(libraryInfo.getLibraryId(), userCode) && Strings.CS.equals(libraryInfo.getOwnUser(), userCode);
        }
        if ("U".equals(libraryInfo.getLibraryType())) {
            return Strings.CS.equals(libraryInfo.getLibraryId(), libraryInfo.getOwnUnit())
                    && userUnitDao.hasDirectMembership(topUnit, userCode, libraryInfo.getOwnUnit());
        }
        if ("G".equals(libraryInfo.getLibraryType())) {
            WorkGroup member = workGroupDao.getMember(libraryInfo.getLibraryId(), userCode);
            return member != null && Strings.CS.equals(topUnit, member.getTopUnit())
                    && FileLibraryGroupRoles.allowsAccess(libraryInfo, member.getRoleCode())
                    && userUnitDao.hasActiveTenantMembership(topUnit, userCode);
        }
        if ("I".equals(libraryInfo.getLibraryType())) {
            ApplicationInfo application = applicationInfoDao.getObjectById(libraryInfo.getLibraryId());
            if (application == null || !Strings.CS.equals(topUnit, application.getTopUnit())) return false;
            if (SecurityMetadata.isTenantAdmin(topUnit, userCode)
                    || Strings.CS.equals(libraryInfo.getOwnUser(), userCode)) return true;
            if (FileLibraryGroupRoles.allowsAccess(libraryInfo, SecurityMetadata.getUserGroupRoleCode(topUnit, userCode, libraryInfo.getLibraryId()))) return true;
            return isUserInUnit(topUnit, userCode, libraryInfo.getOwnUnit());
        }
        return false;
    }

    private boolean isUserInUnit(String topUnit, String userCode, String unitCode) {
        if (StringUtils.isBlank(topUnit) || StringUtils.isBlank(unitCode)) return false;
        List<UserUnit> units = CodeRepositoryUtil.listUserUnits(topUnit, userCode);
        if (units == null) return false;
        for (UserUnit unit : units) {
            if (CodeRepositoryUtil.unitABelongToUnitB(topUnit, unit.getUnitCode(), unitCode)) return true;
        }
        return false;
    }

    @Override
    public boolean isStandaloneFileLibrary(FileLibraryInfo libraryInfo) {
        return libraryInfo != null && StringUtils.isNotBlank(libraryInfo.getLibraryId())
                && applicationInfoDao.getObjectById(libraryInfo.getLibraryId()) == null
                && tenantInfoDao.getObjectById(libraryInfo.getLibraryId()) == null;
    }

    @Override
    public boolean checkWebManageLibraryPower(UserInfo userInfo, FileLibraryInfo libraryInfo) {
        if (libraryInfo == null || userInfo == null || Boolean.TRUE.equals(libraryInfo.getIsDeleted())
                || StringUtils.isBlank(libraryInfo.getTopUnit())) {
            return false;
        }
        String topUnit = libraryInfo.getTopUnit();
        String userCode = userInfo.getUserCode();
        if ("P".equals(libraryInfo.getLibraryType())) {
            return Strings.CS.equals(libraryInfo.getLibraryId(), userCode) && Strings.CS.equals(libraryInfo.getOwnUser(), userCode);
        }
        if ("U".equals(libraryInfo.getLibraryType())) {
            return Strings.CS.equals(libraryInfo.getLibraryId(), libraryInfo.getOwnUnit())
                    && userUnitDao.hasDirectMembership(topUnit, userCode, libraryInfo.getOwnUnit());
        }
        if (!SecurityMetadata.isTenantUser(topUnit, userCode)) return false;

        if (Strings.CS.equals(userCode, libraryInfo.getOwnUser())
                || SecurityMetadata.isTenantAdmin(topUnit, userCode)) {
            return true;
        }
        String role = SecurityMetadata.getUserGroupRoleCode(topUnit, userCode, libraryInfo.getLibraryId());
        if (ConstValueRepo.GROUP_ROLE_MANAGER.equals(role)) {
            return true;
        }
        if (!ConstValueRepo.GROUP_ROLE_MEMBER.equals(role)) {
            return false;
        }
        ApplicationInfo application = applicationInfoDao.getObjectById(libraryInfo.getLibraryId());
        return application != null && Strings.CS.equals(application.getTopUnit(), topUnit);
    }

    @Override
    public JSONObject calcLibraryFileSize(String libraryId) {
        return fileInfoDao.calcFileSizeByLibraryId(libraryId);
    }

    @Override
    public JSONObject calcApplicationFileSize(String applicationId) {
        return fileInfoDao.calcFileSizeByApplicationId(applicationId);
    }

    @Override
    public boolean checkTenantFileSpace(String topUnit) {
        TenantInfo tenantInfo = tenantInfoDao.getObjectById(topUnit);
        // 租户不存在或未设置空间限额，视为不限
        if (tenantInfo == null) {
            return true;
        }
        Long fileSpaceLimit = tenantInfo.getFileSpaceLimit();
        if (fileSpaceLimit == null || fileSpaceLimit <= 0) {
            return true;
        }
        Long fileSpaceSize = tenantInfo.getFileSpaceSize();
        // 统计时间不是当天，重新统计并更新
        if (!DatetimeOpt.equalOnDay(tenantInfo.getFileSpaceStatTime(), DatetimeOpt.currentUtilDate())) {
            fileSpaceSize = fileInfoDao.calcTenantFileSpace(topUnit);
            tenantInfoDao.updateTenantFileSpace(topUnit, fileSpaceSize);
        }
        if (fileSpaceSize == null) {
            return true;
        }
        return fileSpaceSize < fileSpaceLimit;
    }
    @Override
    public JSONObject createLibrary(String applicationId, String libraryName, UserInfo currentUser) {
        ApplicationInfo application = requireApplication(applicationId);
        requireActiveTenantUser(application.getTopUnit(), currentUser);
        String name = validLibraryName(libraryName);
        ApplicationInfo locked = applicationInfoDao.getApplicationForUpdate(applicationId);
        if (locked == null || !Strings.CS.equals(locked.getTopUnit(), application.getTopUnit()) || !"T".equals(locked.getAppStatus())) {
            throw error(ResponseData.ERROR_NOT_FOUND, "error.604.application_not_available");
        }
        String libraryId = allocateLibraryId();
        int attempts = 0;
        while (isOccupied(libraryId)) {
            if (++attempts >= 16) {
                throw error(ObjectException.DATA_VALIDATE_ERROR, "error.611.file_workgroup_id_conflict");
            }
            libraryId = allocateLibraryId();
        }
        FileLibraryInfo library = new FileLibraryInfo();
        library.setLibraryId(libraryId);
        library.setLibraryName(name);
        library.setLibraryType("G");
        library.setTopUnit(application.getTopUnit());
        library.setCreator(currentUser.getUserCode());
        library.setLastUpdator(currentUser.getUserCode());
        library.setIsDeleted(false);
        createFileLibraryInfo(library);
        WorkGroup creator = member(library, currentUser.getUserCode(), ConstValueRepo.GROUP_ROLE_MANAGER, currentUser.getUserCode());
        workGroupDao.saveNewObject(creator);
        SecurityMetadata.evictUserPowerInfoAfterCommit(creator.getUserCode());
        return libraryDetail(library, creator, List.of(creator));
    }

    @Override
    public JSONObject getLibrary(String applicationId, String libraryId, UserInfo currentUser) {
        ApplicationInfo application = requireApplication(applicationId);
        FileLibraryInfo library = fileLibraryInfoDao.getObjectById(libraryId);
        if (library == null || Boolean.TRUE.equals(library.getIsDeleted())) {
            throw error(ResponseData.ERROR_NOT_FOUND, "error.604.file_library_not_found");
        }
        boolean personal = "P".equals(library.getLibraryType())
                && Strings.CS.equals(library.getLibraryId(), currentUser.getUserCode())
                && Strings.CS.equals(library.getOwnUser(), currentUser.getUserCode());
        if (!personal && !Strings.CS.equals(application.getTopUnit(), library.getTopUnit())) {
            throw error(ResponseData.ERROR_FORBIDDEN, "error.403.workgroup_tenant_mismatch");
        }
        List<WorkGroup> members = List.of();
        WorkGroup current = null;
        if ("G".equals(library.getLibraryType())) {
            members = workGroupManager.listAccessibleMembers(libraryId, currentUser, null);
            current = members.stream().filter(row -> Strings.CS.equals(row.getUserCode(), currentUser.getUserCode()))
                    .findFirst().orElseThrow(() -> error(ResponseData.ERROR_FORBIDDEN, "error.403.workgroup_member_required"));
        } else {
            if (!checkWebAccessLibraryPower(currentUser, library)) {
                throw error(ResponseData.ERROR_FORBIDDEN, "error.403.file_library_access_denied");
            }
            if ("I".equals(library.getLibraryType())) {
                members = workGroupDao.listObjectsByProperties(CollectionsOpt.createHashMap("groupId", libraryId, "topUnit", library.getTopUnit()));
                current = members.stream().filter(row -> Strings.CS.equals(row.getUserCode(), currentUser.getUserCode()))
                        .findFirst().orElse(null);
            }
        }
        return libraryDetail(library, current, members);
    }

    @Override
    public JSONObject renameLibrary(String applicationId, String libraryId, String libraryName, UserInfo currentUser) {
        FileLibraryInfo library = requireWorkgroupLibrary(applicationId, libraryId, currentUser);
        List<WorkGroup> members = workGroupManager.listAccessibleMembers(libraryId, currentUser, null);
        WorkGroup current = members.stream().filter(row -> Strings.CS.equals(row.getUserCode(), currentUser.getUserCode()))
                .findFirst().orElse(null);
        requireManager(current);
        library.setLibraryName(validLibraryName(libraryName));
        library.setLastUpdator(currentUser.getUserCode());
        updateFileLibraryInfo(library);
        return libraryDetail(library, current, members);
    }

    private String validLibraryName(String libraryName) {
        String name = StringUtils.trim(libraryName);
        if (StringUtils.isBlank(name) || name.length() > 200 || name.chars().anyMatch(Character::isISOControl)) {
            throw error(ObjectException.DATA_VALIDATE_ERROR, "error.611.file_workgroup_name_invalid");
        }
        return name;
    }

    private void requireManager(WorkGroup member) {
        if (member == null || !ConstValueRepo.GROUP_ROLE_MANAGER.equals(member.getRoleCode())) {
            throw error(ResponseData.ERROR_FORBIDDEN, "error.403.workgroup_manager_required");
        }
    }

    private JSONObject libraryDetail(FileLibraryInfo library, WorkGroup current, List<WorkGroup> members) {
        JSONArray rows = new JSONArray();
        for (WorkGroup membership : members) {
            UserInfo user = userInfoDao.getObjectById(membership.getUserCode());
            JSONObject row = new JSONObject();
            row.put("userCode", membership.getUserCode());
            row.put("userName", user == null ? membership.getUserCode() : user.getUserName());
            row.put("roleCode", membership.getRoleCode());
            rows.add(row);
        }
        boolean manager = current != null && ConstValueRepo.GROUP_ROLE_MANAGER.equals(current.getRoleCode());
        boolean workgroup = "G".equals(library.getLibraryType());
        return new JSONObject().fluentPut("libraryInfo", library).fluentPut("rootFolder", requireRoot(library))
                .fluentPut("currentRole", current == null ? null : current.getRoleCode())
                .fluentPut("canAddMember", current != null).fluentPut("canRemoveMember", manager)
                .fluentPut("canRenameLibrary", workgroup && manager).fluentPut("canDeleteLibrary", workgroup && manager)
                .fluentPut("members", rows);
    }

    @Override
    public JSONObject calcApplicationFileSize(String applicationId, UserInfo currentUser) {
        ApplicationInfo application = requireApplication(applicationId);
        SecurityMetadata.assertAdminOrDeveloper(application.getTopUnit(), applicationId, currentUser.getUserCode());
        return calcApplicationFileSize(applicationId);
    }

    @Override
    public void synchronizeNativeLibrary(String libraryId, String libraryType, String libraryName,
                                         boolean deleted, String updater) {
        FileLibraryInfo library = fileLibraryInfoDao.getLibraryForUpdate(libraryId);
        if (library == null) return;
        if (!libraryType.equals(library.getLibraryType()) || !Strings.CS.equalsAny(libraryType, "P", "U", "I")) {
            throw error(ObjectException.DATA_VALIDATE_ERROR, "error.611.file_library_identity_conflict");
        }
        if (StringUtils.isNotBlank(libraryName)) library.setLibraryName(libraryName);
        library.setIsDeleted(deleted);
        library.setLastUpdator(updater);
        updateFileLibraryInfo(library);
    }

    @Override
    public void deleteLibrary(String applicationId, String libraryId, UserInfo currentUser) {
        FileLibraryInfo library = requireWorkgroupLibrary(applicationId, libraryId, currentUser);
        List<WorkGroup> members = workGroupDao.listGroupMembersForUpdate(libraryId);
        WorkGroup current = members.stream().filter(row -> Strings.CS.equals(row.getTopUnit(), library.getTopUnit())
                && Strings.CS.equals(row.getUserCode(), currentUser.getUserCode())).findFirst().orElse(null);
        requireManager(current);
        removeLibraryData(libraryId);
        workGroupDao.deleteObjectsByProperties(CollectionsOpt.createHashMap(
                "groupId", libraryId, "topUnit", library.getTopUnit()));
        members.forEach(row -> SecurityMetadata.evictUserPowerInfoAfterCommit(row.getUserCode()));
    }

    private ApplicationInfo requireApplication(String applicationId) {
        ApplicationInfo application = StringUtils.isBlank(applicationId) ? null
                : applicationInfoDao.getObjectById(applicationId);
        if (application == null || !"T".equals(application.getAppStatus())
                || StringUtils.isBlank(application.getTopUnit())) {
            throw error(ResponseData.ERROR_NOT_FOUND, "error.604.application_not_available");
        }
        return application;
    }

    private FileLibraryInfo requireWorkgroupLibrary(String applicationId, String libraryId, UserInfo currentUser) {
        ApplicationInfo application = requireApplication(applicationId);
        requireActiveTenantUser(application.getTopUnit(), currentUser);
        FileLibraryInfo library = StringUtils.isBlank(libraryId) ? null
                : fileLibraryInfoDao.getLibraryForUpdate(libraryId);
        if (library == null || Boolean.TRUE.equals(library.getIsDeleted())
                || !"G".equals(library.getLibraryType())
                || !Strings.CS.equals(application.getTopUnit(), library.getTopUnit())
                || applicationInfoDao.getObjectById(libraryId) != null
                || tenantInfoDao.getObjectById(libraryId) != null) {
            throw error(ResponseData.ERROR_NOT_FOUND, "error.604.file_workgroup_library_missing");
        }
        return library;
    }

    protected void requireActiveTenantUser(String topUnit, UserInfo user) {
        if (user == null || !"T".equals(user.getUserStatus()) || StringUtils.isBlank(user.getUserCode())) {
            throw error(ResponseData.ERROR_FORBIDDEN, "error.403.file_workgroup_tenant_member_required");
        }
        if (!userUnitDao.hasActiveTenantMembership(topUnit, user.getUserCode())) {
            throw error(ResponseData.ERROR_FORBIDDEN, "error.403.file_workgroup_tenant_member_required");
        }
    }

    private FileFolderInfo requireRoot(FileLibraryInfo library) {
        FileFolderInfo root = fileFolderInfoDao.getObjectById(library.getLibraryId());
        if (root == null || !Strings.CS.equals(library.getLibraryId(), root.getLibraryId())
                || !"/".equals(root.getParentFolder())) {
            throw error(ObjectException.DATA_VALIDATE_ERROR, "error.611.file_library_root_missing");
        }
        return root;
    }

    private WorkGroup member(FileLibraryInfo library, String userCode, String role, String creator) {
        WorkGroup result = new WorkGroup();
        result.setGroupId(library.getLibraryId());
        result.setUserCode(userCode);
        result.setTopUnit(library.getTopUnit());
        result.setRoleCode(role);
        result.setCreator(creator);
        result.setCreateTime(DatetimeOpt.currentUtilDate());
        return result;
    }

    protected String allocateLibraryId() {
        return UuidOpt.getUuidAsString22();
    }

    private boolean isOccupied(String id) {
        return fileLibraryInfoDao.getObjectById(id) != null || fileFolderInfoDao.getObjectById(id) != null
                || applicationInfoDao.getObjectById(id) != null || tenantInfoDao.getObjectById(id) != null
                || userInfoDao.getObjectById(id) != null || unitInfoDao.getObjectById(id) != null
                || !workGroupDao.listGroupMember(id).isEmpty();
    }

    private ObjectException error(int code, String key) {
        return new ObjectException(code, I18nSupport.getMessage(key));
    }
}
