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
import com.centit.support.json.JSONExcludeFieldsFilters;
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
import net.locode.platform.config.ApplicationProperties;
import net.locode.platform.dde.dao.OptApiDraftDao;
import net.locode.platform.dde.po.OptApiDraft;
import net.locode.platform.file.dao.FileFolderInfoDao;
import net.locode.platform.file.dao.FileInfoDao;
import net.locode.platform.file.po.FileFolderInfo;
import net.locode.platform.file.po.FileInfo;
import net.locode.platform.file.service.FileManager;
import net.locode.platform.file.utils.SystemTempFileUtils;
import net.locode.platform.framework.common.I18nSupport;
import net.locode.platform.framework.common.ResponseData;
import net.locode.platform.page.dao.PageDraftDao;
import net.locode.platform.page.po.PageDraft;
import net.locode.platform.page.service.PageDefineManager;
import net.locode.platform.resource.po.TableStruct;
import net.locode.platform.resource.service.TableStructManager;
import net.locode.platform.workflow.dao.FlowInfoDao;
import net.locode.platform.workflow.po.FlowInfo;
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
import java.util.regex.Pattern;
import java.util.stream.Stream;
import java.util.zip.ZipFile;

/**
 * repo中项目的目录结构
 * application.json / - 应用信息文件
 * documents/ - 应用级设计文档目录（默认文档 {docType}.{md|json}，命名文档 {docType}.{docId}.{md|json}）
 * + requirement.md / - 应用总体需求描述文档
 * + applicationMap.json / - 应用地图
 * modules.json / - 模块信息文件 - 保存模块列表信息
 * modules/ - 模块文件夹
 * + [modules]/ - 具体模块相关文件 模块ID为目录名，每个模块一个文件夹 ； exportModuleData
 * + + documents/ - 模块级设计文档目录
 * + + + requirement.md / - 模块功能需求描述文档
 * + + + tableDesign.json / - 表结构设计文件
 * + + flowContext.json / - 流程上下文文件 ：ExchangeManagerImpl::exportFlowContextDefines
 * + + apis/ - API相关文件夹， 一个接口一个文件
 * + + pages/ - 页面相关文件夹， 一个页面一个文件
 * + + flows/ - 流程相关文件夹， 一个流程一个文件
 * services.json / - 数据与服务定义文件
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

    /**
     * UUID / UUID22 格式：22位 Base64 URL-safe 字符（A-Za-z0-9、-、_）
     */
    private static final Pattern UUID_PATTERN =
            Pattern.compile("^[A-Za-z0-9_-]{22}$");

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
    //用户发布表结构
    @Autowired
    private TableStructManager tableStructManager;
    @Autowired
    private ApplicationProperties applicationProperties;
    @Autowired
    private FileInfoDao fileInfoDao;
    @Autowired
    private FileFolderInfoDao fileFolderInfoDao;
    @Autowired
    private FileManager fileManager;
    @Autowired
    private PageDefineManager pageDefineManager;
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
            throw new ObjectException(I18nSupport.getMessage("error.604.application_not_found") + ": " + appId);
        }
        String repPath = buildTempRepoPath(applicationInfo);
        try {
            saveJsonToFile(appData.getLeft(), repPath + File.separator + "application.json");
            // 3.5 导出应用与模块的设计文档（documents/ 目录），并收集 ER 引用表ID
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
            saveJsonToFile(checkRules, repPath + File.separator + "checkRules.json");

            // 7. 导出权限表达式
            JSONArray roleFormulas = exchangeManager.exportRoleFormulas(applicationInfo.getTopUnit());
            saveJsonToFile(roleFormulas, repPath + File.separator + "roleFormulas.json");

            // 8-1. 导出模块信息
            List<ModuleInfo> modules = appData.getRight();
            saveStringToFile(JSON.toJSONString(modules,
                            JSONExcludeFieldsFilters.create(ModuleInfo.class,
                                    "requirementDesc", "tableDesignJson"),
                            JSONWriter.Feature.PrettyFormat),
                    repPath + File.separator + "modules.json");
            // 8-2. 获取所有模块并导出模块相关数据
            for (ModuleInfo module : modules) {
                // 8.1 导出模块的页面、接口、流程
                exportModuleData(repPath, module, isPublished);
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
                    try (InputStream file = fileManager.loadFileStream(applicationInfo.getTopUnit(), fileId);) {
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
                    throw new ObjectException(I18nSupport.getMessage("error.500.read_dir_failed", e.getMessage()), e);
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
            throw new ObjectException(I18nSupport.getMessage("error.500.create_version_failed", e.getMessage()), e);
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
                        String fileId = fileManager.saveFile(fileInfo, in);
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
            throw new ObjectException(I18nSupport.getMessage("error.500.git_pull_failed", e.getMessage()), e);
        }
    }

//5. 从文件版本导入开发环境；只是从repo目录导入最新的文件

    /**
     * 5. 导入版本到开发环境 - 从指定版本导入数据到开发环境（草稿）
     */
    @Override
    public void importVersionToDraft(String applicationId, String versionId, JSONArray resourceMapping, String optUser) {
        ApplicationInfo applicationInfo = applicationInfoDao.getObjectById(applicationId);
        if (applicationInfo == null) {
            throw new ObjectException(I18nSupport.getMessage("error.604.application_not_found") + ": " + applicationId);
        }

        try {
            checkoutVersionIfNeeded(applicationInfo, applicationId, versionId);

            String localRepoPath = gitRepoManager.buildLocalRepoPath(applicationInfo);
            String topUnit = applicationInfo.getTopUnit();

            // 构建资源ID映射关系，并验证映射完整性
            Map<String, String> resourceIdMap = buildServiceIdMap(localRepoPath, resourceMapping);

            // 收集所有主键映射关系
            Map<String, String> pageIdMap = new HashMap<>();
            Map<String, String> apiIdMap = new HashMap<>();
            Map<String, String> flowCodeMap = new HashMap<>();
            Map<String, String> tableIdMap = new HashMap<>();
            Map<String, String> ruleIdMap = new HashMap<>();
            Map<String, String> formulaCodeMap = new HashMap<>();

            // 导入应用信息与模块
            Map<String, String> returnedModuleIdMap = importApplicationAndModules(localRepoPath, topUnit, applicationId, optUser);
            Map<String, String> moduleIdMap = new HashMap<>(returnedModuleIdMap);

            // 导入数据字典
            Map<String, String> returnedCatalogCodeMap = importDictionaries(localRepoPath, topUnit, applicationId, optUser);
            Map<String, String> catalogCodeMap = new HashMap<>(returnedCatalogCodeMap);

            // 导入表结构并发布
            importAndPublishTableStructs(localRepoPath, topUnit, applicationId, resourceIdMap, catalogCodeMap, tableIdMap, optUser);

            // 导入校验规则并收集主键映射
            File checkRulesFile = new File(localRepoPath, "checkRules.json");
            if (checkRulesFile.exists()) {
                String checkRulesContent = Files.readString(checkRulesFile.toPath());
                JSONArray checkRulesArray = JSON.parseArray(checkRulesContent);
                // 替换 ruleFormula 中的字典代码（子串替换）
                for (int i = 0; i < checkRulesArray.size(); i++) {
                    JSONObject ruleJson = checkRulesArray.getJSONObject(i);
                    String ruleFormula = ruleJson.getString("ruleFormula");
                    if (StringUtils.isNotBlank(ruleFormula) && !catalogCodeMap.isEmpty()) {
                        String updatedFormula = replaceIds(ruleFormula, catalogCodeMap);
                        if (!ruleFormula.equals(updatedFormula)) {
                            ruleJson.put("ruleFormula", updatedFormula);
                            log.debug("替换校验规则 {} 的 ruleFormula 中的字典代码", ruleJson.getString("ruleId"));
                        }
                    }
                }
                Map<String, String> returnedRuleIdMap = exchangeManager.importDataCheckRules(topUnit, checkRulesArray, optUser);
                if (returnedRuleIdMap != null) {
                    ruleIdMap.putAll(returnedRuleIdMap);
                    log.debug("校验规则映射数量: {}", returnedRuleIdMap.size());
                }
            }

            // 导入权限表达式并收集主键映射
            File roleFormulasFile = new File(localRepoPath, "roleFormulas.json");
            if (roleFormulasFile.exists()) {
                String roleFormulasContent = Files.readString(roleFormulasFile.toPath());
                JSONArray roleFormulasArray = JSON.parseArray(roleFormulasContent);
                // 调用导入方法，直接获取映射关系
                Map<String, String> returnedFormulaCodeMap = exchangeManager.importRoleFormulas(
                        topUnit, roleFormulasArray, optUser);
                // 收集映射关系
                if (returnedFormulaCodeMap != null && !returnedFormulaCodeMap.isEmpty()) {
                    formulaCodeMap.putAll(returnedFormulaCodeMap);
                    log.debug("权限表达式映射数量: {}", returnedFormulaCodeMap.size());
                }
            }
            // 导入模块数据（页面、接口、流程）- 第一轮收集映射，第二轮更新引用
            importModuleData(localRepoPath, topUnit, applicationId, moduleIdMap, pageIdMap, apiIdMap, flowCodeMap, optUser);

            // 导入文件夹和文件
            Map<String, String> folderIdMap = importFileFolders(localRepoPath, topUnit, applicationId, optUser);
            Map<String, String> fileIdMap = importFiles(localRepoPath, topUnit, applicationId, folderIdMap, optUser);

            // 第二轮：根据收集的主键映射关系，更新页面、接口、流程中的相互引用
            // 此时所有映射关系都已收集完毕：pageIdMap, apiIdMap, flowCodeMap, fileIdMap
            log.info("开始更新页面/接口/流程之间的相互引用 - page:{}, api:{}, flow:{}, file:{}",
                    pageIdMap.size(), apiIdMap.size(), flowCodeMap.size(), fileIdMap.size());
            updateJsonFieldsWithIdMapping(applicationId, moduleIdMap, pageIdMap, apiIdMap, flowCodeMap,
                    catalogCodeMap, tableIdMap, ruleIdMap, formulaCodeMap, resourceIdMap, fileIdMap, optUser);

            log.info("导入版本到开发环境成功 - applicationId: {}, versionId: {}, user: {}",
                    applicationId, StringUtils.isNotBlank(versionId) ? versionId : "(本地仓库)", optUser);

        } catch (Exception e) {
            log.error("导入版本到开发环境失败 - applicationId: {}, versionId: {}, user: {}",
                    applicationId, StringUtils.isNotBlank(versionId) ? versionId : "(本地仓库)", optUser, e);
            throw new ObjectException(I18nSupport.getMessage("error.500.import_dev_failed", e.getMessage()), e);
        }
    }

    /**
     * 根据主键映射关系，更新页面、接口、流程中的JSON对象
     *
     * @param applicationId  应用ID
     * @param moduleIdMap    模块ID映射关系（旧ID -> 新ID）
     * @param pageIdMap      页面ID映射关系（旧ID -> 新ID）
     * @param apiIdMap       接口ID映射关系（旧ID -> 新ID）
     * @param flowCodeMap    流程代码映射关系（旧代码 -> 新代码）
     * @param catalogCodeMap 数据字典代码映射关系（旧代码 -> 新代码）
     * @param tableIdMap     表ID映射关系（旧ID -> 新ID）
     * @param ruleIdMap      规则ID映射关系（旧ID -> 新ID）
     * @param formulaCodeMap 公式代码映射关系（旧代码 -> 新代码）
     * @param resourceIdMap  资源ID映射关系（旧ID -> 新ID）
     * @param fileIdMap      文件ID映射关系（旧ID -> 新ID）
     * @param optUser        操作人
     */
    private void updateJsonFieldsWithIdMapping(String applicationId,
                                               Map<String, String> moduleIdMap,
                                               Map<String, String> pageIdMap,
                                               Map<String, String> apiIdMap,
                                               Map<String, String> flowCodeMap,
                                               Map<String, String> catalogCodeMap,
                                               Map<String, String> tableIdMap,
                                               Map<String, String> ruleIdMap,
                                               Map<String, String> formulaCodeMap,
                                               Map<String, String> resourceIdMap,
                                               Map<String, String> fileIdMap,
                                               String optUser) {
        if (pageIdMap.isEmpty() && apiIdMap.isEmpty() && flowCodeMap.isEmpty() &&
                catalogCodeMap.isEmpty() && tableIdMap.isEmpty() && ruleIdMap.isEmpty() &&
                formulaCodeMap.isEmpty() && resourceIdMap.isEmpty() && fileIdMap.isEmpty()) {
            return;
        }

        try {
            // 更新页面中的JSON字段（pageDefinition, dataStructure）
            updatePageJsonFields(applicationId, moduleIdMap, pageIdMap, apiIdMap, flowCodeMap,
                    catalogCodeMap, tableIdMap, ruleIdMap, formulaCodeMap, resourceIdMap, fileIdMap, optUser);
        } catch (Exception e) {
            log.error("更新页面JSON字段失败 - applicationId: {}", applicationId, e);
        }

        try {
            // 更新接口中的JSON字段（dataOptDescJson）
            updateApiJsonFields(applicationId, moduleIdMap, pageIdMap, apiIdMap, flowCodeMap,
                    catalogCodeMap, tableIdMap, ruleIdMap, formulaCodeMap, resourceIdMap, fileIdMap, optUser);
        } catch (Exception e) {
            log.error("更新接口JSON字段失败 - applicationId: {}", applicationId, e);
        }

        try {
            // 更新流程中的JSON字段（flowJsonDesc）
            updateFlowJsonFields(applicationId, moduleIdMap, pageIdMap, apiIdMap, flowCodeMap,
                    catalogCodeMap, tableIdMap, ruleIdMap, formulaCodeMap, resourceIdMap, fileIdMap, optUser);
        } catch (Exception e) {
            log.error("更新流程JSON字段失败 - applicationId: {}", applicationId, e);
        }

        log.info("更新JSON字段完成 - applicationId: {}, 映射数量 - page:{}, api:{}, flow:{}, catalog:{}, table:{}, rule:{}, formula:{}, resource:{}, file:{}",
                applicationId, pageIdMap.size(), apiIdMap.size(), flowCodeMap.size(),
                catalogCodeMap.size(), tableIdMap.size(), ruleIdMap.size(), formulaCodeMap.size(), resourceIdMap.size(), fileIdMap.size());
    }

    /**
     * 更新页面中的JSON字段
     */
    private void updatePageJsonFields(String applicationId,
                                      Map<String, String> moduleIdMap,
                                      Map<String, String> pageIdMap,
                                      Map<String, String> apiIdMap,
                                      Map<String, String> flowCodeMap,
                                      Map<String, String> catalogCodeMap,
                                      Map<String, String> tableIdMap,
                                      Map<String, String> ruleIdMap,
                                      Map<String, String> formulaCodeMap,
                                      Map<String, String> resourceIdMap,
                                      Map<String, String> fileIdMap,
                                      String optUser) {
        if (pageIdMap.isEmpty() && apiIdMap.isEmpty() && flowCodeMap.isEmpty() &&
                catalogCodeMap.isEmpty() && tableIdMap.isEmpty() && ruleIdMap.isEmpty() &&
                formulaCodeMap.isEmpty() && resourceIdMap.isEmpty() && fileIdMap.isEmpty()) {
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
                String updatedPageDef = replaceIdsInJsonString(page.getPageDefinition(),
                        moduleIdMap, pageIdMap, apiIdMap, flowCodeMap, catalogCodeMap, tableIdMap, ruleIdMap, formulaCodeMap, resourceIdMap, fileIdMap);
                if (!page.getPageDefinition().equals(updatedPageDef)) {
                    page.setPageDefinition(updatedPageDef);
                    needUpdate = true;
                }
            }

            // 更新 dataStructure 字段
            if (StringUtils.isNotBlank(page.getDataStructure())) {
                String updatedDataStruct = replaceIdsInJsonString(page.getDataStructure(),
                        moduleIdMap, pageIdMap, apiIdMap, flowCodeMap, catalogCodeMap, tableIdMap, ruleIdMap, formulaCodeMap, resourceIdMap, fileIdMap);
                if (!page.getDataStructure().equals(updatedDataStruct)) {
                    page.setDataStructure(updatedDataStruct);
                    needUpdate = true;
                }
            }

            // 更新 appPageDefinition 字段
            if (StringUtils.isNotBlank(page.getAppPageDefinition())) {
                String updatedAppPageDef = replaceIdsInJsonString(page.getAppPageDefinition(),
                        moduleIdMap, pageIdMap, apiIdMap, flowCodeMap, catalogCodeMap, tableIdMap, ruleIdMap, formulaCodeMap, resourceIdMap, fileIdMap);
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
                                     Map<String, String> moduleIdMap,
                                     Map<String, String> pageIdMap,
                                     Map<String, String> apiIdMap,
                                     Map<String, String> flowCodeMap,
                                     Map<String, String> catalogCodeMap,
                                     Map<String, String> tableIdMap,
                                     Map<String, String> ruleIdMap,
                                     Map<String, String> formulaCodeMap,
                                     Map<String, String> resourceIdMap,
                                     Map<String, String> fileIdMap,
                                     String optUser) {
        if (pageIdMap.isEmpty() && apiIdMap.isEmpty() && flowCodeMap.isEmpty() &&
                catalogCodeMap.isEmpty() && tableIdMap.isEmpty() && ruleIdMap.isEmpty() &&
                formulaCodeMap.isEmpty() && resourceIdMap.isEmpty() && fileIdMap.isEmpty()) {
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
                JSONObject updatedDataOptDesc = replaceIdsInJsonObject(api.getDataOptDescJson(),
                        moduleIdMap, pageIdMap, apiIdMap, flowCodeMap, catalogCodeMap, tableIdMap, ruleIdMap, formulaCodeMap, resourceIdMap, fileIdMap);
                if (!api.getDataOptDescJson().equals(updatedDataOptDesc)) {
                    api.setDataOptDescJson(updatedDataOptDesc);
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
                                      Map<String, String> moduleIdMap,
                                      Map<String, String> pageIdMap,
                                      Map<String, String> apiIdMap,
                                      Map<String, String> flowCodeMap,
                                      Map<String, String> catalogCodeMap,
                                      Map<String, String> tableIdMap,
                                      Map<String, String> ruleIdMap,
                                      Map<String, String> formulaCodeMap,
                                      Map<String, String> resourceIdMap,
                                      Map<String, String> fileIdMap,
                                      String optUser) {
        if (pageIdMap.isEmpty() && apiIdMap.isEmpty() && flowCodeMap.isEmpty() &&
                catalogCodeMap.isEmpty() && tableIdMap.isEmpty() && ruleIdMap.isEmpty() &&
                formulaCodeMap.isEmpty() && resourceIdMap.isEmpty() && fileIdMap.isEmpty()) {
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
                JSONObject updatedFlowJsonDesc = replaceIdsInJsonObject(flow.getFlowJsonDesc(),
                        moduleIdMap, pageIdMap, apiIdMap, flowCodeMap, catalogCodeMap, tableIdMap, ruleIdMap, formulaCodeMap, resourceIdMap, fileIdMap);
                if (!flow.getFlowJsonDesc().equals(updatedFlowJsonDesc)) {
                    flow.setFlowJsonDesc(updatedFlowJsonDesc);
                    needUpdate = true;
                }
            }

            // 更新 expireCallApi 字段（替换API ID，支持单个或嵌入文本中的ID）
            if (StringUtils.isNotBlank(flow.getExpireCallApi())) {
                String updatedExpireCallApi = replaceIds(flow.getExpireCallApi(), apiIdMap);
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
                                          Map<String, String> moduleIdMap,
                                          Map<String, String> pageIdMap,
                                          Map<String, String> apiIdMap,
                                          Map<String, String> flowCodeMap,
                                          Map<String, String> catalogCodeMap,
                                          Map<String, String> tableIdMap,
                                          Map<String, String> ruleIdMap,
                                          Map<String, String> formulaCodeMap,
                                          Map<String, String> resourceIdMap,
                                          Map<String, String> fileIdMap) {
        if (StringUtils.isBlank(jsonStr)) {
            return jsonStr;
        }
        try {
            JSONObject jsonObject = JSON.parseObject(jsonStr);
            JSONObject replacedJsonObject = replaceIdsInJsonObject(jsonObject,
                    moduleIdMap, pageIdMap, apiIdMap, flowCodeMap, catalogCodeMap, tableIdMap, ruleIdMap, formulaCodeMap, resourceIdMap, fileIdMap);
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
                                              Map<String, String> moduleIdMap,
                                              Map<String, String> pageIdMap,
                                              Map<String, String> apiIdMap,
                                              Map<String, String> flowCodeMap,
                                              Map<String, String> catalogCodeMap,
                                              Map<String, String> tableIdMap,
                                              Map<String, String> ruleIdMap,
                                              Map<String, String> formulaCodeMap,
                                              Map<String, String> resourceIdMap,
                                              Map<String, String> fileIdMap) {
        if (jsonObject == null) {
            return null;
        }

        JSONObject result = new JSONObject();
        for (String key : jsonObject.keySet()) {
            Object value = jsonObject.get(key);
            Object replacedValue = replaceIdsInJsonValue(value,
                    moduleIdMap, pageIdMap, apiIdMap, flowCodeMap, catalogCodeMap, tableIdMap, ruleIdMap, formulaCodeMap, resourceIdMap, fileIdMap);
            result.put(key, replacedValue);
        }
        return result;
    }

    /**
     * 递归在JSON值中替换ID引用
     */
    private Object replaceIdsInJsonValue(Object value,
                                         Map<String, String> moduleIdMap,
                                         Map<String, String> pageIdMap,
                                         Map<String, String> apiIdMap,
                                         Map<String, String> flowCodeMap,
                                         Map<String, String> catalogCodeMap,
                                         Map<String, String> tableIdMap,
                                         Map<String, String> ruleIdMap,
                                         Map<String, String> formulaCodeMap,
                                         Map<String, String> resourceIdMap,
                                         Map<String, String> fileIdMap) {
        if (value == null) {
            return null;
        }

        if (value instanceof String) {
            String strValue = StringBaseOpt.castObjectToString(value);
            strValue = replaceIds(strValue, moduleIdMap);
            strValue = replaceIds(strValue, pageIdMap);
            strValue = replaceIds(strValue, apiIdMap);
            strValue = replaceIds(strValue, flowCodeMap);
            strValue = replaceIds(strValue, catalogCodeMap);
            strValue = replaceIds(strValue, tableIdMap);
            strValue = replaceIds(strValue, ruleIdMap);
            strValue = replaceIds(strValue, formulaCodeMap);
            strValue = replaceIds(strValue, resourceIdMap);
            strValue = replaceIds(strValue, fileIdMap);
            return strValue;
        }

        if (value instanceof JSONObject jsonObject) {
            return replaceIdsInJsonObject(jsonObject,
                    moduleIdMap, pageIdMap, apiIdMap, flowCodeMap, catalogCodeMap, tableIdMap, ruleIdMap, formulaCodeMap, resourceIdMap, fileIdMap);
        }

        if (value instanceof JSONArray jsonArray) {
            JSONArray resultArray = new JSONArray();
            for (Object item : jsonArray) {
                resultArray.add(replaceIdsInJsonValue(item,
                        moduleIdMap, pageIdMap, apiIdMap, flowCodeMap, catalogCodeMap, tableIdMap, ruleIdMap, formulaCodeMap, resourceIdMap, fileIdMap));
            }
            return resultArray;
        }

        return value;
    }


    /**
     * 替换字符串中的ID引用：先尝试精确匹配（整个字符串就是旧ID），
     * 若不匹配则做子串替换（旧ID嵌在更大的文本中）。
     * 子串替换仅对符合 UUID 或 UUID22 格式的 key 执行，防止短码误替换。
     */
    private String replaceIds(String value, Map<String, String> mapping) {
        if (StringUtils.isBlank(value) || mapping.isEmpty()) {
            return value;
        }
        // 快速路径：整个字符串就是旧ID
        String exact = mapping.get(value);
        if (exact != null) {
            return exact;
        }
        // 子串替换：只对 UUID / UUID22 格式的 key 执行，防止短码误替换
        String result = value;
        for (Map.Entry<String, String> entry : mapping.entrySet()) {
            String oldId = entry.getKey();
            if (isUuidOrUuid22(oldId)) {
                result = result.replace(oldId, entry.getValue());
            }
        }
        return result;
    }

    private static boolean isUuidOrUuid22(String id) {
        if (StringUtils.isBlank(id)) return false;
        return UUID_PATTERN.matcher(id).matches();
    }


//6. 从文件版本导入运行环境 : 调用导入到开发环境，然后调用 页面、接口 和 流程的发布操作

    /**
     * 6. 导入版本到运行环境 - 从指定版本导入数据到运行环境（发布）
     */
    @Override
    public void importVersionToPublished(String applicationId, String versionId, String optUser) {
        // 先导入到开发环境（不传递 resourceMapping，由调用方在 importVersionToDraft 时提供）
        importVersionToDraft(applicationId, versionId, null, optUser);

        // 然后发布页面、接口、流程到运行环境
        try {
            ApplicationInfo applicationInfo = applicationInfoDao.getObjectById(applicationId);
            if (applicationInfo == null) {
                throw new ObjectException(I18nSupport.getMessage("error.604.application_not_found") + ": " + applicationId);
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
            throw new ObjectException(I18nSupport.getMessage("error.500.import_run_failed", e.getMessage()), e);
        }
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
                        throw new ObjectException(I18nSupport.getMessage("error.500.unzip_failed", entry.getName()), e);
                    }
                });
            }

            // 验证文件结构
            File appJsonFile = new File(tempDir, "application.json");
            if (!appJsonFile.exists()) {
                throw new ObjectException(I18nSupport.getMessage("error.611.zip_missing_app_json"));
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
    private Map<String, String> buildServiceIdMap(String localRepoPath, JSONArray resourceMapping) throws IOException {
        Map<String, String> serviceIdMap = new HashMap<>();
        if (resourceMapping == null || resourceMapping.isEmpty()) {
            log.warn("未提供 resourceMapping 参数，跳过资源映射验证");
            return serviceIdMap;
        }

        // 构建映射表
        for (int i = 0; i < resourceMapping.size(); i++) {
            JSONObject mapping = resourceMapping.getJSONObject(i);
            String oldId = mapping.getString("oldResourceId");
            String newId = mapping.getString("newResourceId");
            if (StringUtils.isNotBlank(oldId) && StringUtils.isNotBlank(newId)) {
                serviceIdMap.put(oldId, newId);
            }
        }
        log.info("资源ID映射数量: {}", serviceIdMap.size());

        // 验证覆盖完整性（只检查有 resourceId 的资源）
        File resourcesJsonFile = new File(localRepoPath, "services.json");
        if (!resourcesJsonFile.exists()) {
            log.warn("services.json 文件不存在，跳过资源验证");
            return serviceIdMap;
        }
        JSONObject servicesJson = JSON.parseObject(Files.readString(resourcesJsonFile.toPath()));
        JSONArray servicesArray = servicesJson.getJSONArray("services");
        if (servicesArray == null) {
            log.warn("services.json 中没有 resources 数组");
            return serviceIdMap;
        }
        Set<String> unmapped = new HashSet<>();
        for (int i = 0; i < servicesArray.size(); i++) {
            String serviceId = servicesArray.getJSONObject(i).getString("serviceId");
            if (StringUtils.isNotBlank(serviceId) && !serviceIdMap.containsKey(serviceId)) {
                unmapped.add(serviceId);
            }
        }
        if (!unmapped.isEmpty()) {
            log.warn("以下资源没有提供映射关系: {}", unmapped);
        }
        return serviceIdMap;
    }

    /**
     * 导入应用信息与模块，返回模块ID映射
     */
    private Map<String, String> importApplicationAndModules(String localRepoPath, String topUnit,
                                                            String applicationId, String optUser) throws IOException {
        File appJsonFile = new File(localRepoPath, "application.json");
        if (!appJsonFile.exists()) {
            log.warn("application.json 不存在，跳过应用信息导入");
            return Collections.emptyMap();
        }
        JSONObject appJson = new JSONObject();
        JSONObject appInfo = JSON.parseObject(Files.readString(appJsonFile.toPath()));
        // 应用需求文档：新位置 documents/requirement.md，兼容旧包顶层 requirement.md
        File requirementFile = new File(localRepoPath, "documents" + File.separator + "requirement.md");
        if (!requirementFile.exists()) {
            requirementFile = new File(localRepoPath, "requirement.md");
        }
        if(requirementFile.exists()) {
            appInfo.put("requirementDesc", Files.readString(requirementFile.toPath()));
        }
        appJson.put("applicationInfo", appInfo);
        File modulesJsonFile = new File(localRepoPath, "modules.json");
        if (modulesJsonFile.exists()) {
            appJson.put("modules", JSON.parseArray(Files.readString(modulesJsonFile.toPath())));
        }
        Map<String, String> moduleIdMap = exchangeManager.importApplicationInfo(topUnit, applicationId, appJson, optUser);
        Map<String, String> result = moduleIdMap != null ? moduleIdMap : Collections.emptyMap();
        // 导入应用级设计文档（applicationMap、命名需求文档等）
        importDocumentsDir(new File(localRepoPath, "documents"), applicationId, null, optUser);
        return result;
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

    /**
     * 导入表结构并发布：一次读取文件，同时完成导入、ID映射收集、关联关系更新、发布和元数据更新
     */
    private void importAndPublishTableStructs(String localRepoPath, String topUnit, String applicationId,
                                              Map<String, String> resourceIdMap, Map<String, String> catalogCodeMap,
                                              Map<String, String> tableIdMap, String optUser) throws IOException {
        File tableStructsDir = new File(localRepoPath, "tableStructs");
        if (!tableStructsDir.exists() || !tableStructsDir.isDirectory()) {
            return;
        }
        File[] tableFiles = tableStructsDir.listFiles((dir, name) -> name.endsWith(".json"));
        if (tableFiles == null || tableFiles.length == 0) {
            return;
        }

        // 一次读取，完成预处理并导入，同时缓存已处理的 JSON 供后续发布使用
        // key: newTableId, value: 已替换ID的 tableJson
        Map<String, JSONObject> processedTableJsonMap = new HashMap<>();

        for (File tableFile : tableFiles) {
            try {
                JSONObject tableJson = JSON.parseObject(Files.readString(tableFile.toPath()));

                // 替换 resourceId
                String oldResourceId = tableJson.getString("resourceId");
                if (StringUtils.isNotBlank(oldResourceId) && resourceIdMap.containsKey(oldResourceId)) {
                    tableJson.put("resourceId", resourceIdMap.get(oldResourceId));
                    log.debug("替换表结构 {} 的 resourceId: {} -> {}", tableJson.getString("tableId"), oldResourceId, resourceIdMap.get(oldResourceId));
                }

                // 替换列的 referenceData（字典代码）
                JSONArray columns = tableJson.getJSONArray("columns");
                if (columns != null) {
                    for (int i = 0; i < columns.size(); i++) {
                        JSONObject column = columns.getJSONObject(i);
                        String referenceData = column.getString("referenceData");
                        if (StringUtils.isNotBlank(referenceData) && catalogCodeMap.containsKey(referenceData)) {
                            column.put("referenceData", catalogCodeMap.get(referenceData));
                        }
                    }
                }

                // 导入表结构，收集 ID 映射
                LeftRightPair<String, String> pair = exchangeManager.importTableStruct(topUnit, applicationId, tableJson, optUser);
                if (pair != null && StringUtils.isNotBlank(pair.getLeft())) {
                    tableIdMap.put(pair.getLeft(), pair.getRight());
                    log.debug("表结构ID映射: {} -> {}", pair.getLeft(), pair.getRight());
                    // 更新 tableId 为新 ID，缓存供发布使用
                    tableJson.put("tableId", pair.getRight());
                    processedTableJsonMap.put(pair.getRight(), tableJson);
                }
            } catch (Exception e) {
                log.error("导入表结构失败: {}", tableFile.getName(), e);
            }
        }

        if (tableIdMap.isEmpty()) {
            return;
        }

        // 所有表导入完成后，更新关联关系中的 parentTableId/childTableId（此时 tableIdMap 已完整）
        for (JSONObject tableJson : processedTableJsonMap.values()) {
            JSONArray relations = tableJson.getJSONArray("relations");
            if (relations == null || relations.isEmpty()) continue;
            for (int i = 0; i < relations.size(); i++) {
                JSONObject relation = relations.getJSONObject(i);
                String oldParent = relation.getString("parentTableId");
                if (StringUtils.isNotBlank(oldParent) && tableIdMap.containsKey(oldParent)) {
                    relation.put("parentTableId", tableIdMap.get(oldParent));
                    relation.put("relationId", null);
                }
                String oldChild = relation.getString("childTableId");
                if (StringUtils.isNotBlank(oldChild) && tableIdMap.containsKey(oldChild)) {
                    relation.put("childTableId", tableIdMap.get(oldChild));
                    relation.put("relationId", null);
                }
            }
        }

        // 发布表结构并更新元数据 ORM 配置
        for (Map.Entry<String, String> entry : tableIdMap.entrySet()) {
            String newTableId = entry.getValue();
            try {
                TableStruct tableStruct = tableStructManager.getTableStruct(newTableId);
                if (tableStruct == null) {
                    log.warn("表结构不存在，跳过发布: {}", newTableId);
                    continue;
                }
                ResponseData publishResult = tableStructManager.publishTable(tableStruct, null);
                if (publishResult != null && publishResult.getCode() == 0) {
                    log.info("发布表结构成功: {}", newTableId);
                } else {
                    log.warn("发布表结构失败: {}, result: {}", newTableId, publishResult);
                }
                JSONObject tableJson = processedTableJsonMap.get(newTableId);
                if (tableJson != null) {
                    exchangeManager.importMetaData(topUnit, applicationId, tableJson, optUser);
                    log.info("更新元数据 ORM 配置成功: {}", newTableId);
                }
            } catch (Exception e) {
                log.error("发布表结构或更新元数据失败: {}", newTableId, e);
            }
        }
    }

    /**
     * 导入模块下的页面、接口、流程（第一轮），收集 ID 映射
     */
    private void importModuleData(String localRepoPath, String topUnit, String applicationId,
                                  Map<String, String> moduleIdMap, Map<String, String> pageIdMap,
                                  Map<String, String> apiIdMap, Map<String, String> flowCodeMap,
                                  String optUser) throws IOException {
        File modulesDir = new File(localRepoPath, "modules");
        if (!modulesDir.exists() || !modulesDir.isDirectory()) {
            return;
        }
        File[] moduleDirs = modulesDir.listFiles(File::isDirectory);
        if (moduleDirs == null) {
            return;
        }
        for (File moduleDir : moduleDirs) {
            importModuleDocuments(moduleDir, applicationId, moduleIdMap, optUser);
            importModulePages(moduleDir, topUnit, applicationId, moduleIdMap, pageIdMap, optUser);
            importModuleApis(moduleDir, topUnit, applicationId, moduleIdMap, apiIdMap, optUser);
            importModuleFlows(moduleDir, topUnit, applicationId, moduleIdMap, flowCodeMap, optUser);
        }
    }

    /**
     * 导入模块的设计文档（documents/ 目录），兼容旧包模块根目录的 requirement.md/tableDesign.json
     */
    private void importModuleDocuments(File moduleDir, String applicationId,
                                       Map<String, String> moduleIdMap, String optUser) throws IOException {
        String oldModuleId = moduleDir.getName();
        String dbModuleId = moduleIdMap.getOrDefault(oldModuleId, oldModuleId);
        importDocumentsDir(new File(moduleDir, "documents"), applicationId, dbModuleId, optUser);
        importLegacyDocumentFile(new File(moduleDir, "requirement.md"), applicationId, dbModuleId, optUser);
        importLegacyDocumentFile(new File(moduleDir, "tableDesign.json"), applicationId, dbModuleId, optUser);
    }

    private void importLegacyDocumentFile(File docFile, String applicationId, String moduleId,
                                          String optUser) throws IOException {
        if (!docFile.exists()) {
            return;
        }
        String baseName = docFile.getName();
        String docType = baseName.endsWith(".md")
                ? baseName.substring(0, baseName.length() - 3)
                : baseName.substring(0, baseName.length() - 5);
        String content = Files.readString(docFile.toPath());
        if (StringUtils.isNotBlank(content)) {
            applicationDocumentManager.saveDocument(applicationId, moduleId, docType, null, content, optUser);
        }
    }

    /**
     * 导入 documents/ 目录下的全部设计文档。
     * 文件规则：默认文档 {docType}.{md|json}（无名），命名文档 {docType}.{docId}.{md|json}。
     * docId 命中目标库文档则按 docId 更新（同环境版本往返），否则作为命名文档重建。
     */
    private void importDocumentsDir(File documentsDir, String applicationId, String moduleId,
                                    String optUser) throws IOException {
        if (!documentsDir.exists() || !documentsDir.isDirectory()) {
            return;
        }
        File[] files = documentsDir.listFiles(File::isFile);
        if (files == null) {
            return;
        }
        for (File docFile : files) {
            String baseName = docFile.getName();
            String stem;
            if (baseName.endsWith(".md")) {
                stem = baseName.substring(0, baseName.length() - 3);
            } else if (baseName.endsWith(".json")) {
                stem = baseName.substring(0, baseName.length() - 5);
            } else {
                continue;
            }
            int dot = stem.indexOf('.');
            String docType = dot < 0 ? stem : stem.substring(0, dot);
            String docIdSegment = dot < 0 ? null : stem.substring(dot + 1);
            if (!ApplicationDocument.DOC_TYPE_REQUIREMENT.equals(docType)
                    && !ApplicationDocument.DOC_TYPE_TABLE_DESIGN.equals(docType)
                    && !ApplicationDocument.DOC_TYPE_APPLICATION_MAP.equals(docType)) {
                continue;
            }
            String content = Files.readString(docFile.toPath());
            if (StringUtils.isBlank(content)) {
                continue;
            }
            if (docIdSegment != null
                    && applicationDocumentManager.updateDocumentByDocId(docIdSegment, content, optUser)) {
                continue;
            }
            applicationDocumentManager.saveDocument(applicationId, moduleId, docType,
                    docIdSegment, content, optUser);
        }
    }

    private void importModulePages(File moduleDir, String topUnit, String applicationId,
                                   Map<String, String> moduleIdMap, Map<String, String> pageIdMap,
                                   String optUser) throws IOException {
        File pagesDir = new File(moduleDir, "pages");
        if (!pagesDir.exists()) return;
        File[] pageFiles = pagesDir.listFiles((dir, name) -> name.endsWith(".json"));
        if (pageFiles == null || pageFiles.length == 0) return;
        JSONArray pageArray = new JSONArray();
        for (File pageFile : pageFiles) {
            JSONObject pageJson = JSON.parseObject(Files.readString(pageFile.toPath()));
            String oldModuleId = pageJson.getString("moduleId");
            if (moduleIdMap.containsKey(oldModuleId)) {
                pageJson.put("moduleId", moduleIdMap.get(oldModuleId));
            }
            pageArray.add(pageJson);
        }
        Map<String, String> result = exchangeManager.importPageDrafts(topUnit, applicationId, pageArray, optUser);
        if (result != null) {
            pageIdMap.putAll(result);
            log.debug("页面映射数量: {}", result.size());
        }
    }

    private void importModuleApis(File moduleDir, String topUnit, String applicationId,
                                  Map<String, String> moduleIdMap, Map<String, String> apiIdMap,
                                  String optUser) throws IOException {
        File apisDir = new File(moduleDir, "apis");
        if (!apisDir.exists()) return;
        File[] apiFiles = apisDir.listFiles((dir, name) -> name.endsWith(".json"));
        if (apiFiles == null || apiFiles.length == 0) return;
        JSONArray apiArray = new JSONArray();
        for (File apiFile : apiFiles) {
            JSONObject apiJson = JSON.parseObject(Files.readString(apiFile.toPath()));
            String oldModuleId = apiJson.getString("moduleId");
            if (moduleIdMap.containsKey(oldModuleId)) {
                apiJson.put("moduleId", moduleIdMap.get(oldModuleId));
            }
            apiArray.add(apiJson);
        }
        Map<String, String> result = exchangeManager.importOptApiDrafts(topUnit, applicationId, apiArray, optUser);
        if (result != null) {
            apiIdMap.putAll(result);
            log.debug("接口映射数量: {}", result.size());
        }
    }

    private void importModuleFlows(File moduleDir, String topUnit, String applicationId,
                                   Map<String, String> moduleIdMap, Map<String, String> flowCodeMap,
                                   String optUser) throws IOException {
        File flowsDir = new File(moduleDir, "flows");
        if (!flowsDir.exists()) return;
        File[] flowFiles = flowsDir.listFiles((dir, name) -> name.endsWith(".json"));
        if (flowFiles == null || flowFiles.length == 0) return;
        JSONArray flowArray = new JSONArray();
        for (File flowFile : flowFiles) {
            JSONObject flowJson = JSON.parseObject(Files.readString(flowFile.toPath()));
            String oldModuleId = flowJson.getString("moduleId");
            if (moduleIdMap.containsKey(oldModuleId)) {
                flowJson.put("moduleId", moduleIdMap.get(oldModuleId));
            }
            flowArray.add(flowJson);
        }
        Map<String, String> result = exchangeManager.importFlowDefines(topUnit, applicationId, flowArray, optUser);
        if (result != null) {
            flowCodeMap.putAll(result);
            log.debug("流程映射数量: {}", result.size());
        }
    }

    /**
     * 导入文件夹（拓扑排序保证父文件夹先于子文件夹），返回文件夹ID映射
     */
    private Map<String, String> importFileFolders(String localRepoPath, String topUnit,
                                                  String applicationId, String optUser) throws IOException {
        Map<String, String> folderIdMap = new HashMap<>();
        File fileFoldersFile = new File(localRepoPath, "files" + File.separator + "fileFolders.json");
        if (!fileFoldersFile.exists()) return folderIdMap;

        JSONArray fileFoldersArray = JSON.parseArray(Files.readString(fileFoldersFile.toPath()));
        if (fileFoldersArray == null || fileFoldersArray.isEmpty()) return folderIdMap;

        // 拓扑排序：构建 folderId -> JSONObject 映射，按依赖顺序排列
        Map<String, JSONObject> folderMap = new LinkedHashMap<>();
        for (int i = 0; i < fileFoldersArray.size(); i++) {
            JSONObject f = fileFoldersArray.getJSONObject(i);
            folderMap.put(f.getString("folderId"), f);
        }
        List<JSONObject> sorted = topologicalSortFolders(folderMap);

        for (JSONObject folderJson : sorted) {
            String oldFolderId = folderJson.getString("folderId");
            String newFolderId = importFileFolder(topUnit, applicationId, folderJson, folderIdMap, optUser);
            if (StringUtils.isNotBlank(oldFolderId) && StringUtils.isNotBlank(newFolderId)) {
                folderIdMap.put(oldFolderId, newFolderId);
                log.debug("文件夹ID映射: {} -> {}", oldFolderId, newFolderId);
            }
        }
        log.info("文件夹映射数量: {}", folderIdMap.size());
        return folderIdMap;
    }

    /**
     * 对文件夹列表做拓扑排序，保证父文件夹排在子文件夹前面
     */
    private List<JSONObject> topologicalSortFolders(Map<String, JSONObject> folderMap) {
        List<JSONObject> result = new ArrayList<>();
        Set<String> visited = new HashSet<>();
        for (String folderId : folderMap.keySet()) {
            visitFolder(folderId, folderMap, visited, result);
        }
        return result;
    }

    private void visitFolder(String folderId, Map<String, JSONObject> folderMap,
                             Set<String> visited, List<JSONObject> result) {
        if (visited.contains(folderId) || !folderMap.containsKey(folderId)) return;
        visited.add(folderId);
        JSONObject folder = folderMap.get(folderId);
        String parentFolder = folder.getString("parentFolder");
        if (StringUtils.isNotBlank(parentFolder)) {
            visitFolder(parentFolder, folderMap, visited, result);
        }
        result.add(folder);
    }

    /**
     * 导入文件列表，返回文件ID映射
     */
    private Map<String, String> importFiles(String localRepoPath, String topUnit,
                                            String applicationId, Map<String, String> folderIdMap,
                                            String optUser) throws IOException {
        Map<String, String> fileIdMap = new HashMap<>();
        File fileListFile = new File(localRepoPath, "files" + File.separator + "fileList.json");
        if (!fileListFile.exists()) return fileIdMap;

        JSONArray fileListArray = JSON.parseArray(Files.readString(fileListFile.toPath()));
        if (fileListArray == null || fileListArray.isEmpty()) return fileIdMap;

        String filesDir = localRepoPath + File.separator + "files" + File.separator + "folder";
        for (int i = 0; i < fileListArray.size(); i++) {
            JSONObject fileJson = fileListArray.getJSONObject(i);
            String oldFileId = fileJson.getString("fileId");
            String oldFolderId = fileJson.getString("folderId");
            if (StringUtils.isNotBlank(oldFolderId) && folderIdMap.containsKey(oldFolderId)) {
                fileJson.put("folderId", folderIdMap.get(oldFolderId));
            }
            String fileMd5 = fileJson.getString("fileMd5");
            File fileContent = new File(filesDir + File.separator + fileMd5 + ".dat");
            String newFileId = importFile(topUnit, applicationId, fileJson, fileContent, optUser);
            if (StringUtils.isNotBlank(oldFileId) && StringUtils.isNotBlank(newFileId)) {
                fileIdMap.put(oldFileId, newFileId);
                log.debug("文件ID映射: {} -> {}", oldFileId, newFileId);
            }
        }
        log.info("文件映射数量: {}", fileIdMap.size());
        return fileIdMap;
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
     * 设计文档文件扩展名：requirement 用 Markdown，其余 JSON 型用 .json
     */
    private static String documentFileExt(String docType) {
        return ApplicationDocument.DOC_TYPE_REQUIREMENT.equals(docType) ? ".md" : ".json";
    }

    /**
     * 导出版本迁移需要的设计期文档（requirement/tableDesign/applicationMap），
     * workspace/testStats 为环境相关状态不迁移。
     * 文件规则：默认文档 documents/{docType}.{ext}，命名文档 documents/{docType}.{docId}.{ext}
     *
     * @return ER 设计引用的表ID列表（用于元数据导出）
     */
    private List<String> exportApplicationDocuments(String appId, String repPath) throws IOException {
        List<String> tableIds = new ArrayList<>();
        List<ApplicationDocument> documents = applicationDocumentManager.listApplicationDocuments(appId);
        if (documents == null) {
            return tableIds;
        }
        for (ApplicationDocument doc : documents) {
            String docType = doc.getDocType();
            if (!ApplicationDocument.DOC_TYPE_REQUIREMENT.equals(docType)
                    && !ApplicationDocument.DOC_TYPE_TABLE_DESIGN.equals(docType)
                    && !ApplicationDocument.DOC_TYPE_APPLICATION_MAP.equals(docType)) {
                continue;
            }
            if (StringUtils.isBlank(doc.getDocContent())) {
                continue;
            }
            String dir = doc.isApplicationLevel()
                    ? repPath + File.separator + "documents"
                    : repPath + File.separator + "modules" + File.separator + doc.getModuleId()
                            + File.separator + "documents";
            String fileName = docType
                    + (doc.getDocName() != null ? "." + doc.getDocId() : "")
                    + documentFileExt(docType);
            saveStringToFile(doc.getDocContent(), dir + File.separator + fileName);
            if (ApplicationDocument.DOC_TYPE_TABLE_DESIGN.equals(docType)) {
                List<String> ids = TableDesignJsonUtils.extraReferenceTables(
                        JSON.parseObject(doc.getDocContent()), "TV");
                if (ids != null) {
                    tableIds.addAll(ids);
                }
            }
        }
        return tableIds;
    }

    /**
     * 导出模块数据（页面、接口、流程）
     */
    private void exportModuleData(String tempDir, ModuleInfo moduleInfo, boolean isPublished) throws Exception {
        String moduleId = moduleInfo.getModuleId();
        String modulesDir = tempDir + File.separator + "modules" + File.separator + moduleId;
        FileSystemOpt.createDirect(modulesDir);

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
                            throw new ObjectException(I18nSupport.getMessage("error.500.file_copy_failed", e.getMessage()), e);
                        }
                    });
        }
    }

    /**
     * 导入文件夹
     *
     * @param topUnit       租户单位
     * @param applicationId 应用ID
     * @param folderJson    文件夹JSON数据
     * @param folderIdMap   已有的文件夹ID映射（用于处理父文件夹引用）
     * @param optUser       操作用户
     * @return 新的文件夹ID
     */
    private String importFileFolder(String topUnit, String applicationId, JSONObject folderJson,
                                    Map<String, String> folderIdMap, String optUser) {
        try {
            String oldFolderId = folderJson.getString("folderId");
            // FileFolderInfo 父文件夹字段为 parentFolder
            String oldParentFolder = folderJson.getString("parentFolder");

            FileFolderInfo newFolder = folderJson.to(FileFolderInfo.class);
            newFolder.setFolderId(null); // 清空ID，让系统生成新ID
            newFolder.setLibraryId(applicationId);
            newFolder.setCreator(optUser);
            newFolder.setCreateTime(DatetimeOpt.currentUtilDate());

            // 替换父文件夹ID（父文件夹需已在 folderIdMap 中，调用方需保证导入顺序）
            if (StringUtils.isNotBlank(oldParentFolder) && folderIdMap.containsKey(oldParentFolder)) {
                newFolder.setParentFolder(folderIdMap.get(oldParentFolder));
                log.debug("替换文件夹的 parentFolder: {} -> {}", oldParentFolder, folderIdMap.get(oldParentFolder));
            }

            fileFolderInfoDao.saveNewObject(newFolder);
            log.info("导入文件夹成功: {} -> {}", oldFolderId, newFolder.getFolderId());
            return newFolder.getFolderId();

        } catch (Exception e) {
            log.error("导入文件夹失败: {}", folderJson.getString("folderId"), e);
            return null;
        }
    }

    /**
     * 导入文件
     *
     * @param topUnit       租户单位
     * @param applicationId 应用ID
     * @param fileJson      文件JSON数据
     * @param fileContent   文件内容
     * @param optUser       操作用户
     * @return 新的文件ID
     */
    private String importFile(String topUnit, String applicationId, JSONObject fileJson,
                              File fileContent, String optUser) {
        try {
            String oldFileId = fileJson.getString("fileId");
            String fileMd5 = fileJson.getString("fileMd5");
            String fileFolderId = fileJson.getString("folderId");
            // 设置 libraryId 为应用ID
            fileJson.put("libraryId", applicationId);
            fileJson.put("topUnit", topUnit);

            // 转换为 FileInfo 对象
            FileInfo newFile = fileJson.to(FileInfo.class);

            // 先检查是否已存在相同的文件（仅根据 libraryId 和 fileMd5和fileFolderId 去重，不用旧fileId）
            if (StringUtils.isNotBlank(fileMd5)) {
                Map<String, Object> queryParams = new HashMap<>();
                queryParams.put("libraryId", applicationId);
                queryParams.put("fileMd5", fileMd5);
                queryParams.put("folderId", fileFolderId);
                List<FileInfo> existingFiles = fileInfoDao.listObjectsByProperties(queryParams);

                if (existingFiles != null && !existingFiles.isEmpty()) {
                    // 找到相同的文件，使用已存在的文件ID
                    FileInfo existingFile = existingFiles.get(0);
                    String existingFileId = existingFile.getFileId();
                    log.info("文件已存在，使用已有文件ID: {} -> {} (MD5: {})", oldFileId, existingFileId, fileMd5);
                    return existingFileId;
                }
            }

            // 文件不存在，需要导入新文件
            newFile.setFileId(null); // 清空ID，让系统生成新ID
            newFile.setFileOwner(optUser);
            newFile.setCreateTime(DatetimeOpt.currentUtilDate());

            // 如果文件内容存在，上传文件
            if (fileContent != null && fileContent.exists()) {
                try (InputStream inputStream = Files.newInputStream(fileContent.toPath())) {
                    // 调用 fileManager 保存文件
                    String newFileId = fileManager.saveFile(newFile, inputStream);
                    log.info("导入新文件成功: {} -> {} (MD5: {})", oldFileId, newFileId, fileMd5);
                    return newFileId;
                }
            } else {
                log.warn("文件内容不存在: {} (MD5: {})", oldFileId, fileMd5);
                return null;
            }

        } catch (Exception e) {
            log.error("导入文件失败", e);
            return null;
        }
    }
}
