package net.locode.platform.application.service.impl;

import com.alibaba.fastjson2.JSON;
import com.alibaba.fastjson2.JSONArray;
import com.alibaba.fastjson2.JSONObject;
import com.alibaba.fastjson2.JSONWriter;
import com.centit.support.algorithm.DatetimeOpt;
import com.centit.support.algorithm.ZipCompressor;
import com.centit.support.common.LeftRightPair;
import com.centit.support.common.ObjectException;
import com.centit.support.database.utils.PageDesc;
import com.centit.support.file.FileSystemOpt;
import lombok.extern.slf4j.Slf4j;
import net.locode.platform.application.dao.ApplicationInfoDao;
import net.locode.platform.application.dao.ApplicationVersionDao;
import net.locode.platform.application.dao.ModuleInfoDao;
import net.locode.platform.application.po.ApplicationInfo;
import net.locode.platform.application.po.ApplicationVersion;
import net.locode.platform.application.po.ModuleInfo;
import net.locode.platform.application.service.ApplicationVersionManager;
import net.locode.platform.config.ApplicationProperties;
import net.locode.platform.dde.service.OptApiInfoManager;
import net.locode.platform.file.dao.FileInfoDao;
import net.locode.platform.file.dao.FileStoreInfoDao;
import net.locode.platform.file.po.FileInfo;
import net.locode.platform.file.service.FileInfoOpt;
import net.locode.platform.file.service.FileStore;
import net.locode.platform.file.utils.SystemTempFileUtils;
import net.locode.platform.page.service.PageDefineManager;
import net.locode.platform.resource.service.TableStructManager;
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
import java.util.ArrayList;
import java.util.Comparator;
import java.util.Date;
import java.util.HashMap;
import java.util.List;
import java.util.Map;

/**
 * repo中的目录结构
 * application.json / - 应用信息文件
 * modules/ - 应用相关文件夹
 * + [modules]/ - 模块相关文件 模块ID为目录名，每个模块一个文件夹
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
        String repPath = buildLocalRepoPath(applicationInfo);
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

            // 8. 获取所有模块并导出模块相关数据
            List<String> tableIds = new ArrayList<>();
            for (ModuleInfo module : appData.getRight()) {
                // 8.1 导出模块的页面、接口、流程
                exportModuleData(repPath, module.getModuleId(), isPublished);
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
                    String targetFilePath = targetDir + File.separator + fileMd5+".dat";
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
                    String fileId = fileInfoOpt.saveFile(fileInfo, Files.newInputStream(Paths.get(compressedPath)));
                    appVersion.setBackupFilePath(fileId);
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

//4. 从git获取版本，从远程git仓库push到本地

    /**
     * 4. 从Git拉取版本 - 从远程Git仓库拉取最新版本到本地并创建版本记录
     */
    @Override
    public JSONObject pullVersionFromGit(String applicationId, String versionLabel, String noteInfo, String optUser) {
        ApplicationInfo applicationInfo = applicationInfoDao.getObjectById(applicationId);
        if (applicationInfo == null) {
            throw new ObjectException("应用不存在: " + applicationId);
        }

        try {
            // 这里简化处理：由于GitRepoManager没有单独的pull方法，
            // 我们通过推送来触发拉取（pushToRemote内部会先pull）
            // 实际使用中可能需要在GitRepoManager中添加单独的pull方法
            String syncResult = gitRepoManager.pushToRemote(applicationInfo);

            // 创建版本记录
            ApplicationVersion appVersion = new ApplicationVersion();
            appVersion.setApplicationId(applicationId);
            appVersion.setVersionLabel(versionLabel);
            appVersion.setNoteInfo(noteInfo + " (从Git拉取)");
            appVersion.setCreator(optUser);
            appVersion.setSourceType("G"); // G: git仓库
            appVersion.setVersionType("D"); // D: draft开发版本
            appVersion.setCreateTime(DatetimeOpt.currentUtilDate());
            appVersion.setMergeStatus("N"); // N: 未合并

            // 获取最新的commit ID
            String repoInfo = gitRepoManager.getLocalRepositoryInfo(applicationInfo, 1);
            // 从repoInfo中解析commitId（这里简化处理）
            // 实际应该解析JSON获取commitId
            appVersion.setGitCommitId("pulled_from_remote");

            applicationVersionDao.saveNewObject(appVersion);

            JSONObject result = new JSONObject();
            result.put("success", true);
            result.put("message", "从Git拉取成功");
            result.put("appVersionId", appVersion.getAppVersionId());
            result.put("versionLabel", versionLabel);
            result.put("syncResult", syncResult);

            log.info("从Git拉取版本成功 - applicationId: {}, versionLabel: {}, user: {}",
                    applicationId, versionLabel, optUser);

            return result;
        } catch (Exception e) {
            log.error("从Git拉取版本失败 - applicationId: {}, user: {}", applicationId, optUser, e);
            throw new ObjectException("从Git拉取版本失败: " + e.getMessage(), e);
        }
    }

//5. 从文件版本导入开发环境；只是从repo目录导入最新的文件

    /**
     * 5. 导入版本到开发环境 - 从指定版本导入数据到开发环境（草稿）
     */
    @Override
    public void importVersionToDraft(String applicationId, String versionId, String optUser) {
        ApplicationVersion version = applicationVersionDao.getObjectById(versionId);
        if (version == null) {
            throw new ObjectException("版本不存在: " + versionId);
        }
        if (!version.getApplicationId().equals(applicationId)) {
            throw new ObjectException("版本与应用不匹配");
        }

        ApplicationInfo applicationInfo = applicationInfoDao.getObjectById(applicationId);
        if (applicationInfo == null) {
            throw new ObjectException("应用不存在: " + applicationId);
        }

        try {
            // 如果是Git版本，需要先检出对应的提交
            if (StringUtils.isNotBlank(version.getGitCommitId()) && !"G".equals(version.getSourceType())) {
                // TODO: 调用GitRepoManager检出指定提交
                // 目前简化处理，假设文件已经在正确位置
            }

            String localRepoPath = buildLocalRepoPath(applicationInfo);

            // 导入应用信息
            File appJsonFile = new File(localRepoPath, "application.json");
            if (appJsonFile.exists()) {
                String appJsonContent = Files.readString(appJsonFile.toPath());
                JSONObject appJson = JSON.parseObject(appJsonContent);
                // 使用ExchangeManager导入应用信息
                exchangeManager.importApplicationInfo(applicationInfo.getTopUnit(), applicationId, appJson, optUser);
            }


            // 导入数据字典
            File dictionariesDir = new File(localRepoPath, "dictionaries");
            if (dictionariesDir.exists() && dictionariesDir.isDirectory()) {
                File[] dictFiles = dictionariesDir.listFiles((dir, name) -> name.endsWith(".json"));
                if (dictFiles != null) {
                    for (File dictFile : dictFiles) {
                        String dictJsonContent = Files.readString(dictFile.toPath());
                        JSONObject dictJson = JSON.parseObject(dictJsonContent);
                        exchangeManager.importDataDictionary(applicationInfo.getTopUnit(), applicationId, dictJson, optUser);
                    }
                }
            }

            // 导入模块数据（页面、接口、流程）
            File modulesDir = new File(localRepoPath, "modules");
            if (modulesDir.exists() && modulesDir.isDirectory()) {
                File[] moduleDirs = modulesDir.listFiles(File::isDirectory);
                if (moduleDirs != null) {
                    for (File moduleDir : moduleDirs) {
                        // 导入页面草稿
                        File pagesDir = new File(moduleDir, "pages");
                        if (pagesDir.exists() && pagesDir.isDirectory()) {
                            File[] pageFiles = pagesDir.listFiles((dir, name) -> name.endsWith(".json"));
                            if (pageFiles != null) {
                                for (File pageFile : pageFiles) {
                                    String pageJsonContent = Files.readString(pageFile.toPath());
                                    JSONObject pageJson = JSON.parseObject(pageJsonContent);
                                    exchangeManager.importPageDraft(applicationInfo.getTopUnit(), applicationId, pageJson, optUser);
                                }
                            }
                        }

                        // 导入接口草稿
                        File apisDir = new File(moduleDir, "apis");
                        if (apisDir.exists() && apisDir.isDirectory()) {
                            File[] apiFiles = apisDir.listFiles((dir, name) -> name.endsWith(".json"));
                            if (apiFiles != null) {
                                for (File apiFile : apiFiles) {
                                    String apiJsonContent = Files.readString(apiFile.toPath());
                                    JSONObject apiJson = JSON.parseObject(apiJsonContent);
                                    exchangeManager.importOptApiDraft(applicationInfo.getTopUnit(), applicationId, apiJson, optUser);
                                }
                            }
                        }

                        // 导入流程草稿
                        File flowsDir = new File(moduleDir, "flows");
                        if (flowsDir.exists() && flowsDir.isDirectory()) {
                            File[] flowFiles = flowsDir.listFiles((dir, name) -> name.endsWith(".json"));
                            if (flowFiles != null) {
                                for (File flowFile : flowFiles) {
                                    String flowJsonContent = Files.readString(flowFile.toPath());
                                    JSONObject flowJson = JSON.parseObject(flowJsonContent);
                                    exchangeManager.importFlowDefine(applicationInfo.getTopUnit(), applicationId, flowJson, optUser);
                                }
                            }
                        }
                    }
                }
            }

            log.info("导入版本到开发环境成功 - applicationId: {}, versionId: {}, user: {}",
                    applicationId, versionId, optUser);

        } catch (Exception e) {
            log.error("导入版本到开发环境失败 - applicationId: {}, versionId: {}, user: {}",
                    applicationId, versionId, optUser, e);
            throw new ObjectException("导入版本到开发环境失败: " + e.getMessage(), e);
        }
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
                    java.util.Collections.singletonMap("applicationId", applicationId));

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
                // TODO: 从Git仓库导出版本文件
                // 1. 检出对应提交
                // 2. 复制文件到临时目录
                // 3. 打包成ZIP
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
            java.util.zip.ZipFile zip = new java.util.zip.ZipFile(zipFile);
            String finalTempDir = tempDir;
            zip.stream().forEach(entry -> {
                try {
                    File entryFile = new File(finalTempDir, entry.getName());
                    if (entry.isDirectory()) {
                        entryFile.mkdirs();
                    } else {
                        entryFile.getParentFile().mkdirs();
                        try (java.io.InputStream is = zip.getInputStream(entry)) {
                            Files.copy(is, entryFile.toPath());
                        }
                    }
                } catch (IOException e) {
                    throw new ObjectException("解压文件失败: " + entry.getName(), e);
                }
            });
            zip.close();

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
            filterParams = new java.util.HashMap<>();
        }
        filterParams.put("applicationId", applicationId);
        return applicationVersionDao.listObjectsByProperties(filterParams, pageDesc);
    }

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

    /**
     * 创建临时目录
     */
    private String buildLocalRepoPath(ApplicationInfo applicationInfo) {
        //return applicationProperties.getApp().getRepoDir() + File.separator +
        //       /*applicationInfo.getAppName() + "(" + */applicationInfo.getApplicationId() /*+ ")"*/;
        String tempBaseDir = SystemTempFileUtils.getTempDirectory();
        String tempDir = tempBaseDir + File.separator + "ver_" + applicationInfo.getApplicationId() + "_" +
                DatetimeOpt.currentUtilDate().getTime();
        FileSystemOpt.createDirect(tempDir);
        return tempDir;
    }


    /**
     * 导出模块数据（页面、接口、流程）
     */
    private void exportModuleData(String tempDir, String moduleId, boolean isPublished) throws Exception {
        String modulesDir = tempDir + File.separator + "modules" + File.separator + moduleId;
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


}
