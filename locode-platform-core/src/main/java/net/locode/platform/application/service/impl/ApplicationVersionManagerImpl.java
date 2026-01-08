package net.locode.platform.application.service.impl;

import com.alibaba.fastjson2.JSON;
import com.alibaba.fastjson2.JSONWriter;
import com.alibaba.fastjson2.JSONArray;
import com.alibaba.fastjson2.JSONObject;
import com.centit.support.algorithm.DatetimeOpt;
import com.centit.support.algorithm.StringBaseOpt;
import com.centit.support.algorithm.UuidOpt;
import com.centit.support.common.ObjectException;
import com.centit.support.file.FileIOOpt;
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
import net.locode.platform.file.utils.SystemTempFileUtils;
import net.locode.platform.resource.po.DataDictionary;
import net.locode.platform.resource.po.MetaTable;
import net.locode.platform.application.service.ExchangeManager;
import net.locode.platform.resource.service.TableStructManager;
import net.locode.platform.workflow.service.FlowDefine;
import org.apache.commons.lang3.StringUtils;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.io.File;
import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.Paths;
import java.util.ArrayList;
import java.util.List;

/**
 * repo中的目录结构
 * apps/ - 应用相关文件夹
 *   + application.json / - 应用信息文件
 *   + modules/ - 模块相关文件 模块ID为目录名，每个模块一个文件夹
 *      + flowContext.json / - 流程上下文文件
 *      + apis/ - API相关文件夹， 一个接口一个文件
 *      + pages/ - 页面相关文件夹， 一个页面一个文件
 *      + flows/ - 流程相关文件夹， 一个流程一个文件
 * resource/ - 资源相关文件夹
 *    + resources.json / - 数据与服务定义文件
 *    + checkRules.json / - 校验规则文件
 *    + roleFormulas.json/ - 权限表达式文件
 *    + dictionaries / - 字典相关文件夹，一个数据字典一个文件
 * files/ - 静态文件相关文件
 *    + fileFolders.json / - 文件夹信息列表
 *    + fileList.json / - 文件信息列表
 *    + folder1 / - 文件夹1 用于存放文件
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

    private String saveJsonToFile(Object json, String filePath) throws IOException {
        String jsonContent = JSON.toJSONString(json, JSONWriter.Feature.PrettyFormat);
        Files.writeString(Path.of(filePath), jsonContent, StandardCharsets.UTF_8);
        return new File(filePath).getAbsolutePath();
    }
    /**
     * 从开发环境（草稿）创建版本
     *
     * @param appId 应用ID
     * @param versionLabel 版本标签
     * @param noteInfo 备注信息
     * @param optUser 操作人
     * @return 创建的版本信息
     */
    @Override
    public JSONObject createVersionFromDraft(String appId, String versionLabel, String noteInfo, String optUser) {
        // 1. 验证应用是否存在
        ApplicationInfo applicationInfo = applicationInfoDao.getObjectById(appId);
        if (applicationInfo == null) {
            throw new ObjectException("应用不存在: " + appId);
        }

        // 2. 创建临时目录用于存放导出的JSON文件
        String repPath = buildLocalRepoPath(applicationInfo);
        Path tempDir = Paths.get(repPath);
        List<String> filePaths = new ArrayList<>();

        try {
            // 3. 导出应用信息
            JSONObject appData = exchangeManager.exportApplicationInfo(appId);
            if (appData != null) {
                filePaths.add(appData.getString("filePath"));
            }

            // 4. 导出资源信息
            String resourceFilePath = exportResourceInfo(tempDir, appId);
            if (resourceFilePath != null) {
                filePaths.add(resourceFilePath);
            }

            // 5. 导出数据字典
            List<String> dictionaryFiles = exportDataDictionaries(tempDir, appId);
            filePaths.addAll(dictionaryFiles);

            // 6. 导出数据校验规则
            String checkRulesFilePath = exportCheckRules(tempDir, applicationInfo.getTopUnit());
            if (checkRulesFilePath != null) {
                filePaths.add(checkRulesFilePath);
            }

            // 7. 导出权限表达式
            String roleFormulasFilePath = exportRoleFormulas(tempDir, applicationInfo.getTopUnit());
            if (roleFormulasFilePath != null) {
                filePaths.add(roleFormulasFilePath);
            }

            // 8. 获取所有模块并导出模块相关数据
            List<ModuleInfo> modules = moduleInfoDao.listModulesByApp(appId);
            List<String> tableIds = new ArrayList<>();
            for (ModuleInfo module : modules) {
                // 8.1 导出模块的页面、接口、流程
                List<String> moduleFiles = exportModuleData(tempDir, module.getModuleId());
                filePaths.addAll(moduleFiles);

                // 8.2 收集表ID用于导出元数据
                List<String> moduleTableIds = module.extraReferenceTables("TV");
                if (moduleTableIds != null) {
                    tableIds.addAll(moduleTableIds);
                }
            }

            // 9. 导出元数据
            List<String> metadataFiles = exportMetaData(tempDir, tableIds);
            filePaths.addAll(metadataFiles);

            // 10. 提交到Git仓库
            String commitMessage = buildCommitMessage(versionLabel, noteInfo);
            JSONObject commitResult = gitRepoManager.createCommit(applicationInfo, filePaths, commitMessage);

            // 11. 保存版本记录
            ApplicationVersion version = saveVersionRecord(appId, versionLabel, noteInfo,
                    commitResult.getString("commitId"), optUser);

            // 12. 返回结果
            JSONObject result = new JSONObject();
            result.put("success", true);
            result.put("appVersionId", version.getAppVersionId());
            result.put("versionLabel", versionLabel);
            result.put("gitCommitId", version.getGitCommitId());
            result.put("commitResult", commitResult);

            log.info("从开发环境创建版本成功 - appId: {}, versionLabel: {}, commitId: {}",
                    appId, versionLabel, version.getGitCommitId());

            return result;

        } catch (Exception e) {
            log.error("从开发环境创建版本失败 - appId: {}, versionLabel: {}", appId, versionLabel, e);
            throw new ObjectException("创建版本失败: " + e.getMessage(), e);
        }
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
     * 导出应用信息
     */
    private JSONObject exportApplicationInfo(Path tempDir, String appId) throws Exception {
        JSONObject appData = exchangeManager.exportApplicationInfo(appId);
        if (appData == null) {
            return null;
        }

        Path appsDir = tempDir.resolve("apps");
        Files.createDirectories(appsDir);

        String jsonContent = appData.toJSONString(JSONWriter.Feature.PrettyFormat);
        Path filePath = appsDir.resolve("application.json");
        Files.writeString(filePath, jsonContent, StandardCharsets.UTF_8);

        JSONObject result = new JSONObject();
        result.put("filePath", filePath.toAbsolutePath().toString());
        return result;
    }

    /**
     * 导出资源信息
     */
    private String exportResourceInfo(Path tempDir, String appId) throws Exception {
        JSONObject resourceData = exchangeManager.exportResourceInfo(appId);
        if (resourceData == null || resourceData.isEmpty()) {
            return null;
        }

        Path resourceDir = tempDir.resolve("resource");
        Files.createDirectories(resourceDir);

        String jsonContent = resourceData.toJSONString(JSONWriter.Feature.PrettyFormat);
        Path filePath = resourceDir.resolve("resources.json");
        Files.writeString(filePath, jsonContent, StandardCharsets.UTF_8);

        return filePath.toAbsolutePath().toString();
    }

    /**
     * 导出数据字典
     */
    private List<String> exportDataDictionaries(Path tempDir, String appId) throws Exception {
        JSONArray dictionaries = exchangeManager.exportDataDictionary(appId);
        if (dictionaries == null || dictionaries.isEmpty()) {
            return new ArrayList<>();
        }

        Path dictionariesDir = tempDir.resolve("resource").resolve("dictionaries");
        Files.createDirectories(dictionariesDir);

        List<String> filePaths = new ArrayList<>();
        for (Object obj : dictionaries) {
            if (obj instanceof JSONObject dictJson) {
                String catalogCode = dictJson.getString("catalogCode");
                String fileName = (StringUtils.isNotBlank(catalogCode) ? catalogCode : "dictionary") + ".json";
                Path filePath = dictionariesDir.resolve(fileName);
                Files.writeString(filePath, dictJson.toJSONString(JSONWriter.Feature.PrettyFormat), StandardCharsets.UTF_8);
                filePaths.add(filePath.toAbsolutePath().toString());
            }
        }

        return filePaths;
    }

    /**
     * 导出数据校验规则
     */
    private String exportCheckRules(Path tempDir, String topUnit) throws Exception {
        JSONArray checkRules = exchangeManager.exportDataCheckRules(topUnit);
        if (checkRules == null || checkRules.isEmpty()) {
            return null;
        }

        Path resourceDir = tempDir.resolve("resource");
        Files.createDirectories(resourceDir);

        Path filePath = resourceDir.resolve("checkRules.json");
        Files.writeString(filePath, checkRules.toJSONString(JSONWriter.Feature.PrettyFormat), StandardCharsets.UTF_8);

        return filePath.toAbsolutePath().toString();
    }

    /**
     * 导出权限表达式
     */
    private String exportRoleFormulas(Path tempDir, String topUnit) throws Exception {
        JSONArray roleFormulas = exchangeManager.exportRoleFormulas(topUnit);
        if (roleFormulas == null || roleFormulas.isEmpty()) {
            return null;
        }

        Path resourceDir = tempDir.resolve("resource");
        Files.createDirectories(resourceDir);

        Path filePath = resourceDir.resolve("roleFormulas.json");
        Files.writeString(filePath, roleFormulas.toJSONString(JSONWriter.Feature.PrettyFormat), StandardCharsets.UTF_8);

        return filePath.toAbsolutePath().toString();
    }

    /**
     * 导出模块数据（页面、接口、流程）
     */
    private List<String> exportModuleData(Path tempDir, String moduleId) throws Exception {
        List<String> filePaths = new ArrayList<>();

        Path modulesDir = tempDir.resolve("apps").resolve("modules").resolve(moduleId);
        Files.createDirectories(modulesDir);

        // 导出流程上下文
        JSONObject flowContext = exchangeManager.exportFlowContextDefines(moduleId);
        if (flowContext != null && !flowContext.isEmpty()) {
            Path filePath = modulesDir.resolve("flowContext.json");
            Files.writeString(filePath, flowContext.toJSONString(JSONWriter.Feature.PrettyFormat), StandardCharsets.UTF_8);
            filePaths.add(filePath.toAbsolutePath().toString());
        }

        // 导出页面草稿
        JSONArray pageDrafts = exchangeManager.exportPageDraftsByModule(moduleId);
        if (pageDrafts != null && !pageDrafts.isEmpty()) {
            Path pagesDir = modulesDir.resolve("pages");
            Files.createDirectories(pagesDir);
            for (Object obj : pageDrafts) {
                if (obj instanceof JSONObject pageJson) {
                    String pageId = pageJson.getString("pageId");
                    String fileName = StringUtils.isNotBlank(pageId) ? pageId + ".json" : "page.json";
                    Path filePath = pagesDir.resolve(fileName);
                    Files.writeString(filePath, pageJson.toJSONString(JSONWriter.Feature.PrettyFormat), StandardCharsets.UTF_8);
                    filePaths.add(filePath.toAbsolutePath().toString());
                }
            }
        }

        // 导出接口草稿
        JSONArray apiDrafts = exchangeManager.exportOptApiDraftsByModule(moduleId);
        if (apiDrafts != null && !apiDrafts.isEmpty()) {
            Path apisDir = modulesDir.resolve("apis");
            Files.createDirectories(apisDir);
            for (Object obj : apiDrafts) {
                if (obj instanceof JSONObject apiJson) {
                    String apiId = apiJson.getString("optApiId");
                    String fileName = StringUtils.isNotBlank(apiId) ? apiId + ".json" : "api.json";
                    Path filePath = apisDir.resolve(fileName);
                    Files.writeString(filePath, apiJson.toJSONString(JSONWriter.Feature.PrettyFormat), StandardCharsets.UTF_8);
                    filePaths.add(filePath.toAbsolutePath().toString());
                }
            }
        }

        // 导出流程草稿
        JSONArray flowDrafts = exchangeManager.exportFlowDrafts(moduleId);
        if (flowDrafts != null && !flowDrafts.isEmpty()) {
            Path flowsDir = modulesDir.resolve("flows");
            Files.createDirectories(flowsDir);
            for (Object obj : flowDrafts) {
                if (obj instanceof JSONObject flowJson) {
                    String flowCode = flowJson.getString("flowCode");
                    String fileName = StringUtils.isNotBlank(flowCode) ? flowCode + ".json" : "flow.json";
                    Path filePath = flowsDir.resolve(fileName);
                    Files.writeString(filePath, flowJson.toJSONString(JSONWriter.Feature.PrettyFormat), StandardCharsets.UTF_8);
                    filePaths.add(filePath.toAbsolutePath().toString());
                }
            }
        }

        return filePaths;
    }

    /**
     * 导出元数据
     */
    private List<String> exportMetaData(Path tempDir, List<String> tableIds) throws Exception {
        if (tableIds == null || tableIds.isEmpty()) {
            return new ArrayList<>();
        }

        JSONArray metadataArray = exchangeManager.exportMetaData(tableIds);
        if (metadataArray == null || metadataArray.isEmpty()) {
            return new ArrayList<>();
        }

        Path resourceDir = tempDir.resolve("resource");
        Files.createDirectories(resourceDir);

        List<String> filePaths = new ArrayList<>();
        // 保存所有元数据到一个文件
        Path filePath = resourceDir.resolve("metaData.json");
        Files.writeString(filePath, metadataArray.toJSONString(JSONWriter.Feature.PrettyFormat), StandardCharsets.UTF_8);
        filePaths.add(filePath.toAbsolutePath().toString());

        return filePaths;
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

    /**
     * 保存版本记录
     */
    private ApplicationVersion saveVersionRecord(String appId, String versionLabel, String noteInfo,
                                                   String commitId, String optUser) {
        ApplicationVersion version = new ApplicationVersion();
        version.setAppVersionId(UuidOpt.getUuidAsString22());
        version.setApplicationId(appId);
        version.setVersionLabel(versionLabel);
        version.setSourceType("L"); // L: locode平台
        version.setVersionType("D"); // D: draft开发版本
        version.setGitCommitId(commitId);
        version.setNoteInfo(noteInfo);
        version.setCreateTime(DatetimeOpt.currentUtilDate());
        version.setCreator(optUser);
        version.setMergeStatus("N"); // N: 未合并

        applicationVersionDao.saveNewObject(version);
        return version;
    }

    //2. 从运行环境 创建版本

    //3. 将版本提交到 Git仓库

    //4. 从git获取版本

    //5. 从文件版本导入开发环境

    //6. 从文件版本导入运行环境 : 调用导入到开发环境，然后调用 页面、接口 和 流程的发布操作

    //7. 下载版本

    //8. 上传版本

    //9. 删除版本

}
