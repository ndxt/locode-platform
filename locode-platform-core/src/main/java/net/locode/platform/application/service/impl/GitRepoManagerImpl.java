package net.locode.platform.application.service.impl;

import com.alibaba.fastjson2.JSONArray;
import com.alibaba.fastjson2.JSONObject;
import com.centit.support.algorithm.StringBaseOpt;
import com.centit.support.algorithm.ZipCompressor;
import com.centit.support.common.ObjectException;
import com.centit.support.file.FileSystemOpt;
import lombok.Data;
import lombok.extern.slf4j.Slf4j;
import net.locode.platform.application.po.ApplicationInfo;
import net.locode.platform.application.service.GitRepoManager;
import net.locode.platform.config.ApplicationProperties;
import net.locode.platform.file.po.FileInfo;
import net.locode.platform.file.service.FileManager;
import net.locode.platform.framework.common.I18nSupport;
import org.eclipse.jgit.api.*;
import org.eclipse.jgit.api.errors.GitAPIException;
import org.eclipse.jgit.diff.DiffEntry;
import org.eclipse.jgit.diff.DiffFormatter;
import org.eclipse.jgit.lib.ObjectId;
import org.eclipse.jgit.lib.ObjectLoader;
import org.eclipse.jgit.lib.ObjectReader;
import org.eclipse.jgit.lib.StoredConfig;
import org.eclipse.jgit.revwalk.RevCommit;
import org.eclipse.jgit.revwalk.RevWalk;
import org.eclipse.jgit.transport.*;
import org.eclipse.jgit.treewalk.CanonicalTreeParser;
import org.eclipse.jgit.treewalk.TreeWalk;
import org.eclipse.jgit.treewalk.filter.PathFilter;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Service;
import org.springframework.util.Assert;

import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.IOException;
import java.io.InputStream;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.Paths;
import java.nio.file.StandardCopyOption;
import java.util.*;
import java.util.concurrent.ConcurrentHashMap;

/**
 * Git仓库管理服务实现类
 * 提供应用相关的Git版本控制功能，包括：
 * - 本地仓库初始化和管理
 * - 文件提交和推送
 * - 版本回滚
 * - 差异比较
 * - 状态查询
 *
 * @author Claude
 * @since 2026-01-07
 */
@Slf4j
@Service("gitRepoManager")
public class GitRepoManagerImpl implements GitRepoManager {

    private static final String DEFAULT_BRANCH = "master";
    private static final String REMOTE_ORIGIN = "origin";
    private static final String REMOTE_GITHUB = "github";
    private static final String GITLAB_OAUTH_USER = "oauth2";
    private static final String GITHUB_TOKEN_USER = "token";
    private static final String COMMIT_MSG_PREFIX = "Batch add files: ";

    private final ApplicationProperties applicationProperties;
    @Autowired
    private FileManager fileManager;

    /**
     * Git配置信息封装类
     */
    @Data
    private static class GitConfigInfo {
        private String gitType;
        private String gitUrl;
        private String gitToken;
        private String localBranch;
        private String remoteBranch;

        public GitConfigInfo() {
            localBranch = DEFAULT_BRANCH;
            remoteBranch = DEFAULT_BRANCH;
        }

        public boolean hasRemoteConfig() {
            return !StringBaseOpt.isNvl(gitUrl) && !StringBaseOpt.isNvl(gitToken);
        }

        public boolean isGitLab() {
            return "gitlab".equalsIgnoreCase(gitType);
        }

        public boolean isGitHub() {
            return "github".equalsIgnoreCase(gitType);
        }

        public CredentialsProvider getCredentialsProvider() {
            if (isGitLab()) {
                return new UsernamePasswordCredentialsProvider(GITLAB_OAUTH_USER, gitToken);
            } else if (isGitHub()) {
                return new UsernamePasswordCredentialsProvider(GITHUB_TOKEN_USER, gitToken);
            }
            return null;
        }

        public String getRemoteName() {
            if (isGitHub()) {
                return REMOTE_GITHUB;
            }
            return REMOTE_ORIGIN;
        }
    }

    @Autowired
    public GitRepoManagerImpl(ApplicationProperties applicationProperties) {
        this.applicationProperties = applicationProperties;
    }

    /**
     * 获取本地仓库的提交记录
     *
     * @param applicationInfo 应用程序信息对象，用于构建本地仓库路径
     * @param count           要获取的最近提交记录的数量
     * @return 提交记录数组，每个记录包含 commitId、shortCommitId、message、author、time 等字段
     * @throws Exception 当无法访问或读取git仓库时抛出异常
     */
    @Override
    public JSONArray getLocalRepositoryInfo(ApplicationInfo applicationInfo, int count) throws Exception {
        validateApplicationInfo(applicationInfo);
        String localRepoPath = buildLocalRepoPath(applicationInfo);
        if (isNotGitRepositoryValid(localRepoPath)) {
            throw new ObjectException(I18nSupport.getMessage("error.611.git_repo_not_initialized"));
        }
        try (Git git = Git.open(new File(localRepoPath))) {
            JSONArray commitArray = new JSONArray();
            // 获取最新的提交信息
            Iterable<RevCommit> commits = git.log().setMaxCount(count).call();
            for (RevCommit commit : commits) {
                JSONObject commitObj = new JSONObject();
                commitObj.put("commitId", commit.getId().getName());
                commitObj.put("shortCommitId", commit.getId().getName().substring(0, 7));
                commitObj.put("message", commit.getShortMessage());
                commitObj.put("fullMessage", commit.getFullMessage());
                commitObj.put("author", commit.getAuthorIdent().getName());
                commitObj.put("authorEmail", commit.getAuthorIdent().getEmailAddress());
                commitObj.put("time", new Date(commit.getCommitTime() * 1000L));
                commitArray.add(commitObj);
            }
            if (commitArray.isEmpty()) {
                log.debug("暂无提交记录 - applicationId: {}", applicationInfo.getApplicationId());
            }
            return commitArray;
        } catch (Exception e) {
            log.error("获取本地仓库信息失败 - applicationId: {}, path: {}",
                    applicationInfo.getApplicationId(), localRepoPath, e);
            throw new ObjectException(I18nSupport.getMessage("error.500.git_repo_init_failed", e.getMessage()), e);
        }
    }

    /**
     * 创建本地提交（仅本地操作，不涉及远程推送）
     *
     * @param applicationInfo 应用信息
     * @param filePaths       文件路径列表
     * @param commitMessage   提交信息
     * @return 提交结果 JSONObject，包含 success、commitId、message、files、author、time 等字段
     */
    @Override
    public JSONObject createCommit(ApplicationInfo applicationInfo, List<String> filePaths, String commitMessage) throws Exception {
        validateApplicationInfo(applicationInfo);
        Assert.notEmpty(filePaths, "文件路径列表不能为空");

        GitConfigInfo configInfo = parseGitConfig(applicationInfo.getGitConfig());
        if (StringBaseOpt.isNvl(commitMessage)) {
            commitMessage = COMMIT_MSG_PREFIX + filePaths.size() + " files";
        }

        String localRepoPath = buildLocalRepoPath(applicationInfo);
        initLocalRepository(localRepoPath);

        JSONObject result = new JSONObject();
        result.put("success", false);
        result.put("timestamp", System.currentTimeMillis());

        try (Git git = Git.open(new File(localRepoPath))) {
            // 切换到指定分支
            checkoutBranch(git, configInfo.getLocalBranch());

            // 批量复制文件到仓库目录
            List<String> relativePaths = new ArrayList<>(filePaths);
            Path repo = Path.of(localRepoPath).toAbsolutePath().normalize();
            for (String relative : relativePaths) {
                Path file = repo.resolve(relative).normalize();
                if (Path.of(relative).isAbsolute() || !file.startsWith(repo) || relative.startsWith(".git")
                        || !Files.isRegularFile(file)) throw new IOException("无效仓库文件：" + relative);
            }

            // 批量添加文件到索引
            addFilesToIndex(git, relativePaths);

            // 提交更改到本地仓库
            RevCommit commit = git.commit().setMessage(commitMessage).call();

            // 构建返回结果
            result.put("success", true);
            result.put("commitId", commit.getName());
            result.put("shortCommitId", commit.getName().substring(0, 7));
            result.put("message", commitMessage);
            result.put("files", relativePaths.size());
            result.put("author", commit.getAuthorIdent().getName());
            result.put("time", new Date(commit.getCommitTime() * 1000L));
            result.put("branch", configInfo.getLocalBranch());

            log.info("本地提交成功 - commitId: {}, message: {}, files: {}",
                    commit.getName(), commitMessage, relativePaths.size());

        } catch (Exception e) {
            log.error("Git本地提交失败 - applicationId: {}, files: {}",
                    applicationInfo.getApplicationId(), filePaths, e);
            result.put("error", e.getMessage());
            throw new ObjectException(I18nSupport.getMessage("error.500.git_commit_failed", e.getMessage()), e);
        }

        return result;
    }

    /**
     * 推送到远程仓库（分离的远程操作）
     *
     * @param applicationInfo 应用信息
     * @param forcePush       是否强制推送（以本地为准，不拉取远程）
     * @return 推送结果消息
     */
    @Override
    public String pushToRemote(ApplicationInfo applicationInfo, boolean forcePush) throws Exception {
        validateApplicationInfo(applicationInfo);

        GitConfigInfo configInfo = parseGitConfig(applicationInfo.getGitConfig());
        if (!configInfo.hasRemoteConfig()) {
            throw new IllegalStateException("未配置远程仓库信息，无法推送");
        }

        String localRepoPath = buildLocalRepoPath(applicationInfo);
        if (isNotGitRepositoryValid(localRepoPath)) {
            throw new ObjectException(I18nSupport.getMessage("error.611.git_repo_not_exist"));
        }

        StringBuilder pushMessage = new StringBuilder();

        try (Git git = Git.open(new File(localRepoPath))) {
            checkoutBranch(git, configInfo.getLocalBranch());
            performRemotePush(git, configInfo, pushMessage, forcePush);

            log.info("远程推送成功 - applicationId: {}, forcePush: {}", applicationInfo.getApplicationId(), forcePush);

        } catch (Exception e) {
            log.error("推送远程仓库失败 - applicationId: {}",
                    applicationInfo.getApplicationId(), e);
            throw new ObjectException(I18nSupport.getMessage("error.500.git_push_failed", e.getMessage()), e);
        }

        return pushMessage.toString();
    }

    /** 完整版本按源根目录保留相对路径，移除上一版本中已不存在的受控文件。 */
    @Override
    public JSONObject createVersionCommit(ApplicationInfo applicationInfo, Path sourceRoot, String message) throws Exception {
        validateApplicationInfo(applicationInfo);
        Path source = sourceRoot.toAbsolutePath().normalize();
        Path target = Path.of(buildLocalRepoPath(applicationInfo)).toAbsolutePath().normalize();
        if (source.equals(target)) throw new IOException("版本暂存目录不能是目标仓库");
        initLocalRepository(target.toString());
        List<String> relativePaths = new ArrayList<>();
        try (var files = Files.walk(source)) {
            for (Path file : files.filter(Files::isRegularFile).sorted().toList()) {
                if (Files.isSymbolicLink(file)) throw new IOException("版本文件不能是链接");
                String relative = source.relativize(file).toString().replace('\\', '/');
                if (relative.equals(".git") || relative.startsWith(".git/")) throw new IOException("版本包不能包含 .git");
                relativePaths.add(relative);
            }
        }
        try (Git git = Git.open(target.toFile())) {
            checkoutBranch(git, parseGitConfig(applicationInfo.getGitConfig()).getLocalBranch());
            Set<String> current = new HashSet<>(relativePaths);
            var index = git.getRepository().readDirCache();
            List<String> removed = new ArrayList<>();
            for (int i = 0; i < index.getEntryCount(); i++) {
                String path = index.getEntry(i).getPathString();
                if (!current.contains(path)) removed.add(path);
            }
            if (!removed.isEmpty()) {
                var remove = git.rm();
                for (String path : removed) remove.addFilepattern(path);
                remove.call();
            }
            for (String relative : relativePaths) {
                Path destination = target.resolve(relative).normalize();
                if (!destination.startsWith(target)) throw new IOException("版本路径越界");
                for (Path parent = destination; parent != null && parent.startsWith(target); parent = parent.getParent())
                    if (Files.isSymbolicLink(parent)) throw new IOException("仓库目标包含链接");
                Files.createDirectories(destination.getParent());
                Files.copy(source.resolve(relative), destination, StandardCopyOption.REPLACE_EXISTING);
            }
        }
        return createCommit(applicationInfo, relativePaths, message);
    }

    /**
     * 批量添加文件到Git索引
     */
    private void addFilesToIndex(Git git, List<String> relativePaths) throws GitAPIException {
        AddCommand addCmd = git.add();
        for (String relativePath : relativePaths) {
            addCmd.addFilepattern(relativePath);
        }
        addCmd.call();
        log.debug("已添加 {} 个文件到索引", relativePaths.size());
    }

    /**
     * 执行远程推送操作
     *
     * @param forcePush 是否强制推送（以本地为准，不拉取远程）
     */
    private void performRemotePush(Git git, GitConfigInfo configInfo, StringBuilder pushMessage, boolean forcePush) throws Exception {
        validateRemoteUrl(configInfo.gitUrl);
        String remoteName = configInfo.getRemoteName();
        CredentialsProvider credentials = configInfo.getCredentialsProvider();

        // 配置远程仓库
        configureRemote(git, remoteName, configInfo.gitUrl);

        // 非强制推送时先拉取远程更改
        if (!forcePush) {
            pullFromRemote(git, remoteName, configInfo.remoteBranch, credentials);
        }

        // 推送更改
        pushToRemote(git, remoteName, configInfo.remoteBranch, credentials, pushMessage,
                configInfo.isGitHub() ? "GitHub" : "GitLab", forcePush);
    }

    /**
     * 验证远程URL有效性
     */
    private void validateRemoteUrl(String remoteUrl) {
        if (StringBaseOpt.isNvl(remoteUrl)) {
            throw new IllegalArgumentException("远程URL不能为空");
        }

        // 基本URL格式验证
        if (!remoteUrl.matches("^(https?://|git@).*")) {
            throw new IllegalArgumentException("无效的Git URL格式: " + remoteUrl);
        }

        log.debug("远程URL验证通过: {}", remoteUrl);
    }

    /**
     * 回滚应用到指定版本
     *
     * @param applicationInfo 应用信息对象，包含git配置等信息
     * @param commitId        要回滚到的commit ID
     * @return 返回回滚结果描述字符串
     * @throws Exception 当回滚过程中发生错误时抛出异常
     */
    @Override
    public String rollbackToVersion(ApplicationInfo applicationInfo, String commitId) throws Exception {
        validateApplicationInfo(applicationInfo);
        Assert.hasText(commitId, "Commit ID不能为空");

        String localRepoPath = buildLocalRepoPath(applicationInfo);
        GitConfigInfo configInfo = parseGitConfig(applicationInfo.getGitConfig());

        if (isNotGitRepositoryValid(localRepoPath)) {
            throw new ObjectException(I18nSupport.getMessage("error.611.git_repo_not_exist"));
        }

        StringBuilder resultMessage = new StringBuilder();
        try (Git git = Git.open(new File(localRepoPath))) {
            // 验证commit ID是否存在
            ObjectId objectId = git.getRepository().resolve(commitId);
            if (objectId == null) {
                throw new IllegalArgumentException("无效的Commit ID: " + commitId);
            }

            boolean hasRemoteOperation = false;

            // 如果配置了远程仓库，执行远程回滚
            if (configInfo.hasRemoteConfig()) {
                hasRemoteOperation = true;
                performRemoteRollback(git, commitId, configInfo, resultMessage);
            }

            // 如果没有配置远程仓库，或远程回滚失败，则执行本地回滚
            if (!hasRemoteOperation) {
                performLocalRollback(git, configInfo, commitId, resultMessage);
            }

            log.info("版本回滚成功 - applicationId: {}, commitId: {}, remote: {}",
                    applicationInfo.getApplicationId(), commitId, hasRemoteOperation);

        } catch (Exception e) {
            log.error("版本回滚失败 - applicationId: {}, commitId: {}",
                    applicationInfo.getApplicationId(), commitId, e);
            throw new ObjectException(I18nSupport.getMessage("error.500.git_rollback_failed", e.getMessage()), e);
        }

        return resultMessage.toString();
    }

    /**
     * 执行本地回滚操作
     */
    private void performLocalRollback(Git git, GitConfigInfo configInfo, String commitId, StringBuilder resultMessage) throws Exception {
        checkoutBranch(git, configInfo.localBranch);
        executeReset(git, commitId);
        resultMessage.append("本地回滚成功\n");
        resultMessage.append("已回退到版本: ").append(commitId).append("\n");
        log.info("本地回滚完成 - branch: {}, commit: {}", configInfo.localBranch, commitId);
    }

    /**
     * 执行远程回滚操作
     */
    private void performRemoteRollback(Git git, String commitId, GitConfigInfo configInfo, StringBuilder resultMessage) throws Exception {
        String remoteName = configInfo.getRemoteName();
        CredentialsProvider credentials = configInfo.getCredentialsProvider();

        // 配置远程仓库
        configureRemote(git, remoteName, configInfo.gitUrl);

        // 拉取远程更改
        pullFromRemote(git, remoteName, configInfo.remoteBranch, credentials);

        // 执行重置
        executeReset(git, commitId);

        // 推送回滚结果（强制推送，因为回滚会改变历史）
        pushToRemote(git, remoteName, configInfo.remoteBranch, credentials, resultMessage,
                configInfo.isGitHub() ? "GitHub" : "GitLab", true);

        resultMessage.insert(0, "远程回滚成功\n");
        log.info("远程回滚完成 - remote: {}, branch: {}, commit: {}", remoteName, configInfo.remoteBranch, commitId);
    }

    /**
     * 检查仓库状态
     *
     * @param applicationInfo 应用信息
     * @return 仓库状态信息
     * @throws Exception 异常
     */
    @Override
    public String checkRepositoryStatus(ApplicationInfo applicationInfo) throws Exception {
        validateApplicationInfo(applicationInfo);
        String localRepoPath = buildLocalRepoPath(applicationInfo);

        if (isNotGitRepositoryValid(localRepoPath)) {
            return "仓库未初始化";
        }

        GitConfigInfo configInfo = parseGitConfig(applicationInfo.getGitConfig());
        try (Git git = Git.open(new File(localRepoPath))) {
            checkoutBranch(git, configInfo.localBranch);
            return git.status().call().toString();
        } catch (Exception e) {
            log.error("检查仓库状态失败 - applicationId: {}",
                    applicationInfo.getApplicationId(), e);
            throw new ObjectException(I18nSupport.getMessage("error.500.git_status_check_failed", e.getMessage()), e);
        }
    }

    /**
     * 获取文件差异比较
     *
     * @param applicationInfo 应用信息
     * @param commitOldId     旧提交ID
     * @param commitNewId     新提交ID
     * @return 差异信息数组
     * @throws Exception 异常
     */
    @Override
    public JSONArray getDiff(ApplicationInfo applicationInfo, String commitOldId, String commitNewId) throws Exception {
        validateApplicationInfo(applicationInfo);
        Assert.hasText(commitOldId, "旧提交ID不能为空");
        Assert.hasText(commitNewId, "新提交ID不能为空");

        String localRepoPath = buildLocalRepoPath(applicationInfo);
        if (isNotGitRepositoryValid(localRepoPath)) {
            throw new ObjectException(I18nSupport.getMessage("error.611.git_repo_not_exist"));
        }

        GitConfigInfo configInfo = parseGitConfig(applicationInfo.getGitConfig());
        try (Git git = Git.open(new File(localRepoPath))) {
            checkoutBranch(git, configInfo.localBranch);

            // 验证commit ID是否存在
            ObjectId oldObjectId = git.getRepository().resolve(commitOldId);
            ObjectId newObjectId = git.getRepository().resolve(commitNewId);
            if (oldObjectId == null || newObjectId == null) {
                throw new IllegalArgumentException("无效的Commit ID");
            }

            List<DiffEntry> diffs = git.diff()
                    .setOldTree(prepareTreeParser(git.getRepository(), commitOldId))
                    .setNewTree(prepareTreeParser(git.getRepository(), commitNewId))
                    .call();

            JSONArray diffArray = new JSONArray();
            for (DiffEntry diff : diffs) {
                JSONObject diffObj = new JSONObject();
                diffObj.put("changeType", diff.getChangeType().toString());
                diffObj.put("oldPath", diff.getOldPath());
                diffObj.put("newPath", diff.getNewPath());
                diffArray.add(diffObj);
            }

            log.info("获取差异成功 - old: {}, new: {}, count: {}", commitOldId, commitNewId, diffs.size());
            return diffArray;

        } catch (Exception e) {
            log.error("获取差异失败 - applicationId: {}, old: {}, new: {}",
                    applicationInfo.getApplicationId(), commitOldId, commitNewId, e);
            throw new ObjectException(I18nSupport.getMessage("error.500.git_diff_failed", e.getMessage()), e);
        }
    }

    /**
     * 准备树解析器用于差异比较
     */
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

    /**
     * 配置远程仓库
     */
    private void configureRemote(Git git, String remoteName, String remoteUrl) throws Exception {
        StoredConfig config = git.getRepository().getConfig();
        config.setString("remote", remoteName, "url", remoteUrl);
        config.setString("remote", remoteName, "fetch", "+refs/heads/*:refs/remotes/" + remoteName + "/*");
        config.save();
        log.debug("配置远程仓库 - remote: {}, url: {}", remoteName, remoteUrl);
    }

    /**
     * 从远程仓库拉取最新版本到本地
     *
     * @param applicationInfo 应用信息
     * @return 拉取结果消息
     */
    @Override
    public String pull(ApplicationInfo applicationInfo) throws Exception {
        validateApplicationInfo(applicationInfo);

        GitConfigInfo configInfo = parseGitConfig(applicationInfo.getGitConfig());
        if (!configInfo.hasRemoteConfig()) {
            throw new IllegalStateException("未配置远程仓库信息，无法拉取");
        }

        String localRepoPath = buildLocalRepoPath(applicationInfo);
        if (isNotGitRepositoryValid(localRepoPath)) {
            throw new ObjectException(I18nSupport.getMessage("error.611.git_repo_not_exist"));
        }

        StringBuilder pullMessage = new StringBuilder();

        try (Git git = Git.open(new File(localRepoPath))) {
            checkoutBranch(git, configInfo.getLocalBranch());

            String remoteName = configInfo.getRemoteName();
            CredentialsProvider credentials = configInfo.getCredentialsProvider();

            // 配置远程仓库
            configureRemote(git, remoteName, configInfo.gitUrl);

            // 调用 pullFromRemote 拉取远程更改
            pullFromRemote(git, remoteName, configInfo.remoteBranch, credentials);

            pullMessage.append("从远程仓库拉取成功\n");
            pullMessage.append("Remote: ").append(remoteName).append("\n");
            pullMessage.append("Branch: ").append(configInfo.remoteBranch).append("\n");

            log.info("从远程仓库拉取成功 - applicationId: {}, remote: {}, branch: {}",
                    applicationInfo.getApplicationId(), remoteName, configInfo.remoteBranch);

        } catch (Exception e) {
            log.error("从远程仓库拉取失败 - applicationId: {}",
                    applicationInfo.getApplicationId(), e);
            throw new ObjectException(I18nSupport.getMessage("error.500.git_pull_failed", e.getMessage()), e);
        }

        return pullMessage.toString();
    }

    /**
     * 克隆本地仓库为ZIP文件
     *
     * @param applicationInfo 应用信息
     * @return ZIP文件ID
     */
    @Override
    public String cloneLocalRepository(ApplicationInfo applicationInfo) throws Exception {
        validateApplicationInfo(applicationInfo);

        String localRepoPath = buildLocalRepoPath(applicationInfo);
        if (isNotGitRepositoryValid(localRepoPath)) {
            throw new ObjectException(I18nSupport.getMessage("error.611.git_repo_not_exist"));
        }

        try {
            // 创建备份目录
            String backupBaseDir = applicationProperties.getApp().getRepoDir() + File.separator + "clone";
            File backupDir = new File(backupBaseDir);
            if (!backupDir.exists()) {
                backupDir.mkdirs();
            }

            // 生成ZIP文件名: applicationId_timestamp.zip
            String timestamp = String.valueOf(System.currentTimeMillis());
            String zipFileName = applicationInfo.getApplicationId() + "_" + timestamp + ".zip";
            String zipFilePath = backupBaseDir + File.separator + zipFileName;

            // 压缩本地仓库为ZIP文件（排除.git目录）
            compressRepositoryToZip(localRepoPath, zipFilePath);

            log.info("克隆本地仓库成功 - applicationId: {}, zipPath: {}",
                    applicationInfo.getApplicationId(), zipFilePath);
            FileInfo fileInfo = new FileInfo();
            fileInfo.setFileName(zipFilePath);
            fileInfo.setFileType("zip");
            fileInfo.setLibraryId("backup");
            fileInfo.setFileOwner("system");
            try (InputStream in = Files.newInputStream(Paths.get(zipFilePath))) {
                String fileId = fileManager.saveFile(fileInfo, in);
                FileSystemOpt.deleteFile(zipFilePath);
                return fileId;
            }

        } catch (Exception e) {
            log.error("克隆本地仓库失败 - applicationId: {}",
                    applicationInfo.getApplicationId(), e);
            throw new ObjectException(I18nSupport.getMessage("error.500.git_clone_failed", e.getMessage()), e);
        }
    }

    /**
     * 压缩仓库目录到ZIP文件（排除.git目录）
     *
     * @param repoPath    仓库路径
     * @param zipFilePath ZIP文件路径
     */
    private void compressRepositoryToZip(String repoPath, String zipFilePath) throws Exception {
        File repoDir = new File(repoPath);
        if (!repoDir.exists()) {
            throw new ObjectException(I18nSupport.getMessage("error.611.git_repo_dir_not_exist", repoPath));
        }

        // 使用ZipCompressor压缩目录
        ZipCompressor.compress(zipFilePath, repoPath);

        log.debug("压缩仓库完成 - repoPath: {}, zipPath: {}", repoPath, zipFilePath);
    }

    /**
     * 从远程仓库拉取更改
     */
    private void pullFromRemote(Git git, String remoteName, String branch, CredentialsProvider credentials) throws Exception {
        PullCommand pullCommand = git.pull();
        pullCommand.setRemote(remoteName);
        pullCommand.setRemoteBranchName(branch);
        pullCommand.setCredentialsProvider(credentials);
        PullResult result = pullCommand.call();
        log.debug("拉取远程更改 - remote: {}, branch: {}, successful: {}",
                remoteName, branch, result.isSuccessful());
    }

    /**
     * 推送到远程仓库
     *
     * @param forcePush 是否强制推送（以本地为准，不拉取远程）
     */
    private void pushToRemote(Git git, String remoteName, String branch,
                              CredentialsProvider credentials, StringBuilder messageBuffer,
                              String platformLabel, boolean forcePush) throws Exception {
        PushCommand pushCommand = git.push();
        pushCommand.setCredentialsProvider(credentials);
        pushCommand.setRemote(remoteName);
        pushCommand.setRefSpecs(new RefSpec("refs/heads/" + branch + ":refs/heads/" + branch));
        pushCommand.setForce(forcePush);
        Iterable<PushResult> results = pushCommand.call();

        handlePushResults(results, messageBuffer, platformLabel);
    }

    /**
     * 处理推送结果
     */
    private void handlePushResults(Iterable<PushResult> results, StringBuilder messageBuffer, String platformLabel) {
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
                log.debug("推送状态: {} {} -> {}", update.getStatus(), update.getSrcRef(), update.getRemoteName());
            }
        }
    }

    /**
     * 执行重置操作
     */
    private void executeReset(Git git, String commitId) throws Exception {
        git.reset()
                .setMode(org.eclipse.jgit.api.ResetCommand.ResetType.HARD)
                .setRef(commitId)
                .call();
        log.debug("执行重置 - commitId: {}", commitId);
    }

    /**
     * 切换分支
     */
    private void checkoutBranch(Git git, String branch) throws Exception {
        if (git.getRepository().resolve("HEAD") == null) {
            git.getRepository().updateRef("HEAD").link("refs/heads/" + branch);
            return;
        }
        ObjectId objectId = git.getRepository().resolve(branch);
        git.checkout()
                .setName(branch)
                .setCreateBranch(objectId == null)
                .call();
        log.debug("切换分支 - branch: {}, isNew: {}", branch, objectId == null);
    }

    /**
     * 构建本地仓库路径
     *
     * @param applicationInfo 应用信息
     * @return 本地仓库完整路径
     */
    @Override
    public String buildLocalRepoPath(ApplicationInfo applicationInfo) {
        return applicationProperties.getApp().getRepoDir() + File.separator +
                applicationInfo.getApplicationId();
    }

    /**
     * 初始化本地 Git 仓库
     *
     * @param localRepoPath 本地仓库路径
     */
    private void initLocalRepository(String localRepoPath) throws Exception {
        File repoDir = new File(localRepoPath);
        File gitDir = new File(repoDir, ".git");
        if (!gitDir.exists()) {
            try (Git ignored = Git.init().setDirectory(repoDir).call()) {
                log.info("本地仓库初始化成功: {}", localRepoPath);
            }
        }
    }

    /**
     * 验证是否为有效的Git仓库
     */
    private boolean isNotGitRepositoryValid(String localRepoPath) {
        File repoDir = new File(localRepoPath);
        File gitDir = new File(repoDir, ".git");
        return !repoDir.exists() || !gitDir.exists();
    }

    /**
     * 验证应用信息
     */
    private void validateApplicationInfo(ApplicationInfo applicationInfo) {
        Assert.notNull(applicationInfo, "应用信息不能为空");
        Assert.hasText(applicationInfo.getApplicationId(), "应用ID不能为空");
        Assert.hasText(applicationInfo.getAppName(), "应用名称不能为空");

        if (applicationProperties.getApp() == null || StringBaseOpt.isNvl(applicationProperties.getApp().getRepoDir())) {
            throw new IllegalStateException("未配置Git仓库目录");
        }
    }

    /**
     * 解析Git配置
     */
    private GitConfigInfo parseGitConfig(JSONObject gitConfig) {
        if (gitConfig == null || gitConfig.isEmpty()) {
            log.warn("Git配置为空，将使用默认配置");
            return new GitConfigInfo();
        }
        return gitConfig.toJavaObject(GitConfigInfo.class);
    }

    /**
     * 检出指定提交（仅切换HEAD指针，不改变工作目录）
     *
     * @param applicationInfo 应用信息
     * @param commitId        提交ID
     */
    @Override
    public void checkoutCommit(ApplicationInfo applicationInfo, String commitId) throws Exception {
        validateApplicationInfo(applicationInfo);
        Assert.hasText(commitId, "Commit ID不能为空");

        String localRepoPath = buildLocalRepoPath(applicationInfo);
        GitConfigInfo configInfo = parseGitConfig(applicationInfo.getGitConfig());

        if (isNotGitRepositoryValid(localRepoPath)) {
            throw new ObjectException(I18nSupport.getMessage("error.611.git_repo_not_exist"));
        }

        try (Git git = Git.open(new File(localRepoPath))) {
            // 切换到指定分支
            checkoutBranch(git, configInfo.getLocalBranch());

            // 验证commit ID是否存在
            ObjectId objectId = git.getRepository().resolve(commitId);
            if (objectId == null) {
                throw new IllegalArgumentException("无效的Commit ID: " + commitId);
            }

            // 使用 --soft 模式重置，仅切换HEAD指针，不改变工作目录
            // 这样可以保留当前工作目录的文件，然后可以访问指定提交的文件
            git.reset()
                    .setMode(org.eclipse.jgit.api.ResetCommand.ResetType.SOFT)
                    .setRef(commitId)
                    .call();

            log.info("检出提交成功 - applicationId: {}, commitId: {}",
                    applicationInfo.getApplicationId(), commitId);

        } catch (Exception e) {
            log.error("检出提交失败 - applicationId: {}, commitId: {}",
                    applicationInfo.getApplicationId(), commitId, e);
            throw new ObjectException(I18nSupport.getMessage("error.500.git_checkout_failed", e.getMessage()), e);
        }
    }

    /**
     * 获取单个文件的提交历史
     */
    @Override
    public JSONArray getFileHistory(ApplicationInfo applicationInfo, String filePath, int maxCount) throws Exception {
        validateApplicationInfo(applicationInfo);
        Assert.hasText(filePath, "文件路径不能为空");

        String localRepoPath = buildLocalRepoPath(applicationInfo);
        if (isNotGitRepositoryValid(localRepoPath)) {
            return new JSONArray();
        }

        try (Git git = Git.open(new File(localRepoPath))) {
            int limit = maxCount > 0 ? maxCount : 50;
            Iterable<RevCommit> commits = git.log().addPath(filePath).setMaxCount(limit).call();
            JSONArray result = new JSONArray();
            for (RevCommit commit : commits) {
                JSONObject obj = new JSONObject();
                obj.put("commitId", commit.getId().getName());
                obj.put("shortCommitId", commit.getId().getName().substring(0, 7));
                obj.put("message", commit.getShortMessage());
                obj.put("fullMessage", commit.getFullMessage());
                obj.put("author", commit.getAuthorIdent().getName());
                obj.put("authorEmail", commit.getAuthorIdent().getEmailAddress());
                obj.put("time", new Date(commit.getCommitTime() * 1000L));
                result.add(obj);
            }
            return result;
        } catch (Exception e) {
            log.error("获取文件历史失败 - applicationId: {}, filePath: {}",
                    applicationInfo.getApplicationId(), filePath, e);
            throw new ObjectException(I18nSupport.getMessage("error.500.git_file_history_failed", e.getMessage()), e);
        }
    }

    /**
     * 获取指定提交中某个文件的内容
     */
    @Override
    public String getFileContentAtCommit(ApplicationInfo applicationInfo, String commitId, String filePath) throws Exception {
        validateApplicationInfo(applicationInfo);
        Assert.hasText(commitId, "Commit ID不能为空");
        Assert.hasText(filePath, "文件路径不能为空");

        String localRepoPath = buildLocalRepoPath(applicationInfo);
        if (isNotGitRepositoryValid(localRepoPath)) {
            throw new ObjectException(I18nSupport.getMessage("error.611.git_repo_not_exist"));
        }

        try (Git git = Git.open(new File(localRepoPath))) {
            org.eclipse.jgit.lib.Repository repo = git.getRepository();
            ObjectId commitObjId = repo.resolve(commitId);
            if (commitObjId == null) {
                throw new IllegalArgumentException("无效的Commit ID: " + commitId);
            }
            try (RevWalk revWalk = new RevWalk(repo)) {
                RevCommit commit = revWalk.parseCommit(commitObjId);
                try (TreeWalk treeWalk = TreeWalk.forPath(repo, filePath, commit.getTree())) {
                    if (treeWalk == null) {
                        return null;
                    }
                    ObjectLoader loader = repo.open(treeWalk.getObjectId(0));
                    return new String(loader.getBytes(), StandardCharsets.UTF_8);
                }
            }
        } catch (IllegalArgumentException e) {
            throw e;
        } catch (Exception e) {
            log.error("获取文件内容失败 - applicationId: {}, commitId: {}, filePath: {}",
                    applicationInfo.getApplicationId(), commitId, filePath, e);
            throw new ObjectException(I18nSupport.getMessage("error.500.git_file_content_failed", e.getMessage()), e);
        }
    }

    /**
     * 获取单个文件在两个提交之间的内容差异
     */
    @Override
    public String getFileDiff(ApplicationInfo applicationInfo, String commitId1, String commitId2, String filePath) throws Exception {
        validateApplicationInfo(applicationInfo);
        Assert.hasText(commitId1, "旧提交ID不能为空");
        Assert.hasText(commitId2, "新提交ID不能为空");
        Assert.hasText(filePath, "文件路径不能为空");

        String localRepoPath = buildLocalRepoPath(applicationInfo);
        if (isNotGitRepositoryValid(localRepoPath)) {
            throw new ObjectException(I18nSupport.getMessage("error.611.git_repo_not_exist"));
        }

        try (Git git = Git.open(new File(localRepoPath))) {
            org.eclipse.jgit.lib.Repository repo = git.getRepository();
            ByteArrayOutputStream out = new ByteArrayOutputStream();
            try (DiffFormatter formatter = new DiffFormatter(out)) {
                formatter.setRepository(repo);
                formatter.setContext(3);
                formatter.setPathFilter(PathFilter.create(filePath));
                List<DiffEntry> diffs = formatter.scan(
                        prepareTreeParser(repo, commitId1),
                        prepareTreeParser(repo, commitId2));
                if (diffs.isEmpty()) {
                    return "";
                }
                for (DiffEntry diff : diffs) {
                    formatter.format(diff);
                }
            }
            return out.toString(StandardCharsets.UTF_8);
        } catch (Exception e) {
            log.error("获取文件差异失败 - applicationId: {}, commitId1: {}, commitId2: {}, filePath: {}",
                    applicationInfo.getApplicationId(), commitId1, commitId2, filePath, e);
            throw new ObjectException(I18nSupport.getMessage("error.500.git_file_diff_failed", e.getMessage()), e);
        }
    }

    /**
     * 将单个文件回滚到指定版本（前进式回滚）
     */
    @Override
    public JSONObject rollbackFile(ApplicationInfo applicationInfo, String commitId, String filePath, String commitMessage) throws Exception {
        validateApplicationInfo(applicationInfo);
        Assert.hasText(commitId, "Commit ID不能为空");
        Assert.hasText(filePath, "文件路径不能为空");

        String localRepoPath = buildLocalRepoPath(applicationInfo);
        if (isNotGitRepositoryValid(localRepoPath)) {
            throw new ObjectException(I18nSupport.getMessage("error.611.git_repo_not_exist"));
        }

        try (Git git = Git.open(new File(localRepoPath))) {
            // 1. 读取目标版本内容
            String content = getFileContentAtCommit(applicationInfo, commitId, filePath);
            if (content == null) {
                throw new IllegalArgumentException("文件在提交 " + commitId + " 中不存在: " + filePath);
            }

            // 2. 写回工作目录
            Path absPath = Paths.get(localRepoPath, filePath);
            Files.createDirectories(absPath.getParent());
            Files.writeString(absPath, content, StandardCharsets.UTF_8);

            // 3. git add + git commit
            git.add().addFilepattern(filePath).call();
            String finalMessage = StringBaseOpt.isNvl(commitMessage)
                    ? "Rollback " + filePath + " to " + commitId.substring(0, 7)
                    : commitMessage;
            RevCommit newCommit = git.commit().setMessage(finalMessage).call();

            // 4. 返回结果
            JSONObject result = new JSONObject();
            result.put("newCommitId", newCommit.getId().getName());
            result.put("shortCommitId", newCommit.getId().getName().substring(0, 7));
            result.put("message", finalMessage);
            result.put("restoredFromCommitId", commitId);
            result.put("filePath", filePath);
            result.put("time", new Date(newCommit.getCommitTime() * 1000L));
            log.info("文件回滚成功 - applicationId: {}, filePath: {}, fromCommit: {}, newCommit: {}",
                    applicationInfo.getApplicationId(), filePath, commitId, newCommit.getId().getName());
            return result;

        } catch (IllegalArgumentException e) {
            throw e;
        } catch (Exception e) {
            if (e.getClass().getSimpleName().contains("LockFailed")) {
                throw new ObjectException(I18nSupport.getMessage("error.611.git_lock_conflict"), e);
            }
            log.error("文件回滚失败 - applicationId: {}, commitId: {}, filePath: {}",
                    applicationInfo.getApplicationId(), commitId, filePath, e);
            throw new ObjectException(I18nSupport.getMessage("error.500.git_file_rollback_failed", e.getMessage()), e);
        }
    }
}
