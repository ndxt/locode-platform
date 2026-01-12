package net.locode.platform.application.service.impl;

import com.alibaba.fastjson2.JSON;
import com.alibaba.fastjson2.JSONArray;
import com.alibaba.fastjson2.JSONObject;
import com.alibaba.fastjson2.JSONWriter;
import com.centit.support.algorithm.DatetimeOpt;
import com.centit.support.common.LeftRightPair;
import com.centit.support.common.ObjectException;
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
import java.util.ArrayList;
import java.util.List;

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
 * + folder1 / - 文件夹1 用于存放文件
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

    /**
     * 从开发环境（草稿）创建版本
     *
     * @param appVersion 版本信息对象
     * @return 创建的版本信息
     */
    private JSONObject createApplicationVersion(ApplicationVersion appVersion, boolean isPublished) {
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

            // 10. 提交到Git仓库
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

            // 11. 保存版本记录
            appVersion.setGitCommitId(commitResult.getString("commitId"));
            appVersion.setCreator(optUser);
            appVersion.setSourceType("L"); // L: locode平台
            appVersion.setVersionType("D"); // D: draft开发版本
            if (appVersion.getCreateTime() == null) {
                appVersion.setCreateTime(DatetimeOpt.currentUtilDate());
            }
            appVersion.setMergeStatus("N"); // N: 未合并
            applicationVersionDao.saveNewObject(appVersion);
            // 12. 返回结果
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
        }finally {
            // 处理完成后删除临时目录
            try {
                Path repoPathObj = Path.of(repPath);
                if (Files.exists(repoPathObj)) {
                    FileSystemOpt.deleteDirect(repPath);
                    log.debug("已删除临时目录: {}", repPath);
                }
            } catch (Exception e) {
                log.warn("删除临时目录失败: {}", repPath, e);
            }
        }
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
        JSONArray flowDrafts = isPublished ? exchangeManager. exportFlowLastVersion(moduleId) :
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

    @Override
    public JSONObject createVersionFromDraft(ApplicationVersion appVersion) {
        return createApplicationVersion(appVersion, false);
    }

    //2. 从运行环境 创建版本
    @Override
    public JSONObject createVersionFromPublished(ApplicationVersion appVersion) {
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

    //4. 从git获取版本，从远程git仓库push到本地

    //5. 从文件版本导入开发环境；只是从repo目录导入最新的文件

    //6. 从文件版本导入运行环境 : 调用导入到开发环境，然后调用 页面、接口 和 流程的发布操作

    //7. 下载版本，这个没有想好怎么处理，一个想法是在创建版本的时候，在backup目录中创建一个备份文件

    //8. 上传版本 ，上传zip解压，并提交到本地的git仓库

    //9. 删除版本，只删除 数据库中的版本记录，和备份文件，不删除git中的实际内容，

}
