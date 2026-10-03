package net.locode.platform.page.dao;

import com.alibaba.fastjson2.JSON;
import com.alibaba.fastjson2.JSONWriter;
import com.centit.support.common.ObjectException;
import com.centit.support.database.jsonmaptable.GeneralJsonObjectDao;
import com.centit.support.database.jsonmaptable.JsonObjectDao;
import com.centit.support.database.orm.JpaMetadata;
import com.centit.support.database.orm.OrmUtils;
import com.centit.support.database.orm.TableMapInfo;

import java.io.IOException;
import java.sql.Connection;
import java.sql.SQLException;
import java.util.Collection;
import java.util.List;
import java.util.Map;

/** Preserve page JSON null members when binding to the existing text columns. */
final class PageJsonJdbcWriter {
    private PageJsonJdbcWriter() {}

    static void insert(Connection connection, Object page) throws SQLException {
        TableMapInfo mapping = JpaMetadata.fetchTableMapInfo(page.getClass());
        JsonObjectDao dialect = GeneralJsonObjectDao.createJsonObjectDao(connection, mapping);
        try {
            OrmUtils.prepareObjectForInsert(page, mapping, dialect);
        } catch (IOException exception) {
            throw new ObjectException(exception);
        }
        dialect.saveNewObject(fields(page, mapping));
    }

    static int update(Connection connection, Collection<String> selected, Object page)
            throws SQLException {
        TableMapInfo mapping = JpaMetadata.fetchTableMapInfo(page.getClass());
        JsonObjectDao dialect = GeneralJsonObjectDao.createJsonObjectDao(connection, mapping);
        try {
            OrmUtils.prepareObjectForUpdate(page, mapping, dialect);
        } catch (IOException exception) {
            throw new ObjectException(exception);
        }
        Map<String, Object> values = fields(page, mapping);
        return dialect.updateObject(selected == null ? values.keySet() : selected, values);
    }

    private static Map<String, Object> fields(Object page, TableMapInfo mapping) {
        Map<String, Object> values = OrmUtils.fetchObjectDatabaseField(page, mapping);
        for (String name : List.of("pageDefinition", "appPageDefinition", "dataStructure")) {
            Object value = values.get(name);
            if (value != null) {
                values.put(name, JSON.toJSONString(value, JSONWriter.Feature.WriteMapNullValue));
            }
        }
        return values;
    }
}
