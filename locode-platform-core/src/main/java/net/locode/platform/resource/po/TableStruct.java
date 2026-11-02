package net.locode.platform.resource.po;

import com.alibaba.fastjson2.JSONArray;
import com.alibaba.fastjson2.JSONObject;
import com.alibaba.fastjson2.annotation.JSONField;
import com.centit.support.algorithm.BooleanBaseOpt;
import com.centit.support.algorithm.NumberBaseOpt;
import com.centit.support.algorithm.StringBaseOpt;
import com.centit.support.common.ObjectException;
import com.centit.support.database.ddl.GeneralDDLOperations;
import com.centit.support.database.metadata.SimpleTableField;
import com.centit.support.database.orm.GeneratorTime;
import com.centit.support.database.orm.GeneratorType;
import com.centit.support.database.orm.ValueGenerator;
import com.centit.support.database.utils.DBType;
import com.centit.support.database.utils.FieldType;
import io.swagger.v3.oas.annotations.media.Schema;
import jakarta.persistence.*;
import lombok.Data;
import net.locode.platform.framework.common.I18nSupport;
import net.locode.platform.resource.dto.TableIndexInfo;
import net.locode.platform.resource.utils.TableStructureState;
import org.apache.commons.lang3.StringUtils;

import java.util.*;

@Data
@Entity
@Table(name = "F_TABLE_STRUCT")
@Schema(title = "表结构设计")
public class TableStruct {

    private static final Set<String> SUPPORTED_FIELD_TYPES = Set.of(FieldType.IDENTITY, FieldType.STRING,
            FieldType.INTEGER, FieldType.NUMBER, FieldType.FLOAT, FieldType.MONEY, FieldType.DOUBLE,
            FieldType.LONG, FieldType.BOOLEAN, FieldType.DATE, FieldType.DATETIME, FieldType.TIMESTAMP,
            FieldType.FILE_ID, FieldType.ENUM_NAME, FieldType.TEXT, FieldType.BYTE_ARRAY,
            FieldType.FILE, FieldType.JSON_OBJECT);

    @Id
    @Column(name = "TABLE_ID")
    @Schema(title = "表ID", description = "表ID")
    @ValueGenerator(strategy = GeneratorType.UUID22, occasion = GeneratorTime.NEW)
    private String tableId;

    @Column(name = "service_id")
    @Schema(title = "数据库服务id")
    private String serviceId;

    @Basic(fetch = FetchType.LAZY)
    @Column(name = "COLUMN_FIELD_JSON")
    @Schema(title = "字段信息JSON", description = "字段信息JSON")
    private JSONObject metadataJson;

    @Column(name = "TABLE_COMMENT")
    @Schema(title = "表描述", description = "表描述")
    private String tableComment;

    @Column(name = "TABLE_LABEL_NAME")
    @Schema(title = "表中文名", description = "表中文名")
    private String tableLabelName;

    @Column(name = "TABLE_NAME")
    @Schema(title = "表名", description = "表名")
    private String tableName;

    @Column(name = "TABLE_TYPE")
    @Schema(title = "表类别", description = "表类别")
    private String tableType;

    @Column(name = "VIEW_SQL")
    @Schema(title = "试图select语句", description = "试图select语句")
    private String viewSql;

    @Column(name = "PUBLISH_STATUS")
    @Schema(title = "发布状态", description = "发布状态：新建 N 待发布 W、已发布 S")
    private String publishStatus;

    @Transient
    @JSONField(deserialize = false)
    @Schema(title = "本次发布状态核验未完成的原因，不持久化")
    private String publishStatusCheckError;

    @Column(name = "last_updator")
    @Schema(title = "修改人", description = "修改人")
    private String lastUpdator;

    @Column(name = "LAST_UPDATE_TIME")
    @Schema(title = "最新更新时间", description = "最新更新时间")
    private Date lastUpdateTime;

    @Column(name = "SOURCE_ID")
    @Schema(title = "源头追踪ID-用于备份")
    private String sourceId;

    public TableStruct(){
        this.metadataJson = new JSONObject();
        this.tableType = "T";
    }

    @Transient
    @JSONField(deserialize = false)
    @Schema(title = "共享草稿编辑指纹")
    public String getDraftFingerprint() {
        return TableStructureState.draftFingerprint(this);
    }

    public String extraCreateSql(){
        return StringBaseOpt.castObjectToString(metadataJson.get("createSql"));
    }

    public void clearCreateSql(){
        metadataJson.remove("createSql");
    }

    public String getViewSql() { return extraViewSql(); }

    public String extraViewSql(){
        return StringUtils.isNotBlank(viewSql) ? viewSql :
                metadataJson == null ? null : metadataJson.getString("viewSql");
    }

    /**
     * 新建草稿时统一标识符为大写：表名、列名、索引名与索引字段，
     * 与 H2 等默认大写存储的数据库对齐，避免物理表名与设计名大小写脱节。
     * 反向工程入口不调用本方法，保留物理库中的原始名称。
     */
    public void normalizeIdentifiersToUppercase() {
        if (StringUtils.isNotBlank(this.tableName)) {
            this.tableName = this.tableName.trim().toUpperCase(Locale.ROOT);
        }
        if (metadataJson == null) {
            return;
        }
        Object columns = metadataJson.get("columns");
        if (columns instanceof List<?> columnList) {
            for (Object col : columnList) {
                if (col instanceof JSONObject colJson) {
                    upperCaseJsonValue(colJson, "columnName");
                }
            }
        }
        Object indexes = metadataJson.get("indexes");
        if (indexes instanceof List<?> indexList) {
            for (Object ind : indexList) {
                if (ind instanceof JSONObject indJson) {
                    upperCaseJsonValue(indJson, "indexName");
                    Object fields = indJson.get("indexFields");
                    if (fields instanceof List<?> fieldList) {
                        for (int i = 0; i < fieldList.size(); i++) {
                            if (fieldList.get(i) instanceof String fieldName) {
                                indJson.getJSONArray("indexFields").set(i, fieldName.toUpperCase(Locale.ROOT));
                            }
                        }
                    }
                }
            }
        }
    }

    private static void upperCaseJsonValue(JSONObject json, String key) {
        Object value = json.get(key);
        if (value instanceof String str && StringUtils.isNotBlank(str)) {
            json.put(key, str.trim().toUpperCase(Locale.ROOT));
        }
    }

    /** 带精度后缀的原生类型形态，如 "DECIMAL(14,2)"、"VARCHAR(64)"、"number(18,2)"。 */
    private static final java.util.regex.Pattern FIELD_TYPE_PRECISION =
            java.util.regex.Pattern.compile("^([A-Za-z_]+)\\s*\\(\\s*(\\d+)\\s*(?:,\\s*(\\d+)\\s*)?\\)$");

    /**
     * 统一字段类型为平台语义形态：带精度后缀的原生类型（如 "DECIMAL(14,2)"，
     * 常见于导入草稿）拆解为语义类型 + 长度 + 标度，与物理回读的形态对齐。
     * 数据库落库后精度体现在 COLUMN_SIZE/SCALE，类型名折叠为语义名，
     * 不拆解则发布后的全字段比对永远不等，状态无法收敛。
     * 已显式填写的长度/标度不覆盖。
     */
    public void normalizeFieldTypes() {
        if (metadataJson == null) return;
        Object columns = metadataJson.get("columns");
        if (!(columns instanceof List<?> columnList)) return;
        for (Object col : columnList) {
            if (!(col instanceof JSONObject colJson)) continue;
            Object raw = colJson.get("fieldType");
            if (!(raw instanceof String type) || StringUtils.isBlank(type)) continue;
            java.util.regex.Matcher matcher = FIELD_TYPE_PRECISION.matcher(type.trim());
            validateFieldType(matcher.matches() ? matcher.group(1) : type, colJson.getString("columnName"));
            if (FieldType.IDENTITY.equalsIgnoreCase(type.trim())) {
                colJson.put("fieldType", FieldType.IDENTITY);
                colJson.put("mandatory", true);
                continue;
            }
            if (!matcher.matches()) continue;
            String semantic = FieldType.normalizeFieldType(matcher.group(1));
            if (semantic == null) continue;
            colJson.put("fieldType", semantic);
            Integer currentLength = colJson.getInteger("maxLength");
            if (currentLength == null || currentLength <= 0) colJson.put("maxLength", Integer.parseInt(matcher.group(2)));
            if (matcher.group(3) != null) {
                Integer currentScale = colJson.getInteger("scale");
                if (currentScale == null || currentScale <= 0) colJson.put("scale", Integer.parseInt(matcher.group(3)));
            }
        }
    }

    private static void validateFieldType(String type, String columnName) {
        if (StringUtils.isNotBlank(type) && SUPPORTED_FIELD_TYPES.stream()
                .noneMatch(supported -> supported.equalsIgnoreCase(FieldType.normalizeFieldType(type)))) {
            throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR,
                    I18nSupport.getMessage("error.611.field_type_unsupported", columnName, type));
        }
    }

    public List<TableIndexInfo> fetchIndexes(){
        if(metadataJson==null)
            return null;
        Object rawIndexes = metadataJson.get("indexes");
        if (rawIndexes == null && !metadataJson.containsKey("indexes"))
            return null;
        if (!(rawIndexes instanceof List<?>)) {
            throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR,
                    I18nSupport.getMessage("error.611.index_definition_invalid"));
        }
        List<?> indexes = (List<?>) rawIndexes;

        List<TableIndexInfo> tableIndexes = new ArrayList<>();
        for(Object obj : indexes){
            if(obj instanceof JSONObject indJson
                    && indJson.keySet().stream().allMatch(key ->
                        Set.of("indexName", "indexType", "indexFields", "indexComment").contains(key))
                    && indJson.get("indexName") instanceof String
                    && indJson.get("indexType") instanceof String
                    && indJson.get("indexFields") instanceof List<?> fields
                    && (!indJson.containsKey("indexComment") || indJson.get("indexComment") instanceof String)
                    && fields.stream().allMatch(String.class::isInstance)) {
                TableIndexInfo ind = indJson.toJavaObject(TableIndexInfo.class);
                tableIndexes.add(ind);
            } else {
                throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR,
                        I18nSupport.getMessage("error.611.index_definition_invalid"));
            }
        }
        return tableIndexes;
    }

    @SuppressWarnings("unchecked")
    public MetaTable toTableInfo(DBType dt){
        JSONObject orm = metadataJson == null ? null : metadataJson.getJSONObject("orm");
        MetaTable tableInfo = orm == null ? new MetaTable() : orm.toJavaObject(MetaTable.class);
        tableInfo.setTableId(this.tableId);
        tableInfo.setTableName(this.tableName.trim());
        tableInfo.setTableLabelName(this.tableLabelName);
        tableInfo.setTableComment(this.tableComment);
        tableInfo.setServiceId(this.serviceId);
        tableInfo.setTableType(this.tableType);
        tableInfo.setAccessType(StringUtils.defaultIfBlank(tableInfo.getAccessType(), "N"));
        if(metadataJson!=null) {
            Object columns = metadataJson.get("columns");
            if (columns instanceof List<?> columnList) {
                for (Object col : columnList) {
                    if (col instanceof Map<?, ?> columnMap) {
                        MetaColumn column = JSONObject.from(columnMap).toJavaObject(MetaColumn.class);
                        column.setTableId(this.tableId);
                        Map<String, Object> colMap = (Map<String, Object>) columnMap;
                        column.setColumnName(StringBaseOpt.castObjectToString(colMap.get("columnName")));
                        column.setFieldLabelName(StringBaseOpt.castObjectToString(colMap.get("fieldLabelName")));
                        column.setColumnComment(StringBaseOpt.castObjectToString(colMap.get("columnComment")));
                        column.setMandatory(BooleanBaseOpt.castObjectToBoolean(colMap.get("mandatory"), false));
                        column.setFieldType(StringBaseOpt.castObjectToString(colMap.get("fieldType")));
                        if (FieldType.IDENTITY.equalsIgnoreCase(column.getFieldType())) column.setMandatory(true);
                        column.setColumnLength(NumberBaseOpt.castObjectToInteger(colMap.get("maxLength"), 0));
                        column.setPrimaryKey(BooleanBaseOpt.castObjectToBoolean(colMap.get("primaryKey"), false));
                        column.setDefaultValue(StringBaseOpt.castObjectToString(colMap.get("defaultValue")));
                        //公用属性
                        column.setScale(NumberBaseOpt.castObjectToInteger(colMap.get("scale"), 0));
                        String designType = column.getFieldType();
                        validateFieldType(designType, column.getColumnName());
                        String databaseType = FieldType.mapToDatabaseType(designType, dt);
                        // 使用方言已有固定参数（money、fileId、enum、boolean），不重复拼括号。
                        if (databaseType != null && databaseType.matches("(?i)[a-z][a-z0-9 ]*\\(\\d+(?:,\\d+)?\\)")) {
                            SimpleTableField definition = new SimpleTableField(); definition.setColumnType(databaseType);
                            column.setColumnType(definition.getColumnType());
                            column.setColumnLength(definition.getMaxLength()); column.setScale(definition.getScale());
                        } else column.setColumnType(databaseType);
                        String physicalType = TableStructureState.databaseFieldType(column.getColumnType(), dt);
                        if (FieldType.STRING.equals(physicalType) && column.getMaxLength() <= 0) column.setColumnLength(64);
                        if (FieldType.NUMBER.equals(physicalType) && column.getMaxLength() <= 0) column.setColumnLength(24);
                        if (colMap.containsKey("index")) column.setColumnOrder(NumberBaseOpt.castObjectToInteger(colMap.get("index"), 0));
                        if(StringUtils.isNotBlank(column.getColumnName())) {
                            tableInfo.addColumn(column);
                        }
                    }
                }
            }
        }
        return tableInfo;
    }

    @JSONField(deserialize = false)
    @Schema(hidden = true)
    public void setTableColumns(Collection<MetaColumn> columns){
        if(metadataJson==null){
            metadataJson = new JSONObject();
        }
        JSONArray values = new JSONArray();
        for (MetaColumn column : columns) values.add(net.locode.platform.resource.utils.TableStructureState.columnSnapshot(column));
        metadataJson.put("columns", values);
    }

    public JSONObject toTableJson(){
        JSONObject jt = this.getMetadataJson();
        if (jt == null) {
            jt = new JSONObject();
        }
        JSONObject tableInfo = new JSONObject();
        tableInfo.put("tableId", this.getTableId());
        tableInfo.put("tableType", this.getTableType());
        tableInfo.put("tableName", this.getTableName());
        tableInfo.put("tableLabelName", this.getTableLabelName());
        tableInfo.put("tableComment", this.getTableComment());
        jt.put("tableInfo", tableInfo);
        return jt;
    }

    public static TableStruct formMetaTableJson(JSONObject jt){
        TableStruct ts = new TableStruct();
        JSONObject tableInfo = jt.getJSONObject("tableInfo");
        if(tableInfo!=null){
            ts.setTableId(tableInfo.getString("tableId"));
            ts.setTableType(tableInfo.getString("tableType"));
            ts.setTableName(tableInfo.getString("tableName"));
            ts.setTableLabelName(tableInfo.getString("tableLabelName"));
            ts.setTableComment(tableInfo.getString("tableComment"));
        }

        JSONObject metadataJson = new JSONObject();
        metadataJson.put("columns", jt.get("columns"));
        metadataJson.put("indexes", jt.get("indexes"));
        metadataJson.put("viewSql", jt.get("viewSql"));

        ts.setMetadataJson(metadataJson);
        return ts;
    }

    public void copyMetaTable(MetaTable metaTable){
        if (metaTable == null) {
            return;
        }
        this.setTableId(metaTable.getTableId());
        this.setServiceId(metaTable.getServiceId());
        this.setTableName(metaTable.getTableName());
        this.setTableLabelName(metaTable.getTableLabelName());
        this.setTableComment(metaTable.getTableComment());
        this.setTableType(metaTable.getTableType());
        this.setLastUpdator(metaTable.getLastUpdator());
        this.setLastUpdateTime(metaTable.getLastUpdateTime());
        // 草稿保留 ORM 属性和表关系；字段正文只保留一份。
        JSONObject orm = net.locode.platform.resource.utils.TableStructureState.snapshot(metaTable);
        orm.remove("columns"); orm.remove("parents");
        this.metadataJson.put("orm", orm);
        this.setTableColumns(metaTable.getColumns() == null ? List.of() : metaTable.getColumns());
    }

    public String buildCreateTableSql(final DBType dbType){
        // 完善sql语句的生成， 这个create view 需要迁移到 DDL 中
        // 需要添加 索引的语句生成表达式
        StringBuilder sqlBuilder = new StringBuilder();
        if ("V".equals(this.getTableType())) {
            sqlBuilder.append("create view ").append(this.getTableName()).append(" as \r\n  ")
                    .append(this.extraViewSql()).append(";");
        } else {
            GeneralDDLOperations ddlOperations = GeneralDDLOperations.createDDLOperations(dbType);
            MetaTable tableInfo = this.toTableInfo(dbType);
            sqlBuilder.append(ddlOperations
                    .makeCreateTableSql(tableInfo, true)).append(";");

            List<TableIndexInfo> indexes = this.fetchIndexes();
            if(indexes!=null && !indexes.isEmpty()){
                for(TableIndexInfo ind : indexes){
                    sqlBuilder.append("\r\n").append(
                            ind.buildCreateIndexSql(this.getTableName())).append(";");
                }
            }

            List<String> comments = ddlOperations.makeTableColumnComments(tableInfo, 1);
            if(comments!=null && !comments.isEmpty()) {
                sqlBuilder.append("\r\n");
                for (String comment : comments) {
                    sqlBuilder.append("\r\n").append(comment).append(";");
                }
            }
        }
        return sqlBuilder.toString();
    }

}
