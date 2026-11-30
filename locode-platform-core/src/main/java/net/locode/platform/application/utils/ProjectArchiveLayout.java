package net.locode.platform.application.utils;

import com.alibaba.fastjson2.JSONObject;
import com.centit.support.common.ObjectException;
import net.locode.platform.framework.common.I18nSupport;
import org.apache.commons.lang3.StringUtils;

import java.util.Map;

/** Storage paths only; native identities and definition states remain in the manifest and bodies. */
public final class ProjectArchiveLayout {
    public static final String STATIC_PREFIX = ".locode/static/";
    public static final String STATIC_MEDIA_TYPE = "application/octet-stream";

    private ProjectArchiveLayout() { }

    public static boolean isStaticFile(String path) {
        return path != null && path.startsWith(STATIC_PREFIX) && path.length() > STATIC_PREFIX.length();
    }

    public static String listPath(String kind, JSONObject sourceKey) {
        return switch (kind) {
            case "module" -> ".locode/config/modules.json";
            case "data-scope" -> ".locode/config/data-scope.json";
            case "i18n", "resource-binding" -> ".locode/config/" + kind + ".json";
            case "flow-role", "flow-organize", "flow-stage", "flow-variable" ->
                    ".locode/config/" + kind + "/" + idPath(sourceKey.getString("moduleId")) + ".json";
            case "role" -> sourceKey.containsKey("optApiId") ? rolePowerPath(sourceKey.getString("roleCode")) : null;
            case "service" -> ".locode/resources/services.json";
            case "rule" -> ".locode/resources/rules.json";
            case "formula" -> ".locode/resources/formulas.json";
            case "relation" -> ".locode/design/relations.json";
            default -> null;
        };
    }

    public static String systemPath(String kind, JSONObject sourceKey, String state, String version) {
        return switch (kind) {
            case "application" -> ".locode/application.json";
            case "role" -> roleInfoPath(sourceKey.getString("roleCode"));
            case "catalog" -> ".locode/resources/dictionaries/" + idPath(sourceKey.getString("catalogCode")) + ".json";
            case "table" -> ".locode/design/tables/" + ("DRAFT".equals(state) ? "draft/" : "metadata/")
                    + idPath(sourceKey.getString("tableId")) + ".json";
            case "ontology" -> ".locode/ontology/" + idPath(sourceKey.getString("ontologyId")) + "/info_" + idPath(version) + ".json";
            default -> throw invalid();
        };
    }

    public static String roleInfoPath(String roleCode) {
        return ".locode/config/role/" + idPath(roleCode) + "/roleinfo.json";
    }

    public static String ontologyDependencyPath(JSONObject sourceKey, String version) {
        return ".locode/ontology/" + idPath(sourceKey.getString("ontologyId")) + "/dependency_" + idPath(version) + ".json";
    }

    public static String ontologyDraftPath(String docId) {
        return ".locode/ontology/" + idPath(docId) + "/info_0.json";
    }

    public static String rolePowerPath(String roleCode) {
        return ".locode/config/role/" + idPath(roleCode) + "/rolepower.json";
    }

    public static String orphanPath(String kind, JSONObject sourceKey) {
        return ".locode/orphans/" + kind + "/" + nativeObjectId(kind, sourceKey) + ".json";
    }

    public static String publishedPath(String kind, JSONObject sourceKey, String state, String version) {
        return definitionPath(".locode/design/published/" + kind + "/" + nativeObjectId(kind, sourceKey), state, version);
    }

    private static String definitionPath(String prefix, String state, String version) {
        return prefix + "/" + idPath(state) + (version == null ? ".json" : "/" + idPath(version) + ".json");
    }

    private static String nativeObjectId(String kind, JSONObject sourceKey) {
        String field = Map.of("page", "pageId", "api", "optApiId", "flow", "flowCode", "document", "docId").get(kind);
        if (field == null) throw invalid();
        return idPath(sourceKey.getString(field));
    }

    /** Keep native IDs readable while preventing separators, reserved names and escape collisions. */
    public static String idPath(String id) {
        if (StringUtils.isEmpty(id)) throw invalid();
        boolean reserved = ".".equals(id) || "..".equals(id) || ".git".equalsIgnoreCase(id)
                || id.matches("(?is)(CON|PRN|AUX|NUL|COM[1-9]|LPT[1-9])(\\..*)?");
        StringBuilder name = new StringBuilder();
        String hex = "0123456789ABCDEF";
        for (int index = 0; index < id.length(); index++) {
            char character = id.charAt(index);
            if (character < 32 || character == 127 || "%<>:\"/\\|?*".indexOf(character) >= 0
                    || reserved && index == 0
                    || index == id.length() - 1 && (character == '.' || character == ' ')) {
                name.append('%').append(hex.charAt(character >> 4)).append(hex.charAt(character & 15));
            } else name.append(character);
        }
        return name.toString();
    }

    private static ObjectException invalid() {
        return new ObjectException(ObjectException.DATA_VALIDATE_ERROR, I18nSupport.getMessage("error.project_snapshot.invalid_selection"));
    }
}
