package net.locode.platform.resource.dao;

import com.alibaba.fastjson2.JSONArray;
import com.alibaba.fastjson2.JSONObject;
import com.centit.framework.jdbc.dao.BaseDaoImpl;
import com.centit.framework.jdbc.dao.DatabaseOptUtils;
import com.centit.support.algorithm.CollectionsOpt;
import com.centit.support.algorithm.NumberBaseOpt;
import net.locode.platform.resource.po.MetaColumn;
import net.locode.platform.resource.po.MetaTable;
import org.springframework.stereotype.Repository;

import java.util.List;
import java.util.Map;

@Repository("metaTableDao")
public class MetaTableDao extends BaseDaoImpl<MetaTable, String> {

    @Override
    public Map<String, String> getFilterField() {
        Map<String, String> filters = new java.util.HashMap<>();
        filters.put("tableName", "lower(TABLE_NAME) = lower(:tableName)");
        return filters;
    }

    public MetaTable getMetaTableByName(String serviceId, String tableName) {
        List<MetaTable> tables = listObjectsByFilter(
                "where SERVICE_ID = :serviceId and lower(TABLE_NAME) = lower(:tableName)",
                Map.of("serviceId", serviceId, "tableName", tableName));
        if (tables.isEmpty()) return null;
        if (tables.size() != 1) throw new com.centit.support.common.ObjectException(
                com.centit.support.common.ObjectException.DATA_VALIDATE_ERROR,
                net.locode.platform.framework.common.I18nSupport.getMessage("error.metadata.ambiguous", serviceId, tableName));
        return tables.get(0);
    }

    /**
     * 按物理表名查询元数据表（忽略大小写，不限数据库）。同名表可在多个数据库中重复定义，
     * 因此返回列表。供数据范围保存校验等按表名核对元数据的场景使用。
     *
     * @param tableName 物理表名
     * @return 匹配的元数据表（不含字段列表）；无匹配返回空列表
     */
    public List<MetaTable> listMetaTableByNameIgnoreCase(String tableName) {
        return this.listObjectsByFilter("where lower(TABLE_NAME) = lower(:tableName)",
                CollectionsOpt.createHashMap("tableName", tableName));
    }

    public List<MetaTable> listMetaTableByNames(String serviceId, String [] tableNames) {
        return this.listObjectsByProperties(CollectionsOpt.createHashMap(
                "serviceId", serviceId, "tableName_in", tableNames));
    }

    public MetaTable getMetaTableWithColumnsById(String tableId) {
        MetaTable metaTable = this.getObjectById(tableId);
        if (metaTable != null) this.fetchObjectReference(metaTable, "columns");
        return metaTable;
    }

    public JSONArray listMetaTable(Map<String, Object> parameters) {
        String sql = " SELECT A.DATABASE_NAME, A.SERVICE_TYPE, B.TABLE_ID, B.TABLE_LABEL_NAME, B.SERVICE_ID, " +
                " B.TABLE_NAME, B.TABLE_TYPE, B.ACCESS_TYPE," +
                " B.TABLE_COMMENT, B.WORKFLOW_OPT_TYPE AS WORK_FLOW_OPT_TYPE, B.RECORD_DATE, " +
                " B.RECORDER, B.FULLTEXT_SEARCH, B.WRITE_OPT_LOG, B.OBJECT_TITLE " +
                "  FROM f_data_service A JOIN F_META_TABLE B ON A.SERVICE_ID = B.SERVICE_ID " +
                "  WHERE  1 = 1 [ :topUnit | AND A.TOP_UNIT = :topUnit ] " +
                " [ :serviceId | AND A.SERVICE_ID = :serviceId ] " +
                " [ :serviceId_in | AND A.SERVICE_ID in (:serviceId_in) ] " +
                " [ :(like)tableName | AND B.TABLE_NAME LIKE :tableName ] " +
                " [ :(like)tableLabelName | AND B.TABLE_LABEL_NAME LIKE :tableLabelName ] " +
                " [ :serviceType | AND A.SERVICE_TYPE = :serviceType ] " +
                " [ :(like)likeTableNameOrLabel | AND ( lower(B.TABLE_NAME) LIKE lower(:likeTableNameOrLabel) OR lower(B.TABLE_LABEL_NAME) LIKE lower(:likeTableNameOrLabel)  ) ]  ";
        return DatabaseOptUtils.listObjectsByParamsDriverSqlAsJson(this, sql, parameters);
    }

    public boolean isTableExist(String tableId) {
        String sql = " SELECT COUNT(1) FROM F_META_TABLE WHERE TABLE_ID = ?";
        return NumberBaseOpt.castObjectToInteger(DatabaseOptUtils.getScalarObjectQuery(
                this, sql, new Object[]{tableId})) >0;
    }

    public boolean isTableNameExist(String serviceId, String tableName) {
        String sql = " SELECT COUNT(1) FROM F_META_TABLE WHERE TABLE_NAME = ? AND SERVICE_ID = ?  ";
        return NumberBaseOpt.castObjectToInteger(DatabaseOptUtils.getScalarObjectQuery(
                this, sql, new Object[]{tableName, serviceId})) >0;
    }

    public void updateOrmConfigField(MetaTable metaTable){
        this.updateObject(new String[]{"tableLabelName", "tableComment", "accessType", "fulltextSearch", "writeOptLog", "objectTitle",
                "deleteTagField", "checkVersionField"},
                metaTable);
        if(metaTable.getColumns()!=null) {
            for (MetaColumn col : metaTable.getColumns()){
                DatabaseOptUtils.doExecuteSql(this,
                        "update f_meta_column set " +
                                "FIELD_TYPE = ?, FIELD_LABEL_NAME = ?, LAZY_FETCH = ?, COLUMN_COMMENT = ?, COLUMN_ORDER = ?, " +
                                "REFERENCE_TYPE = ?, REFERENCE_DATA = ?, CHECK_RULE_ID = ?, " +
                                "CHECK_RULE_PARAMS = ?, AUTO_CREATE_RULE = ?, AUTO_CREATE_PARAM = ?, " +
                                "AUTO_CREATE_CONDITION= ?, SENSITIVE_TYPE = ? " +
                                "where TABLE_ID = ? and lower(COLUMN_NAME) = lower(?) ",
                        new Object[]{col.getFieldType(), col.getFieldLabelName(), col.getLazyFetch() == null ? null : col.isLazyFetch() ? "T" : "F", col.getColumnComment(), col.getColumnOrder(),
                                col.getReferenceType(), col.getReferenceData(), col.getCheckRuleId(),
                                        col.getCheckRuleParams(), col.getAutoCreateRule(), col.getAutoCreateParam(),
                                        col.getAutoCreateCondition(), col.getSensitiveType(),
                                        col.getTableId(), col.getColumnName()});

            }
        }
    }

    public JSONArray listTableSummary(String databaseId){
        return DatabaseOptUtils.listObjectsBySqlAsJson(this,
                "select TABLE_ID, TABLE_NAME, TABLE_SUMMARY from f_meta_table where service_id = ?",
                new Object[]{databaseId});
    }

    public JSONArray listMetaTable4Ai(String [] tableIds) {
        JSONArray metaTables = new JSONArray();
        if(tableIds!=null) {
            for (String tableId : tableIds) {
                MetaTable metaTable = this.getObjectById(tableId);
                if (metaTable != null) this.fetchObjectReference(metaTable, "columns");
                JSONObject json = new JSONObject();
                json.put("tableName", metaTable.getTableName());
                json.put("tableDesc", metaTable.getTableLabelName() + " " + metaTable.getTableComment());
                JSONArray columns = new JSONArray();
                for(MetaColumn col : metaTable.getColumns()){
                    JSONObject colJson = new JSONObject();
                    colJson.put("columnName", col.getColumnName());
                    colJson.put("columnType", col.getColumnType());
                    colJson.put("columDesc", col.getFieldLabelName() + " " + col.getColumnComment());
                    columns.add(colJson);
                }
                json.put("columns", columns);
                metaTables.add(json);
            }
        }
        return metaTables;
    }
}
