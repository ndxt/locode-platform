package net.locode.platform.framework.dao;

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
import java.util.Map;

/** Bind owned JSON text columns without dropping explicit null object members. */
public final class JsonTextJdbcWriter {
    private JsonTextJdbcWriter() {}

    public static void insert(Connection connection, Object object, Collection<String> jsonFields) throws SQLException {
        TableMapInfo mapping = JpaMetadata.fetchTableMapInfo(object.getClass());
        JsonObjectDao dialect = GeneralJsonObjectDao.createJsonObjectDao(connection, mapping);
        try {
            OrmUtils.prepareObjectForInsert(object, mapping, dialect);
        } catch (IOException exception) {
            throw new ObjectException(exception);
        }
        dialect.saveNewObject(fields(object, mapping, jsonFields));
    }

    public static int update(Connection connection, Collection<String> selected, Object object,
            Collection<String> jsonFields) throws SQLException {
        TableMapInfo mapping = JpaMetadata.fetchTableMapInfo(object.getClass());
        JsonObjectDao dialect = GeneralJsonObjectDao.createJsonObjectDao(connection, mapping);
        try {
            OrmUtils.prepareObjectForUpdate(object, mapping, dialect);
        } catch (IOException exception) {
            throw new ObjectException(exception);
        }
        Map<String, Object> values = fields(object, mapping, jsonFields);
        return dialect.updateObject(selected == null ? values.keySet() : selected, values);
    }

    private static Map<String, Object> fields(Object object, TableMapInfo mapping, Collection<String> jsonFields) {
        Map<String, Object> values = OrmUtils.fetchObjectDatabaseField(object, mapping);
        for (String name : jsonFields) {
            Object value = values.get(name);
            if (value != null) {
                values.put(name, JSON.toJSONString(value, JSONWriter.Feature.WriteMapNullValue));
            }
        }
        return values;
    }
}
