package net.locode.platform.application.utils;

import com.alibaba.fastjson2.JSONArray;
import com.alibaba.fastjson2.JSONObject;
import com.centit.support.common.ObjectException;
import org.apache.commons.lang3.StringUtils;

import java.util.*;

/** workspace 与离线交换共用的跨平台相对路径规则。 */
public final class WorkspaceFilePaths {
    private static final Set<String> RESERVED_ROOTS = Set.of(
        ".git", ".locode", "manifest.json", "application.json", "workspace.json", "modules.json", "artifact-index.json",
        "services.json", "checkrules.json", "roleformulas.json",
        "flowcontexts.json", "teststats.json", "dictionaries", "tablestructs", "files", "回收站");

    private WorkspaceFilePaths() { }

    public static void validateName(String name) {
        if (StringUtils.isBlank(name) || name.matches(".*[<>:\"/\\\\|?*\\p{Cntrl}].*")
                || name.endsWith(".") || name.endsWith(" ")
                || name.matches("(?i)(CON|PRN|AUX|NUL|COM[1-9]|LPT[1-9])(\\..*)?")) {
            throw invalid("非法文件名称：" + name);
        }
    }

    public static String segment(String type, String fileType, String name) {
        validateName(name);
        if ("directory".equals(type)) return name;
        if (!"file".equals(type)) throw invalid("非法节点类型：" + type);
        return name + extension(fileType);
    }

    public static String extension(String fileType) {
        if (fileType == null) throw invalid("缺少文件类型");
        return switch (fileType) {
            case "page" -> ".page.json";
            case "mobile" -> ".mobile.json";
            case "react-page" -> ".page.tsx";
            case "api" -> ".api.json";
            case "flow" -> ".flow.json";
            case "md" -> ".md";
            case "db" -> ".db.json";
            case "document" -> ".document.json";
            case "ontology" -> ".ontology.json";
            default -> throw invalid("不支持的文件类型：" + fileType);
        };
    }

    public static boolean isReservedRoot(String segment) {
        return RESERVED_ROOTS.contains(segment.toLowerCase(Locale.ROOT));
    }

    /** 不信任输入 path 字段，只根据父节点和名称计算，不包含开头斜线。 */
    public static Map<String, String> paths(JSONArray nodes) {
        if (nodes == null) throw invalid("缺少 workspace 节点清单");
        Map<String, JSONObject> byId = new LinkedHashMap<>();
        Set<String> remoteIds = new HashSet<>();
        for (Object value : nodes) {
            if (!(value instanceof JSONObject node)) throw invalid("目录节点必须为对象");
            String id = node.getString("id");
            if (StringUtils.isBlank(id) || byId.putIfAbsent(id, node) != null) throw invalid("节点 ID 缺失或重复：" + id);
            segment(node.getString("type"), node.getString("fileType"), node.getString("name"));
            if ("file".equals(node.getString("type"))) {
                String remoteId = node.getString("remoteId");
                String fileType = node.getString("fileType");
                String family = switch (fileType) {
                    case "page", "mobile", "react-page" -> "page";
                    case "md", "db", "document", "ontology" -> "document";
                    default -> fileType;
                };
                if (StringUtils.isBlank(remoteId) || !remoteIds.add(family + ":" + remoteId)) throw invalid("对象 ID 缺失或重复：" + remoteId);
            }
        }
        Map<String, String> result = new LinkedHashMap<>();
        Set<String> occupied = new HashSet<>();
        for (String id : byId.keySet()) {
            Deque<String> chain = new ArrayDeque<>();
            Set<String> visited = new HashSet<>();
            String current = id;
            while (StringUtils.isNotBlank(current) && !result.containsKey(current)) {
                if (!visited.add(current)) throw invalid("目录存在循环：" + id);
                JSONObject node = byId.get(current);
                if (node == null) throw invalid("父目录不存在：" + current);
                chain.push(current);
                String parent = node.getString("parentId");
                if (StringUtils.isNotBlank(parent)) {
                    JSONObject parentNode = byId.get(parent);
                    if (parentNode == null || !"directory".equals(parentNode.getString("type"))) throw invalid("父节点不是有效目录：" + parent);
                }
                current = parent;
            }
            while (!chain.isEmpty()) {
                String next = chain.pop();
                JSONObject node = byId.get(next);
                String parent = node.getString("parentId");
                String part = segment(node.getString("type"), node.getString("fileType"), node.getString("name"));
                if (StringUtils.isBlank(parent) && isReservedRoot(part)) throw invalid("根目录名称为系统保留名称：" + part);
                String path = StringUtils.isBlank(parent) ? part : result.get(parent) + "/" + part;
                if (!occupied.add(path.toLowerCase(Locale.ROOT))) throw invalid("文件路径冲突：" + path);
                result.put(next, path);
            }
        }
        return result;
    }

    private static ObjectException invalid(String message) {
        return new ObjectException(ObjectException.DATA_VALIDATE_ERROR, message);
    }
}
