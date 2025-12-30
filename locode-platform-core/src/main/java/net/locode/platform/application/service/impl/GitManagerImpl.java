package net.locode.platform.application.service.impl;

import com.alibaba.fastjson2.JSON;
import com.alibaba.fastjson2.JSONArray;
import com.alibaba.fastjson2.JSONObject;
import com.centit.support.algorithm.StringBaseOpt;
import net.locode.platform.application.po.ApplicationInfo;
import net.locode.platform.application.service.GitManager;
import net.locode.platform.config.ApplicationProperties;
import org.eclipse.jgit.api.AddCommand;
import org.eclipse.jgit.api.Git;
import org.eclipse.jgit.api.PullCommand;
import org.eclipse.jgit.api.PushCommand;
import org.eclipse.jgit.api.errors.GitAPIException;
import org.eclipse.jgit.diff.DiffEntry;
import org.eclipse.jgit.lib.ObjectId;
import org.eclipse.jgit.lib.ObjectReader;
import org.eclipse.jgit.lib.ReflogEntry;
import org.eclipse.jgit.lib.StoredConfig;
import org.eclipse.jgit.revwalk.RevCommit;
import org.eclipse.jgit.transport.*;
import org.eclipse.jgit.treewalk.CanonicalTreeParser;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Service;

import java.io.File;
import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.StandardCopyOption;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.Date;
import java.util.List;


@Service
public class GitManagerImpl implements GitManager {
    private static final org.slf4j.Logger logger = org.slf4j.LoggerFactory.getLogger(GitManagerImpl.class);
    // TODO 这个全局变量不合适
    private String gitlabUrl;
    private String gitlabToken;
    private String githubUrl;
    private String githubToken;
    private String gitlabBranch = "master";  // 默认分支
    private String githubBranch = "master";  // 默认分支

    private final ApplicationProperties applicationProperties;

    public GitManagerImpl(@Autowired ApplicationProperties applicationProperties) {
        this.applicationProperties = applicationProperties;
    }

    /**
     * 获取本地仓库的提交信息
     *
     * @param applicationInfo 应用程序信息对象，用于构建本地仓库路径
     * @param count           要获取的最近提交记录的数量
     * @return 包含最近提交记录信息的字符串
     * @throws Exception 当无法访问或读取git仓库时抛出异常
     */
    public String getLocalRepositoryInfo(ApplicationInfo applicationInfo, int count) throws Exception {
        String localRepoPath = buildLocalRepoPath(applicationInfo);
        try (Git git = Git.open(new File(localRepoPath))) {
            // 获取最新的提交信息
            Iterable<RevCommit> commits = git.log().setMaxCount(count).call();
            StringBuilder info = new StringBuilder();
            info.append("最近的提交记录:\n");
            for (RevCommit commit : commits) {
                info.append(commit.getId().getName()).append(" - ")
                        .append(commit.getShortMessage()).append(" - ")
                        .append(commit.getAuthorIdent().getName()).append(" - ")
                        .append(new Date(commit.getCommitTime() * 1000L)).append("\n");
            }

            // 添加 reflog 信息
            info.append("\n最近的引用日志记录:\n");
            Iterable<ReflogEntry> reflogs = git.reflog().call();
            int reflogCount = 0;
            for (ReflogEntry reflog : reflogs) {
                if (reflogCount >= count) break;
                info.append(reflog.getNewId().getName()).append(" - ")
                        .append(reflog.getComment()).append(" - ")
                        .append(reflog.getWho().getName()).append(" - ")
                        .append(new Date(reflog.getWho().getWhen().getTime())).append("\n");
                reflogCount++;
            }

            return info.toString();
        }
    }

    /**
     * 目录结构设计如下：
     * 根目录：gitdir/
     * 应用目录：应用名称+应用ID/
     * 功能分类子目录：
     * apps/ - 应用相关文件
     * apis/ - API相关文件
     * pages/ - 页面相关文件
     * flows/ - 流程相关文件
     * dict/ - 字典相关文件
     * metas/ - 元数据相关文件
     * files/ - 静态文件相关文件
     * 文件存储：每个记录对应一个JSON文件
     * 同时上传到GitLab和GitHub
     *
     * @param applicationInfo 应用信息
     * @param filePaths       文件路径列表
     * @param commitMessage   提交信息
     * @return 推送结果
     */
    public String createCommit(ApplicationInfo applicationInfo, List<String> filePaths, String commitMessage) throws Exception {
        setGitConfig(applicationInfo.getGitConfig());

        if (StringBaseOpt.isNvl(commitMessage)) {
            commitMessage = "Batch add files:" + filePaths.toString();
        }

        String localRepoPath = buildLocalRepoPath(applicationInfo);
        initLocalRepository(localRepoPath);
        StringBuilder pushMessage = new StringBuilder();

        try (Git git = Git.open(new File(localRepoPath))) {
            // 批量复制文件到仓库目录
            List<String> relativePaths = new ArrayList<>();
            for (String filePath : filePaths) {
                File sourceFile = new File(filePath);
                String relativePath = getRelativePath(filePath);
                File destFile = new File(localRepoPath, relativePath);

                // 确保目标目录存在
                if (destFile.getParentFile() != null && !destFile.getParentFile().mkdirs() && !destFile.getParentFile().exists()) {
                    throw new RuntimeException("无法创建目标目录: " + destFile.getParentFile().getAbsolutePath());
                }

                Files.copy(sourceFile.toPath(), destFile.toPath(), StandardCopyOption.REPLACE_EXISTING);
                relativePaths.add(relativePath);
            }

            // 批量添加文件到索引
            AddCommand addCmd = git.add();
            for (String relativePath : relativePaths) {
                addCmd.addFilepattern(relativePath);
            }
            addCmd.call();

            // 提交更改
            git.commit().setMessage(commitMessage).call();

            // 推送到GitLab
            if (!StringBaseOpt.isNvl(gitlabUrl) && !StringBaseOpt.isNvl(gitlabToken)) {
                performPushAndPull(git, "origin", gitlabUrl, gitlabBranch, new UsernamePasswordCredentialsProvider("oauth2", gitlabToken), pushMessage, "gitlab");
            }

            // 推送到GitHub
            if (!StringBaseOpt.isNvl(githubUrl) && !StringBaseOpt.isNvl(githubToken)) {
                performPushAndPull(git, "github", githubUrl, githubBranch, new UsernamePasswordCredentialsProvider("token", githubToken), pushMessage, "github");
            }

        } catch (Exception e) {
            logger.error("Git操作过程中发生异常", e); // 日志记录
            throw e;
        }

        return pushMessage.toString();
    }

    /**
     * 回滚应用到指定版本
     *
     * @param applicationInfo 应用信息对象，包含git配置等信息
     * @param commitId        要回滚到的commit ID
     * @return 返回回滚结果描述字符串
     * @throws Exception 当回滚过程中发生错误时抛出异常
     */
    public String rollbackToVersion(ApplicationInfo applicationInfo, String commitId) throws Exception {
        String localRepoPath = buildLocalRepoPath(applicationInfo);
        setGitConfig(applicationInfo.getGitConfig());
        StringBuilder pushMessage = new StringBuilder();
        try (Git git = Git.open(new File(localRepoPath))) {
            boolean hasRemoteOperation = false;

            // 处理GitLab远程回滚操作
            if (!StringBaseOpt.isNvl(gitlabUrl) && !StringBaseOpt.isNvl(gitlabToken)) {
                hasRemoteOperation = true;
                performRemoteRollback(git, commitId, "origin", gitlabUrl, gitlabBranch,
                        new UsernamePasswordCredentialsProvider("oauth2", gitlabToken), pushMessage, "gitlab");
            }
            // 处理GitHub远程回滚操作
            else if (!StringBaseOpt.isNvl(githubUrl) && !StringBaseOpt.isNvl(githubToken)) {
                hasRemoteOperation = true;
                performRemoteRollback(git, commitId, "github", githubUrl, githubBranch,
                        new UsernamePasswordCredentialsProvider("token", githubToken), pushMessage, "github");
            }

            // 如果没有配置远程仓库，则只在本地执行回滚操作
            if (!hasRemoteOperation) {
                executeReset(git, commitId);
                System.out.println("已回退到版本(本地): " + commitId);
            }
        }
        return pushMessage.toString();
    }
    // 添加状态检查功能
    public String checkRepositoryStatus(ApplicationInfo applicationInfo) throws Exception {
        String localRepoPath = buildLocalRepoPath(applicationInfo);
        try (Git git = Git.open(new File(localRepoPath))) {
            return git.status().call().toString();
        }
    }
    // 添加文件差异比较
    public JSONArray getDiff(ApplicationInfo applicationInfo, String commitOldId, String commitNewId) throws Exception {
        String localRepoPath = buildLocalRepoPath(applicationInfo);
        try (Git git = Git.open(new File(localRepoPath))) {
            JSONArray diffArray = new JSONArray();

            List<DiffEntry> diffs = git.diff()
                    .setOldTree(prepareTreeParser(git.getRepository(), commitOldId))
                    .setNewTree(prepareTreeParser(git.getRepository(), commitNewId))
                    .call();

            for (DiffEntry diff : diffs) {
                JSONObject diffObj = new JSONObject();
                diffObj.put("changeType", diff.getChangeType().toString());
                diffObj.put("oldPath", diff.getOldPath());
                diffObj.put("newPath", diff.getNewPath());
                diffArray.add(diffObj);
            }

            return diffArray;
        }
    }

    private CanonicalTreeParser prepareTreeParser(org.eclipse.jgit.lib.Repository repository, String commitId) throws IOException {
        try (ObjectReader reader = repository.newObjectReader()) {
            ObjectId commitObjectId = repository.resolve(commitId + "^{tree}");
            if (commitObjectId == null) {
                throw new IllegalArgumentException("无效的 Commit ID: " + commitId);
            }
            CanonicalTreeParser treeParser = new CanonicalTreeParser();
            treeParser.reset(reader, commitObjectId);
            return treeParser;
        }
    }

    private void performPushAndPull(Git git, String remoteName, String remoteUrl, String branch,
                                    CredentialsProvider credentialsProvider, StringBuilder messageBuffer, String platformLabel) throws IOException, GitAPIException {
        StoredConfig config = git.getRepository().getConfig();
        config.setString("remote", remoteName, "url", remoteUrl);
        config.setString("remote", remoteName, "fetch", "+refs/heads/*:refs/remotes/" + remoteName + "/*");
        config.save();

        // 执行拉取
        PullCommand pullCommand = git.pull();
        pullCommand.setRemote(remoteName);
        pullCommand.setRemoteBranchName(branch);
        pullCommand.setCredentialsProvider(credentialsProvider);
        pullCommand.call();

        // 执行推送
        PushCommand pushCommand = git.push();
        pushCommand.setCredentialsProvider(credentialsProvider);
        pushCommand.setRemote(remoteName);
        pushCommand.setRefSpecs(new RefSpec("refs/heads/" + branch + ":refs/heads/" + branch));
        Iterable<PushResult> results = pushCommand.call();

        messageBuffer.append(platformLabel).append("推送结果:\n");
        for (PushResult result : results) {
            messageBuffer.append("To ").append(result.getURI()).append("\n");
            for (RemoteRefUpdate update : result.getRemoteUpdates()) {
                messageBuffer.append("  ")
                        .append(update.getStatus())
                        .append(" ")
                        .append(update.getSrcRef())
                        .append(" -> ")
                        .append(update.getRemoteName())
                        .append("\n");
            }
        }
    }

    /**
     * 执行远程回滚操作
     */
    private void performRemoteRollback(Git git, String commitId, String remoteName,
                                       String remoteUrl, String branch, UsernamePasswordCredentialsProvider credentials,StringBuilder messageBuffer, String platformLabel) throws Exception {
        // 设置远程配置
        StoredConfig config = git.getRepository().getConfig();
        config.setString("remote", remoteName, "url", remoteUrl);
        config.setString("remote", remoteName, "fetch", "+refs/heads/*:refs/remotes/" + remoteName + "/*");
        config.save();

        // 执行拉取
        PullCommand pullCommand = git.pull();
        pullCommand.setRemote(remoteName);
        pullCommand.setRemoteBranchName(branch);
        pullCommand.setCredentialsProvider(credentials);
        pullCommand.call();

        // 执行回滚
        executeReset(git, commitId);

        // 执行推送
        PushCommand pushCommand = git.push();
        pushCommand.setCredentialsProvider(credentials);
        pushCommand.setRemote(remoteName);
        pushCommand.setRefSpecs(new RefSpec("refs/heads/" + branch + ":refs/heads/" + branch));
        Iterable<PushResult> results = pushCommand.call();

        messageBuffer.append(platformLabel).append("推送结果:\n");
        for (PushResult result : results) {
            messageBuffer.append("To ").append(result.getURI()).append("\n");
            for (RemoteRefUpdate update : result.getRemoteUpdates()) {
                messageBuffer.append("  ")
                        .append(update.getStatus())
                        .append(" ")
                        .append(update.getSrcRef())
                        .append(" -> ")
                        .append(update.getRemoteName())
                        .append("\n");
            }
        }
    }

    /**
     * 执行重置操作
     */
    private void executeReset(Git git, String commitId) throws Exception {
        git.reset().setMode(org.eclipse.jgit.api.ResetCommand.ResetType.HARD)
                .setRef(commitId)
                .call();
    }

    /**
     * 构建本地仓库路径
     *
     * @param applicationInfo 应用信息
     * @return 本地仓库完整路径
     */
    private String buildLocalRepoPath(ApplicationInfo applicationInfo) {
        return applicationProperties.getApp().getGitDir() + File.separator +
                applicationInfo.getAppName() + "(" + applicationInfo.getApplicationId() + ")";
    }

    private String getRelativePath(String fullPath) {
        // 从应用配置中获取基目录
        String baseDir = applicationProperties.getApp().getHome();
        if (baseDir != null && fullPath.startsWith(baseDir)) {
            // 返回相对于基目录的路径，统一使用正斜杠
            String relative = fullPath.substring(baseDir.length());
            // 移除开头的反斜杠并转换为正斜杠
            relative = relative.replace("\\", "/").replaceAll("^/+", "");
            return relative;
        }
        // 如果没有指定基目录或不在基目录下，则返回文件名
        return fullPath.substring(fullPath.lastIndexOf(File.separator) + 1);
    }

    /**
     * 初始化本地 Git 仓库
     *
     * @param localRepoPath 本地仓库路径
     */
    private void initLocalRepository(String localRepoPath) throws Exception {
        File repoDir = new File(localRepoPath);
        File gitDir = new File(repoDir, ".git");
        // 判断 .git 目录是否存在，决定是否初始化仓库
        if (!gitDir.exists()) {
            try (Git git = Git.init().setDirectory(repoDir).call()) {
                System.out.println("本地仓库初始化成功: " + localRepoPath);
            }
        }
    }

    private void setGitConfig(String gitConfig) {
        try {
            Object parsedObject = JSON.parse(gitConfig);
            // 处理数组情况
            if (parsedObject instanceof JSONArray configs) {
                for (Object element : configs) {
                    if (element instanceof JSONObject config) {
                        String type = config.getString("type");
                        if ("gitLab".equals(type)) {
                            gitlabUrl = config.getString("url");
                            gitlabToken = config.getString("token");
                            if (config.containsKey("branch")) {
                                gitlabBranch = config.getString("branch");
                            }
                        }
                        if ("gitHub".equals(type)) {
                            githubUrl = config.getString("url");
                            githubToken = config.getString("token");
                            if (config.containsKey("branch")) {
                                githubBranch = config.getString("branch");
                            }
                        }
                    }
                }
            }
            // 处理单个对象情况
            else if (parsedObject instanceof JSONObject config) {
                String type = config.getString("type");
                if ("gitLab".equals(type)) {
                    gitlabUrl = config.getString("url");
                    gitlabToken = config.getString("token");
                    if (config.containsKey("branch")) {
                        gitlabBranch = config.getString("branch");
                    }
                }
                if ("gitHub".equals(type)) {
                    githubUrl = config.getString("url");
                    githubToken = config.getString("token");
                    if (config.containsKey("branch")) {
                        githubBranch = config.getString("branch");
                    }
                }
            }
        } catch (Exception e) {
            throw new RuntimeException("GitLab配置解析失败");
        }
    }

    // TODO 移动到 测试类中
    public static void main(String[] args) {
        // 替换为你的GitLab服务器地址和私人令牌
        String config = "{\"type\":\"gitLab\",\"url\":\"http://gitlab.centit.com/gitlab/ctm/thirdparty/git4javatest.git\",\"token\":\"Eiy4tu-7SVHhYU7efm5Y\",\"project\":\"ctm/thirdparty/git4javatest\",\"branch\":\"master\"}";
        ApplicationProperties properties = new ApplicationProperties();
        ApplicationProperties.AppConfig app = new ApplicationProperties.AppConfig();
        app.setGitDir("d:\\git\\repository");
        app.setHome("d:");
        properties.setApp(app);
        ApplicationInfo applicationInfo = new ApplicationInfo();
        applicationInfo.setApplicationId("test");
        applicationInfo.setAppName("测试");
        applicationInfo.setGitConfig(config);
        GitManager manager = new GitManagerImpl(properties);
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
