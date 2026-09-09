package net.locode.platform.ontology.binding;

import com.alibaba.fastjson2.JSONArray;
import com.alibaba.fastjson2.JSONObject;
import com.centit.support.database.utils.FieldType;
import net.locode.platform.application.po.ApplicationDocument;
import net.locode.platform.application.service.ApplicationDocumentManager;
import net.locode.platform.application.utils.TableDesignJsonUtils;
import net.locode.platform.resource.dao.MetaColumnDao;
import net.locode.platform.resource.dao.MetaTableDao;
import net.locode.platform.resource.po.MetaColumn;
import net.locode.platform.resource.po.MetaRelation;
import net.locode.platform.resource.po.MetaTable;
import org.apache.commons.lang3.StringUtils;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.ArrayList;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

/**
 * 表结构绑定适配器 / 快速建模内核（方案 §15 规则 1-4、ONT-M2-001、ONT-EXT-006 快速模式）：
 * 从模块 ER 设计（tableDesign 文档）取表与关系清单，读 f_meta_table/f_meta_column 元数据，
 * 生成候选对象/属性/关系（全部标注 rule-import + inferred，须经用户确认）。
 * 只生成结构准确的骨架（主键、列映射、关系列来自事实源），业务语义补齐由 LLM 建模承担。
 */
@Service
public class MetaTableOntologyBindingAdapter {

    @Autowired
    private ApplicationDocumentManager documentManager;

    @Autowired
    private MetaTableDao metaTableDao;

    @Autowired
    private MetaColumnDao metaColumnDao;

    /**
     * 生成模块的快速建模候选（locode.business-ontology/v1 片段：objects/links/provenance）。
     * 模块没有 ER 设计或表清单为空时返回 null。
     */
    @Transactional(readOnly = true)
    public JSONObject buildTableCandidates(String applicationId, String moduleId, String serviceId) {
        // 模块表清单与关系来自全部 tableDesign 设计文档（与 publishModuleTables 同口径）
        Map<String, JSONObject> designs = documentManager.listDocumentJsons(
                applicationId, moduleId, ApplicationDocument.DOC_TYPE_TABLE_DESIGN);
        List<String> tableIds = new ArrayList<>();
        List<MetaRelation> relations = new ArrayList<>();
        for (JSONObject design : designs.values()) {
            List<String> ids = TableDesignJsonUtils.extraReferenceTables(design, "TV");
            if (ids != null) {
                tableIds.addAll(ids);
            }
            List<MetaRelation> rels = TableDesignJsonUtils.extraReferenceRelations(design);
            if (rels != null) {
                relations.addAll(rels);
            }
        }
        tableIds = tableIds.stream().distinct().toList();
        if (tableIds.isEmpty()) {
            return null;
        }

        Map<String, String> tableObjectIds = new HashMap<>();
        JSONArray objects = new JSONArray();
        JSONObject provenanceObjects = new JSONObject();
        for (String tableId : tableIds) {
            MetaTable table = metaTableDao.getObjectById(tableId);
            if (table == null) {
                continue;
            }
            List<MetaColumn> columns = metaColumnDao.listObjectsByProperties(
                    Map.of("tableId", tableId));
            String objectId = toSemanticId(table.getTableName());
            tableObjectIds.put(tableId, objectId);
            JSONObject candidate = buildObjectCandidate(table, columns, serviceId, objectId);
            objects.add(candidate);
            // 结构事实源（规则导入）置信度 1.0；语义（名称/描述）仍待确认
            provenanceObjects.put(objectId, new JSONObject()
                    .fluentPut("source", "rule-import")
                    .fluentPut("status", "inferred")
                    .fluentPut("confidence", 1.0));
        }

        JSONArray links = buildLinkCandidates(relations, tableObjectIds);

        JSONObject fragment = new JSONObject();
        fragment.put("objects", objects);
        if (!links.isEmpty()) {
            fragment.put("links", links);
        }
        JSONObject provenance = new JSONObject();
        provenance.put("objects", provenanceObjects);
        fragment.put("provenance", provenance);
        return fragment;
    }

    /**
     * 单表 → 候选对象：tableLabelName/tableComment → 显示名与描述；主键列 → 对象键；
     * 列 → 属性（fieldLabelName/columnComment、类型映射、敏感级别）
     */
    private JSONObject buildObjectCandidate(MetaTable table, List<MetaColumn> columns,
                                            String serviceId, String objectId) {
        JSONObject object = new JSONObject();
        object.put("id", objectId);
        object.put("displayName", StringUtils.defaultIfBlank(table.getTableLabelName(),
                table.getTableName()));
        if (StringUtils.isNotBlank(table.getTableComment())) {
            object.put("description", table.getTableComment());
        }

        JSONArray keyProps = new JSONArray();
        JSONArray properties = new JSONArray();
        List<MetaColumn> sortedColumns = columns == null ? List.of() : columns.stream()
                .sorted((a, b) -> Integer.compare(
                        a.getColumnOrder() == null ? 0 : a.getColumnOrder(),
                        b.getColumnOrder() == null ? 0 : b.getColumnOrder()))
                .toList();
        for (MetaColumn column : sortedColumns) {
            String propId = toSemanticId(column.getColumnName());
            JSONObject property = new JSONObject();
            property.put("id", propId);
            property.put("displayName", StringUtils.defaultIfBlank(column.getFieldLabelName(),
                    StringUtils.defaultIfBlank(column.getColumnComment(), column.getColumnName())));
            property.put("type", mapToOntologyType(column));
            if (Boolean.TRUE.equals(column.getPrimaryKey())) {
                property.put("required", true);
                keyProps.add(propId);
            }
            if (StringUtils.isNotBlank(column.getSensitiveType())
                    && !"none".equalsIgnoreCase(column.getSensitiveType())) {
                property.put("sensitive", "mask");
            }
            if (StringUtils.isNotBlank(table.getObjectTitle())
                    && StringUtils.equalsIgnoreCase(table.getObjectTitle(), column.getColumnName())) {
                property.put("title", true);
            }
            property.put("source", new JSONObject()
                    .fluentPut("kind", "column")
                    .fluentPut("tableId", table.getTableId())
                    .fluentPut("column", column.getColumnName()));
            properties.add(property);
        }

        JSONObject key = new JSONObject();
        // 无主键表退化用首列占位并留诊断线索（校验器会报 ONT-SEM-023 复核）
        key.put("properties", keyProps.isEmpty()
                ? new JSONArray().fluentAdd(toSemanticId(sortedColumns.isEmpty()
                        ? "id" : sortedColumns.get(0).getColumnName()))
                : keyProps);
        key.put("source", new JSONObject()
                .fluentPut("kind", "table")
                .fluentPut("tableId", table.getTableId())
                .fluentPut("serviceId", serviceId));
        object.put("key", key);
        object.put("properties", properties);
        return object;
    }

    /**
     * MetaRelation → Link 候选：子表到父表 many-to-one（规则 4）
     */
    private JSONArray buildLinkCandidates(List<MetaRelation> relations,
                                          Map<String, String> tableObjectIds) {
        JSONArray links = new JSONArray();
        Map<String, Boolean> seen = new LinkedHashMap<>();
        for (MetaRelation relation : relations) {
            String from = tableObjectIds.get(relation.getChildTableId());
            String to = tableObjectIds.get(relation.getParentTableId());
            if (from == null || to == null || seen.containsKey(relation.getRelationName())) {
                continue;
            }
            seen.put(relation.getRelationName(), Boolean.TRUE);
            JSONObject link = new JSONObject();
            link.put("id", toSemanticId(relation.getRelationName()));
            link.put("displayName", StringUtils.defaultIfBlank(relation.getRelationComment(),
                    relation.getRelationName()));
            link.put("from", from);
            link.put("to", to);
            link.put("cardinality", "many-to-one");
            link.put("source", new JSONObject()
                    .fluentPut("kind", "relation")
                    .fluentPut("relationId", relation.getRelationId()));
            links.add(link);
        }
        return links;
    }

    /** 表名/列名转语义 slug：复用平台驼峰映射（f_order_item → orderItem，ORDER_NO → orderNo） */
    static String toSemanticId(String name) {
        String id = FieldType.mapToHumpName(StringUtils.defaultString(name), false, true);
        return StringUtils.isBlank(id) ? "object" : id;
    }

    /**
     * 平台字段类型 → 本体值类型映射。优先用元数据已归一的 fieldType，
     * 缺失时用 FieldType.mapToFieldType 从数据库原生类型归一；
     * 规则导入不猜 money 含义（业务语义由人工或 LLM 补齐）
     */
    static String mapToOntologyType(MetaColumn column) {
        String fieldType = StringUtils.isNotBlank(column.getFieldType())
                ? column.getFieldType()
                : FieldType.mapToFieldType(column.getColumnType());
        if (fieldType == null) {
            return "string";
        }
        return switch (fieldType) {
            case FieldType.TEXT -> "text";
            case FieldType.INTEGER, FieldType.LONG -> "integer";
            case FieldType.FLOAT, FieldType.DOUBLE, FieldType.NUMBER -> "number";
            case FieldType.MONEY -> "money";
            case FieldType.BOOLEAN -> "boolean";
            case FieldType.DATE -> "date";
            case FieldType.DATETIME, FieldType.TIMESTAMP -> "datetime";
            case FieldType.ENUM_NAME -> "enum";
            case FieldType.JSON_OBJECT, FieldType.OBJECT_LIST -> "json";
            default -> "string";
        };
    }
}
