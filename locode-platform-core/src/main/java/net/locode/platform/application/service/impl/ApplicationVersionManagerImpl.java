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
import com.centit.support.json.JsonExcludeFieldsFilters;
import lombok.extern.slf4j.Slf4j;
import net.locode.platform.application.dao.ApplicationInfoDao;
import net.locode.platform.application.dao.ApplicationVersionDao;
import net.locode.platform.application.dao.ModuleInfoDao;
import net.locode.platform.application.po.ApplicationInfo;
import net.locode.platform.application.po.ApplicationVersion;
import net.locode.platform.application.po.ModuleInfo;
import net.locode.platform.application.service.ApplicationVersionManager;
import net.locode.platform.config.ApplicationProperties;
import net.locode.platform.dde.dao.OptApiDraftDao;
import net.locode.platform.dde.po.OptApiDraft;
import net.locode.platform.dde.service.OptApiInfoManager;
import net.locode.platform.file.dao.FileInfoDao;
import net.locode.platform.file.dao.FileStoreInfoDao;
import net.locode.platform.file.po.FileInfo;
import net.locode.platform.file.service.FileInfoOpt;
import net.locode.platform.file.service.FileStore;
import net.locode.platform.file.utils.SystemTempFileUtils;
import net.locode.platform.page.dao.PageDraftDao;
import net.locode.platform.page.po.PageDraft;
import net.locode.platform.page.service.PageDefineManager;
import net.locode.platform.resource.service.TableStructManager;
import net.locode.platform.workflow.dao.FlowInfoDao;
import net.locode.platform.workflow.po.FlowInfo;
import net.locode.platform.workflow.service.FlowDefine;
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

/**
 * repo中的目录结构
 * application.json / - 应用信息文件
 * modules.json / - 模块信息文件
 * modules/ - 应用相关文件夹
 * + [modules]/ - 模块相关文件 模块ID为目录名，每个模块一个文件夹
 * + requirement.md / - 模块功能需求描述文档
 * + tableDesign.json / - 表结构设计文件
 * + flowContext.json / - 流程上下文文件
 * + apis/ - API相关文件夹， 一个接口一个文件
 * + pages/ - 页面相关文件夹， 一个页面一个文件
 * + flows/ - 流程相关文件夹， 一个流程一个文件
 * resources.json / - 数据与服务定义文件
 * checkRules.json / - 校验规则文件
 * roleFormulas.json/ - 权限表达式文件
 * dictionaries / - 字典相关文件夹，一个数据字典一个文件
 * tableStructs / - 表结构相关文件夹，一个表结构一个文件
 * files/ - 静态文件相关文件
 * + fileFolders.json / - 文件夹信息列表
 * + fileList.json / - 文件信息列表
 * + folder / - 文件夹 用于存放文件
 */
@Slf4j
@Service
@Transactional
public class ApplicationVersionManagerImpl implements ApplicationVersionManager {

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
    //用户发布表结构
    @Autowired
    private TableStructManager tableStructManager;
    //用于发布流程
    @Autowired
    private FlowDefine flowDefine;

    @Autowired
    private ApplicationProperties applicationProperties;

    @Autowired
    private FileStore fileStore;

    @Autowired
    private FileStoreInfoDao fileStoreInfoDao;

    @Autowired
    private FileInfoDao fileInfoDao;
    @Autowired
    private FileInfoOpt fileInfoOpt;
    @Autowired
    private PageDefineManager pageDefineManager;
    @Autowired
    private OptApiInfoManager optApiInfoManager;
    @Autowired
    private PageDraftDao pageDraftDao;
    @Autowired
    private OptApiDraftDao optApiDraftDao;
    @Autowired
    private FlowInfoDao flowInfoDao;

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
        Files.writeString(Path.of(filePath), jsonContent, StandardCharsets.UTF_8);
    }

    private void saveStringToFile(String str, String filePath) throws IOException {
        if (StringUtils.isBlank(str)) return;
        Files.writeString(Path.of(filePath), str, StandardCharsets.UTF_8);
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
        ApplicationInfo applicationInfo = appData.getLeft();
        if (applicationInfo == null) {
            throw new ObjectException("应用不存在: " + appId);
        }
        String repPath = buildTempRepoPath(applicationInfo);
        try {
            saveJsonToFile(appData.getLeft(), repPath + File.separator + "application.json");
            // 4. 导出资源信息
            JSONObject resourceData = exchangeManager.exportResourceInfo(appId);
            saveJsonToFile(resourceData, repPath + File.separator + "resources.json");
            // 5. 导出数据字典
            JSONArray dictionaries = exchangeManager.exportDataDictionary(appId);
            for (Object obj : dictionaries) {
                if (obj instanceof JSONObject dictJson) {
                    String catalogCode = dictJson.getString("catalogCode");
                    String filePath = repPath + File.separator + "dictionaries" + File.separator + catalogCode + ".json";
                    saveJsonToFile(dictJson, filePath);
                }
            }
            // 6. 导出数据校验规则
            JSONArray checkRules = exchangeManager.exportDataCheckRules(applicationInfo.getTopUnit());
            saveJsonToFile(checkRules, repPath + File.separator + "checkRules.json");

            // 7. 导出权限表达式
            JSONArray roleFormulas = exchangeManager.exportRoleFormulas(applicationInfo.getTopUnit());
            saveJsonToFile(roleFormulas, repPath + File.separator + "roleFormulas.json");

            // 8-1. 导出模块信息
            List<ModuleInfo> modules = appData.getRight();
            saveStringToFile(JSON.toJSONString(modules,
                            JsonExcludeFieldsFilters.create(ModuleInfo.class,
                                    "requirementDesc", "tableDesignJson"),
                            JSONWriter.Feature.PrettyFormat),
                    repPath + File.separator + "modules.json");
            // 8-2. 获取所有模块并导出模块相关数据
            List<String> tableIds = new ArrayList<>();
            for (ModuleInfo module : modules) {
                // 8.1 导出模块的页面、接口、流程
                exportModuleData(repPath, module, isPublished);
                // 8.2 收集表ID用于导出元数据
                List<String> moduleTableIds = module.extraReferenceTables("TV");
                if (moduleTableIds != null) {
                    tableIds.addAll(moduleTableIds);
                }
            }

            // 9. 导出元数据
            JSONArray metadataArray = exchangeManager.exportMetaData(tableIds);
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
            saveJsonToFile(fileFolders, repPath + File.separator + "files" + File.separator + "fileFolders.json");
            // 10.2 导出文件信息列表
            JSONArray fileList = exchangeManager.exportFileList(appId);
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
                    try (InputStream file = fileInfoOpt.loadFileStream(applicationInfo.getTopUnit(), fileId);) {
                        Files.copy(file, Path.of(targetFilePath),
                                StandardCopyOption.REPLACE_EXISTING);
                        log.debug("复制文件: {} -> {}", fileId, targetFilePath);
                    } catch (IOException e) {
                        log.warn("复制文件失败: {} -> {}", fileId, targetFilePath, e);
                    }
                }
            }

            // 11. 提交到Git仓库
            // 读取repoPath下面所有文件路径放入到List<String>
            List<String> filePaths = new ArrayList<>();
            Path repoPathObj = Path.of(repPath);
            if (Files.exists(repoPathObj)) {
                try (var paths = Files.walk(repoPathObj)) {
                    paths.filter(Files::isRegularFile)
                            .forEach(path -> filePaths.add(path.toString()));
                } catch (IOException e) {
                    log.error("读取目录文件失败: {}", repPath, e);
                    throw new ObjectException("读取目录文件失败: " + e.getMessage(), e);
                }
            }
            String commitMessage = buildCommitMessage(versionLabel, noteInfo);
            JSONObject commitResult = gitRepoManager.createCommit(applicationInfo, filePaths, commitMessage);

            // 12. 保存版本记录
            appVersion.setGitCommitId(commitResult.getString("commitId"));
            appVersion.setCreator(optUser);
            appVersion.setSourceType("L"); // L: locode平台
            appVersion.setVersionType("D"); // D: draft开发版本
            if (appVersion.getCreateTime() == null) {
                appVersion.setCreateTime(DatetimeOpt.currentUtilDate());
            }
            appVersion.setMergeStatus("N"); // N: 未合并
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
            throw new ObjectException("创建版本失败: " + e.getMessage(), e);
        } finally {
            // 处理完成后删除临时目录
            try {
                Path repoPathObj = Path.of(repPath);
                if (Files.exists(repoPathObj)) {
                    String compressedPath = repoPathObj.getParent().toString() + ".zip";
                    ZipCompressor.compress(compressedPath, repPath);
                    FileInfo fileInfo = new FileInfo();
                    fileInfo.setFileName(compressedPath);
                    fileInfo.setFileType("zip");
                    fileInfo.setLibraryId("backup");
                    fileInfo.setFileOwner("system");
                    try (InputStream in = Files.newInputStream(Paths.get(compressedPath))) {
                        String fileId = fileInfoOpt.saveFile(fileInfo, in);
                        appVersion.setBackupFilePath(fileId);
                    }
                    FileSystemOpt.deleteDirect(repPath);
                    log.debug("已删除临时目录: {}", repPath);
                }
            } catch (Exception e) {
                log.warn("删除临时目录失败: {}", repPath, e);
            }
            applicationVersionDao.saveNewObject(appVersion);
        }
    }

    @Override
    public JSONObject createVersionFromDraft(ApplicationVersion appVersion) throws Exception {
        return createApplicationVersion(appVersion, false);
    }

    //2. 从运行环境 创建版本
    @Override
    public JSONObject createVersionFromPublished(ApplicationVersion appVersion) throws Exception {
        return createApplicationVersion(appVersion, true);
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
            throw new ObjectException("应用不存在: " + applicationId);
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
            throw new ObjectException("Git同步失败: " + e.getMessage(), e);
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
            throw new ObjectException("应用不存在: " + applicationId);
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
            appVersion.setVersionType("D"); // D: draft开发版本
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
            throw new ObjectException("从Git拉取版本失败: " + e.getMessage(), e);
        }
    }

//5. 从文件版本导入开发环境；只是从repo目录导入最新的文件

    /**
     * 5. 导入版本到开发环境 - 从指定版本导入数据到开发环境（草稿）
     */
    @Override
    public void importVersionToDraft(String applicationId, String versionId, String optUser) {
        ApplicationInfo applicationInfo = applicationInfoDao.getObjectById(applicationId);
        if (applicationInfo == null) {
            throw new ObjectException("应用不存在: " + applicationId);
        }

        try {
            // 如果versionId不为空，需要先检出对应的Git提交
            if (StringUtils.isNotBlank(versionId)) {
                ApplicationVersion version = applicationVersionDao.getObjectById(versionId);
                if (version == null) {
                    throw new ObjectException("版本不存在: " + versionId);
                }
                if (!version.getApplicationId().equals(applicationId)) {
                    throw new ObjectException("版本与应用不匹配");
                }
                // 如果是Git版本，需要先检出对应的提交
                if (StringUtils.isNotBlank(version.getGitCommitId())) {
                    // 调用GitRepoManager检出指定提交
                    gitRepoManager.checkoutCommit(applicationInfo, version.getGitCommitId());
                }
            }
            // versionId为空时，直接使用本地仓库的当前状态，不进行任何checkout操作

            String localRepoPath = gitRepoManager.buildLocalRepoPath(applicationInfo);
            String topUnit = applicationInfo.getTopUnit();

            // 收集所有主键映射关系
            Map<String, String> moduleIdMap = new HashMap<>();
            Map<String, String> pageIdMap = new HashMap<>();
            Map<String, String> apiIdMap = new HashMap<>();
            Map<String, String> flowCodeMap = new HashMap<>();

            // 导入应用信息
            File appJsonFile = new File(localRepoPath, "application.json");
            if (appJsonFile.exists()) {
                String appJsonContent = Files.readString(appJsonFile.toPath());
                JSONObject appJson = new JSONObject();
                appJson.put("applicationInfo", JSON.parseObject(appJsonContent));
                // 读取模块信息并加入到 JSON 中
                File modulesJsonFile = new File(localRepoPath, "modules.json");
                if (modulesJsonFile.exists()) {
                    String modulesJsonContent = Files.readString(modulesJsonFile.toPath());
                    JSONArray modulesArray = JSON.parseArray(modulesJsonContent);
                    appJson.put("modules", modulesArray);
                }
                // 使用ExchangeManager导入应用信息，获取模块ID映射
                Map<String, String> returnedModuleIdMap = exchangeManager.importApplicationInfo(topUnit, applicationId, appJson, optUser);
                if (returnedModuleIdMap != null) {
                    moduleIdMap.putAll(returnedModuleIdMap);
                }
            }

            // 导入数据字典
            File dictionariesDir = new File(localRepoPath, "dictionaries");
            if (dictionariesDir.exists() && dictionariesDir.isDirectory()) {
                File[] dictFiles = dictionariesDir.listFiles((dir, name) -> name.endsWith(".json"));
                if (dictFiles != null) {
                    for (File dictFile : dictFiles) {
                        String dictJsonContent = Files.readString(dictFile.toPath());
                        JSONObject dictJson = JSON.parseObject(dictJsonContent);
                        exchangeManager.importDataDictionary(topUnit, applicationId, dictJson, optUser);
                    }
                }
            }

            // 导入模块数据（页面、接口、流程）
            File modulesDir = new File(localRepoPath, "modules");
            if (modulesDir.exists() && modulesDir.isDirectory()) {
                File[] moduleDirs = modulesDir.listFiles(File::isDirectory);
                if (moduleDirs != null) {
                    for (File moduleDir : moduleDirs) {
                        // 收集页面文件并批量导入
                        File pagesDir = new File(moduleDir, "pages");
                        if (pagesDir.exists() && pagesDir.isDirectory()) {
                            File[] pageFiles = pagesDir.listFiles((dir, name) -> name.endsWith(".json"));
                            if (pageFiles != null) {
                                JSONArray pageArray = new JSONArray();
                                for (File pageFile : pageFiles) {
                                    String pageJsonContent = Files.readString(pageFile.toPath());
                                    JSONObject pageJson = JSON.parseObject(pageJsonContent);
                                    // 先替换模块ID
                                    String oldModuleId = pageJson.getString("moduleId");
                                    if (moduleIdMap.containsKey(oldModuleId)) {
                                        pageJson.put("moduleId", moduleIdMap.get(oldModuleId));
                                    }
                                    pageArray.add(pageJson);
                                }
                                if (!pageArray.isEmpty()) {
                                    Map<String, String> returnedPageIdMap = exchangeManager.importPageDrafts(topUnit, applicationId, pageArray, optUser);
                                    if (returnedPageIdMap != null) {
                                        pageIdMap.putAll(returnedPageIdMap);
                                    }
                                }
                            }
                        }

                        // 收集接口文件并批量导入
                        File apisDir = new File(moduleDir, "apis");
                        if (apisDir.exists() && apisDir.isDirectory()) {
                            File[] apiFiles = apisDir.listFiles((dir, name) -> name.endsWith(".json"));
                            if (apiFiles != null) {
                                JSONArray apiArray = new JSONArray();
                                for (File apiFile : apiFiles) {
                                    String apiJsonContent = Files.readString(apiFile.toPath());
                                    JSONObject apiJson = JSON.parseObject(apiJsonContent);
                                    // 先替换模块ID
                                    String oldModuleId = apiJson.getString("moduleId");
                                    if (moduleIdMap.containsKey(oldModuleId)) {
                                        apiJson.put("moduleId", moduleIdMap.get(oldModuleId));
                                    }
                                    apiArray.add(apiJson);
                                }
                                if (!apiArray.isEmpty()) {
                                    Map<String, String> returnedApiIdMap = exchangeManager.importOptApiDrafts(topUnit, applicationId, apiArray, optUser);
                                    if (returnedApiIdMap != null) {
                                        apiIdMap.putAll(returnedApiIdMap);
                                    }
                                }
                            }
                        }

                        // 收集流程文件并批量导入
                        File flowsDir = new File(moduleDir, "flows");
                        if (flowsDir.exists() && flowsDir.isDirectory()) {
                            File[] flowFiles = flowsDir.listFiles((dir, name) -> name.endsWith(".json"));
                            if (flowFiles != null) {
                                JSONArray flowArray = new JSONArray();
                                for (File flowFile : flowFiles) {
                                    String flowJsonContent = Files.readString(flowFile.toPath());
                                    JSONObject flowJson = JSON.parseObject(flowJsonContent);
                                    // 先替换模块ID
                                    String oldModuleId = flowJson.getString("moduleId");
                                    if (moduleIdMap.containsKey(oldModuleId)) {
                                        flowJson.put("moduleId", moduleIdMap.get(oldModuleId));
                                    }
                                    flowArray.add(flowJson);
                                }
                                if (!flowArray.isEmpty()) {
                                    Map<String, String> returnedFlowCodeMap = exchangeManager.importFlowDefines(topUnit, applicationId, flowArray, optUser);
                                    if (returnedFlowCodeMap != null) {
                                        flowCodeMap.putAll(returnedFlowCodeMap);
                                    }
                                }
                            }
                        }
                    }
                }
            }

            // 根据收集的主键映射关系，更新页面、接口、流程中的JSON对象
            updateJsonFieldsWithIdMapping(applicationId, pageIdMap, apiIdMap, flowCodeMap, optUser);

            log.info("导入版本到开发环境成功 - applicationId: {}, versionId: {}, user: {}",
                    applicationId, StringUtils.isNotBlank(versionId) ? versionId : "(本地仓库)", optUser);

        } catch (Exception e) {
            log.error("导入版本到开发环境失败 - applicationId: {}, versionId: {}, user: {}",
                    applicationId, StringUtils.isNotBlank(versionId) ? versionId : "(本地仓库)", optUser, e);
            throw new ObjectException("导入版本到开发环境失败: " + e.getMessage(), e);
        }
    }

    /**
     * 根据主键映射关系，更新页面、接口、流程中的JSON对象
     *
     * @param applicationId 应用ID
     * @param pageIdMap     页面ID映射关系（旧ID -> 新ID）
     * @param apiIdMap      接口ID映射关系（旧ID -> 新ID）
     * @param flowCodeMap   流程代码映射关系（旧代码 -> 新代码）
     * @param optUser       操作人
     */
    private void updateJsonFieldsWithIdMapping(String applicationId,
                                               Map<String, String> pageIdMap,
                                               Map<String, String> apiIdMap,
                                               Map<String, String> flowCodeMap,
                                               String optUser) {
        if (pageIdMap.isEmpty() && apiIdMap.isEmpty() && flowCodeMap.isEmpty()) {
            return;
        }

        try {
            // 更新页面中的JSON字段（pageDefinition, dataStructure）
            updatePageJsonFields(applicationId, pageIdMap, apiIdMap, flowCodeMap, optUser);

            // 更新接口中的JSON字段（dataOptDescJson, extProps, schemaProps）
            updateApiJsonFields(applicationId, pageIdMap, apiIdMap, flowCodeMap, optUser);

            // 更新流程中的JSON字段（flowJsonDesc）
            updateFlowJsonFields(applicationId, pageIdMap, apiIdMap, flowCodeMap, optUser);

            log.info("更新JSON字段成功 - applicationId: {}, pageIdMapSize: {}, apiIdMapSize: {}, flowCodeMapSize: {}",
                    applicationId, pageIdMap.size(), apiIdMap.size(), flowCodeMap.size());

        } catch (Exception e) {
            log.error("更新JSON字段失败 - applicationId: {}", applicationId, e);
            throw new ObjectException("更新JSON字段失败: " + e.getMessage(), e);
        }
    }

    /**
     * 更新页面中的JSON字段
     */
    private void updatePageJsonFields(String applicationId,
                                      Map<String, String> pageIdMap,
                                      Map<String, String> apiIdMap,
                                      Map<String, String> flowCodeMap,
                                      String optUser) {
        if (pageIdMap.isEmpty() && apiIdMap.isEmpty() && flowCodeMap.isEmpty()) {
            return;
        }

        // 查询所有需要更新的页面
        List<PageDraft> pages = pageDraftDao.listObjectsByProperties(
                Collections.singletonMap("applicationId", applicationId));
        if (pages == null || pages.isEmpty()) {
            return;
        }

        for (PageDraft page : pages) {
            boolean needUpdate = false;

            // 更新 pageDefinition 字段
            if (StringUtils.isNotBlank(page.getPageDefinition())) {
                String updatedPageDef = replaceIdsInJsonString(page.getPageDefinition(), pageIdMap, apiIdMap, flowCodeMap);
                if (!page.getPageDefinition().equals(updatedPageDef)) {
                    page.setPageDefinition(updatedPageDef);
                    needUpdate = true;
                }
            }

            // 更新 dataStructure 字段
            if (StringUtils.isNotBlank(page.getDataStructure())) {
                String updatedDataStruct = replaceIdsInJsonString(page.getDataStructure(), pageIdMap, apiIdMap, flowCodeMap);
                if (!page.getDataStructure().equals(updatedDataStruct)) {
                    page.setDataStructure(updatedDataStruct);
                    needUpdate = true;
                }
            }

            // 更新 appPageDefinition 字段
            if (StringUtils.isNotBlank(page.getAppPageDefinition())) {
                String updatedAppPageDef = replaceIdsInJsonString(page.getAppPageDefinition(), pageIdMap, apiIdMap, flowCodeMap);
                if (!page.getAppPageDefinition().equals(updatedAppPageDef)) {
                    page.setAppPageDefinition(updatedAppPageDef);
                    needUpdate = true;
                }
            }

            if (needUpdate) {
                page.setLastUpdator(optUser);
                page.setLastUpdateTime(DatetimeOpt.currentUtilDate());
                pageDraftDao.updateObject(page);
            }
        }
    }

    /**
     * 更新接口中的JSON字段
     */
    private void updateApiJsonFields(String applicationId,
                                     Map<String, String> pageIdMap,
                                     Map<String, String> apiIdMap,
                                     Map<String, String> flowCodeMap,
                                     String optUser) {
        if (pageIdMap.isEmpty() && apiIdMap.isEmpty() && flowCodeMap.isEmpty()) {
            return;
        }

        // 查询所有需要更新的接口
        List<OptApiDraft> apis = optApiDraftDao.listObjectsByProperties(
                Collections.singletonMap("applicationId", applicationId));
        if (apis == null || apis.isEmpty()) {
            return;
        }

        for (OptApiDraft api : apis) {
            boolean needUpdate = false;

            // 更新 dataOptDescJson 字段
            if (api.getDataOptDescJson() != null) {
                JSONObject updatedDataOptDesc = replaceIdsInJsonObject(api.getDataOptDescJson(), pageIdMap, apiIdMap, flowCodeMap);
                if (!api.getDataOptDescJson().equals(updatedDataOptDesc)) {
                    api.setDataOptDescJson(updatedDataOptDesc);
                    needUpdate = true;
                }
            }

            // 更新 extProps 字段
            if (api.getExtProps() != null) {
                JSONObject updatedExtProps = replaceIdsInJsonObject(api.getExtProps(), pageIdMap, apiIdMap, flowCodeMap);
                if (!api.getExtProps().equals(updatedExtProps)) {
                    api.setExtProps(updatedExtProps);
                    needUpdate = true;
                }
            }

            // 更新 schemaProps 字段
            if (api.getSchemaProps() != null) {
                JSONObject updatedSchemaProps = replaceIdsInJsonObject(api.getSchemaProps(), pageIdMap, apiIdMap, flowCodeMap);
                if (!api.getSchemaProps().equals(updatedSchemaProps)) {
                    api.setSchemaProps(updatedSchemaProps);
                    needUpdate = true;
                }
            }

            if (needUpdate) {
                api.setLastUpdator(optUser);
                api.setLastUpdateTime(DatetimeOpt.currentUtilDate());
                optApiDraftDao.updateObject(api);
            }
        }
    }

    /**
     * 更新流程中的JSON字段
     */
    private void updateFlowJsonFields(String applicationId,
                                      Map<String, String> pageIdMap,
                                      Map<String, String> apiIdMap,
                                      Map<String, String> flowCodeMap,
                                      String optUser) {
        if (pageIdMap.isEmpty() && apiIdMap.isEmpty() && flowCodeMap.isEmpty()) {
            return;
        }

        // 查询所有需要更新的流程（草稿版本 flowVersion=0）
        Map<String, Object> filterParams = new HashMap<>();
        filterParams.put("applicationId", applicationId);
        filterParams.put("flowVersion", 0);

        List<FlowInfo> flows = flowInfoDao.listObjectsByProperties(filterParams);
        if (flows == null || flows.isEmpty()) {
            return;
        }

        for (FlowInfo flow : flows) {
            boolean needUpdate = false;

            // 更新 flowJsonDesc 字段
            if (flow.getFlowJsonDesc() != null) {
                JSONObject updatedFlowJsonDesc = replaceIdsInJsonObject(flow.getFlowJsonDesc(), pageIdMap, apiIdMap, flowCodeMap);
                if (!flow.getFlowJsonDesc().equals(updatedFlowJsonDesc)) {
                    flow.setFlowJsonDesc(updatedFlowJsonDesc);
                    needUpdate = true;
                }
            }

            // 更新 expireCallApi 字段（可能包含旧的API ID）
            if (StringUtils.isNotBlank(flow.getExpireCallApi())) {
                String updatedExpireCallApi = flow.getExpireCallApi();
                for (Map.Entry<String, String> entry : apiIdMap.entrySet()) {
                    updatedExpireCallApi = updatedExpireCallApi.replace(entry.getKey(), entry.getValue());
                }
                if (!flow.getExpireCallApi().equals(updatedExpireCallApi)) {
                    flow.setExpireCallApi(updatedExpireCallApi);
                    needUpdate = true;
                }
            }

            if (needUpdate) {
                flow.setLastUpdator(optUser);
                flow.setLastUpdateTime(DatetimeOpt.currentUtilDate());
                flowInfoDao.updateObject(flow);
            }
        }
    }

    /**
     * 在JSON字符串中替换ID引用
     */
    private String replaceIdsInJsonString(String jsonStr,
                                          Map<String, String> pageIdMap,
                                          Map<String, String> apiIdMap,
                                          Map<String, String> flowCodeMap) {
        if (StringUtils.isBlank(jsonStr)) {
            return jsonStr;
        }
        try {
            JSONObject jsonObject = JSON.parseObject(jsonStr);
            JSONObject replacedJsonObject = replaceIdsInJsonObject(jsonObject, pageIdMap, apiIdMap, flowCodeMap);
            return replacedJsonObject.toJSONString();
        } catch (Exception e) {
            log.warn("解析JSON字符串失败: {}", jsonStr, e);
            return jsonStr;
        }
    }

    /**
     * 递归在JSONObject中替换ID引用
     */
    private JSONObject replaceIdsInJsonObject(JSONObject jsonObject,
                                              Map<String, String> pageIdMap,
                                              Map<String, String> apiIdMap,
                                              Map<String, String> flowCodeMap) {
        if (jsonObject == null) {
            return null;
        }

        JSONObject result = new JSONObject();
        for (String key : jsonObject.keySet()) {
            Object value = jsonObject.get(key);
            Object replacedValue = replaceIdsInJsonValue(value, pageIdMap, apiIdMap, flowCodeMap);
            result.put(key, replacedValue);
        }
        return result;
    }

    /**
     * 递归在JSON值中替换ID引用
     */
    private Object replaceIdsInJsonValue(Object value,
                                         Map<String, String> pageIdMap,
                                         Map<String, String> apiIdMap,
                                         Map<String, String> flowCodeMap) {
        if (value == null) {
            return null;
        }

        if (value instanceof String) {
            String strValue = StringBaseOpt.castObjectToString(value);
            // 替换页面ID
            for (Map.Entry<String, String> entry : pageIdMap.entrySet()) {
                if (strValue.contains(entry.getKey())) {
                    strValue = strValue.replace(entry.getKey(), entry.getValue());
                }
            }
            // 替换接口ID
            for (Map.Entry<String, String> entry : apiIdMap.entrySet()) {
                if (strValue.contains(entry.getKey())) {
                    strValue = strValue.replace(entry.getKey(), entry.getValue());
                }
            }
            // 替换流程代码
            for (Map.Entry<String, String> entry : flowCodeMap.entrySet()) {
                if (strValue.contains(entry.getKey())) {
                    strValue = strValue.replace(entry.getKey(), entry.getValue());
                }
            }
            return strValue;
        }

        if (value instanceof JSONObject) {
            return replaceIdsInJsonObject((JSONObject) value, pageIdMap, apiIdMap, flowCodeMap);
        }

        if (value instanceof JSONArray) {
            JSONArray resultArray = new JSONArray();
            for (Object item : (JSONArray) value) {
                resultArray.add(replaceIdsInJsonValue(item, pageIdMap, apiIdMap, flowCodeMap));
            }
            return resultArray;
        }

        return value;
    }

//6. 从文件版本导入运行环境 : 调用导入到开发环境，然后调用 页面、接口 和 流程的发布操作

    /**
     * 6. 导入版本到运行环境 - 从指定版本导入数据到运行环境（发布）
     */
    @Override
    public void importVersionToPublished(String applicationId, String versionId, String optUser) {
        // 先导入到开发环境
        importVersionToDraft(applicationId, versionId, optUser);

        // 然后发布页面、接口、流程到运行环境
        try {
            ApplicationInfo applicationInfo = applicationInfoDao.getObjectById(applicationId);
            if (applicationInfo == null) {
                throw new ObjectException("应用不存在: " + applicationId);
            }

            List<ModuleInfo> modules = moduleInfoDao.listObjectsByProperties(
                    Collections.singletonMap("applicationId", applicationId));

            for (ModuleInfo module : modules) {
                // 发布页面
                pageDefineManager.publishPageDraft(module.getModuleId(), optUser);
                // 发布接口
                // exchangeManager.publishApis(module.getModuleId(), optUser);
                // 发布流程
                // flowDefine.publishFlows(module.getModuleId(), optUser);
            }

            log.info("导入版本到运行环境成功 - applicationId: {}, versionId: {}, user: {}",
                    applicationId, versionId, optUser);

        } catch (Exception e) {
            log.error("导入版本到运行环境失败 - applicationId: {}, versionId: {}, user: {}",
                    applicationId, versionId, optUser, e);
            throw new ObjectException("导入版本到运行环境失败: " + e.getMessage(), e);
        }
    }

//7. 下载版本，这个没有想好怎么处理，一个想法是在创建版本的时候，在backup目录中创建一个备份文件

    /**
     * 7. 下载版本 - 创建版本的备份文件并返回下载路径
     */
    @Override
    public String downloadVersion(String versionId) {
        ApplicationVersion version = applicationVersionDao.getObjectById(versionId);
        if (version == null) {
            throw new ObjectException("版本不存在: " + versionId);
        }

        try {
            ApplicationInfo applicationInfo = applicationInfoDao.getObjectById(version.getApplicationId());
            if (applicationInfo == null) {
                throw new ObjectException("应用不存在: " + version.getApplicationId());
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
                throw new ObjectException("版本没有可下载的文件");
            }

            // 更新备份文件路径
            version.setBackupFilePath(zipFilePath);
            applicationVersionDao.updateObject(version);

            log.info("下载版本成功 - versionId: {}, filePath: {}", versionId, zipFilePath);

            return zipFilePath;

        } catch (Exception e) {
            log.error("下载版本失败 - versionId: {}", versionId, e);
            throw new ObjectException("下载版本失败: " + e.getMessage(), e);
        }
    }

//8. 上传版本 ，上传zip解压，并提交到本地的git仓库

    /**
     * 8. 上传版本 - 上传ZIP包并导入到本地Git仓库
     */
    @Override
    public JSONObject uploadVersion(String applicationId, String zipFilePath, String versionLabel,
                                    String noteInfo, String optUser) {
        ApplicationInfo applicationInfo = applicationInfoDao.getObjectById(applicationId);
        if (applicationInfo == null) {
            throw new ObjectException("应用不存在: " + applicationId);
        }

        String tempDir = null;
        try {
            // 验证ZIP文件
            File zipFile = new File(zipFilePath);
            if (!zipFile.exists() || !zipFile.getName().endsWith(".zip")) {
                throw new ObjectException("ZIP文件不存在或格式错误: " + zipFilePath);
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
                            throw new ObjectException("解压文件失败: 非法路径 " + entry.getName());
                        }
                        File entryFile = entryPath.toFile();
                        if (entry.isDirectory()) {
                            boolean created = entryFile.mkdirs();
                            if (!created) {
                                log.error("无法创建目录: {}", entryFile.getAbsolutePath());
                                throw new IOException("无法创建目录: " + entryFile.getAbsolutePath());
                            }
                        } else {
                            File parent = entryFile.getParentFile();
                            if (parent != null && !parent.exists()) {
                                boolean created = parent.mkdirs();
                                if (!created) {
                                    log.error("无法创建目录: {}", parent.getAbsolutePath());
                                    throw new IOException("无法创建目录: " + parent.getAbsolutePath());
                                }
                            }
                            try (InputStream is = zip.getInputStream(entry)) {
                                Files.copy(is, entryFile.toPath());
                            }
                        }
                    } catch (IOException e) {
                        throw new ObjectException("解压文件失败: " + entry.getName(), e);
                    }
                });
            }

            // 验证文件结构
            File appJsonFile = new File(tempDir, "application.json");
            if (!appJsonFile.exists()) {
                throw new ObjectException("上传的ZIP文件缺少application.json");
            }

            // 收集所有文件路径
            List<String> filePaths = new ArrayList<>();
            Path tempDirPath = Path.of(tempDir);
            try (var paths = Files.walk(tempDirPath)) {
                paths.filter(Files::isRegularFile)
                        .forEach(path -> filePaths.add(path.toString()));
            }

            // 提交到Git仓库
            String commitMessage = buildCommitMessage(versionLabel, noteInfo + " (上传版本)");
            JSONObject commitResult = gitRepoManager.createCommit(applicationInfo, filePaths, commitMessage);

            // 创建版本记录
            ApplicationVersion appVersion = new ApplicationVersion();
            appVersion.setApplicationId(applicationId);
            appVersion.setVersionLabel(versionLabel);
            appVersion.setNoteInfo(noteInfo);
            appVersion.setCreator(optUser);
            appVersion.setSourceType("L"); // L: locode平台
            appVersion.setVersionType("D"); // D: draft开发版本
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
            throw new ObjectException("上传版本失败: " + e.getMessage(), e);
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

    /**
     * 9. 删除版本 - 删除版本记录和备份文件
     */
    @Override
    public void deleteVersion(String versionId, String optUser) {
        ApplicationVersion version = applicationVersionDao.getObjectById(versionId);
        if (version == null) {
            throw new ObjectException("版本不存在: " + versionId);
        }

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
            applicationVersionDao.deleteObjectById(versionId);

            log.info("删除版本成功 - versionId: {}, user: {}", versionId, optUser);

        } catch (Exception e) {
            log.error("删除版本失败 - versionId: {}, user: {}", versionId, optUser, e);
            throw new ObjectException("删除版本失败: " + e.getMessage(), e);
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
     * 创建临时目录
     */
    private String buildTempRepoPath(ApplicationInfo applicationInfo) {
        String tempBaseDir = SystemTempFileUtils.getTempDirectory();
        String tempDir = tempBaseDir + File.separator + "ver_" + applicationInfo.getApplicationId() + "_" +
                DatetimeOpt.currentUtilDate().getTime();
        FileSystemOpt.createDirect(tempDir);
        return tempDir;
    }


    /**
     * 导出模块数据（页面、接口、流程）
     */
    private void exportModuleData(String tempDir, ModuleInfo moduleInfo, boolean isPublished) throws Exception {
        String moduleId = moduleInfo.getModuleId();
        String modulesDir = tempDir + File.separator + "modules" + File.separator + moduleId;
        FileSystemOpt.createDirect(modulesDir);

        saveStringToFile(moduleInfo.getRequirementDesc(), modulesDir + File.separator + "requirement.md");
        saveJsonToFile(moduleInfo.getTableDesignJson(), modulesDir + File.separator + "tableDesign.json");
        // 导出流程上下文
        JSONObject flowContext = exchangeManager.exportFlowContextDefines(moduleId);
        if (flowContext != null && !flowContext.isEmpty()) {
            saveJsonToFile(flowContext, modulesDir + File.separator + "flowContext.json");
        }
        // 导出页面草稿
        JSONArray pageDrafts = isPublished ? exchangeManager.exportPageDefinesByModule(moduleId) :
                exchangeManager.exportPageDraftsByModule(moduleId);
        if (pageDrafts != null && !pageDrafts.isEmpty()) {
            for (Object obj : pageDrafts) {
                if (obj instanceof JSONObject pageJson) {
                    String pageId = pageJson.getString("pageId");
                    String fileName = pageId + ".json";
                    saveJsonToFile(pageJson, modulesDir + File.separator + "pages" + File.separator + fileName);
                }
            }
        }

        // 导出接口草稿
        JSONArray apiDrafts = isPublished ? exchangeManager.exportOptApiInfosByModule(moduleId) :
                exchangeManager.exportOptApiDraftsByModule(moduleId);
        if (apiDrafts != null && !apiDrafts.isEmpty()) {
            for (Object obj : apiDrafts) {
                if (obj instanceof JSONObject apiJson) {
                    String apiId = apiJson.getString("optApiId");
                    String fileName = apiId + ".json";
                    saveJsonToFile(apiJson, modulesDir + File.separator + "apis" + File.separator + fileName);
                }
            }
        }
        // 导出流程草稿
        JSONArray flowDrafts = isPublished ? exchangeManager.exportFlowLastVersion(moduleId) :
                exchangeManager.exportFlowDrafts(moduleId);
        if (flowDrafts != null && !flowDrafts.isEmpty()) {
            for (Object obj : flowDrafts) {
                if (obj instanceof JSONObject flowJson) {
                    String flowCode = flowJson.getString("flowCode");
                    String fileName = flowCode + ".json";
                    saveJsonToFile(flowJson, modulesDir + File.separator + "flows" + File.separator + fileName);
                }
            }
        }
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
                            throw new RuntimeException("复制文件失败: " + e.getMessage(), e);
                        }
                    });
        }
    }


}
