package net.locode.platform.ontology.binding;

import com.centit.support.security.Md5Encoder;

import com.alibaba.fastjson2.JSONArray;
import com.alibaba.fastjson2.JSONObject;
import com.centit.support.algorithm.BooleanBaseOpt;
import com.centit.support.database.utils.FieldType;
import net.locode.platform.application.po.ApplicationDocument;
import net.locode.platform.application.service.ApplicationDocumentManager;
import net.locode.platform.application.utils.TableDesignJsonUtils;
import net.locode.platform.resource.dao.DataDictionaryDao;
import net.locode.platform.resource.dao.MetaColumnDao;
import net.locode.platform.resource.dao.MetaTableDao;
import net.locode.platform.resource.po.DataDictionary;
import net.locode.platform.resource.po.MetaColumn;
import net.locode.platform.resource.po.MetaRelation;
import net.locode.platform.resource.po.MetaTable;
import org.apache.commons.lang3.StringUtils;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.*;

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

    @Autowired
    private DataDictionaryDao dataDictionaryDao;

    /**
     * 生成模块的快速建模候选（locode.business-ontology/v1 片段：objects/links/provenance）。
     * 模块没有 ER 设计或表清单为空时返回 null。
     */
    @Transactional(readOnly = true)
    public JSONObject buildTableCandidates(String applicationId, String moduleId, String serviceId) {
        // 模块表清单与关系来自全部 tableDesign 设计文档。兼容应用模块 ER 设计
        // 和数据库资源统一设计两种格式；数据库资源文档内嵌物理快照时无须先发布元数据。
        Map<String, JSONObject> designs = documentManager.listDocumentJsons(
                applicationId, moduleId, ApplicationDocument.DOC_TYPE_TABLE_DESIGN);
        List<TableCandidate> tableCandidates = new ArrayList<>();
        List<MetaRelation> relations = new ArrayList<>();
        Set<String> seenTableIds = new HashSet<>();
        Map<String, TableDesignJsonUtils.TableSnapshot> snapshotIndex = new HashMap<>();
        for (JSONObject design : designs.values()) {
            if (TableDesignJsonUtils.isUnifiedTableDesign(design)) {
                snapshotIndex.putAll(TableDesignJsonUtils.extraUnifiedTableSnapshots(design));
                appendUnifiedTableCandidates(design, serviceId, tableCandidates, seenTableIds,
                        snapshotIndex);
            } else {
                List<String> ids = TableDesignJsonUtils.extraReferenceTables(design, "TV");
                if (ids != null) {
                    for (String tableId : ids) {
                        appendLegacyTableCandidate(tableId, serviceId,
                                tableCandidates, seenTableIds);
                    }
                }
            }
            List<MetaRelation> rels = TableDesignJsonUtils.extraReferenceRelations(design);
            if (rels != null) {
                relations.addAll(rels);
            }
        }
        if (tableCandidates.isEmpty()) {
            return null;
        }

        Map<String, String> tableObjectIds = new HashMap<>();
        JSONArray objects = new JSONArray();
        JSONObject provenanceObjects = new JSONObject();
        Map<String, JSONObject> valueTypes = new LinkedHashMap<>();
        for (TableCandidate source : tableCandidates) {
            String objectId = toObjectSemanticId(source.table().getTableName());
            final String semanticId = objectId;
            if (tableCandidates.stream().filter(item -> toObjectSemanticId(item.table().getTableName()).equals(semanticId)).count() > 1) {
                objectId += "_" + Md5Encoder.encode(source.serviceId().getBytes(java.nio.charset.StandardCharsets.UTF_8)).substring(0, 8);
            }
            tableObjectIds.put(source.tableId(), objectId);
            JSONObject candidate = buildObjectCandidate(source, objectId, valueTypes);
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
        if (!valueTypes.isEmpty()) {
            fragment.put("valueTypes", new JSONArray(valueTypes.values()));
        }
        JSONObject provenance = new JSONObject();
        provenance.put("objects", provenanceObjects);
        fragment.put("provenance", provenance);
        return fragment;
    }

    private void appendUnifiedTableCandidates(JSONObject design, String fallbackServiceId,
                                              List<TableCandidate> candidates,
                                              Set<String> seenTableIds,
                                              Map<String, TableDesignJsonUtils.TableSnapshot> snapshotIndex) {
        JSONArray tables = design.getJSONArray("tables");
        String designServiceId = StringUtils.defaultIfBlank(
                design.getString("resourceId"), fallbackServiceId);
        if (tables == null) {
            return;
        }
        for (int i = 0; i < tables.size(); i++) {
            JSONObject tableJson = tables.getJSONObject(i);
            String tableId = TableDesignJsonUtils.extraUnifiedTableReferenceId(tableJson, "metadata");
            JSONObject source = TableDesignJsonUtils.extraUnifiedTableSource(tableJson, "metadata");
            if (StringUtils.isBlank(tableId) || source == null) {
                // 数据库资源文档内嵌物理快照时无须先发布元数据：没有 metadata
                // 来源的表回退 physical 快照生成候选（保持统一多库重构前的回退语义）。
                tableId = TableDesignJsonUtils.extraUnifiedTableReferenceId(tableJson, "physical");
                source = TableDesignJsonUtils.extraUnifiedTableSource(tableJson, "physical");
            }
            if (StringUtils.isBlank(tableId) || source == null || !seenTableIds.add(tableId)) {
                continue;
            }

            JSONObject sources = tableJson.getJSONObject("sources");
            JSONObject metadata = sources == null ? null : sources.getJSONObject("metadata");
            MetaTable table = metadata == null ? null
                    : metaTableDao.getObjectById(metadata.getString("id"));
            List<MetaColumn> columns = null;
            if (table != null) {
                columns = metaColumnDao.listObjectsByProperties(
                        Map.of("tableId", table.getTableId()));

            } else {
                table = buildTableFromDesign(tableJson, source, tableId, StringUtils.defaultIfBlank(tableJson.getString("resourceId"), designServiceId));
                columns = buildColumnsFromDesign(source, tableId);
            }
            if (!StringUtils.equals(table.getServiceId(), StringUtils.defaultIfBlank(tableJson.getString("resourceId"), designServiceId))) continue;
            candidates.add(new TableCandidate(tableId, table.getServiceId(), table, columns,
                    snapshotIndex.get(tableId)));
        }
    }

    private void appendLegacyTableCandidate(String tableId, String serviceId,
                                            List<TableCandidate> candidates,
                                            Set<String> seenTableIds) {
        if (StringUtils.isBlank(tableId) || !seenTableIds.add(tableId)) {
            return;
        }
        MetaTable table = metaTableDao.getObjectById(tableId);
        if (table == null) {
            return;
        }
        List<MetaColumn> columns = metaColumnDao.listObjectsByProperties(
                Map.of("tableId", tableId));
        candidates.add(new TableCandidate(tableId, serviceId, table, columns, null));
    }

    private MetaTable buildTableFromDesign(JSONObject tableJson, JSONObject source,
                                           String tableId, String serviceId) {
        MetaTable table = new MetaTable();
        table.setTableId(tableId);
        table.setServiceId(serviceId);
        table.setTableName(StringUtils.defaultIfBlank(source.getString("tableName"),
                StringUtils.removeStart(tableJson.getString("id"), "table:")));
        table.setTableLabelName(StringUtils.defaultIfBlank(source.getString("tableLabelName"),
                table.getTableName()));
        table.setTableComment(source.getString("tableComment"));
        table.setTableType(source.getString("tableType"));
        return table;
    }

    private List<MetaColumn> buildColumnsFromDesign(JSONObject source, String tableId) {
        JSONArray columnJsons = source.getJSONArray("columns");
        List<MetaColumn> columns = new ArrayList<>();
        if (columnJsons == null) {
            return columns;
        }
        for (int i = 0; i < columnJsons.size(); i++) {
            JSONObject columnJson = columnJsons.getJSONObject(i);
            JSONObject raw = columnJson.getJSONObject("raw");
            String columnName = StringUtils.defaultIfBlank(
                    raw == null ? null : raw.getString("columnName"), columnJson.getString("name"));
            if (StringUtils.isBlank(columnName)) {
                continue;
            }
            MetaColumn column = new MetaColumn(tableId, columnName);
            column.setFieldLabelName(StringUtils.defaultIfBlank(
                    raw == null ? null : raw.getString("fieldLabelName"), columnJson.getString("label")));
            column.setColumnComment(StringUtils.defaultIfBlank(
                    raw == null ? null : raw.getString("columnComment"), columnJson.getString("comment")));
            column.setColumnType(StringUtils.defaultIfBlank(
                    raw == null ? null : raw.getString("columnType"), columnJson.getString("type")));
            column.setFieldType(StringUtils.defaultIfBlank(
                    raw == null ? null : raw.getString("fieldType"), columnJson.getString("fieldType")));
            column.setPrimaryKey(BooleanBaseOpt.castObjectToBoolean(
                    raw == null ? null : raw.get("primaryKey"),
                    BooleanBaseOpt.castObjectToBoolean(columnJson.get("isPrimaryKey"), false)));
            column.setMandatory(BooleanBaseOpt.castObjectToBoolean(
                    raw == null ? null : raw.get("mandatory"),
                    BooleanBaseOpt.castObjectToBoolean(columnJson.get("notNull"), false)));
            column.setColumnLength(raw == null ? columnJson.getInteger("length")
                    : raw.getInteger("columnLength"));
            column.setScale(raw == null ? columnJson.getInteger("scale")
                    : raw.getInteger("scale"));
            column.setColumnOrder(raw == null ? null : raw.getInteger("columnOrder"));
            column.setSensitiveType(raw == null ? null : raw.getString("sensitiveType"));
            column.setReferenceType(raw == null ? null : raw.getString("referenceType"));
            column.setReferenceData(raw == null ? null : raw.getString("referenceData"));
            column.setCheckRuleId(raw == null ? null : raw.getString("checkRuleId"));
            columns.add(column);
        }
        return columns;
    }

    /**
     * 单表 → 候选对象：tableLabelName/tableComment → 显示名与描述；主键列 → 对象键；
     * 列 → 属性（fieldLabelName/columnComment、类型映射、敏感级别）
     */
    private JSONObject buildObjectCandidate(TableCandidate candidate, String objectId,
                                            Map<String, JSONObject> valueTypes) {
        MetaTable table = candidate.table();
        List<MetaColumn> columns = candidate.columns();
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
            JSONObject dictionaryValueType = dictionaryValueType(column, valueTypes);
            property.put("type", dictionaryValueType == null
                    ? mapToOntologyType(column) : "enum");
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
            JSONObject propertySource = new JSONObject()
                    .fluentPut("kind", "column")
                    .fluentPut("tableId", table.getTableId())
                    .fluentPut("column", column.getColumnName());
            if (StringUtils.isNotBlank(column.getCheckRuleId())) {
                propertySource.put("checkRuleId", column.getCheckRuleId());
            }
            if (StringUtils.isNotBlank(column.getReferenceType())) {
                propertySource.put("referenceType", column.getReferenceType());
            }
            if (dictionaryValueType != null) {
                property.put("enumRef", dictionaryValueType.getString("id"));
                propertySource.put("dictionaryCode", column.getReferenceData());
            }
            String columnVersion = candidate.snapshot() == null ? null
                    : candidate.snapshot().columnHashes().get(column.getColumnName());
            if (StringUtils.isNotBlank(columnVersion)) {
                propertySource.put("version", columnVersion);
            }
            property.put("source", propertySource);
            properties.add(property);
        }

        JSONObject key = new JSONObject();
        // 无主键表退化用首列占位并留诊断线索（校验器会报 ONT-SEM-023 复核）
        key.put("properties", keyProps.isEmpty()
                ? new JSONArray().fluentAdd(toSemanticId(sortedColumns.isEmpty()
                        ? "id" : sortedColumns.get(0).getColumnName()))
                : keyProps);
        JSONObject keySource = new JSONObject()
                .fluentPut("kind", "table")
                .fluentPut("tableId", table.getTableId())
                .fluentPut("serviceId", candidate.serviceId());
        if (candidate.snapshot() != null) {
            keySource.put("version", candidate.snapshot().tableHash());
        }
        key.put("source", keySource);
        object.put("key", key);
        object.put("properties", properties);
        return object;
    }

    private JSONObject dictionaryValueType(MetaColumn column, Map<String, JSONObject> valueTypes) {
        if (!"1".equalsIgnoreCase(StringUtils.trimToEmpty(column.getReferenceType()))
                || StringUtils.isBlank(column.getReferenceData())
                || StringUtils.startsWith(column.getReferenceData(), "{")) {
            return null;
        }
        String catalogCode = column.getReferenceData().trim();
        if (valueTypes.containsKey(catalogCode)) {
            return valueTypes.get(catalogCode);
        }
        List<DataDictionary> dictionaries = dataDictionaryDao.listDataDictionary(catalogCode);
        if (dictionaries == null || dictionaries.isEmpty()) {
            return null;
        }
        JSONArray values = new JSONArray();
        Set<String> valueIds = new HashSet<>();
        dictionaries.stream()
                .filter(item -> !"F".equalsIgnoreCase(item.getDataStatus()))
                .sorted(Comparator.comparing(DataDictionary::getDataOrder,
                                Comparator.nullsLast(Comparator.naturalOrder()))
                        .thenComparing(DataDictionary::getDataCode))
                .forEach(item -> {
                    String valueId = toSemanticId(item.getDataCode());
                    if (!valueIds.add(valueId)) {
                        return;
                    }
                    JSONObject value = new JSONObject()
                            .fluentPut("id", valueId)
                            .fluentPut("label", StringUtils.defaultIfBlank(
                                    item.getLocalDataValue("zh_CN"), item.getDataCode()));
                    if (item.getDataOrder() != null) {
                        value.put("order", item.getDataOrder());
                    }
                    values.add(value);
                });
        if (values.isEmpty()) {
            return null;
        }
        JSONObject valueType = new JSONObject()
                .fluentPut("id", "dict-" + toSemanticId(catalogCode))
                .fluentPut("type", "enum")
                .fluentPut("values", values);
        valueTypes.put(catalogCode, valueType);
        return valueType;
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

    /** 表名转对象 ID；保留 V_ 前缀，避免同名物理表与视图生成重复语义 ID。 */
    static String toObjectSemanticId(String tableName) {
        if (StringUtils.startsWithIgnoreCase(tableName, "V_")) {
            String id = FieldType.mapToHumpName(StringUtils.defaultString(tableName), false, false);
            return StringUtils.isBlank(id) ? "object" : id;
        }
        return toSemanticId(tableName);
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

    private record TableCandidate(String tableId, String serviceId, MetaTable table,
                                  List<MetaColumn> columns,
                                  TableDesignJsonUtils.TableSnapshot snapshot) {
    }
}
