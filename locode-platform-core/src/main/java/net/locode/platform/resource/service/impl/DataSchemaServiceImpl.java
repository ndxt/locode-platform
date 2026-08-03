package net.locode.platform.resource.service.impl;

import com.centit.support.database.utils.SqlStatementAnalyzer;
import com.centit.support.database.utils.ParamsDrivenSQL;
import com.centit.support.database.utils.*;
import net.locode.platform.resource.po.DataService;
import net.locode.platform.resource.po.MetaColumn;
import net.locode.platform.resource.po.MetaTable;
import net.locode.platform.resource.service.DataSchemaService;
import net.locode.platform.resource.service.MetaDataCache;
import net.locode.platform.resource.transaction.AbstractSourceConnectThreadHolder;
import net.locode.platform.resource.transaction.MetadataJdbcTransaction;
import net.locode.platform.resource.vo.ColumnSchema;
import org.apache.commons.lang3.StringUtils;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.sql.*;
import java.util.*;

/**
 * @author codefan
 */
@Service
@Transactional(readOnly = true, rollbackFor = Exception.class)
public class DataSchemaServiceImpl implements DataSchemaService {

    private static final Logger logger = LoggerFactory.getLogger(DataSchemaServiceImpl.class);

    @Autowired
    private MetaDataCache metaDataCache;

    @Override
    public Set<String> generateSqlParams(String sql) {
        return ParamsDrivenSQL.getSqlTemplateParameters(sql);
    }

    @Override
    public List<ColumnSchema> generateTableColumns(MetaTable metaTable) {
        if(metaTable.getColumns() == null) {
            return Collections.emptyList();
        }
        List<ColumnSchema> columns = new ArrayList<>();
        for (MetaColumn col : metaTable.getColumns()){
            ColumnSchema columnSchema = new ColumnSchema();
            columnSchema.setColumnName(col.getColumnName());
            columnSchema.setPropertyName(columnSchema.getPropertyName());
            columnSchema.setFieldType(columnSchema.getFieldType());
            columnSchema.setFieldLabelName( col.getFieldLabelName());
            columns.add(columnSchema);
        }
        return columns;
    }

    @Override
    @MetadataJdbcTransaction
    public List<ColumnSchema> generateSqlFields(String databaseCode, String sql, Map<String, Object> params) {
        if(StringUtils.isBlank(databaseCode)){
            return buildColumnSchemas(SqlStatementAnalyzer.getSqlFiledNames(sql));
        }
        DataService databaseInfo = metaDataCache.getDataService(databaseCode);
        if(databaseInfo == null){
            return buildColumnSchemas(SqlStatementAnalyzer.getSqlFiledNames(sql));
        }
        List<ColumnSchema> columns = new ArrayList<>();

        QueryAndParams qap = QueryAndParams.createFromQueryAndNamedParams(ParamsDrivenSQL.translateQuery(sql, params));
        String limitSql = QueryUtils.buildLimitQuerySQL(qap.getQuery(), 0, 2, false,
            DBType.mapDBType(databaseInfo.getDatabaseUrl()));
        try {
            Connection conn = AbstractSourceConnectThreadHolder.fetchConnect(databaseInfo);
            try (PreparedStatement stmt = conn.prepareStatement(limitSql)) {
            DatabaseAccess.setQueryStmtParameters(stmt, qap.getParams());
            try (ResultSet rs = stmt.executeQuery()) {
                ResultSetMetaData rsd = rs.getMetaData();
                int nc = rsd.getColumnCount();
                for (int i = 1; i <= nc; i++) {
                    ColumnSchema columnSchema = new ColumnSchema(rsd.getColumnName(i));
                    columnSchema.setColumnName(rsd.getColumnName(i));
                    columnSchema.setPropertyName(FieldType.mapPropName(columnSchema.getColumnName()));
                    columnSchema.setFieldType(FieldType.mapToFieldType(
                            rsd.getColumnTypeName(i), rsd.getPrecision(i), rsd.getScale(i)));
                    columnSchema.setFieldLabelName( rsd.getColumnLabel(i));
                    columns.add(columnSchema);
                }
            }
            }
        } catch (SQLException e) {
            logger.error("执行查询出错，SQL：{},Param:{}", limitSql, qap.getParams());
            return buildColumnSchemas(SqlStatementAnalyzer.getSqlFiledNames(sql));
        }
        return columns;
    }

    private List<ColumnSchema> buildColumnSchemas(Collection<String> columns) {
        if (columns == null) {
            return Collections.emptyList();
        }
        List<ColumnSchema> result = new ArrayList<>(columns.size());
        for (String col : columns) {
            if (col != null && !col.isEmpty()) {
                result.add(new ColumnSchema(col));
            }
        }
        return result;
    }
}
