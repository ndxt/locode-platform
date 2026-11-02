package net.locode.platform.resource.service;

import net.locode.platform.resource.dto.ColumnSchema;
import net.locode.platform.resource.po.MetaTable;

import java.util.List;
import java.util.Map;
import java.util.Set;

/**
 * @author codefan
 */
public interface DataSchemaService {

    List<ColumnSchema> generateSqlFields(String databaseCode, String sql, Map<String, Object> params);

    Set<String> generateSqlParams(String sql);

    List<ColumnSchema> generateTableColumns(MetaTable metaTable);
}
