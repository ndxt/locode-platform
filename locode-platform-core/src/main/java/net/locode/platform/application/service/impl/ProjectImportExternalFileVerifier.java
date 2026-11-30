package net.locode.platform.application.service.impl;

import com.alibaba.fastjson2.JSONObject;
import com.centit.support.algorithm.DatetimeOpt;
import net.locode.platform.application.dto.ProjectImportBindingIndex.Binding;
import net.locode.platform.application.dto.ProjectImportBindingIndex.TypedKey;
import net.locode.platform.application.po.ApplicationInfo;
import net.locode.platform.application.service.ProjectImportBindingVerifier.BindingProof;
import net.locode.platform.application.utils.ProjectArchiveSupport;
import net.locode.platform.file.dao.FileDownloadAuthDao;
import net.locode.platform.file.dao.FileFolderInfoDao;
import net.locode.platform.file.dao.FileInfoDao;
import net.locode.platform.file.dao.FileLibraryInfoDao;
import net.locode.platform.file.po.FileDownloadAuth;
import net.locode.platform.file.po.FileFolderInfo;
import net.locode.platform.file.po.FileLibraryInfo;
import net.locode.platform.file.utils.FileLibraryGroupRoles;
import net.locode.platform.framework.certification.SecurityMetadata;
import net.locode.platform.framework.dictionary.CodeRepositoryUtil;
import net.locode.platform.system.po.UserInfo;
import net.locode.platform.system.po.UserUnit;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Component;
import org.springframework.transaction.annotation.Transactional;

import java.util.*;

/** 只证明已有设计附件的读取权限，不复制文件、下载授权或运行附件。权限规则与FileLibraryManager一致。 */
@Component
@Transactional(readOnly = true)
class ProjectImportExternalFileVerifier {
    @Autowired private FileInfoDao files;
    @Autowired private FileFolderInfoDao folders;
    @Autowired private FileLibraryInfoDao libraries;
    @Autowired private FileDownloadAuthDao authorizations;

    Map<TypedKey, BindingProof> prove(ApplicationInfo app, UserInfo user, List<Binding> bindings) {
        return prove(app, user, bindings, false);
    }

    Map<TypedKey, BindingProof> prove(ApplicationInfo app, UserInfo user, List<Binding> bindings, boolean currentRead) {
        if (bindings.isEmpty()) return Map.of();
        ProjectImportNativeKeys.Loaded loaded = ProjectImportNativeKeys.load(files, bindings.stream().map(Binding::target).distinct().toList(), List.of("fileId"), currentRead);
        Map<String, JSONObject> fileRows = new LinkedHashMap<>(); Set<String> folderIds = new LinkedHashSet<>(), libraryIds = new LinkedHashSet<>();
        loaded.rows().forEach((key, rows) -> { if (rows.size() == 1) { JSONObject row = rows.get(0); fileRows.put(key.key().getString("fileId"), row); if (row.getString("folderId") != null) folderIds.add(row.getString("folderId")); if (row.getString("libraryId") != null) libraryIds.add(row.getString("libraryId")); } });
        Map<String, FileFolderInfo> folderRows = new HashMap<>(); Map<String, FileLibraryInfo> libraryRows = new HashMap<>();
        if (!folderIds.isEmpty()) for (FileFolderInfo row : ProjectImportNativeKeys.safe(folders.listObjectsBySql("select * from F_FILE_FOLDER_INFO where FOLDER_ID in (" + placeholders(folderIds.size()) + ")" + (currentRead ? " order by FOLDER_ID for update" : ""), folderIds.stream().sorted().toArray()))) folderRows.put(row.getFolderId(), row);
        if (!libraryIds.isEmpty()) for (FileLibraryInfo row : ProjectImportNativeKeys.safe(libraries.listObjectsBySql("select * from F_FILE_LIBRARY_INFO where LIBRARY_ID in (" + placeholders(libraryIds.size()) + ")" + (currentRead ? " order by LIBRARY_ID for update" : ""), libraryIds.stream().sorted().toArray()))) libraryRows.put(row.getLibraryId(), row);
        Set<String> downloadAuthorized = new HashSet<>();
        if (user != null && user.getUserCode() != null && !fileRows.isEmpty()) {
            List<Object> params = new ArrayList<>(); params.add(user.getUserCode()); params.addAll(fileRows.keySet());
            Date now = DatetimeOpt.currentUtilDate();
            for (FileDownloadAuth auth : ProjectImportNativeKeys.safe(authorizations.listObjectsBySql("select * from F_FILE_DOWNLOAD_AUTH where USER_CODE=? and FILE_ID in (" + placeholders(fileRows.size()) + ")" + (currentRead ? " order by FILE_ID,USER_CODE for update" : ""), params.toArray()))) if (auth.getAuthTime() != null && now.before(DatetimeOpt.addDays(auth.getAuthTime(), 30))) downloadAuthorized.add(auth.getFileId());
        }
        Map<String, List<UserUnit>> units = new HashMap<>(); Map<String, Boolean> groups = new HashMap<>(); Map<TypedKey, BindingProof> result = new LinkedHashMap<>();
        for (Binding binding : bindings) {
            String id = binding.target().key().getString("fileId"); JSONObject row = fileRows.get(id); if (row == null) continue;
            FileFolderInfo folder = folderRows.get(row.getString("folderId")); FileLibraryInfo library = libraryRows.get(row.getString("libraryId"));
            boolean valid = folder != null && library != null && !Boolean.TRUE.equals(library.getIsDeleted()) && Objects.equals(folder.getLibraryId(), library.getLibraryId())
                    && app.getTopUnit().equals(row.getString("topUnit")) && app.getTopUnit().equals(library.getTopUnit())
                    && Set.of("A", "B").contains(String.valueOf(row.get("fileCatalog"))) && Set.of("N", "Z").contains(String.valueOf(row.get("fileState")));
            boolean authorized = valid && readable(user, row, folder, library, downloadAuthorized, units, groups);
            JSONObject portable = JSONObject.of("fileId", id, "fileMd5", row.get("fileMd5"), "fileType", row.get("fileType"), "fileSize", row.get("fileSize"), "fileState", row.get("fileState"));
            result.put(binding.source(), new BindingProof(binding.target(), app.getTopUnit(), app.getApplicationId(), app.getProjectIdentity(), authorized, loaded.fits().contains(binding.target()), valid,
                    true, !valid, ProjectArchiveSupport.sha256(ProjectArchiveSupport.canonicalBytes(portable)), "R"));
        }
        return Map.copyOf(result);
    }

    void lockTargets(List<TypedKey> targets) {
        ProjectImportNativeKeys.Loaded locked = ProjectImportNativeKeys.load(files, targets, List.of("fileId"), true);
        Set<String> folderIds = new TreeSet<>(), libraryIds = new TreeSet<>(), fileIds = new TreeSet<>();
        locked.rows().values().forEach(rows -> rows.forEach(row -> { fileIds.add(row.getString("fileId")); if (row.getString("folderId") != null) folderIds.add(row.getString("folderId")); if (row.getString("libraryId") != null) libraryIds.add(row.getString("libraryId")); }));
        if (!folderIds.isEmpty()) folders.listObjectsBySql("select * from F_FILE_FOLDER_INFO where FOLDER_ID in (" + placeholders(folderIds.size()) + ") order by FOLDER_ID for update", folderIds.toArray());
        if (!libraryIds.isEmpty()) libraries.listObjectsBySql("select * from F_FILE_LIBRARY_INFO where LIBRARY_ID in (" + placeholders(libraryIds.size()) + ") order by LIBRARY_ID for update", libraryIds.toArray());
        if (!fileIds.isEmpty()) authorizations.listObjectsBySql("select * from F_FILE_DOWNLOAD_AUTH where FILE_ID in (" + placeholders(fileIds.size()) + ") order by FILE_ID,USER_CODE for update", fileIds.toArray());
    }

    private static boolean readable(UserInfo user, JSONObject file, FileFolderInfo folder, FileLibraryInfo library, Set<String> auth, Map<String, List<UserUnit>> units, Map<String, Boolean> groups) {
        String power = folder.getReadPower(); if ("A".equals(power)) return true; if (user == null || user.getUserCode() == null) return false; String code = user.getUserCode();
        if ("W".equals(power) && !SecurityMetadata.isTenantUser(library.getTopUnit(), code)) return false;
        if ("G".equals(power) || code.equals(file.getString("fileOwner")) || auth.contains(file.getString("fileId")) || code.equals(library.getOwnUser())) return true;
        if (Set.of("T", "U").contains(String.valueOf(power))) {
            List<UserUnit> membership = units.computeIfAbsent(library.getTopUnit(), tenant -> ProjectImportNativeKeys.safe(CodeRepositoryUtil.listUserUnits(tenant, code)));
            if ("T".equals(power)) return !membership.isEmpty();
            for (UserUnit member : membership) if (library.getOwnUnit() != null && CodeRepositoryUtil.unitABelongToUnitB(library.getTopUnit(), member.getUnitCode(), library.getOwnUnit())
                    || file.getString("fileUnit") != null && CodeRepositoryUtil.unitABelongToUnitB(library.getTopUnit(), member.getUnitCode(), file.getString("fileUnit"))) return true;
        }
        if ("W".equals(power)) return groups.computeIfAbsent(library.getTopUnit() + ":" + library.getLibraryId(), ignored -> {
            String role = SecurityMetadata.getUserGroupRoleCode(library.getTopUnit(), code, library.getLibraryId());
            return FileLibraryGroupRoles.allowsAccess(library, role); });
        return false;
    }
    private static String placeholders(int count) { return String.join(",", Collections.nCopies(count, "?")); }
}
