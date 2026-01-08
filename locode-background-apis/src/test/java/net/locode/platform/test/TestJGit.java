package net.locode.platform.test;

import net.locode.platform.application.po.ApplicationInfo;
import net.locode.platform.application.service.GitRepoManager;
import net.locode.platform.application.service.impl.GitRepoManagerImpl;
import net.locode.platform.config.ApplicationProperties;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;

import java.util.Arrays;
import java.util.List;

public class TestJGit {
    private static final Logger logger = LoggerFactory.getLogger(TestJGit.class);
    public static void main(String[] args) {
        // 替换为你的GitLab服务器地址和私人令牌
        String config = "{\"type\":\"gitLab\",\"url\":\"http://gitlab.centit.com/gitlab/ctm/thirdparty/git4javatest.git\",\"token\":\"Eiy4tu-7SVHhYU7efm5Y\",\"project\":\"ctm/thirdparty/git4javatest\",\"branch\":\"master\"}";
        ApplicationProperties properties = new ApplicationProperties();
        ApplicationProperties.AppConfig app = new ApplicationProperties.AppConfig();
        app.setRepoDir("d:\\git\\repository");
        app.setHome("d:");
        properties.setApp(app);
        ApplicationInfo applicationInfo = new ApplicationInfo();
        applicationInfo.setApplicationId("test");
        applicationInfo.setAppName("测试");
        applicationInfo.setGitConfig(config);
        GitRepoManager manager = new GitRepoManagerImpl(properties);
        List<String> files = Arrays.asList(
                "d:\\BaiduNetdiskDownload\\test.json"
        );
        try {
//            System.out.println(manager.createCommit(applicationInfo, files, null));
//            System.out.println(manager.rollbackToVersion(applicationInfo, "5e39a6147e84f1451a2048bd978b96f7569cd519"));
//            System.out.println(manager.getLocalRepositoryInfo(applicationInfo, 10));
            System.out.println(manager.checkRepositoryStatus(applicationInfo));
        } catch (Exception e) {
            logger.error("执行Git操作时发生异常", e);
        }
    }
}
