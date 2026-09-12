package net.locode.platform.application.service.impl;

import com.alibaba.fastjson2.JSON;
import com.alibaba.fastjson2.JSONArray;
import com.alibaba.fastjson2.JSONObject;
import com.alibaba.fastjson2.JSONWriter;
import com.centit.support.algorithm.DatetimeOpt;
import com.centit.support.algorithm.StringBaseOpt;
import com.centit.support.algorithm.ZipCompressor;
import com.centit.support.common.LeftRightPair;
import com.centit.support.common.ObjectException;
import com.centit.support.database.utils.PageDesc;
import com.centit.support.file.FileSystemOpt;
import lombok.extern.slf4j.Slf4j;
import net.locode.platform.application.dao.ApplicationInfoDao;
import net.locode.platform.application.dao.ApplicationVersionDao;
import net.locode.platform.application.dao.ModuleInfoDao;
import net.locode.platform.application.po.ApplicationDocument;
import net.locode.platform.application.po.ApplicationInfo;
import net.locode.platform.application.po.ApplicationVersion;
import net.locode.platform.application.po.ModuleInfo;
import net.locode.platform.application.service.ApplicationDocumentManager;
import net.locode.platform.application.service.ApplicationVersionManager;
import net.locode.platform.application.utils.TableDesignJsonUtils;
import net.locode.platform.application.utils.WorkspaceArchive;
import net.locode.platform.application.utils.WorkspaceArtifactCodec;
import net.locode.platform.application.utils.WorkspaceReferences;
import net.locode.platform.config.ApplicationProperties;
import net.locode.platform.file.dao.FileFolderInfoDao;
import net.locode.platform.file.dao.FileInfoDao;
import net.locode.platform.file.po.FileFolderInfo;
import net.locode.platform.file.po.FileInfo;
import net.locode.platform.file.service.FileManager;
import net.locode.platform.file.utils.SystemTempFileUtils;
import net.locode.platform.framework.common.I18nSupport;
import net.locode.platform.framework.common.ResponseData;
import net.locode.platform.resource.po.TableStruct;
import org.apache.commons.lang3.StringUtils;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.io.File;
import java.io.IOException;
import java.io.InputStream;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.Paths;
import java.nio.file.StandardCopyOption;
import java.util.*;
import java.util.stream.Stream;
import java.util.zip.ZipFile;

/** 离线版本：根目录保存应用配置；工件路径完全由 workspace.json 组织。 */
@Slf4j
@Service
@Transactional
public class ApplicationVersionManagerImpl implements ApplicationVersionManager {

    @Autowired
    private WorkspaceVersionArtifacts versionArtifacts;
    @Autowired
    private ApplicationVersionDao applicationVersionDao;
    @Autowired
    private ExchangeManagerImpl exchangeManager;
    @Autowired
    private GitRepoManagerImpl gitRepoManager;
    @Autowired
    private ApplicationInfoDao applicationInfoDao;
    @Autowired
    private ModuleInfoDao moduleInfoDao;
    @Autowired
    private ApplicationDocumentManager applicationDocumentManager;
    @Autowired
    private ApplicationProperties applicationProperties;
    @Autowired
    private FileInfoDao fileInfoDao;
    @Autowired
    private FileFolderInfoDao fileFolderInfoDao;
    @Autowired
    private FileManager fileManager;

    /**
     * 将Java对象转换为JSON格式并保存到指定文件
     *
     * @param json     待保存的Java对象，如果为null则直接返回不进行任何操作
     * @param filePath 目标文件的路径，用于保存JSON内容
     * @throws IOException 当文件写入过程中发生错误时抛出
     */
    private void saveJsonToFile(Object json, String filePath) throws IOException {
        if (json == null) return;
        String jsonContent = JSON.toJSONString(json, JSONWriter.Feature.PrettyFormat);
        Files.createDirectories(Path.of(filePath).getParent());
        Files.writeString(Path.of(filePath), jsonContent, StandardCharsets.UTF_8);
    }

    private void saveStringToFile(String str, String filePath) throws IOException {
        if (str == null) return;
        Files.createDirectories(Path.of(filePath).getParent());
        Files.writeString(Path.of(filePath), str, StandardCharsets.UTF_8);
    }

    private static JSONObject readObject(Path path) throws IOException {
        Object value = JSON.parse(Files.readString(path, StandardCharsets.UTF_8));
        if (!(value instanceof JSONObject object)) throw new ObjectException("配置文件必须是 JSON 对象：" + path);
        return object;
    }

    private static JSONArray readArray(Path path) throws IOException {
        Object value = JSON.parse(Files.readString(path, StandardCharsets.UTF_8));
        if (!(value instanceof JSONArray array)) throw new ObjectException("配置文件必须是 JSON 数组：" + path);
        return array;
    }

    /** 全包读取和格式预检先于任何业务写入；旧模块目录包不再识别。 */
    static WorkspaceArchive.Prepared preflightVersion(Path root) throws Exception {
        WorkspaceArchive.Prepared archive = WorkspaceArchive.read(root);
        JSONObject application = readObject(root.resolve("application.json"));
        if (!archive.index().getString("sourceApplicationId").equals(application.getString("applicationId")))
            throw new ObjectException("应用配置与 workspace 来源不一致");
        readObject(root.resolve("services.json"));
        JSONArray modules = readArray(root.resolve("modules.json"));
        Set<String> moduleIds = new HashSet<>();
        for (Object value : modules) {
            JSONObject module = (JSONObject) value;
            String id = module.getString("moduleId");
            if (StringUtils.isBlank(id) || !moduleIds.add(id)) throw new ObjectException("模块 ID 缺失或重复");
        }
        JSONObject contexts = readObject(root.resolve("flowContexts.json"));
        for (String moduleId : contexts.keySet()) {
            if (!moduleIds.contains(moduleId)) throw new ObjectException("流程上下文引用未导出的模块：" + moduleId);
            JSONObject context = contexts.getJSONObject(moduleId);
            for (String key : List.of("flowRoles", "flowOrganizes", "flowStages", "flowVariables"))
                if (!(context.get(key) instanceof JSONArray)) throw new ObjectException("缺少流程上下文列表：" + key);
        }
        readArray(root.resolve("checkRules.json"));
        readArray(root.resolve("roleFormulas.json"));
        for (Object value : archive.index().getJSONArray("artifacts")) {
            JSONObject entry = (JSONObject) value;
            WorkspaceArtifactCodec.decode(entry, archive.contents().get(entry.getString("path")));
        }
        try (Stream<Path> paths = Files.walk(root)) {
            for (Path path : paths.filter(path -> !root.relativize(path).startsWith(".git")).toList()) {
                if (Files.isSymbolicLink(path)) throw new ObjectException("版本包不能包含符号链接：" + path);
                if (Files.isRegularFile(path) && path.toString().endsWith(".json")
                        && !JSON.isValid(Files.readString(path, StandardCharsets.UTF_8)))
                    throw new ObjectException("无效 JSON 文件：" + path);
            }
        }
        Path files = root.resolve("files/fileList.json");
        if (Files.exists(files)) for (Object value : readArray(files)) {
            JSONObject file = (JSONObject) value;
            String md5 = file.getString("fileMd5");
            if (md5 == null || !md5.matches("[a-fA-F0-9]{32}")) throw new ObjectException("附件摘要无效");
            Path content = root.resolve("files/folder/" + md5 + ".dat");
            java.security.MessageDigest digest = java.security.MessageDigest.getInstance("MD5");
            try (InputStream input = Files.newInputStream(content)) {
                byte[] buffer = new byte[8192];
                int count;
                while ((count = input.read(buffer)) != -1) digest.update(buffer, 0, count);
            }
            if (!HexFormat.of().formatHex(digest.digest()).equalsIgnoreCase(md5)) throw new ObjectException("附件摘要不一致：" + file.getString("fileId"));
        }
        return archive;
    }

    private void importAttachments(Path root, WorkspaceVersionArtifacts.ImportPlan plan,
            String topUnit, String user) throws IOException {
        String applicationId = plan.applicationId();
        String sourceApp = plan.mappings().get("application").keySet().iterator().next();
        Map<String, String> folderIds = new HashMap<>();
        folderIds.put(sourceApp, applicationId);
        plan.mappings().put("folder", folderIds);
        JSONObject folderSources = WorkspaceVersionArtifacts.sourceRegistry(plan, "folder");
        JSONArray folders = Files.exists(root.resolve("files/fileFolders.json"))
            ? readArray(root.resolve("files/fileFolders.json")) : new JSONArray();
        for (Object value : folders) {
            JSONObject folder = (JSONObject) value;
            String id = folder.getString("folderId");
            String source = StringUtils.defaultIfBlank(folder.getString("sourceId"), id);
            String target = sourceApp.equals(applicationId) || sourceApp.equals(id) ? folderIds.getOrDefault(id, id) : folderSources.getString(source);
            if (StringUtils.isBlank(target)) target = UUID.randomUUID().toString().replace("-", "");
            folderIds.put(id, target); folderSources.put(source, target);
        }
        for (Object value : folders) {
            JSONObject folder = (JSONObject) value;
            FileFolderInfo item = folder.toJavaObject(FileFolderInfo.class);
            item.setFolderId(folderIds.get(item.getFolderId()));
            String parent = item.getParentFolder();
            if (StringUtils.isNotBlank(parent) && !folderIds.containsKey(parent)) throw new ObjectException("附件目录缺少父目录：" + parent);
            item.setParentFolder(StringUtils.isBlank(parent) ? applicationId : folderIds.get(parent));
            item.setLibraryId(applicationId);
            FileFolderInfo existing = fileFolderInfoDao.getObjectById(item.getFolderId());
            if (existing != null && !applicationId.equals(existing.getLibraryId())) throw new ObjectException("附件目录属于其他应用");
            if (existing == null) {
                item.setCreator(user); item.setCreateTime(DatetimeOpt.currentUtilDate());
                fileFolderInfoDao.saveNewObject(item);
            } else fileFolderInfoDao.updateObject(item);
        }
        Map<String, String> fileIds = plan.mappings().computeIfAbsent("file", ignored -> new HashMap<>());
        JSONObject fileSources = WorkspaceVersionArtifacts.sourceRegistry(plan, "file");
        if (!Files.exists(root.resolve("files/fileList.json"))) return;
        for (Object value : readArray(root.resolve("files/fileList.json"))) {
            JSONObject file = (JSONObject) value;
            String sourceId = file.getString("fileId");
            String source = StringUtils.defaultIfBlank(file.getString("sourceId"), sourceId);
            String existingId = sourceApp.equals(applicationId) ? sourceId : fileSources.getString(source);
            FileInfo existing = StringUtils.isBlank(existingId) ? null : fileInfoDao.getObjectById(existingId);
            if (existing != null && !applicationId.equals(existing.getLibraryId())) throw new ObjectException("附件来源映射指向其他应用");
            FileInfo item = file.toJavaObject(FileInfo.class);
            item.setLibraryId(applicationId); item.setApplicationId(applicationId); item.setTopUnit(topUnit);
            String folder = item.getFolderId();
            if (StringUtils.isNotBlank(folder) && !folderIds.containsKey(folder)) throw new ObjectException("附件缺少所属目录：" + folder);
            item.setFolderId(StringUtils.isBlank(folder) ? applicationId : folderIds.get(folder));
            // 内容变化时保存新附件，不在导入事务中删除仍可能被其他草稿引用的旧实体。
            String target;
            if (existing != null && Objects.equals(existing.getFileMd5(), item.getFileMd5())) {
                target = existingId;
                item.setFileId(target);
                fileInfoDao.updateObject(item);
            } else {
                item.setFileId(null); item.setFileOwner(user); item.setCreateTime(DatetimeOpt.currentUtilDate());
                try (InputStream input = Files.newInputStream(root.resolve("files/folder/" + item.getFileMd5() + ".dat"))) {
                    target = fileManager.saveFile(item, input);
                }
            }
            fileIds.put(sourceId, target); fileSources.put(source, target);
        }
    }

    /**
     * 从开发环境（草稿）创建版本
     *
     * @param appVersion 版本信息对象
     * @return 创建的版本信息
     */
    private JSONObject createApplicationVersion(ApplicationVersion appVersion, boolean isPublished) throws Exception {
        String appId = appVersion.getApplicationId();
        String versionLabel = appVersion.getVersionLabel();
        String noteInfo = appVersion.getNoteInfo();
        String optUser = appVersion.getCreator();
        // 2. 创建临时目录用于存放导出的JSON文件
        // 3. 导出应用信息
        LeftRightPair<ApplicationInfo, List<ModuleInfo>> appData = exchangeManager.exportApplicationInfo(appId);
        ApplicationInfo applicationInfo = appData == null ? null : appData.getLeft();
        if (applicationInfo == null) {
            throw new ObjectException(I18nSupport.getMessage("error.604.application_not_found") + ": " + appId);
        }
        String repPath = buildTempRepoPath(applicationInfo);
        try {
            saveJsonToFile(appData.getLeft(), repPath + File.separator + "application.json");
            WorkspaceArchive.write(Path.of(repPath), versionArtifacts.export(appId, isPublished));
            // 根配置与 ER 引用表；普通文档已经随工件导出。
            List<String> tableIds = exportApplicationDocuments(appId, repPath);
            // 4. 导出资源信息
            JSONObject resourceData = exchangeManager.exportDataService(appId);
            saveJsonToFile(resourceData, repPath + File.separator + "services.json");
            // 5. 导出数据字典
            JSONArray dictionaries = exchangeManager.exportDataDictionary(appId);
            if(dictionaries != null) {
                for (Object obj : dictionaries) {
                    if (obj instanceof JSONObject dictJson) {
                        String catalogCode = dictJson.getString("catalogCode");
                        String filePath = repPath + File.separator + "dictionaries" + File.separator + catalogCode + ".json";
                        saveJsonToFile(dictJson, filePath);
                    }
                }
            }
            // 6. 导出数据校验规则
            JSONArray checkRules = exchangeManager.exportDataCheckRules(applicationInfo.getTopUnit());
            saveJsonToFile(checkRules == null ? new JSONArray() : checkRules, repPath + File.separator + "checkRules.json");

            // 7. 导出权限表达式
            JSONArray roleFormulas = exchangeManager.exportRoleFormulas(applicationInfo.getTopUnit());
            saveJsonToFile(roleFormulas == null ? new JSONArray() : roleFormulas, repPath + File.separator + "roleFormulas.json");

            // 8-1. 导出模块信息
            List<ModuleInfo> modules = appData.getRight();
            saveStringToFile(JSON.toJSONString(modules, JSONWriter.Feature.PrettyFormat),
                    repPath + File.separator + "modules.json");
            // 8-2. 获取所有模块并导出模块相关数据
            JSONObject flowContexts = new JSONObject();
            for (ModuleInfo module : modules) flowContexts.put(module.getModuleId(), exchangeManager.exportFlowContextDefines(module.getModuleId()));
            saveJsonToFile(flowContexts, repPath + File.separator + "flowContexts.json");

            // 9. 导出元数据
            JSONArray metadataArray = exchangeManager.exportMetaData(tableIds);
            versionArtifacts.stampSources(appId, "table", "tableId", metadataArray);
            for (Object obj : metadataArray) {
                if (obj instanceof JSONObject metaDataJson) {
                    String tableId = metaDataJson.getString("tableId");
                    String filePath = repPath + File.separator + "tableStructs" + File.separator + tableId + ".json";
                    saveJsonToFile(metaDataJson, filePath);
                }
            }

            // 10. 导出文件信息
            // 10.1 导出文件文件夹信息
            JSONArray fileFolders = exchangeManager.exportFileFolders(appId);
            if (fileFolders == null) fileFolders = new JSONArray();
            versionArtifacts.stampSources(appId, "folder", "folderId", fileFolders);
            saveJsonToFile(fileFolders, repPath + File.separator + "files" + File.separator + "fileFolders.json");
            // 10.2 导出文件信息列表
            JSONArray fileList = exchangeManager.exportFileList(appId);
            if (fileList == null) fileList = new JSONArray();
            versionArtifacts.stampSources(appId, "file", "fileId", fileList);
            saveJsonToFile(fileList, repPath + File.separator + "files" + File.separator + "fileList.json");
            // 10.3 导出并复制实体文件（fileCatalog 为 A 或 B）
            for (Object obj : fileList) {
                if (obj instanceof JSONObject fileDataJson) {
                    // 构建目标文件路径：files/folderId/fileId
                    String targetDir = repPath + File.separator + "files" + File.separator + "folder";
                    FileSystemOpt.createDirect(targetDir);
                    String fileId = fileDataJson.getString("fileId");
                    String fileMd5 = fileDataJson.getString("fileMd5");
                    String targetFilePath = targetDir + File.separator + fileMd5 + ".dat";
                    // 复制文件
                    try (InputStream file = fileManager.loadFileStream(applicationInfo.getTopUnit(), fileId);) {
                        Files.copy(file, Path.of(targetFilePath),
                                StandardCopyOption.REPLACE_EXISTING);
                        log.debug("复制文件: {} -> {}", fileId, targetFilePath);
                    } catch (IOException e) {
                        throw new IOException("导出附件失败：" + fileId, e);
                    }
                }
            }

            // 11. 提交到Git仓库
            preflightVersion(Path.of(repPath));
            String commitMessage = buildCommitMessage(versionLabel, noteInfo);
            JSONObject commitResult = gitRepoManager.createVersionCommit(applicationInfo, Path.of(repPath), commitMessage);

            // 12. 保存版本记录
            appVersion.setGitCommitId(commitResult.getString("commitId"));
            appVersion.setCreator(optUser);
            appVersion.setSourceType("L"); // L: locode平台
            appVersion.setVersionType(isPublished ? "P" : "D");
            if (appVersion.getCreateTime() == null) {
                appVersion.setCreateTime(DatetimeOpt.currentUtilDate());
            }
            appVersion.setMergeStatus("N"); // N: 未合并
            String compressedPath = repPath + ".zip";
            try {
                ZipCompressor.compress(compressedPath, repPath);
                FileInfo backup = new FileInfo();
                backup.setFileName(versionLabel + ".zip"); backup.setFileType("zip");
                backup.setLibraryId("backup"); backup.setFileOwner(optUser);
                try (InputStream input = Files.newInputStream(Path.of(compressedPath))) {
                    appVersion.setBackupFilePath(fileManager.saveFile(backup, input));
                }
                applicationVersionDao.saveNewObject(appVersion);
            } finally { Files.deleteIfExists(Path.of(compressedPath)); }
            // 13. 返回结果
            JSONObject result = new JSONObject();
            result.put("success", true);
            result.put("appVersionId", appVersion.getAppVersionId());
            result.put("versionLabel", versionLabel);
            result.put("gitCommitId", appVersion.getGitCommitId());
            result.put("commitResult", commitResult);

            log.info("从开发环境创建版本成功 - appId: {}, versionLabel: {}, commitId: {}",
                    appId, versionLabel, appVersion.getGitCommitId());

            return result;

        } catch (Exception e) {
            log.error("从开发环境创建版本失败 - appId: {}, versionLabel: {}", appId, versionLabel, e);
            throw new ObjectException(I18nSupport.getMessage("error.500.create_version_failed", e.getMessage()), e);
        } finally {
            FileSystemOpt.deleteDirect(repPath);
        }
    }

    @Override
    @Transactional(isolation = org.springframework.transaction.annotation.Isolation.REPEATABLE_READ, rollbackFor = Exception.class)
    public JSONObject createVersionFromDraft(ApplicationVersion version) throws Exception {
        return createApplicationVersion(version, false);
    }

    @Override
    @Transactional(isolation = org.springframework.transaction.annotation.Isolation.REPEATABLE_READ, rollbackFor = Exception.class)
    public JSONObject createVersionFromPublished(ApplicationVersion version) throws Exception {
        return createApplicationVersion(version, true);
    }

    /**
     * 构建提交消息
     */
    private String buildCommitMessage(String versionLabel, String noteInfo) {
        StringBuilder message = new StringBuilder();
        message.append("Release version: ").append(versionLabel);
        if (StringUtils.isNotBlank(noteInfo)) {
            message.append(" - ").append(noteInfo);
        }
        return message.toString();
    }

//3. 将本地Git仓库和remote仓库进行同步，前提是有配置远程git仓库

    /**
     * 3. Git同步 - 将本地Git仓库的更改推送到远程仓库（强制推送，以本地为准）
     */
    @Override
    public JSONObject gitSync(String applicationId, String optUser) {
        ApplicationInfo applicationInfo = applicationInfoDao.getObjectById(applicationId);
        if (applicationInfo == null) {
            throw new ObjectException(I18nSupport.getMessage("error.604.application_not_found") + ": " + applicationId);
        }

        try {
            // 使用强制推送，以本地为准，不拉取远程
            String pushResult = gitRepoManager.pushToRemote(applicationInfo, true);

            // 更新所有未合并的版本状态
            Map<String, Object> filterParams = new HashMap<>();
            filterParams.put("applicationId", applicationId);
            filterParams.put("mergeStatus", "N");  // 只查询未合并的版本
            List<ApplicationVersion> unmergedVersions = applicationVersionDao.listObjectsByProperties(filterParams);
            if (unmergedVersions != null && !unmergedVersions.isEmpty()) {
                Date mergeTime = DatetimeOpt.currentUtilDate();
                for (ApplicationVersion version : unmergedVersions) {
                    version.setMergeStatus("Y");
                    version.setMergeTime(mergeTime);
                    applicationVersionDao.updateObject(version);
                }
                log.info("更新版本合并状态 - applicationId: {}, count: {}, status: Y", applicationId, unmergedVersions.size());
            }

            JSONObject result = new JSONObject();
            result.put("success", true);
            result.put("message", "Git同步成功");
            result.put("pushResult", pushResult);
            log.info("Git同步成功（强制推送） - applicationId: {}, user: {}", applicationId, optUser);
            return result;
        } catch (Exception e) {
            log.error("Git同步失败 - applicationId: {}, user: {}", applicationId, optUser, e);
            throw new ObjectException(I18nSupport.getMessage("error.500.git_sync_failed", e.getMessage()), e);
        }
    }

//4. 从git获取版本，从远程git仓库pull到本地

    /**
     * 4. 从Git拉取版本 - 从远程Git仓库拉取最新版本到本地并创建版本记录
     */
    @Override
    public JSONObject pullVersionFromGit(ApplicationVersion appVersion) {
        String applicationId = appVersion.getApplicationId();
        ApplicationInfo applicationInfo = applicationInfoDao.getObjectById(applicationId);
        if (applicationInfo == null) {
            throw new ObjectException(I18nSupport.getMessage("error.604.application_not_found") + ": " + applicationId);
        }

        try {
            // 调用单独的pull方法从远程仓库拉取最新版本
            String pullResult = gitRepoManager.pull(applicationInfo);
            // 获取拉取后的最新commit记录
            JSONArray commits = gitRepoManager.getLocalRepositoryInfo(applicationInfo, 1);
            String latestCommitId = null;
            if (!commits.isEmpty()) {
                JSONObject latestCommit = commits.getJSONObject(0);
                latestCommitId = latestCommit.getString("commitId");
            }

            // 设置版本记录属性
            appVersion.setSourceType("G"); // G: git仓库
            appVersion.setVersionType("published".equals(preflightVersion(Path.of(gitRepoManager.buildLocalRepoPath(applicationInfo))).index().getString("contentState")) ? "P" : "D");
            appVersion.setCreateTime(DatetimeOpt.currentUtilDate());
            appVersion.setMergeStatus("N"); // N: 未合并
            appVersion.setGitCommitId(latestCommitId);

            applicationVersionDao.saveNewObject(appVersion);

            JSONObject result = new JSONObject();
            result.put("success", true);
            result.put("message", "从Git拉取成功");
            result.put("appVersionId", appVersion.getAppVersionId());
            result.put("versionLabel", appVersion.getVersionLabel());
            result.put("syncResult", pullResult);

            log.info("从Git拉取版本成功 - applicationId: {}, versionLabel: {}, user: {}",
                    applicationId, appVersion.getVersionLabel(), appVersion.getCreator());

            return result;
        } catch (Exception e) {
            log.error("从Git拉取版本失败 - applicationId: {}, user: {}", applicationId, appVersion.getCreator(), e);
            throw new ObjectException(I18nSupport.getMessage("error.500.git_pull_failed", e.getMessage()), e);
        }
    }

//5. 从文件版本导入开发环境；只是从repo目录导入最新的文件

    /**
     * 5. 导入版本到开发环境 - 从指定版本导入数据到开发环境（草稿）
     */
    @Override
    public void importVersionToDraft(String applicationId, String versionId, JSONArray resourceMapping, String optUser) {
        importVersion(applicationId, versionId, resourceMapping, optUser, false);
    }

    private void importVersion(String applicationId, String versionId, JSONArray resourceMapping, String optUser, boolean publish) {
        ApplicationInfo application = applicationInfoDao.getObjectById(applicationId);
        if (application == null) throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR, "应用不存在：" + applicationId);
        try {
            checkoutVersionIfNeeded(application, applicationId, versionId);
            String root = gitRepoManager.buildLocalRepoPath(application);
            WorkspaceArchive.Prepared archive = preflightVersion(Path.of(root));
            Map<String, String> services = buildServiceIdMap(root, applicationId, resourceMapping);
            WorkspaceVersionArtifacts.ImportPlan plan = versionArtifacts.plan(applicationId, archive);
            Map<String, Map<String, String>> mappings = plan.mappings();
            mappings.put("service", services);
            String topUnit = application.getTopUnit();
            mappings.put("module", importApplicationAndModules(root, topUnit, applicationId, optUser));
            mappings.put("catalog", importDictionaries(root, topUnit, applicationId, optUser));
            Map<String, String> tables = new HashMap<>();
            importTableStructs(root, topUnit, plan, tables, optUser);
            mappings.put("table", tables);
            mappings.put("rule", exchangeManager.importDataCheckRules(topUnit, readArray(Path.of(root, "checkRules.json")), optUser));
            mappings.put("formula", exchangeManager.importRoleFormulas(topUnit, readArray(Path.of(root, "roleFormulas.json")), optUser));
            importAttachments(Path.of(root), plan, topUnit, optUser);
            for (String moduleId : new HashSet<>(mappings.get("module").values())) {
                ModuleInfo module = moduleInfoDao.getObjectById(moduleId);
                moduleInfoDao.updateObject(((JSONObject) WorkspaceReferences.rewrite(JSON.toJSON(module), mappings)).toJavaObject(ModuleInfo.class));
            }
            JSONObject contexts = (JSONObject) WorkspaceReferences.rewrite(readObject(Path.of(root, "flowContexts.json")), mappings);
            for (String sourceModule : contexts.keySet()) {
                String targetModule = mappings.get("module").get(sourceModule);
                if (targetModule == null) throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR, "流程上下文缺少模块：" + sourceModule);
                exchangeManager.importFlowContextDefines(targetModule, contexts.getJSONObject(sourceModule));
            }
            for (String docType : List.of(ApplicationDocument.DOC_TYPE_APPLICATION_MAP, ApplicationDocument.DOC_TYPE_TEST_STATS)) {
                Path file = Path.of(root, docType + ".json");
                if (Files.exists(file)) applicationDocumentManager.saveDocument(applicationId, null, docType, null,
                    JSON.toJSONString(WorkspaceReferences.rewrite(readObject(file), mappings)), optUser);
            }
            ApplicationInfo importedApplication = applicationInfoDao.getObjectById(applicationId);
            applicationInfoDao.updateObject(((JSONObject) WorkspaceReferences.rewrite(JSON.toJSON(importedApplication), mappings)).toJavaObject(ApplicationInfo.class));
            versionArtifacts.commit(plan, optUser, publish);
        } catch (Exception e) {
            throw new ObjectException("离线版本导入失败：" + e.getMessage(), e);
        }
    }

//6. 从文件版本导入运行环境 : 调用导入到开发环境，然后调用 页面、接口 和 流程的发布操作

    /**
     * 6. 导入版本到运行环境 - 从指定版本导入数据到运行环境（发布）
     */
    @Override
    public void importVersionToPublished(String applicationId, String versionId, String optUser) {
        importVersion(applicationId, versionId, null, optUser, true);
    }

//7. 下载版本，这个没有想好怎么处理，一个想法是在创建版本的时候，在backup目录中创建一个备份文件

    /**
     * 7. 下载版本 - 创建版本的备份文件并返回下载路径
     */
    @Override
    public String downloadVersion(ApplicationVersion version) {

        try {
            ApplicationInfo applicationInfo = applicationInfoDao.getObjectById(version.getApplicationId());
            if (applicationInfo == null) {
                throw new ObjectException(I18nSupport.getMessage("error.604.application_not_found") + ": " + version.getApplicationId());
            }

            // 创建备份目录
            String backupBaseDir = applicationProperties.getApp().getRepoDir() + File.separator + "backup";
            FileSystemOpt.createDirect(backupBaseDir);

            String zipFileName = version.getApplicationId() + "_" + version.getVersionLabel() + "_" +
                    DatetimeOpt.currentUtilDate().getTime() + ".zip";
            String zipFilePath = backupBaseDir + File.separator + zipFileName;

            // 如果有Git提交ID，从Git仓库导出
            if (StringUtils.isNotBlank(version.getGitCommitId())) {
                // 1. 保存当前分支状态
                String currentCommit = gitRepoManager.getLocalRepositoryInfo(applicationInfo, 1)
                        .getJSONObject(0).getString("commitId");

                try {
                    // 2. 检出对应提交
                    gitRepoManager.checkoutCommit(applicationInfo, version.getGitCommitId());

                    // 3. 使用临时目录来打包
                    String tempDir = SystemTempFileUtils.getTempDirectory() + File.separator +
                            "export_" + version.getApplicationId() + "_" + DatetimeOpt.currentUtilDate().getTime();
                    FileSystemOpt.createDirect(tempDir);

                    // 4. 复制Git仓库文件到临时目录（排除.git目录）
                    String localRepoPath = applicationProperties.getApp().getRepoDir() + File.separator +
                            applicationInfo.getApplicationId();
                    copyRepoFilesToTemp(localRepoPath, tempDir);

                    // 5. 打包成ZIP
                    ZipCompressor.compress(zipFilePath, tempDir);

                    // 6. 清理临时目录
                    FileSystemOpt.deleteDirect(tempDir);

                } finally {
                    // 7. 恢复到原来的提交
                    if (currentCommit != null) {
                        try {
                            gitRepoManager.checkoutCommit(applicationInfo, currentCommit);
                        } catch (Exception e) {
                            log.warn("恢复Git提交失败 - commitId: {}", currentCommit, e);
                        }
                    }
                }
            } else if (StringUtils.isNotBlank(version.getBackupFilePath())) {
                // 如果已有备份文件，直接复制
                Files.copy(Path.of(version.getBackupFilePath()), Path.of(zipFilePath));
            } else {
                throw new ObjectException(I18nSupport.getMessage("error.611.version_no_file"));
            }

            // 更新备份文件路径
            version.setBackupFilePath(zipFilePath);
            applicationVersionDao.updateObject(version);

            log.info("下载版本成功 - versionId: {}, filePath: {}", version.getAppVersionId(), zipFilePath);

            return zipFilePath;

        } catch (Exception e) {
            log.error("下载版本失败 - versionId: {}", version.getAppVersionId(), e);
            throw new ObjectException(I18nSupport.getMessage("error.500.download_version_failed", e.getMessage()), e);
        }
    }

    /**
     * 8. 上传版本 - 上传ZIP包并导入到本地Git仓库
     */
    @Override
    public JSONObject uploadVersion(String applicationId, String versionLabel,
                                    String noteInfo, String optUser) {
        ApplicationInfo applicationInfo = applicationInfoDao.getObjectById(applicationId);
        if (applicationInfo == null) {
            throw new ObjectException(I18nSupport.getMessage("error.604.application_not_found") + ": " + applicationId);
        }
        String zipFilePath = applicationProperties.getApp().getTempDir() + File.separator
                + applicationId + "_" + versionLabel + ".zip";
        String tempDir = null;
        try {
            // 验证ZIP文件
            File zipFile = new File(zipFilePath);
            if (!zipFile.exists() || !zipFile.getName().endsWith(".zip")) {
                throw new ObjectException(I18nSupport.getMessage("error.611.zip_invalid", zipFilePath));
            }

            // 创建临时目录
            String tempBaseDir = SystemTempFileUtils.getTempDirectory();
            tempDir = tempBaseDir + File.separator + "upload_" + applicationId + "_" +
                    DatetimeOpt.currentUtilDate().getTime();
            FileSystemOpt.createDirect(tempDir);

            // 解压ZIP文件
            Path destDir = Path.of(tempDir).toAbsolutePath().normalize();
            try (ZipFile zip = new ZipFile(zipFile)) {
                zip.stream().forEach(entry -> {
                    try {
                        Path entryPath = destDir.resolve(entry.getName()).normalize();
                        if (!entryPath.startsWith(destDir)) {
                            throw new ObjectException(I18nSupport.getMessage("error.611.zip_illegal_path", entry.getName()));
                        }
                        if (entry.isDirectory()) {
                            Files.createDirectories(entryPath);
                        } else {
                            Files.createDirectories(entryPath.getParent());
                            try (InputStream is = zip.getInputStream(entry)) {
                                Files.copy(is, entryPath);
                            }
                        }
                    } catch (IOException e) {
                        throw new ObjectException(I18nSupport.getMessage("error.500.unzip_failed", entry.getName()), e);
                    }
                });
            }

            // 验证文件结构
            File appJsonFile = new File(tempDir, "application.json");
            if (!appJsonFile.exists()) {
                throw new ObjectException(I18nSupport.getMessage("error.611.zip_missing_app_json"));
            }

            WorkspaceArchive.Prepared uploaded = preflightVersion(Path.of(tempDir));
            // 提交到Git仓库
            String commitMessage = buildCommitMessage(versionLabel, noteInfo + " (上传版本)");
            JSONObject commitResult = gitRepoManager.createVersionCommit(applicationInfo, Path.of(tempDir), commitMessage);

            // 创建版本记录
            ApplicationVersion appVersion = new ApplicationVersion();
            appVersion.setApplicationId(applicationId);
            appVersion.setVersionLabel(versionLabel);
            appVersion.setNoteInfo(noteInfo);
            appVersion.setCreator(optUser);
            appVersion.setSourceType("L"); // L: locode平台
            appVersion.setVersionType("published".equals(uploaded.index().getString("contentState")) ? "P" : "D");
            appVersion.setCreateTime(DatetimeOpt.currentUtilDate());
            appVersion.setGitCommitId(commitResult.getString("commitId"));
            appVersion.setMergeStatus("N");
            applicationVersionDao.saveNewObject(appVersion);

            JSONObject result = new JSONObject();
            result.put("success", true);
            result.put("message", "上传版本成功");
            result.put("appVersionId", appVersion.getAppVersionId());
            result.put("versionLabel", versionLabel);
            result.put("gitCommitId", appVersion.getGitCommitId());
            result.put("commitResult", commitResult);

            log.info("上传版本成功 - applicationId: {}, versionLabel: {}, user: {}",
                    applicationId, versionLabel, optUser);

            return result;

        } catch (Exception e) {
            log.error("上传版本失败 - applicationId: {}, user: {}", applicationId, optUser, e);
            throw new ObjectException(I18nSupport.getMessage("error.500.upload_version_failed", e.getMessage()), e);
        } finally {
            // 清理临时目录
            if (tempDir != null) {
                try {
                    FileSystemOpt.deleteDirect(tempDir);
                    log.debug("已删除临时目录: {}", tempDir);
                } catch (Exception e) {
                    log.warn("删除临时目录失败: {}", tempDir, e);
                }
            }
        }
    }

//9. 删除版本，只删除 数据库中的版本记录，和备份文件，不删除git中的实际内容，

    @Override
    public ApplicationVersion getApplicationVersion(String versionId) {
        return applicationVersionDao.getObjectById(versionId);
    }

    /**
     * 9. 删除版本 - 删除版本记录和备份文件
     */
    @Override
    public void deleteVersion(ApplicationVersion version, String optUser) {

        try {
            // 删除备份文件（如果存在）
            if (StringUtils.isNotBlank(version.getBackupFilePath())) {
                try {
                    FileSystemOpt.deleteFile(version.getBackupFilePath());
                    log.debug("已删除备份文件: {}", version.getBackupFilePath());
                } catch (Exception e) {
                    log.warn("删除备份文件失败: {}", version.getBackupFilePath(), e);
                }
            }

            // 删除数据库记录
            applicationVersionDao.deleteObjectById(version.getAppVersionId());

            log.info("删除版本成功 - versionId: {}, user: {}", version.getAppVersionId(), optUser);

        } catch (Exception e) {
            log.error("删除版本失败 - versionId: {}, user: {}", version.getAppVersionId(), optUser, e);
            throw new ObjectException(I18nSupport.getMessage("error.500.delete_version_failed", e.getMessage()), e);
        }
    }

    /**
     * 10. 列出版本
     */
    @Override
    public List<ApplicationVersion> listVersions(String applicationId, PageDesc pageDesc, Map<String, Object> filterParams) {
        if (filterParams == null) {
            filterParams = new HashMap<>();
        }
        filterParams.put("applicationId", applicationId);
        return applicationVersionDao.listObjectsByProperties(filterParams, pageDesc);
    }

    /**
     * 检出指定版本对应的 Git 提交（versionId 为空时不操作）
     */
    private void checkoutVersionIfNeeded(ApplicationInfo applicationInfo, String applicationId, String versionId) throws Exception {
        if (StringUtils.isBlank(versionId)) {
            return;
        }
        ApplicationVersion version = applicationVersionDao.getObjectById(versionId);
        if (version == null) {
            throw new ObjectException(I18nSupport.getMessage("error.604.version_not_found", versionId));
        }
        if (!version.getApplicationId().equals(applicationId)) {
            throw new ObjectException(I18nSupport.getMessage("error.611.version_app_mismatch"));
        }
        if (StringUtils.isNotBlank(version.getGitCommitId())) {
            gitRepoManager.checkoutCommit(applicationInfo, version.getGitCommitId());
        }
    }

    /**
     * 构建资源ID映射，并验证 resourceMapping 覆盖了 services.json 中所有有效资源ID
     */
    private Map<String, String> buildServiceIdMap(String root, String applicationId, JSONArray resourceMapping) throws IOException {
        Map<String, String> mapping = new HashMap<>();
        Set<String> available = new HashSet<>();
        for (Object value : exchangeManager.exportDataService(applicationId).getJSONArray("services"))
            available.add(((JSONObject) value).getString("serviceId"));
        if (resourceMapping != null) for (Object value : resourceMapping) {
            JSONObject item = (JSONObject) value;
            String source = item.getString("oldResourceId"), target = item.getString("newResourceId");
            if (StringUtils.isBlank(source) || !available.contains(target) || mapping.putIfAbsent(source, target) != null)
                throw new ObjectException("资源映射重复、无效或目标资源不属于应用：" + source);
        }
        for (Object value : readObject(Path.of(root, "services.json")).getJSONArray("services")) {
            String source = ((JSONObject) value).getString("serviceId");
            if (!mapping.containsKey(source) && available.contains(source)) mapping.put(source, source);
            if (!mapping.containsKey(source)) throw new ObjectException("缺少资源映射：" + source);
        }
        return mapping;
    }

    /**
     * 导入应用信息与模块，返回模块ID映射
     */
    private Map<String, String> importApplicationAndModules(String root, String topUnit,
            String applicationId, String optUser) throws IOException {
        return exchangeManager.importApplicationInfo(topUnit, applicationId, JSONObject.of(
            "applicationInfo", readObject(Path.of(root, "application.json")),
            "modules", readArray(Path.of(root, "modules.json"))), optUser);
    }

    /**
     * 导入数据字典，返回字典代码映射
     */
    private Map<String, String> importDictionaries(String localRepoPath, String topUnit,
                                                   String applicationId, String optUser) throws IOException {
        File dictionariesDir = new File(localRepoPath, "dictionaries");
        if (!dictionariesDir.exists() || !dictionariesDir.isDirectory()) {
            return Collections.emptyMap();
        }
        File[] dictFiles = dictionariesDir.listFiles((dir, name) -> name.endsWith(".json"));
        if (dictFiles == null || dictFiles.length == 0) {
            return Collections.emptyMap();
        }
        JSONArray dictionariesArray = new JSONArray();
        for (File dictFile : dictFiles) {
            dictionariesArray.add(JSON.parseObject(Files.readString(dictFile.toPath())));
        }
        Map<String, String> result = exchangeManager.importDataDictionaries(topUnit, applicationId, dictionariesArray, optUser);
        log.debug("数据字典映射数量: {}", result != null ? result.size() : 0);
        return result != null ? result : Collections.emptyMap();
    }

    /** 先分配全量表 ID，再写入表结构草稿；导入不执行物理建表。 */
    private void importTableStructs(String root, String topUnit, WorkspaceVersionArtifacts.ImportPlan plan,
            Map<String, String> tableIds, String user) throws IOException {
        Path directory = Path.of(root, "tableStructs");
        if (!Files.isDirectory(directory)) return;
        JSONObject sources = WorkspaceVersionArtifacts.sourceRegistry(plan, "table");
        String sourceApp = plan.mappings().get("application").keySet().iterator().next();
        List<JSONObject> imported = new ArrayList<>();
        try (Stream<Path> files = Files.list(directory)) {
            for (Path file : files.filter(path -> path.toString().endsWith(".json")).sorted().toList()) {
                JSONObject table = readObject(file);
                String id = table.getString("tableId");
                if (StringUtils.isBlank(id) || tableIds.containsKey(id)) throw new ObjectException("表 ID 缺失或重复");
                String source = StringUtils.defaultIfBlank(table.getString("sourceId"), id);
                String target = sourceApp.equals(plan.applicationId()) ? id : sources.getString(source);
                if (StringUtils.isBlank(target)) target = com.centit.support.algorithm.UuidOpt.getUuidAsString22();
                tableIds.put(id, target);
                sources.put(source, target);
                imported.add(table);
            }
        }
        plan.mappings().put("table", tableIds);
        for (JSONObject table : imported) {
            JSONObject mapped = (JSONObject) WorkspaceReferences.rewrite(table, plan.mappings());
            LeftRightPair<String, String> ids = exchangeManager.importTableStruct(topUnit, plan.applicationId(), mapped, user);
            if (!mapped.getString("tableId").equals(tableIds.get(table.getString("tableId")))
                    || !ids.getLeft().equals(ids.getRight())) throw new ObjectException("表来源映射指向不同的数据服务");
        }
    }

    /**
     * 创建临时目录
     */
    private String buildTempRepoPath(ApplicationInfo applicationInfo) {
        String tempBaseDir = SystemTempFileUtils.getTempDirectory();
        String tempDir = tempBaseDir + File.separator + "ver_" + applicationInfo.getApplicationId() + "_" +
                DatetimeOpt.currentUtilDate().getTime();
        FileSystemOpt.createDirect(tempDir);
        return tempDir;
    }

    /** 导出根目录单例配置，并收集 ER 文档引用的表。 */
    private List<String> exportApplicationDocuments(String appId, String root) throws IOException {
        List<String> tableIds = new ArrayList<>();
        for (ApplicationDocument doc : applicationDocumentManager.listApplicationDocuments(appId)) {
            if (Boolean.TRUE.equals(doc.isDeleted())) continue;
            if (ApplicationDocument.DOC_TYPE_APPLICATION_MAP.equals(doc.getDocType())
                    || ApplicationDocument.DOC_TYPE_TEST_STATS.equals(doc.getDocType()))
                saveStringToFile(doc.getDocContent(), root + File.separator + doc.getDocType() + ".json");
            if (ApplicationDocument.DOC_TYPE_TABLE_DESIGN.equals(doc.getDocType())) {
                List<String> ids = TableDesignJsonUtils.extraReferenceTables(JSON.parseObject(doc.getDocContent()), "TV");
                if (ids != null) tableIds.addAll(ids);
            }
        }
        return tableIds;
    }

    /**
     * 复制Git仓库文件到临时目录（排除.git目录）
     *
     * @param sourceDir 仓库路径
     * @param targetDir 临时目录路径
     * @throws IOException IO异常
     */
    // 原代码位置应该在 copyRepoFilesToTemp 方法中
    private void copyRepoFilesToTemp(String sourceDir, String targetDir) throws IOException {
        Path sourcePath = Paths.get(sourceDir);
        Path targetPath = Paths.get(targetDir);

        try (Stream<Path> walk = Files.walk(sourcePath)) {
            walk.filter(path -> !path.toString().contains(File.separator + ".git" + File.separator))
                    .filter(path -> !path.toString().endsWith(File.separator + ".git"))
                    .forEach(sourceFile -> {
                        try {
                            Path targetFile = targetPath.resolve(sourcePath.relativize(sourceFile));
                            if (Files.isDirectory(sourceFile)) {
                                Files.createDirectories(targetFile);
                            } else {
                                Files.copy(sourceFile, targetFile, StandardCopyOption.REPLACE_EXISTING);
                            }
                        } catch (IOException e) {
                            log.error("复制文件失败: {}", sourceFile, e);
                            throw new ObjectException(I18nSupport.getMessage("error.500.file_copy_failed", e.getMessage()), e);
                        }
                    });
        }
    }

}
