package net.locode.platform.resource.service.impl;

import com.alibaba.fastjson2.JSON;
import com.alibaba.fastjson2.JSONArray;
import com.alibaba.fastjson2.JSONObject;
import com.centit.support.database.utils.FieldType;
import net.locode.platform.resource.dao.MetaColumnDao;
import net.locode.platform.resource.dao.MetaPublishLogDao;
import net.locode.platform.resource.dao.MetaTableDao;
import net.locode.platform.resource.dao.TableStructDao;
import net.locode.platform.resource.po.DataService;
import net.locode.platform.resource.po.TableStruct;
import net.locode.platform.resource.service.MetaDataCache;
import net.locode.platform.resource.service.TableStructManager;
import net.locode.platform.system.po.UserInfo;
import org.junit.jupiter.api.Assertions;
import org.junit.jupiter.api.Assumptions;
import org.junit.jupiter.api.Test;
import org.mockito.Mockito;
import org.springframework.aop.framework.ProxyFactory;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.datasource.DataSourceTransactionManager;
import org.springframework.jdbc.datasource.SingleConnectionDataSource;
import org.springframework.transaction.annotation.AnnotationTransactionAttributeSource;
import org.springframework.transaction.interceptor.TransactionInterceptor;

import java.nio.file.Files;
import java.nio.file.Path;
import java.sql.DriverManager;
import java.util.Set;
import java.util.UUID;

/** 仅显式指定专用 test 库时执行；元数据使用会话临时表，随机物理表在 finally 中删除。 */
class TablePublishMysqlTest {
    @Test
    void publishesPhysicalDdlAndOrmOnlyChangesThroughTheRealService() throws Exception {
        String file = System.getProperty("locode.archive.connections");
        Assumptions.assumeTrue(file != null, "需要显式提供测试连接配置路径");
        JSONObject config = JSON.parseObject(Files.readString(Path.of(file))).getJSONObject("test");
        Assertions.assertEquals("test", config.getString("database"));
        String url = "jdbc:mysql://" + config.getString("host") + ":" + config.getIntValue("port")
                + "/test?useSSL=false&serverTimezone=UTC&connectTimeout=30000&socketTimeout=60000&allowMultiQueries=true";
        try (var connection = DriverManager.getConnection(url, config.getString("user"), config.getString("password"))) {
            var dataSource = new SingleConnectionDataSource(connection, true);
            var jdbc = new JdbcTemplate(dataSource);
            Set<String> tables = Set.of("f_table_struct", "f_meta_table", "f_meta_column", "f_meta_relation", "f_table_publish_log");
            JSONArray definitions = JSON.parseArray(Files.readString(Path.of(file).resolveSibling("archive-test-schema.json")));
            for (Object value : definitions) {
                String ddl = (String) value;
                if (tables.stream().anyMatch(table -> ddl.toLowerCase().startsWith("create table `" + table + "`"))) {
                    jdbc.execute(ddl.replaceFirst("CREATE TABLE", "CREATE TEMPORARY TABLE"));
                }
            }
            TableStructManagerImpl target = new TableStructManagerImpl();
            target.tableStructDao = new TableStructDao(); target.tableStructDao.setDataSource(dataSource);
            target.metaTableDao = new MetaTableDao(); target.metaTableDao.setDataSource(dataSource);
            target.metaColumnDao = new MetaColumnDao(); target.metaColumnDao.setDataSource(dataSource);
            target.metaPublishLogDao = new MetaPublishLogDao(); target.metaPublishLogDao.setDataSource(dataSource);
            DataService service = new DataService() {
                @Override public String getClearPassword() { return config.getString("password"); }
            };
            service.setServiceId("ddl-test"); service.setServiceType("D");
            service.setServiceUrl(url); service.setUsername(config.getString("user"));
            service.setExtProps(JSONObject.of("maxWaitMillis", 60000, "maxTotal", 1, "minIdle", 0));
            target.metaDataCache = Mockito.mock(MetaDataCache.class);
            Mockito.when(target.metaDataCache.getDataService("ddl-test")).thenReturn(service);
            ProxyFactory factory = new ProxyFactory(target);
            factory.addAdvice(new TransactionInterceptor(new DataSourceTransactionManager(dataSource), new AnnotationTransactionAttributeSource()));
            TableStructManager publisher = (TableStructManager) factory.getProxy();
            UserInfo user = new UserInfo(); user.setUserCode("tester");
            String name = "codex_workspace_" + UUID.randomUUID().toString().replace("-", "").substring(0, 20);
            Assertions.assertEquals(0, jdbc.queryForObject("SELECT count(*) FROM information_schema.tables WHERE table_schema='test' AND table_name=?", Integer.class, name));
            TableStruct table = new TableStruct();
            table.setTableId(UUID.randomUUID().toString().replace("-", ""));
            table.setServiceId("ddl-test"); table.setTableName(name); table.setTableType("T");
            table.setMetadataJson(JSONObject.of("columns", JSONArray.of(JSONObject.of("columnName", "id", "fieldType", FieldType.STRING,
                    "maxLength", 32, "primaryKey", true, "mandatory", true)), "orm", JSONObject.of("objectTitle", "before")));
            try {
                publisher.saveTableStruct(table);
                Assertions.assertEquals(0, publisher.publishTable(table, user).getCode());
                jdbc.update("INSERT INTO `" + name + "` (id) VALUES (?)", "row-1");
                Assertions.assertEquals("row-1", jdbc.queryForObject("SELECT id FROM `" + name + "`", String.class));
                table.getMetadataJson().getJSONObject("orm").put("objectTitle", "after");
                publisher.updateTableStruct(table, target.tableStructDao.getObjectById(table.getTableId()).getDraftFingerprint());
                Assertions.assertEquals("W", target.tableStructDao.getObjectById(table.getTableId()).getPublishStatus());
                Assertions.assertEquals("before", target.metaTableDao.getObjectById(table.getTableId()).getObjectTitle(), "保存草稿不提前发布 ORM");
                Assertions.assertEquals(2, publisher.publishTable(table, user).getCode(), "只有 ORM 变化时不重复执行 DDL");
                Assertions.assertEquals("after", target.metaTableDao.getObjectById(table.getTableId()).getObjectTitle());
                Assertions.assertEquals(1, jdbc.queryForObject("SELECT count(*) FROM `" + name + "`", Integer.class));
                Assertions.assertEquals(1, jdbc.queryForObject("SELECT count(*) FROM f_table_publish_log", Integer.class));
            } finally {
                jdbc.execute("DROP TABLE IF EXISTS `" + name + "`");
            }
        }
    }
}
