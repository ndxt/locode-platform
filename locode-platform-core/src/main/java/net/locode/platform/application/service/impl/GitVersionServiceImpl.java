package net.locode.platform.application.service.impl;

import com.alibaba.fastjson2.JSON;
import com.alibaba.fastjson2.JSONArray;
import com.alibaba.fastjson2.JSONObject;
import com.centit.support.common.ObjectException;
import net.locode.platform.application.dao.ApplicationInfoDao;
import net.locode.platform.application.po.ApplicationInfo;
import net.locode.platform.application.service.GitRepoManager;
import net.locode.platform.application.service.GitVersionService;
import net.locode.platform.application.utils.WorkspaceArchive;
import net.locode.platform.application.utils.WorkspaceReferences;
import net.locode.platform.application.vo.GitObjectVersion;
import org.eclipse.jgit.api.Git;
import org.eclipse.jgit.diff.DiffFormatter;
import org.eclipse.jgit.diff.HistogramDiff;
import org.eclipse.jgit.diff.RawText;
import org.eclipse.jgit.diff.RawTextComparator;
import org.eclipse.jgit.revwalk.RevCommit;
import org.eclipse.jgit.revwalk.RevWalk;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Service;

import java.io.ByteArrayOutputStream;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.StandardCopyOption;
import java.util.*;

/** 单对象版本按索引身份定位；回滚创建新 Git 提交，不改在线草稿。 */
@Service
public class GitVersionServiceImpl implements GitVersionService {
    @Autowired private GitRepoManager gitRepoManager;
    @Autowired private ApplicationInfoDao applicationInfoDao;
    @Autowired private WorkspaceVersionArtifacts versionArtifacts;

    @Override
    public List<GitObjectVersion> getObjectHistory(GitObjectVersion query, int maxCount) throws Exception {
        ApplicationInfo app = application(query);
        List<GitObjectVersion> result = new ArrayList<>();
        Path repo = Path.of(gitRepoManager.buildLocalRepoPath(app));
        if (!Files.isDirectory(repo.resolve(".git"))) return result;
        try (Git git = Git.open(repo.toFile()); RevWalk walk = new RevWalk(git.getRepository())) {
            if (git.getRepository().resolve("HEAD") == null) return result;
            for (RevCommit commit : git.log().call()) {
                JSONObject current = entryAt(app, commit.name(), query);
                JSONObject previous = commit.getParentCount() == 0 ? null
                    : entryAt(app, walk.parseCommit(commit.getParent(0)).name(), query);
                if (Objects.equals(current, previous)) continue;
                GitObjectVersion item = result(query, current == null ? previous : current);
                item.setCommitId(commit.name()); item.setShortCommitId(commit.name().substring(0, 7));
                item.setVersionMemo(commit.getShortMessage()); item.setCreator(commit.getAuthorIdent().getName());
                item.setCreateTime(new Date(commit.getCommitTime() * 1000L));
                result.add(item);
                if (result.size() >= (maxCount > 0 ? maxCount : 50)) break;
            }
        }
        return result;
    }

    @Override
    public GitObjectVersion getObjectContentAtVersion(GitObjectVersion query) throws Exception {
        ApplicationInfo app = application(query);
        WorkspaceArchive.Prepared archive = readCommit(app, query.getCommitId());
        JSONObject entry = requiredEntry(archive.index(), query);
        GitObjectVersion result = result(query, entry);
        result.setCommitId(query.getCommitId());
        result.setContent(archive.contents().get(entry.getString("path")));
        return result;
    }

    @Override
    public String diffObjectVersions(GitObjectVersion query, String first, String second) throws Exception {
        ApplicationInfo app = application(query);
        WorkspaceArchive.Prepared before = readCommit(app, first), after = readCommit(app, second);
        RawText left = new RawText(comparison(before, query).getBytes(StandardCharsets.UTF_8));
        RawText right = new RawText(comparison(after, query).getBytes(StandardCharsets.UTF_8));
        var edits = new HistogramDiff().diff(RawTextComparator.DEFAULT, left, right);
        if (edits.isEmpty()) return "";
        ByteArrayOutputStream output = new ByteArrayOutputStream();
        output.write(("--- " + first + "/" + query.getObjectId() + "\n+++ " + second + "/" + query.getObjectId() + "\n").getBytes(StandardCharsets.UTF_8));
        try (DiffFormatter formatter = new DiffFormatter(output)) { formatter.format(edits, left, right); }
        return output.toString(StandardCharsets.UTF_8);
    }

    /** 比较完整工件，包含索引元数据、路径及 React 辅助源码。 */
    private String comparison(WorkspaceArchive.Prepared archive, GitObjectVersion query) {
        JSONObject entry = findEntry(archive.index(), query);
        if (entry == null) return "";
        return JSONObject.of("entry", entry, "content", archive.contents().get(entry.getString("path")))
            .toJSONString(com.alibaba.fastjson2.JSONWriter.Feature.PrettyFormat, com.alibaba.fastjson2.JSONWriter.Feature.MapSortField);
    }

    @Override
    public GitObjectVersion rollbackObjectToVersion(GitObjectVersion query) throws Exception {
        ApplicationInfo app = application(query);
        return save(query, app, readCommit(app, query.getCommitId()), false);
    }

    @Override
    public GitObjectVersion commitObjectVersion(GitObjectVersion query) throws Exception {
        ApplicationInfo app = application(query);
        return save(query, app, versionArtifacts.export(query.getApplicationId(), false), true);
    }

    private GitObjectVersion save(GitObjectVersion query, ApplicationInfo app,
            WorkspaceArchive.Prepared source, boolean currentDraft) throws Exception {
        Path repo = Path.of(gitRepoManager.buildLocalRepoPath(app));
        if (!Files.exists(repo.resolve("artifact-index.json"))) throw invalid("请先创建应用完整版本，再提交单对象版本");
        try (Git git = Git.open(repo.toFile())) {
            if (!git.status().call().isClean()) throw invalid("Git 工作目录有未提交修改，请先处理后再保存版本");
        }
        WorkspaceArchive.Prepared current = WorkspaceArchive.read(repo);
        WorkspaceArchive.Prepared merged = merge(current, source, query, currentDraft);
        Path staging = Files.createTempDirectory("locode-object-version-");
        try {
            Set<String> replaced = new HashSet<>(current.contents().keySet());
            replaced.addAll(List.of("workspace.json", "artifact-index.json"));
            try (var paths = Files.walk(repo)) {
                for (Path path : paths.toList()) {
                    Path relative = repo.relativize(path);
                    if (relative.startsWith(".git")) continue;
                    if (Files.isSymbolicLink(path)) throw invalid("Git 版本目录不能包含符号链接");
                    if (!Files.isRegularFile(path) || replaced.contains(relative.toString().replace('\\', '/'))) continue;
                    Path destination = staging.resolve(relative);
                    Files.createDirectories(destination.getParent());
                    Files.copy(path, destination, StandardCopyOption.REPLACE_EXISTING);
                }
            }
            WorkspaceArchive.write(staging, merged);
            WorkspaceArchive.read(staging);
            String message = query.getVersionMemo();
            if (message == null || message.isBlank()) message = (currentDraft ? "Save " : "Rollback ") + query.getObjectId();
            if (query.getCreator() != null) message = "[" + query.getCreator() + "] " + message;
            JSONObject commit = gitRepoManager.createVersionCommit(app, staging, message);
            GitObjectVersion result = result(query, requiredEntry(merged.index(), query));
            result.setCommitId(commit.getString("commitId")); result.setShortCommitId(commit.getString("shortCommitId"));
            result.setVersionMemo(message); result.setCreateTime(commit.getDate("time"));
            return result;
        } finally { deleteTemporary(staging); }
    }

    static WorkspaceArchive.Prepared merge(WorkspaceArchive.Prepared current, WorkspaceArchive.Prepared source,
            GitObjectVersion query, boolean currentDraft) {
        if (!query.getApplicationId().equals(current.index().getString("sourceApplicationId"))
                || !query.getApplicationId().equals(source.index().getString("sourceApplicationId")))
            throw invalid("单对象提交的版本来源必须是当前应用");
        JSONObject selected = requiredEntry(source.index(), query);
        JSONObject existing = findEntry(current.index(), query);
        if (!currentDraft && existing == null) throw invalid("当前版本中没有该对象，不能通过回滚恢复已删除文件");
        JSONObject workspace = JSON.parseObject(current.workspace().toJSONString());
        JSONArray nodes = workspace.getJSONArray("nodes");
        if (currentDraft) {
            Map<String, JSONObject> incoming = new HashMap<>();
            for (Object value : source.workspace().getJSONArray("nodes")) {
                JSONObject node = (JSONObject) value; incoming.put(node.getString("id"), node);
            }
            if (existing != null) nodes.removeIf(value -> existing.getString("nodeId").equals(((JSONObject) value).getString("id")));
            String nodeId = selected.getString("nodeId");
            while (nodeId != null) {
                JSONObject node = incoming.get(nodeId);
                if (node == null) break;
                String id = nodeId;
                if (nodes.stream().anyMatch(value -> id.equals(((JSONObject) value).getString("id")))) break;
                nodes.add(node); nodeId = node.getString("parentId");
            }
        }
        List<WorkspaceArchive.Artifact> artifacts = new ArrayList<>();
        for (Object value : current.index().getJSONArray("artifacts")) {
            JSONObject entry = (JSONObject) value;
            if (!query.getObjectId().equals(entry.getString("remoteId"))) artifacts.add(artifact(current, entry));
        }
        artifacts.add(artifact(source, selected));
        return WorkspaceArchive.prepare(query.getApplicationId(), workspace, artifacts, Map.of(),
            !currentDraft && "published".equals(current.index().getString("contentState")));
    }

    private static WorkspaceArchive.Artifact artifact(WorkspaceArchive.Prepared archive, JSONObject entry) {
        JSONObject metadata = JSON.parseObject(entry.getJSONObject("metadata").toJSONString());
        if (entry.getJSONArray("sourceFiles") != null) {
            JSONObject modules = new JSONObject();
            for (Object value : entry.getJSONArray("sourceFiles")) {
                JSONObject file = (JSONObject) value;
                modules.put(file.getString("module"), archive.contents().get(file.getString("path")));
            }
            metadata.getJSONObject("pageDefinition").getJSONObject("config").put("modules", modules);
        }
        return new WorkspaceArchive.Artifact(entry.getString("remoteId"), entry.getString("fileType"),
            entry.getString("name"), entry.getString("docType"), metadata,
            archive.contents().get(entry.getString("path")));
    }

    private WorkspaceArchive.Prepared readCommit(ApplicationInfo app, String commit) throws Exception {
        if (commit == null || commit.isBlank()) throw invalid("缺少 Git 提交 ID");
        Path temporary = Files.createTempDirectory("locode-git-read-");
        try {
            String index = gitRepoManager.getFileContentAtCommit(app, commit, "artifact-index.json");
            if (index == null) throw invalid("提交缺少 workspace 工件索引");
            Set<String> paths = new HashSet<>(List.of("artifact-index.json", "workspace.json"));
            for (Object value : JSON.parseObject(index).getJSONArray("artifacts")) {
                JSONObject entry = (JSONObject) value;
                paths.add(entry.getString("path"));
                if (entry.getJSONArray("sourceFiles") != null) for (Object file : entry.getJSONArray("sourceFiles"))
                    paths.add(((JSONObject) file).getString("path"));
            }
            for (String path : paths) {
                Path destination = temporary.resolve(path).normalize();
                if (!destination.startsWith(temporary)) throw invalid("Git 工件路径越界");
                String content = gitRepoManager.getFileContentAtCommit(app, commit, path);
                if (content == null) throw invalid("提交缺少工件文件：" + path);
                Files.createDirectories(destination.getParent()); Files.writeString(destination, content, StandardCharsets.UTF_8);
            }
            return WorkspaceArchive.read(temporary);
        } finally { deleteTemporary(temporary); }
    }

    private JSONObject entryAt(ApplicationInfo app, String commit, GitObjectVersion query) throws Exception {
        String index = gitRepoManager.getFileContentAtCommit(app, commit, "artifact-index.json");
        return index == null ? null : findEntry(JSON.parseObject(index), query);
    }

    private static JSONObject findEntry(JSONObject index, GitObjectVersion query) {
        for (Object value : index.getJSONArray("artifacts")) {
            JSONObject entry = (JSONObject) value;
            if (!query.getObjectId().equals(entry.getString("remoteId"))) continue;
            String family = WorkspaceReferences.family(entry.getString("fileType"));
            String expected = switch (query.getObjectType()) {
                case "P" -> "page"; case "I" -> "api"; case "W" -> "flow"; case "D", "T" -> "document";
                default -> throw invalid("不支持的对象类型");
            };
            if (!expected.equals(family)) throw invalid("对象类型与索引不一致");
            return entry;
        }
        return null;
    }

    private static JSONObject requiredEntry(JSONObject index, GitObjectVersion query) {
        JSONObject entry = findEntry(index, query);
        if (entry == null) throw invalid("版本中不存在对象：" + query.getObjectId());
        return entry;
    }

    private ApplicationInfo application(GitObjectVersion query) {
        if (query.getObjectId() == null || query.getObjectType() == null) throw invalid("缺少对象 ID 或类型");
        ApplicationInfo app = applicationInfoDao.getObjectById(query.getApplicationId());
        if (app == null) throw invalid("应用不存在");
        return app;
    }

    private static GitObjectVersion result(GitObjectVersion query, JSONObject entry) {
        GitObjectVersion result = new GitObjectVersion();
        result.setApplicationId(query.getApplicationId()); result.setObjectId(query.getObjectId());
        result.setObjectType(query.getObjectType()); result.setTopUnit(query.getTopUnit());
        result.setFilePath(entry.getString("path")); return result;
    }

    private static void deleteTemporary(Path root) throws Exception {
        try (var paths = Files.walk(root)) { for (Path path : paths.sorted(Comparator.reverseOrder()).toList()) Files.delete(path); }
    }

    private static ObjectException invalid(String message) {
        return new ObjectException(ObjectException.DATA_VALIDATE_ERROR, message);
    }
}
