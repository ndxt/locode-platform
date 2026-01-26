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

import java.util.ArrayList;
import java.util.List;
import java.util.Map;

@Repository("metaTableDao")
public class MetaTableDao extends BaseDaoImpl<MetaTable, String> {

    public MetaTable getMetaTableByName(String resourceId, String tableName) {
        return this.getObjectByProperties(CollectionsOpt.createHashMap(
                "resourceId", resourceId, "tableName", tableName));
    }

    public MetaTable getMetaTableWithColumnsById(String tableId) {
        MetaTable metaTable = this.getObjectById(tableId);
        this.fetchObjectReference(metaTable, "columns");
        return metaTable;
    }

    public JSONArray listMetaTable(Map<String, Object> parameters) {
        String sql = " SELECT A.DATABASE_NAME, A.SOURCE_TYPE, B.TABLE_ID, B.TABLE_LABEL_NAME, B.RESOURCE_ID, B.TABLE_NAME, B.TABLE_TYPE, B.ACCESS_TYPE," +
                " B.TABLE_COMMENT, B.WORKFLOW_OPT_TYPE AS WORK_FLOW_OPT_TYPE, B.RECORD_DATE, " +
                " B.RECORDER, B.UPDATE_CHECK_TIMESTAMP, B.FULLTEXT_SEARCH, B.WRITE_OPT_LOG, B.OBJECT_TITLE " +
                "  FROM F_RESOURCE_INFO A JOIN F_META_TABLE B ON A.RESOURCE_ID = B.RESOURCE_ID " +
                "  WHERE  1 = 1 [ :topUnit | AND A.TOP_UNIT = :topUnit ] " +
                " [ :resourceId | AND A.RESOURCE_ID = :resourceId ] " +
                " [ :resourceId_in | AND A.RESOURCE_ID in (:resourceId_in) ] " +
                " [ :(like)tableName | AND B.TABLE_NAME LIKE :tableName ] " +
                " [ :(like)tableLabelName | AND B.TABLE_LABEL_NAME LIKE :tableLabelName ] " +
                " [ :sourceType | AND A.SOURCE_TYPE = :sourceType ] " +
                " [ :(like)likeTableNameOrLabel | AND ( lower(B.TABLE_NAME) LIKE lower(:likeTableNameOrLabel) OR lower(B.TABLE_LABEL_NAME) LIKE lower(:likeTableNameOrLabel)  ) ]  ";
        return DatabaseOptUtils.listObjectsByParamsDriverSqlAsJson(this, sql, parameters);
    }

    public boolean isTableExist(String tableId) {
        String sql = " SELECT COUNT(1) FROM F_META_TABLE WHERE TABLE_ID = ?";
        return NumberBaseOpt.castObjectToInteger(DatabaseOptUtils.getScalarObjectQuery(
                this, sql, new Object[]{tableId})) >0;
    }

    public boolean isTableNameExist(String resourceId, String tableName) {
        String sql = " SELECT COUNT(1) FROM F_META_TABLE WHERE TABLE_NAME = ? AND RESOURCE_ID = ?  ";
        return NumberBaseOpt.castObjectToInteger(DatabaseOptUtils.getScalarObjectQuery(
                this, sql, new Object[]{tableName, resourceId})) >0;
    }

    public void updateOrmConfigField(MetaTable metaTable){
        this.updateObject(new String[]{"tableLabelName", "tableComment"},
                metaTable);
        if(metaTable.getColumns()!=null) {
            for (MetaColumn col : metaTable.getColumns()){
                DatabaseOptUtils.doExecuteSql(this,
                        "update f_meta_column set " +
                                "LAZY_FETCH = ?, COLUMN_COMMENT = ?, COLUMN_ORDER = ?, " +
                                "REFERENCE_TYPE = ?, REFERENCE_DATA = ?, CHECK_RULE_ID = ?, " +
                                "CHECK_RULE_PARAMS = ?, AUTO_CREATE_RULE = ?, AUTO_CREATE_PARAM = ?, " +
                                "AUTO_CREATE_CONDITION= ?, SENSITIVE_TYPE = ? " +
                                "where TABLE_ID = ? and COLUMN_NAME = ? ",
                        new Object[]{col.getLazyFetch(), col.getColumnComment(), col.getColumnOrder(),
                                col.getReferenceType(), col.getReferenceData(), col.getCheckRuleId(),
                                        col.getCheckRuleParams(), col.getAutoCreateRule(), col.getAutoCreateParam(),
                                        col.getAutoCreateCondition(), col.getSensitiveType(),
                                        col.getTableId(), col.getColumnName()});

            }
        }
    }

    public JSONArray listTableSummary(String databaseId){
        return DatabaseOptUtils.listObjectsBySqlAsJson(this,
                "select TABLE_ID, TABLE_NAME, TABLE_SUMMARY from f_meta_table where resource_id = ?",
                new Object[]{databaseId});
    }

    public JSONArray listMetaTableForAi(String [] tableIds) {
        JSONArray metaTables = new JSONArray();
        if(tableIds!=null) {
            for (String tableId : tableIds) {
                MetaTable metaTable = this.getObjectById(tableId);
                this.fetchObjectReference(metaTable, "columns");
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
