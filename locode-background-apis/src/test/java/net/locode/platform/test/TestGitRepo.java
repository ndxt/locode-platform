package net.locode.platform.test;

import com.alibaba.fastjson2.JSONArray;
import com.alibaba.fastjson2.JSONObject;
import net.locode.platform.application.po.ApplicationInfo;
import net.locode.platform.application.service.GitRepoManager;
import net.locode.platform.application.service.impl.GitRepoManagerImpl;
import net.locode.platform.config.ApplicationProperties;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;

import java.util.Arrays;
import java.util.List;

/**
 * Git仓库管理测试类
 * 测试本地和远程Git操作的分离场景
 */
public class TestGitRepo {
    private static final Logger logger = LoggerFactory.getLogger(TestGitRepo.class);

    public static void main(String[] args) {
        // 配置GitLab连接信息
        String gitConfig = "{\"gitType\":\"gitLab\",\"gitUrl\":\"http://gitlab.centit.com/gitlab/ctm/thirdparty/git4javatest.git\",\"gitToken\":\"Eiy4tu-7SVHhYU7efm5Y\",\"localBranch\":\"master\",\"remoteBranch\":\"master\"}";

        // 配置应用属性
        ApplicationProperties properties = new ApplicationProperties();
        ApplicationProperties.AppConfig app = new ApplicationProperties.AppConfig();
        app.setRepoDir("d:\\git\\repository");
        app.setHome("d:");
        properties.setApp(app);

        // 创建应用信息
        ApplicationInfo applicationInfo = new ApplicationInfo();
        applicationInfo.setApplicationId("test");
        applicationInfo.setAppName("测试应用");
        applicationInfo.setGitConfig(JSONObject.parseObject(gitConfig));

        // 创建Git仓库管理器
        GitRepoManager manager = new GitRepoManagerImpl(properties);

        // 测试文件列表
        List<String> files = Arrays.asList("d:\\BaiduNetdiskDownload\\test.json");

        // 运行测试场景
        runTestScenarios(manager, applicationInfo, files);
    }

    /**
     * 运行各种测试场景
     */
    private static void runTestScenarios(GitRepoManager manager, ApplicationInfo appInfo, List<String> files) {
        logger.info("========== 开始Git操作测试 ==========");

        // 场景1：仅本地提交（不推送）
        // testLocalCommitOnly(manager, appInfo, files);

        // 场景2：本地提交 + 推送到远程
        // testCommitAndPush(manager, appInfo, files);

        // 场景3：查看仓库状态
        // testCheckStatus(manager, appInfo);

        // 场景4：查看本地仓库信息
        // testGetLocalInfo(manager, appInfo);

        // 场景5：版本回滚
        // testRollback(manager, appInfo);

        // 场景6：查看提交差异
        // testGetDiff(manager, appInfo);

        logger.info("========== Git操作测试结束 ==========");
    }

    /**
     * 场景1：仅本地提交（不推送到远程）
     * 适用于：先在本地完成开发和提交，稍后再统一推送
     */
    private static void testLocalCommitOnly(GitRepoManager manager, ApplicationInfo appInfo, List<String> files) {
        logger.info("\n--- 场景1：仅本地提交 ---");
        try {
            JSONObject result = manager.createCommit(appInfo, files, "本地测试提交");
            logger.info("本地提交结果: {}", result.toJSONString());
            logger.info("提交ID: {}", result.getString("commitId"));
            logger.info("文件数量: {}", result.getInteger("files"));
        } catch (Exception e) {
            logger.error("本地提交失败", e);
        }
    }

    /**
     * 场景2：本地提交 + 推送到远程
     * 适用于：完成本地开发后立即同步到远程仓库
     */
    private static void testCommitAndPush(GitRepoManager manager, ApplicationInfo appInfo, List<String> files) {
        logger.info("\n--- 场景2：本地提交 + 远程推送 ---");
        try {
            // 步骤1：本地提交
            JSONObject commitResult = manager.createCommit(appInfo, files, "测试提交并推送");
            logger.info("本地提交成功: {}", commitResult.getString("commitId"));

            // 步骤2：推送到远程
            String pushResult = manager.pushToRemote(appInfo);
            logger.info("远程推送结果: {}", pushResult);

        } catch (Exception e) {
            logger.error("提交或推送失败", e);
        }
    }

    /**
     * 场景3：查看仓库状态
     * 适用于：检查当前工作区状态
     */
    private static void testCheckStatus(GitRepoManager manager, ApplicationInfo appInfo) {
        logger.info("\n--- 场景3：查看仓库状态 ---");
        try {
            String status = manager.checkRepositoryStatus(appInfo);
            logger.info("仓库状态:\n{}", status);
        } catch (Exception e) {
            logger.error("获取仓库状态失败", e);
        }
    }

    /**
     * 场景4：查看本地仓库信息
     * 适用于：查看最近的提交记录
     */
    private static void testGetLocalInfo(GitRepoManager manager, ApplicationInfo appInfo) {
        logger.info("\n--- 场景4：查看本地仓库信息 ---");
        try {
            JSONArray info = manager.getLocalRepositoryInfo(appInfo, 10);
            logger.info("本地仓库信息:\n{}", info.toJSONString());
        } catch (Exception e) {
            logger.error("获取仓库信息失败", e);
        }
    }

    /**
     * 场景5：版本回滚
     * 适用于：回退到指定的历史版本
     */
    private static void testRollback(GitRepoManager manager, ApplicationInfo appInfo) {
        logger.info("\n--- 场景5：版本回滚 ---");
        try {
            // 先获取最近的提交记录，找到一个commitId
            JSONArray info = manager.getLocalRepositoryInfo(appInfo, 5);
            logger.info("最近的提交:\n{}", info.toJSONString());

            // 回滚到指定版本（这里需要替换为实际的commitId）
            String rollbackResult = manager.rollbackToVersion(appInfo, "5e39a6147e84f1451a2048bd978b96f7569cd519");
            logger.info("回滚结果: {}", rollbackResult);

        } catch (Exception e) {
            logger.error("版本回滚失败", e);
        }
    }

    /**
     * 场景6：查看提交差异
     * 适用于：对比两个版本之间的文件变更
     */
    private static void testGetDiff(GitRepoManager manager, ApplicationInfo appInfo) {
        logger.info("\n--- 场景6：查看提交差异 ---");
        try {
            // 对比两个提交之间的差异
            String diff = manager.getDiff(appInfo, "5e39a6147e84f1451a2048bd978b96f7569cd519", "HEAD").toJSONString();
            logger.info("提交差异:\n{}", diff);

        } catch (Exception e) {
            logger.error("获取差异失败", e);
        }
    }

    /**
     * 完整的工作流示例：开发 -> 提交 -> 推送 -> 检查
     */
    private static void testCompleteWorkflow(GitRepoManager manager, ApplicationInfo appInfo, List<String> files) {
        logger.info("\n--- 完整工作流示例 ---");

        try {
            // 1. 开发完成后，查看当前状态
            logger.info("步骤1：查看当前仓库状态");
            String status = manager.checkRepositoryStatus(appInfo);
            logger.info("当前状态: {}", status);

            // 2. 提交更改到本地
            logger.info("步骤2：提交到本地仓库");
            JSONObject commitResult = manager.createCommit(appInfo, files, "完成功能开发");
            logger.info("提交成功，commitId: {}", commitResult.getString("commitId"));

            // 3. 推送到远程仓库
            logger.info("步骤3：推送到远程仓库");
            String pushResult = manager.pushToRemote(appInfo);
            logger.info("推送完成: {}", pushResult);

            // 4. 再次检查状态确认
            logger.info("步骤4：确认推送后的状态");
            String finalStatus = manager.checkRepositoryStatus(appInfo);
            logger.info("最终状态: {}", finalStatus);

        } catch (Exception e) {
            logger.error("工作流执行失败", e);
        }
    }
}
