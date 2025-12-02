package net.locode.platform.application.service.impl;

import com.centit.support.algorithm.StringBaseOpt;
import com.centit.support.file.FileIOOpt;
import com.centit.support.file.FileSystemOpt;
import com.google.gson.JsonArray;
import com.google.gson.JsonElement;
import com.google.gson.JsonObject;
import com.google.gson.JsonParser;
import net.locode.platform.application.service.GitLabManager;
import net.locode.platform.config.ApplicationProperties;
import org.eclipse.jgit.api.Git;
import org.eclipse.jgit.api.PullCommand;
import org.eclipse.jgit.api.PushCommand;
import org.eclipse.jgit.lib.StoredConfig;
import org.eclipse.jgit.transport.RefSpec;
import org.eclipse.jgit.transport.UsernamePasswordCredentialsProvider;
import org.eclipse.jgit.transport.URIish;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Service;


import java.io.File;
import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.StandardCopyOption;


@Service
public class GitLabManagerImpl implements GitLabManager {

    private String gitlabUrl;
    private String gitlabToken;
    private String githubUrl;
    private String githubToken;
    private String gitlabBranch = "master";  // 默认分支
    private String githubBranch = "master";  // 默认分支
    @Autowired
    private ApplicationProperties applicationProperties;

    public GitLabManagerImpl() {
    }
    public GitLabManagerImpl(ApplicationProperties applicationProperties) {
        this.applicationProperties = applicationProperties;
    }

    /**
     * 同时上传到GitLab和GitHub
     */
    public void createCommit(String gitConfig, String filePath) throws Exception {
        setGitConfig(gitConfig);
        String fileName = FileSystemOpt.extractFullFileName(filePath);
        String commitMessage = "Add " + fileName;
        String localRepoPath = applicationProperties.getApp().getGitDir();
        initLocalRepository(localRepoPath);
        try (Git git = Git.open(new File(localRepoPath))) {
            // 复制文件到仓库目录
            File sourceFile = new File(filePath);
            File destFile = new File(localRepoPath, fileName);
            Files.copy(sourceFile.toPath(), destFile.toPath(), StandardCopyOption.REPLACE_EXISTING);

            // 添加文件到索引
            git.add().addFilepattern(fileName).call();

            // 提交更改
            git.commit().setMessage(commitMessage).call();

            // 推送到GitLab
            if (!StringBaseOpt.isNvl(gitlabUrl) && !StringBaseOpt.isNvl(gitlabToken)) {
                StoredConfig config = git.getRepository().getConfig();
                config.setString("remote", "origin", "url", gitlabUrl);
                config.setString("remote", "origin", "fetch", "+refs/heads/*:refs/remotes/origin/*");
                config.save();

                // 执行拉取
                PullCommand pullCommand = git.pull();
                pullCommand.setRemote("origin");
                pullCommand.setRemoteBranchName(gitlabBranch);
                pullCommand.setCredentialsProvider(new UsernamePasswordCredentialsProvider("oauth2", gitlabToken));
                pullCommand.call();

                // 执行推送
                PushCommand gitlabPush = git.push();
                gitlabPush.setCredentialsProvider(new UsernamePasswordCredentialsProvider("oauth2", gitlabToken));
                gitlabPush.setRemote("origin");
                gitlabPush.setRefSpecs(new RefSpec("refs/heads/" + gitlabBranch + ":refs/heads/" + gitlabBranch));
                gitlabPush.call();
            }
            // 推送到GitHub
            if (!StringBaseOpt.isNvl(githubUrl) && !StringBaseOpt.isNvl(githubToken)) {
                StoredConfig config = git.getRepository().getConfig();
                config.setString("remote", "github", "url", githubUrl);
                config.setString("remote", "github", "fetch", "+refs/heads/*:refs/remotes/github/*");
                config.save();

                // 执行拉取
                PullCommand pullCommand = git.pull();
                pullCommand.setRemote("github");
                pullCommand.setRemoteBranchName(githubBranch);
                pullCommand.setCredentialsProvider(new UsernamePasswordCredentialsProvider("token", githubToken));
                pullCommand.call();

                PushCommand githubPush = git.push();
                githubPush.setCredentialsProvider(new UsernamePasswordCredentialsProvider("token", githubToken));
                githubPush.setRemote("github");
                githubPush.setRefSpecs(new RefSpec("refs/heads/" + githubBranch + ":refs/heads/" + githubBranch));
                githubPush.call();
            }
        }
    }

    /**
     * 初始化本地 Git 仓库
     *
     * @param localRepoPath 本地仓库路径
     */
    public void initLocalRepository(String localRepoPath) throws Exception {
        File repoDir = new File(localRepoPath);


            // 如果目录存在但不是Git仓库，则初始化
            try (Git git = Git.open(repoDir)) {
                // 已经是Git仓库，无需操作
            } catch (Exception e) {
                // 初始化新的Git仓库
                try (Git git = Git.init().setDirectory(repoDir).call()) {
                    System.out.println("本地仓库初始化成功: " + localRepoPath);
                }
            }

    }

    private void setGitConfig(String gitConfig) {
        JsonElement parsedElement;
        try {
            parsedElement = JsonParser.parseString(gitConfig);
        } catch (Exception e) {
            throw new RuntimeException("GitLab配置解析失败");
        }

        // 处理数组情况
        if (parsedElement.isJsonArray()) {
            JsonArray configs = parsedElement.getAsJsonArray();
            for (JsonElement element : configs) {
                if (element.isJsonObject()) {
                    JsonObject config = element.getAsJsonObject();
                    JsonElement typeElement = config.get("type");
                    if (typeElement != null && "gitLab".equals(typeElement.getAsString())) {
                        gitlabUrl = config.get("url").getAsString();
                        gitlabToken = config.get("token").getAsString();
                        if (config.has("branch")) {
                            gitlabBranch = config.get("branch").getAsString();
                        }
                    }
                    if (typeElement != null && "gitHub".equals(typeElement.getAsString())) {
                        githubUrl = config.get("url").getAsString();
                        githubToken = config.get("token").getAsString();
                        if (config.has("branch")) {
                            githubBranch = config.get("branch").getAsString();
                        }
                    }
                }
            }
        }
        // 处理单个对象情况
        else if (parsedElement.isJsonObject()) {
            JsonObject config = parsedElement.getAsJsonObject();
            JsonElement typeElement = config.get("type");
            if (typeElement != null && "gitLab".equals(typeElement.getAsString())) {
                gitlabUrl = config.get("url").getAsString();
                gitlabToken = config.get("token").getAsString();
                if (config.has("branch")) {
                    gitlabBranch = config.get("branch").getAsString();
                }
            }
            if (typeElement != null && "gitHub".equals(typeElement.getAsString())) {
                githubUrl = config.get("url").getAsString();
                githubToken = config.get("token").getAsString();
                if (config.has("branch")) {
                    githubBranch = config.get("branch").getAsString();
                }
            }
        }
    }


    public static void main(String[] args) {
        // 替换为你的GitLab服务器地址和私人令牌
        String config = "{\"type\":\"gitLab\",\"url\":\"http://gitlab.centit.com/gitlab/ctm/thirdparty/git4javatest.git\",\"token\":\"Eiy4tu-7SVHhYU7efm5Y\",\"project\":\"ctm/thirdparty/git4javatest\",\"branch\":\"master\"}";
        ApplicationProperties properties = new ApplicationProperties();
        ApplicationProperties.AppConfig app = new ApplicationProperties.AppConfig();
        app.setGitDir("d:\\git\\repository");
        properties.setApp(app);

        GitLabManager manager = new GitLabManagerImpl(properties);
        String filePath = "d:\\BaiduNetdiskDownload\\catalina.2025-11-28.log";
        try {
            manager.createCommit(config,  filePath);
            System.out.println("文件创建并提交成功");
            // 删除项目 (谨慎操作！)
            // manager.deleteProject("your-username/TestProjectFromJava");
            // System.out.println("项目已删除");

        } catch (Exception e) {
            e.printStackTrace();
        }
    }
}
