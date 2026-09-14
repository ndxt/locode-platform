package net.locode.platform.application.utils;

import com.alibaba.fastjson2.JSON;
import com.alibaba.fastjson2.JSONArray;
import com.alibaba.fastjson2.JSONObject;
import com.alibaba.fastjson2.JSONWriter;
import com.centit.support.common.ObjectException;
import net.locode.platform.application.po.ApplicationDocument;
import org.apache.commons.lang3.StringUtils;

import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.LinkOption;
import java.nio.file.Path;
import java.nio.file.StandardOpenOption;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.util.*;

/** 离线工件交换格式。只处理包内容和完整性，不进行数据库写入或发布。 */
public final class WorkspaceArchive {
    public static final int FORMAT_VERSION = 1;
    private static final List<String> NODE_FIELDS = List.of(
        "id", "type", "fileType", "docType", "name", "parentId", "remoteId", "sortOrder", "createdAt", "updatedAt");

    private WorkspaceArchive() { }

    /** content 必须由领域转换器提供编辑器规范格式；metadata 保存可逆转换所需的附加字段。 */
    public record Artifact(String remoteId, String fileType, String name, String docType,
                           JSONObject metadata, String content) { }

    public record Prepared(JSONObject workspace, JSONObject index, Map<String, String> contents) { }

    public static Prepared prepare(String applicationId, JSONObject manifest, List<Artifact> artifacts,
                                   Map<String, String> exclusions, boolean published) {
        if (StringUtils.isBlank(applicationId)) throw invalid("缺少来源应用 ID");
        if (manifest == null || !Integer.valueOf(1).equals(manifest.getInteger("version"))
                || !applicationId.equals(manifest.getString("applicationId"))) throw invalid("workspace 版本或应用归属不一致");
        Map<String, String> paths = WorkspaceFilePaths.paths(manifest.getJSONArray("nodes"));
        Set<String> recycledIds = new HashSet<>();
        JSONArray tombstones = manifest.getJSONArray("tombstones");
        if (tombstones != null) {
            for (Object value : tombstones) recycledIds.add(((JSONObject) value).getString("remoteId"));
        }
        Map<String, Artifact> byId = new TreeMap<>();
        for (Artifact artifact : artifacts) {
            WorkspaceFilePaths.segment("file", artifact.fileType(), artifact.name());
            validateDocumentType(artifact.fileType(), artifact.docType());
            if (recycledIds.contains(artifact.remoteId()) || (artifact.metadata() != null
                    && (Boolean.TRUE.equals(artifact.metadata().get("deleted")) || "T".equals(artifact.metadata().get("deleted"))))) {
                throw invalid("版本包不能包含回收对象：" + artifact.remoteId());
            }
            if (StringUtils.isBlank(artifact.remoteId()) || artifact.content() == null
                    || byId.putIfAbsent(artifact.remoteId(), artifact) != null) throw invalid("工件 ID 重复、缺失或内容缺失");
            validateContent(artifact.fileType(), artifact.content());
        }
        JSONArray portableNodes = new JSONArray();
        JSONArray entries = new JSONArray();
        JSONArray excluded = new JSONArray();
        Map<String, String> contents = new LinkedHashMap<>();
        Set<String> registered = new HashSet<>();
        Set<String> occupied = new HashSet<>();
        for (Object value : manifest.getJSONArray("nodes")) {
            JSONObject node = (JSONObject) value;
            String path = paths.get(node.getString("id"));
            if ("file".equals(node.getString("type"))) {
                String remoteId = node.getString("remoteId");
                Artifact artifact = byId.get(remoteId);
                if (artifact == null) {
                    String reason = exclusions.get(remoteId);
                    if (StringUtils.isBlank(reason)) throw invalid("登记对象缺少导出内容：" + remoteId);
                    excluded.add(JSONObject.of("remoteId", remoteId, "path", path, "reason", reason));
                    continue;
                }
                if (!artifact.fileType().equals(node.getString("fileType"))
                        || !Objects.equals(artifact.docType(), node.getString("docType"))) throw invalid("工件与目录类型不一致：" + remoteId);
                registered.add(remoteId);
                addEntry(entries, contents, occupied, artifact, node.getString("id"), path);
            } else {
                if (!occupied.add(path.toLowerCase(Locale.ROOT))) throw invalid("路径重复：" + path);
            }
            JSONObject portable = new JSONObject();
            for (String field : NODE_FIELDS) if (node.containsKey(field)) portable.put(field, node.get(field));
            portableNodes.add(portable);
        }
        if (!registered.equals(byId.keySet())) {
            Set<String> missing = new TreeSet<>(byId.keySet());
            missing.removeAll(registered);
            throw invalid("对象缺少 workspace 文件节点，请先修复数据：" + missing);
        }
        JSONObject workspace = JSONObject.of("version", 1, "applicationId", applicationId, "nodes", portableNodes);
        JSONObject index = JSONObject.of("formatVersion", FORMAT_VERSION, "sourceApplicationId", applicationId,
            "contentState", published ? "published" : "draft", "workspaceSha256", checksum(workspace.toJSONString()),
            "artifacts", entries, "excluded", excluded);
        return new Prepared(workspace, index, Collections.unmodifiableMap(contents));
    }

    private static void addEntry(JSONArray entries, Map<String, String> contents, Set<String> occupied,
                                 Artifact artifact, String nodeId, String path) {
        if (!occupied.add(path.toLowerCase(Locale.ROOT))) throw invalid("路径重复：" + path);
        contents.put(path, artifact.content());
        JSONObject entry = JSONObject.of("remoteId", artifact.remoteId(), "fileType", artifact.fileType(),
            "name", artifact.name(), "docType", artifact.docType(), "nodeId", nodeId, "path", path,
            "sha256", checksum(artifact.content()),
            "metadata", artifact.metadata() == null ? new JSONObject() : JSON.parseObject(artifact.metadata().toJSONString()));
        if ("react-page".equals(artifact.fileType())) {
            JSONObject config = entry.getJSONObject("metadata").getJSONObject("pageDefinition").getJSONObject("config");
            JSONObject modules = config.getJSONObject("modules");
            JSONArray sources = new JSONArray();
            if (modules != null) for (String module : new TreeSet<>(modules.keySet())) {
                String sourcePath = modulePath(path, module);
                if (!occupied.add(sourcePath.toLowerCase(Locale.ROOT))) throw invalid("React 源码路径重复：" + sourcePath);
                String content = modules.getString(module);
                contents.put(sourcePath, content);
                sources.add(JSONObject.of("module", module, "path", sourcePath, "sha256", checksum(content)));
            }
            config.remove("modules");
            entry.put("sourceFiles", sources);
        }
        entries.add(entry);
    }

    private static String modulePath(String pagePath, String module) {
        if (module == null) throw invalid("React 源码缺少模块路径");
        String relative = module.startsWith("./") ? module.substring(2) : module;
        if (relative.contains("\\")) throw invalid("非法 React 源码路径");
        for (String segment : relative.split("/", -1)) WorkspaceFilePaths.validateName(segment);
        return pagePath.substring(0, pagePath.length() - ".page.tsx".length()) + ".modules/" + relative;
    }

    /** 调用前准备全包；写入拒绝覆盖已有路径，根配置可以由调用者单独导出。 */
    public static void write(Path root, Prepared prepared) throws IOException {
        Path absoluteRoot = root.toAbsolutePath().normalize();
        Map<String, String> files = new LinkedHashMap<>(prepared.contents());
        files.put("workspace.json", prepared.workspace().toJSONString());
        files.put("artifact-index.json", JSON.toJSONString(prepared.index(), JSONWriter.Feature.PrettyFormat));
        for (String relative : files.keySet()) {
            Path target = checkedPath(absoluteRoot, relative);
            if (Files.exists(target, LinkOption.NOFOLLOW_LINKS)) throw invalid("导出目标已存在：" + relative);
        }
        for (Map.Entry<String, String> file : files.entrySet()) {
            Path target = checkedPath(absoluteRoot, file.getKey());
            Files.createDirectories(target.getParent());
            Files.writeString(target, file.getValue(), StandardCharsets.UTF_8, StandardOpenOption.CREATE_NEW);
        }
    }

    /** 完成所有工件预检后返回内存内容。调用者不得在此方法成功前写业务数据库。 */
    public static Prepared read(Path root) throws IOException {
        Path absoluteRoot = root.toAbsolutePath().normalize();
        String workspaceText = readFile(absoluteRoot, "workspace.json");
        JSONObject workspace = JSON.parseObject(workspaceText);
        JSONObject index = JSON.parseObject(readFile(absoluteRoot, "artifact-index.json"));
        if (index == null || !Integer.valueOf(FORMAT_VERSION).equals(index.getInteger("formatVersion"))) throw invalid("不支持的离线包格式");
        if (workspace == null || StringUtils.isBlank(index.getString("sourceApplicationId"))
                || !Integer.valueOf(1).equals(workspace.getInteger("version"))
                || !Objects.equals(index.getString("sourceApplicationId"), workspace.getString("applicationId"))
                || !checksum(workspaceText).equals(index.getString("workspaceSha256"))) throw invalid("workspace 归属或校验和不一致");
        if (!"draft".equals(index.getString("contentState")) && !"published".equals(index.getString("contentState"))) throw invalid("非法导出内容状态");
        Map<String, String> paths = WorkspaceFilePaths.paths(workspace.getJSONArray("nodes"));
        Map<String, JSONObject> nodes = new HashMap<>();
        for (Object value : workspace.getJSONArray("nodes")) {
            JSONObject node = (JSONObject) value;
            if ("file".equals(node.getString("type"))) nodes.put(node.getString("id"), node);
        }
        JSONArray entries = index.getJSONArray("artifacts");
        if (entries == null) throw invalid("缺少工件索引");
        Set<String> ids = new HashSet<>();
        Set<String> occupied = new HashSet<>();
        Set<String> seenNodes = new HashSet<>();
        Map<String, String> contents = new LinkedHashMap<>();
        for (Object value : entries) {
            if (!(value instanceof JSONObject entry)) throw invalid("工件索引项必须为对象");
            String id = entry.getString("remoteId");
            String path = entry.getString("path");
            String fileType = entry.getString("fileType");
            validateDocumentType(fileType, entry.getString("docType"));
            if (!(entry.get("metadata") instanceof JSONObject)) throw invalid("工件附加元数据必须为对象");
            Object deleted = entry.getJSONObject("metadata").get("deleted");
            if (Boolean.TRUE.equals(deleted) || "T".equals(deleted)) throw invalid("回收对象不能作为普通工件导入：" + id);
            if (StringUtils.isBlank(id) || !ids.add(id) || StringUtils.isBlank(path)
                    || !occupied.add(path.toLowerCase(Locale.ROOT))) throw invalid("工件身份或路径重复/缺失");
            if (!path.endsWith(WorkspaceFilePaths.extension(fileType))) throw invalid("路径扩展名与工件类型不一致：" + path);
            String nodeId = entry.getString("nodeId");
            JSONObject node = nodes.get(nodeId);
            if (node == null || !seenNodes.add(nodeId) || !id.equals(node.getString("remoteId"))
                    || !fileType.equals(node.getString("fileType")) || !path.equals(paths.get(nodeId))
                    || !Objects.equals(entry.getString("docType"), node.getString("docType"))) throw invalid("工件索引与 workspace 引用不一致：" + id);
            String content = readFile(absoluteRoot, path);
            if (!checksum(content).equals(entry.getString("sha256"))) throw invalid("工件内容校验失败：" + path);
            validateContent(fileType, content);
            contents.put(path, content);
            if ("react-page".equals(fileType)) {
                JSONArray sources = entry.getJSONArray("sourceFiles");
                if (sources == null) throw invalid("React 页面缺少源码索引");
                JSONObject modules = new JSONObject();
                for (Object sourceValue : sources) {
                    JSONObject source = (JSONObject) sourceValue;
                    String module = source.getString("module");
                    String sourcePath = modulePath(path, module);
                    if (!sourcePath.equals(source.getString("path")) || modules.containsKey(module)
                            || !occupied.add(sourcePath.toLowerCase(Locale.ROOT))) throw invalid("React 源码索引重复或路径不一致");
                    String sourceContent = readFile(absoluteRoot, sourcePath);
                    if (!checksum(sourceContent).equals(source.getString("sha256"))) throw invalid("React 源码校验失败：" + sourcePath);
                    modules.put(module, sourceContent); contents.put(sourcePath, sourceContent);
                }
                entry.getJSONObject("metadata").getJSONObject("pageDefinition").getJSONObject("config").put("modules", modules);
            }
        }
        if (seenNodes.size() != nodes.size()) throw invalid("workspace 存在没有工件的文件引用");
        return new Prepared(workspace, index, Collections.unmodifiableMap(contents));
    }

    private static String readFile(Path root, String relative) throws IOException {
        Path file = checkedPath(root, relative);
        if (!Files.isRegularFile(file, LinkOption.NOFOLLOW_LINKS)) throw invalid("离线文件不存在：" + relative);
        return Files.readString(file, StandardCharsets.UTF_8);
    }

    private static Path checkedPath(Path root, String relative) {
        if (StringUtils.isBlank(relative) || relative.startsWith("/") || relative.contains("\\")) throw invalid("非法相对路径：" + relative);
        for (String segment : relative.split("/", -1)) WorkspaceFilePaths.validateName(segment);
        Path target = root.resolve(relative).normalize();
        if (!target.startsWith(root) || target.equals(root)) throw invalid("路径越界：" + relative);
        for (Path cursor = target; cursor != null; cursor = cursor.getParent()) {
            if (Files.isSymbolicLink(cursor)) throw invalid("离线路径不允许符号链接：" + relative);
            if (!cursor.equals(target) && Files.exists(cursor, LinkOption.NOFOLLOW_LINKS)
                    && !Files.isDirectory(cursor, LinkOption.NOFOLLOW_LINKS)) throw invalid("路径父级不是目录：" + relative);
        }
        return target;
    }

    private static void validateContent(String fileType, String content) {
        if (!Set.of("md", "react-page").contains(fileType)) {
            try { JSON.parse(content); } catch (RuntimeException error) { throw invalid("工件不是有效 JSON：" + fileType); }
            if (StringUtils.isBlank(content)) throw invalid("JSON 工件内容为空：" + fileType);
        }
    }

    private static void validateDocumentType(String fileType, String docType) {
        if (fileType == null) throw invalid("缺少工件文件类型");
        if (Set.of("md", "db", "document", "ontology").contains(fileType)) {
            if (StringUtils.isBlank(docType) || ApplicationDocument.isSingletonDocType(docType)
                    || ("md".equals(fileType) && !ApplicationDocument.DOC_TYPE_REQUIREMENT.equals(docType)
                            && !ApplicationDocument.DOC_TYPE_DEVELOP_PLAN.equals(docType))
                    || ("db".equals(fileType) && !"tableDesign".equals(docType))
                    || ("ontology".equals(fileType) && !"ontology".equals(docType))
                    || ("document".equals(fileType) && Set.of("requirement", "plan", "tableDesign").contains(docType))) {
                throw invalid("工件文档类型不一致或属于根配置：" + docType);
            }
        } else if (docType != null) throw invalid("非文档工件不能携带 docType");
    }

    private static String checksum(String content) {
        try {
            return HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256").digest(content.getBytes(StandardCharsets.UTF_8)));
        } catch (NoSuchAlgorithmException error) {
            throw new IllegalStateException(error);
        }
    }

    private static ObjectException invalid(String message) {
        return new ObjectException(ObjectException.DATA_VALIDATE_ERROR, message);
    }
}
