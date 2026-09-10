package net.locode.platform.application.utils;

import com.alibaba.fastjson2.JSONObject;
import com.centit.support.algorithm.BooleanBaseOpt;
import com.centit.support.algorithm.StringBaseOpt;
import com.centit.support.security.Md5Encoder;
import net.locode.platform.resource.po.MetaRelation;
import org.apache.commons.lang3.StringUtils;
import org.apache.commons.lang3.Strings;

import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;

/**
 * 表结构设计 JSON（tableDesign 文档内容）的解析工具：
 * 提取引用的表/视图 ID 与需要同步到元数据的关联关系。
 */
public abstract class TableDesignJsonUtils {

    private TableDesignJsonUtils() {
        throw new IllegalAccessError("Utility class");
    }

    public static List<String> extraReferenceTables(JSONObject tableDesignJson, String tableType) {
        if(tableDesignJson==null){
            return null;
        }
        if (isUnifiedTableDesign(tableDesignJson)) {
            return extraUnifiedReferenceTables(tableDesignJson, tableType);
        }
        List<String> tableIds = new ArrayList<>();
        if (tableType.indexOf('T') >= 0) {
            List<Object> tables = tableDesignJson.getJSONArray("tables");
            if (tables != null) {
                for (Object table : tables) {
                    if (table instanceof JSONObject tableMap) {
                        JSONObject tableInfo = tableMap.getJSONObject("info");
                        if (tableInfo!=null) {
                            tableIds.add(
                                    StringBaseOpt.castObjectToString(tableInfo.get("tableId")));
                        }
                    }
                }
            }
        }

        if (tableType.indexOf('V') >= 0) {
            List<Object> views = tableDesignJson.getJSONArray("views");
            if (views != null) {
                for (Object view : views) {
                    if (view instanceof JSONObject viewMap) {
                        JSONObject viewInfo = viewMap.getJSONObject("info");
                        if (viewInfo != null) {
                            tableIds.add(
                                    StringBaseOpt.castObjectToString(viewInfo.get("viewId")));
                        }
                    }
                }
            }
        }
        return tableIds;
    }

    public static boolean isUnifiedTableDesign(JSONObject tableDesignJson) {
        return tableDesignJson != null
                && "unified".equals(tableDesignJson.getString("format"))
                && tableDesignJson.getJSONArray("tables") != null;
    }

    /**
     * 统一数据库设计文档中的表主引用：草稿 ID 优先（发布目标），其次元数据 ID，
     * 最后使用物理表标识。表/字段绑定适配器可按同一口径关联内嵌来源。
     */
    public static String extraUnifiedTableReferenceId(JSONObject table) {
        JSONObject sources = table == null ? null : table.getJSONObject("sources");
        if (sources == null) {
            return null;
        }
        String draftId = sourceId(sources.getJSONObject("draft"));
        if (StringUtils.isNotBlank(draftId)) {
            return draftId;
        }
        String metadataId = sourceId(sources.getJSONObject("metadata"));
        if (StringUtils.isNotBlank(metadataId)) {
            return metadataId;
        }
        String physicalId = sourceId(sources.getJSONObject("physical"));
        return StringUtils.isNotBlank(physicalId)
                ? physicalId : StringUtils.removeStart(table.getString("id"), "table:");
    }

    public static JSONObject extraUnifiedTablePreferredSource(JSONObject table) {
        JSONObject sources = table == null ? null : table.getJSONObject("sources");
        if (sources == null) {
            return null;
        }
        JSONObject source = sources.getJSONObject("metadata");
        if (source == null) {
            source = sources.getJSONObject("draft");
        }
        if (source == null) {
            source = sources.getJSONObject("physical");
        }
        return source;
    }

    /**
     * 统一数据库设计文档的内容快照索引：物理表尚未发布到元数据时，
     * 漂移检测以设计文档中的内嵌快照为事实基线。
     */
    public static Map<String, TableSnapshot> extraUnifiedTableSnapshots(JSONObject tableDesignJson) {
        Map<String, TableSnapshot> snapshots = new HashMap<>();
        if (!isUnifiedTableDesign(tableDesignJson)) {
            return snapshots;
        }
        List<Object> tables = tableDesignJson.getJSONArray("tables");
        if (tables == null) {
            return snapshots;
        }
        for (Object table : tables) {
            if (!(table instanceof JSONObject tableMap)) {
                continue;
            }
            String tableId = extraUnifiedTableReferenceId(tableMap);
            JSONObject source = extraUnifiedTablePreferredSource(tableMap);
            if (StringUtils.isBlank(tableId) || source == null) {
                continue;
            }
            Map<String, String> columnHashes = new HashMap<>();
            List<Object> columns = source.getJSONArray("columns");
            if (columns != null) {
                for (Object column : columns) {
                    if (!(column instanceof JSONObject columnMap)) {
                        continue;
                    }
                    JSONObject raw = columnMap.getJSONObject("raw");
                    String columnName = StringBaseOpt.castObjectToString(
                            raw == null ? null : raw.get("columnName"));
                    if (StringUtils.isBlank(columnName)) {
                        columnName = StringBaseOpt.castObjectToString(columnMap.get("name"));
                    }
                    if (StringUtils.isNotBlank(columnName)) {
                        columnHashes.put(columnName, md5(columnMap));
                    }
                }
            }
            snapshots.put(tableId, new TableSnapshot(md5(source), columnHashes));
        }
        return snapshots;
    }

    private static String md5(JSONObject value) {
        return Md5Encoder.encode(value.toJSONString().getBytes(StandardCharsets.UTF_8));
    }

    private static List<String> extraUnifiedReferenceTables(JSONObject tableDesignJson, String tableType) {
        List<String> tableIds = new ArrayList<>();
        List<Object> tables = tableDesignJson.getJSONArray("tables");
        if (tables == null) {
            return tableIds;
        }
        for (Object table : tables) {
            if (!(table instanceof JSONObject tableMap)) {
                continue;
            }
            JSONObject sources = tableMap.getJSONObject("sources");
            if (sources == null) {
                continue;
            }
            JSONObject physical = sources.getJSONObject("physical");
            boolean isView = physical != null && "V".equalsIgnoreCase(physical.getString("tableType"));
            if (tableType.indexOf('T') >= 0 && !isView) {
                addIfNotBlank(tableIds, sourceId(sources.getJSONObject("draft")));
            }
            if (tableType.indexOf('V') >= 0 && isView) {
                String viewId = sourceId(sources.getJSONObject("draft"));
                if (StringUtils.isBlank(viewId)) {
                    viewId = sourceId(sources.getJSONObject("metadata"));
                }
                addIfNotBlank(tableIds, viewId);
            }
        }
        return tableIds;
    }

    private static String sourceId(JSONObject source) {
        return source == null ? null : StringBaseOpt.castObjectToString(source.get("id"));
    }

    private static void addIfNotBlank(List<String> values, String value) {
        if (StringUtils.isNotBlank(value)) {
            values.add(value);
        }
    }

    private static String findTableId(JSONObject tableDesignJson, String nodeId) {
        List<Object> tables = tableDesignJson.getJSONArray("tables");
        if (tables != null) {
            for (Object table : tables) {
                if (table instanceof JSONObject tableMap) {
                    JSONObject tableInfo = tableMap.getJSONObject("info");
                    JSONObject extInfo = tableMap.getJSONObject("extends");
                    if (tableInfo!=null && extInfo!=null) {
                        if(Strings.CS.equals(extInfo.getString("id"), nodeId)) {
                            return StringBaseOpt.castObjectToString(tableInfo.get("tableId"));
                        }
                    }
                }
            }
        }
        return null;
    }

    public static List<MetaRelation> extraReferenceRelations(JSONObject tableDesignJson) {
        if(tableDesignJson==null){
            return null;
        }
        if (isUnifiedTableDesign(tableDesignJson)) {
            return extraUnifiedRelations(tableDesignJson);
        }
        List<MetaRelation> relations = new ArrayList<>();
        List<Object> relJsons = tableDesignJson.getJSONArray("relations");
        if(relJsons!=null){
            for(Object rel : relJsons){
                if(rel instanceof JSONObject relMap){
                    JSONObject relInfo = relMap.getJSONObject("info");
                    JSONObject extInfo = relMap.getJSONObject("extends");
                    if (relInfo != null && extInfo != null) {
                        //只获取需要同步的关联关系
                        boolean isSyncMeta = BooleanBaseOpt.castObjectToBoolean(relInfo.get("syncToMetadata"), false);
                        if(isSyncMeta) {
                            MetaRelation relation = new MetaRelation();
                            relation.setParentTableId(findTableId(tableDesignJson,
                                    StringBaseOpt.castObjectToString(extInfo.get("targetNodeId"))));
                            relation.setChildTableId(findTableId(tableDesignJson,
                                    StringBaseOpt.castObjectToString(extInfo.get("sourceNodeId"))));

                            relation.setRelationName(StringBaseOpt.castObjectToString(relInfo.get("relationName")));
                            relation.setRelationComment(StringBaseOpt.castObjectToString(relInfo.get("relationComment")));
                            List<Object> detail = relInfo.getJSONArray("referenceColumns");
                            if(detail!=null){
                                JSONObject relationDetail = new JSONObject();
                                for(Object col : detail){
                                    if(col instanceof JSONObject colMap){
                                        String parentCol = StringBaseOpt.castObjectToString(colMap.get("parentColumn"));
                                        String childCol = StringBaseOpt.castObjectToString(colMap.get("childColumn"));
                                        if(StringUtils.isNotBlank(parentCol) && StringUtils.isNotBlank(childCol)) {
                                            relationDetail.put(parentCol,childCol);
                                        }
                                    }
                                }
                                relation.setRelationDetail(relationDetail);
                            }
                            relations.add(relation);
                        }
                    }
                }
            }
        }
        return relations;
    }

    private static List<MetaRelation> extraUnifiedRelations(JSONObject tableDesignJson) {
        List<MetaRelation> relations = new ArrayList<>();
        Map<String, String> tableIdByNodeId = new HashMap<>();
        List<Object> tables = tableDesignJson.getJSONArray("tables");
        if (tables != null) {
            for (Object table : tables) {
                if (table instanceof JSONObject tableMap) {
                    String nodeId = StringBaseOpt.castObjectToString(tableMap.get("id"));
                    String tableId = extraUnifiedTableReferenceId(tableMap);
                    if (StringUtils.isNotBlank(nodeId) && StringUtils.isNotBlank(tableId)) {
                        tableIdByNodeId.put(nodeId, tableId);
                    }
                }
            }
        }

        JSONObject graph = tableDesignJson.getJSONObject("graph");
        List<Object> relJsons = graph == null
                ? tableDesignJson.getJSONArray("relations")
                : graph.getJSONArray("relations");
        if (relJsons == null) {
            return relations;
        }
        for (Object relationJson : relJsons) {
            if (!(relationJson instanceof JSONObject relationMap)) {
                continue;
            }
            String sourceId = tableIdByNodeId.get(
                    StringBaseOpt.castObjectToString(relationMap.get("source")));
            String targetId = tableIdByNodeId.get(
                    StringBaseOpt.castObjectToString(relationMap.get("target")));
            if (StringUtils.isBlank(sourceId) || StringUtils.isBlank(targetId)) {
                continue;
            }

            MetaRelation relation = new MetaRelation();
            relation.setRelationId(StringBaseOpt.castObjectToString(
                    relationMap.get("metadataRelationId")));
            relation.setRelationName(StringUtils.defaultIfBlank(
                    relationMap.getString("relationName"), relationMap.getString("id")));
            relation.setRelationComment(relationMap.getString("relationComment"));
            String relationType = StringUtils.defaultIfBlank(
                    relationMap.getString("relationType"), "1:N");
            if ("N:1".equals(relationType)) {
                relation.setChildTableId(sourceId);
                relation.setParentTableId(targetId);
            } else {
                relation.setParentTableId(sourceId);
                relation.setChildTableId(targetId);
            }
            JSONObject relationDetail = relationMap.getJSONObject("relationDetail");
            if (relationDetail != null && !relationDetail.isEmpty()) {
                relation.setRelationDetail(relationDetail);
            }
            relations.add(relation);
        }
        return relations;
    }

    public record TableSnapshot(String tableHash, Map<String, String> columnHashes) {
    }
}
