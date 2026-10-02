package net.locode.platform.application.utils;

import com.alibaba.fastjson2.JSON;
import com.alibaba.fastjson2.JSONObject;
import com.alibaba.fastjson2.JSONWriter;
import com.centit.support.common.ObjectException;
import net.locode.platform.framework.common.I18nSupport;
import org.apache.commons.lang3.StringUtils;

import java.util.List;
import java.util.Set;

/** 编辑器规范正文与领域持久化对象之间的离线转换。附加元数据保留未参与转换的字段。 */
public final class WorkspaceArtifactCodec {
    private static final Set<String> PAGE_TYPES = Set.of("page", "mobile", "react-page");
    private static final Set<String> DOCUMENT_TYPES = Set.of("md", "db", "document", "ontology");
    private static final List<String> STRUCTURE_FIELDS = List.of("state", "params", "methods", "lifecycle", "tests");

    private WorkspaceArtifactCodec() { }

    public static WorkspaceArtifact encode(String fileType, JSONObject entity) {
        if (fileType == null || entity == null) throw invalid("缺少工件类型或数据");
        JSONObject metadata = copy(entity);
        if ("flow".equals(fileType)) return WorkspaceFlowCodec.encode(entity);
        if ("api".equals(fileType)) return WorkspaceGatewayCodec.encode(entity);
        if (DOCUMENT_TYPES.contains(fileType)) {
            String content = entity.getString("docContent");
            if (content == null) throw invalid("文档正文缺失：" + entity.getString("docId"));
            if (!"md".equals(fileType)) parseJson(content);
            metadata.remove("docContent");
            return new WorkspaceArtifact(required(entity, "docId"), fileType,
                StringUtils.defaultIfBlank(entity.getString("docName"), required(entity, "docType")),
                required(entity, "docType"), metadata, content);
        }
        if (!PAGE_TYPES.contains(fileType)) throw invalid("尚未支持该领域的离线规范格式转换：" + fileType);
        String id = required(entity, "pageId");
        String name = required(entity, "pageName");
        String definitionField = "pageDefinition";
        if ("mobile".equals(fileType) && entity.get("appPageDefinition") != null
                && !object(entity.get("appPageDefinition"), "appPageDefinition").isEmpty()) definitionField = "appPageDefinition";
        if ("react-page".equals(fileType) && (entity.get("pageDefinition") == null
                || entity.get("pageDefinition") instanceof String text && text.isBlank()
                || object(entity.get("pageDefinition"), "pageDefinition").isEmpty())) definitionField = "appPageDefinition";
        JSONObject definition = object(entity.get(definitionField), definitionField);
        if ("mobile".equals(fileType) && "pageDefinition".equals(definitionField) && !"mobile".equals(definition.getString("surface"))) {
            throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR, I18nSupport.getMessage("error.project_archive.codec", "appPageDefinition"));
        }
        JSONObject structure = entity.get("dataStructure") == null ? new JSONObject() : object(entity.get("dataStructure"), "dataStructure");
        metadata.put("archiveDefinitionField", definitionField);
        String content;
        if ("react-page".equals(fileType)) {
            JSONObject config = object(definition.get("config"), "React config");
            if (!"react-page".equals(config.getString("type")) || !(config.get("source") instanceof String)) {
                throw invalid("React 页面缺少规范源码配置：" + id);
            }
            validateReactModules(config);
            content = config.getString("source");
            // 模块源码与入口文件名随元数据保留，主体源码只在 .page.tsx 中保存。
            JSONObject portableDefinition = copy(definition);
            JSONObject portableConfig = copy(config);
            portableConfig.remove("source");
            portableDefinition.put("config", portableConfig);
            metadata.put(definitionField, portableDefinition);
        } else {
            if (!definition.containsKey("body")) throw invalid("页面缺少规范 body：" + id);
            JSONObject schema = copy(definition);
            metadata.put("archiveDataStructureState", !entity.containsKey("dataStructure") ? "ABSENT" : entity.get("dataStructure") == null ? "NULL" : "OBJECT");
            JSONObject originalIdentity = new JSONObject();
            for (String field : List.of("id", "name", "surface")) if (definition.containsKey(field)) originalIdentity.put(field, definition.get(field));
            metadata.put("archiveViewIdentity", originalIdentity);
            JSONObject shadowed = new JSONObject();
            for (String key : structure.keySet()) if (definition.containsKey(key)) shadowed.put(key, definition.get(key));
            if (!shadowed.isEmpty()) metadata.put("archiveShadowedDefinition", shadowed);
            if (structure.keySet().stream().anyMatch(List.of("id", "name", "body", "surface")::contains)) {
                throw invalid("页面数据定义包含保留的视图字段：" + id);
            }
            schema.putAll(structure);
            schema.put("id", id);
            schema.put("name", name);
            schema.put("surface", "mobile".equals(fileType) ? "mobile" : "page");
            content = JSON.toJSONString(schema, JSONWriter.Feature.PrettyFormat, JSONWriter.Feature.WriteMapNullValue);
            metadata.remove(definitionField);
            metadata.remove("dataStructure");
            // 非标准数据定义字段仍按原归属写回，避免未来扩展字段被挪入页面视图定义。
            metadata.put("archiveStructureFields", structure.keySet().stream().sorted().toList());
        }
        return new WorkspaceArtifact(id, fileType, name, null, metadata, content);
    }

    /** 返回来源对象；应用/对象/模块 ID 由导入服务按类型显式映射后写入。 */
    public static JSONObject decode(JSONObject entry, String content) {
        if (entry == null || content == null) throw invalid("缺少工件索引或正文");
        String fileType = required(entry, "fileType");
        String remoteId = required(entry, "remoteId");
        if ("flow".equals(fileType)) return WorkspaceFlowCodec.decode(entry, content);
        if ("api".equals(fileType)) return WorkspaceGatewayCodec.decode(entry, content);
        JSONObject entity = copy(object(entry.get("metadata"), "metadata"));
        if (DOCUMENT_TYPES.contains(fileType)) {
            if (!"md".equals(fileType)) parseJson(content);
            entity.put("docId", remoteId);
            if (!entity.containsKey("docName")) entity.put("docName", required(entry, "name"));
            entity.put("docType", required(entry, "docType"));
            entity.put("docContent", content);
            return entity;
        }
        if (!PAGE_TYPES.contains(fileType)) throw invalid("尚未支持该领域的离线规范格式转换：" + fileType);
        entity.put("pageId", remoteId);
        String definitionField = entity.getString("archiveDefinitionField");
        if (!"pageDefinition".equals(definitionField) && !"appPageDefinition".equals(definitionField)
                || "page".equals(fileType) && !"pageDefinition".equals(definitionField)) {
            throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR, I18nSupport.getMessage("error.project_archive.codec", "archiveDefinitionField"));
        }
        entity.remove("archiveDefinitionField");
        if ("react-page".equals(fileType)) {
            JSONObject definition = copy(object(entity.get(definitionField), definitionField));
            JSONObject config = copy(object(definition.get("config"), "React config"));
            if (!"react-page".equals(config.getString("type"))) throw invalid("React 页面类型不一致");
            validateReactModules(config);
            config.put("source", content);
            definition.put("config", config);
            entity.put(definitionField, definition);
            entity.put("pageName", required(entry, "name"));
        } else {
            JSONObject schema = object(content, "page schema");
            if (!remoteId.equals(schema.getString("id"))) throw invalid("页面正文和索引对象 ID 不一致");
            if (!schema.containsKey("body")) throw invalid("页面缺少规范 body");
            String surface = "mobile".equals(fileType) ? "mobile" : "page";
            if (!surface.equals(schema.getString("surface"))) throw invalid("页面终端类型与文件类型不一致");
            entity.put("pageName", required(schema, "name"));
            JSONObject definition = copy(schema);
            JSONObject structure = new JSONObject();
            Set<String> keys = new java.util.HashSet<>(STRUCTURE_FIELDS);
            Object originalKeys = entity.remove("archiveStructureFields");
            if (originalKeys instanceof Iterable<?> iterable) {
                for (Object key : iterable) if (key instanceof String text) keys.add(text);
            }
            keys.removeAll(List.of("id", "name", "body", "surface"));
            for (String key : keys) if (definition.containsKey(key)) structure.put(key, definition.remove(key));
            Object shadowed = entity.remove("archiveShadowedDefinition");
            if (shadowed instanceof JSONObject original) definition.putAll(original);
            definition.remove("id");
            definition.remove("name");
            definition.remove("surface");
            Object identity = entity.remove("archiveViewIdentity");
            if (identity instanceof JSONObject original) definition.putAll(original);
            entity.put(definitionField, definition);
            String structureState = entity.getString("archiveDataStructureState");
            entity.remove("archiveDataStructureState");
            if (!List.of("ABSENT", "NULL", "OBJECT").contains(StringUtils.defaultString(structureState))) {
                throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR, I18nSupport.getMessage("error.project_archive.codec", "archiveDataStructureState"));
            }
            if (!structure.isEmpty() || "OBJECT".equals(structureState)) entity.put("dataStructure", structure);
            else if ("NULL".equals(structureState)) entity.put("dataStructure", null);
            else entity.remove("dataStructure");
        }
        return entity;
    }

    private static void validateReactModules(JSONObject config) {
        if (config.get("entry") != null) validateModulePath(config.getString("entry"));
        if (config.get("modules") == null) return;
        JSONObject modules = object(config.get("modules"), "React modules");
        for (String path : modules.keySet()) {
            validateModulePath(path);
            if (!(modules.get(path) instanceof String)) throw invalid("React 模块源码必须为字符串：" + path);
        }
    }

    private static void validateModulePath(String path) {
        if (StringUtils.isBlank(path) || path.contains("\\")) throw invalid("非法 React 模块路径");
        String normalized = path.startsWith("./") ? path.substring(2) : path;
        for (String segment : normalized.split("/", -1)) WorkspaceFilePaths.validateName(segment);
    }

    private static Object parseJson(String content) {
        if (StringUtils.isBlank(content)) throw invalid("JSON 正文不能为空");
        try { return JSON.parse(content); } catch (RuntimeException error) { throw invalid("工件正文不是有效 JSON"); }
    }

    private static JSONObject object(Object value, String field) {
        Object parsed = value instanceof String string ? parseJson(string) : value;
        if (!(parsed instanceof JSONObject object)) throw invalid(field + " 必须为 JSON 对象");
        return object;
    }

    private static String required(JSONObject object, String field) {
        String value = object.getString(field);
        if (StringUtils.isBlank(value)) throw invalid("缺少工件字段：" + field);
        return value;
    }

    private static JSONObject copy(JSONObject object) {
        return JSON.parseObject(object.toJSONString(JSONWriter.Feature.WriteMapNullValue));
    }

    private static ObjectException invalid(String message) {
        return new ObjectException(ObjectException.DATA_VALIDATE_ERROR, message);
    }
}
