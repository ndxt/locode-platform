package net.locode.platform.application.service.impl;

import com.alibaba.fastjson2.JSONArray;
import com.alibaba.fastjson2.JSONObject;
import com.centit.support.database.utils.PageDesc;
import jakarta.persistence.Column;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import net.locode.platform.resource.dao.DataServiceDao;
import net.locode.platform.resource.po.DataService;
import org.junit.jupiter.api.Assertions;
import org.junit.jupiter.api.Test;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.datasource.SingleConnectionDataSource;
import org.springframework.test.util.ReflectionTestUtils;

import java.lang.reflect.Field;
import java.sql.DriverManager;
import java.util.ArrayList;
import java.util.List;
import java.util.UUID;

class ApplicationManagerDatabaseResourcesH2Test {
    @Test
    void resourceListExposesCanonicalDialectForDatabasesAndPreservesServiceFilters() throws Exception {
        String token = UUID.randomUUID().toString();
        SingleConnectionDataSource platform = new SingleConnectionDataSource(
                "jdbc:h2:mem:application_resources_" + token, "sa", "", true);
        try {
            JdbcTemplate jdbc = new JdbcTemplate(platform);
            List<String> fields = new ArrayList<>();
            for (Field field : DataService.class.getDeclaredFields()) {
                Column column = field.getAnnotation(Column.class);
                if (column == null) continue;
                String sqlType = field.getType() == JSONObject.class ? "clob"
                        : field.getType() == java.util.Date.class ? "timestamp" : "varchar(2000)";
                fields.add(column.name() + " " + sqlType + (field.isAnnotationPresent(Id.class) ? " primary key" : ""));
            }
            jdbc.execute("create table " + DataService.class.getAnnotation(Table.class).name()
                    + " (" + String.join(",", fields) + ")");
            jdbc.execute("create table f_application_resources (application_id varchar(32), resource_id varchar(32), resource_type varchar(1))");
            DataServiceDao dao = new DataServiceDao(); dao.setDataSource(platform);
            ApplicationManagerImpl manager = new ApplicationManagerImpl();
            ReflectionTestUtils.setField(manager, "dataServiceDao", dao);
            for (String id : new String[]{"opaque-d1", "opaque-d2", "unassociated"}) {
                String url = "jdbc:h2:mem:resource_" + id + "_" + token;
                try (var physical = DriverManager.getConnection(url, "sa", "")) {
                    Assertions.assertEquals("H2", physical.getMetaData().getDatabaseProductName());
                }
                jdbc.update("insert into f_data_service(service_id,service_name,service_type,service_url,username) values(?,?,?,?,?)",
                        id, id, DataService.TYPE_DATABASE, url, "sa");
                if (!"unassociated".equals(id)) jdbc.update("insert into f_application_resources values('app',?,'1')", id);
            }
            jdbc.update("insert into f_data_service(service_id,service_name,service_type,service_url) values('http','HTTP','H','https://example.invalid/service')");
            jdbc.update("insert into f_application_resources values('app','http','1')");
            for (String filter : new String[]{null, DataService.TYPE_ALL, DataService.TYPE_DATABASE}) {
                JSONArray resources = manager.listApplicationDataServices("app", filter, new PageDesc());
                Assertions.assertEquals(DataService.TYPE_DATABASE.equals(filter) ? 2 : 3, resources.size());
                for (Object item : resources) {
                    JSONObject resource = (JSONObject) item;
                    String id = resource.getString("serviceId");
                    Assertions.assertNotEquals("unassociated", id);
                    if (DataService.TYPE_DATABASE.equals(resource.getString("serviceType"))) {
                        Assertions.assertEquals(dao.getDataServiceById(id).getDBType().name(), resource.getString("dbtype"),
                                "SQL resource projection must expose the same dialect as DataService");
                    } else {
                        Assertions.assertEquals("http", id);
                        Assertions.assertFalse(resource.containsKey("dbtype"));
                    }
                }
            }
            JSONArray http = manager.listApplicationDataServices("app", DataService.TYPE_HTTP, new PageDesc());
            Assertions.assertEquals(1, http.size());
            Assertions.assertEquals("http", http.getJSONObject(0).getString("serviceId"));
            Assertions.assertFalse(http.getJSONObject(0).containsKey("dbtype"));
        } finally {
            platform.destroy();
        }
    }
}
