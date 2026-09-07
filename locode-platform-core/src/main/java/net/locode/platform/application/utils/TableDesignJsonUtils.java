package net.locode.platform.application.utils;

import com.alibaba.fastjson2.JSONObject;
import com.centit.support.algorithm.BooleanBaseOpt;
import com.centit.support.algorithm.StringBaseOpt;
import net.locode.platform.resource.po.MetaRelation;
import org.apache.commons.lang3.StringUtils;
import org.apache.commons.lang3.Strings;

import java.util.ArrayList;
import java.util.List;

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
}
