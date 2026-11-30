package net.locode.platform.resource.service.impl;

import com.alibaba.fastjson2.JSONArray;
import com.alibaba.fastjson2.JSONObject;
import com.centit.support.common.ObjectException;
import net.locode.platform.application.dao.ApplicationResourcesDao;
import net.locode.platform.dde.engine.IOptApiInfo;
import net.locode.platform.dde.engine.bizopt.system.DictionaryManagerOperation;
import net.locode.platform.dde.model.BizModel;
import net.locode.platform.dde.model.DataOptContext;
import net.locode.platform.dde.model.OptNode;
import net.locode.platform.framework.common.ResponseData;
import net.locode.platform.framework.dictionary.CodeRepositoryCache;
import net.locode.platform.resource.dao.DataCatalogDao;
import net.locode.platform.resource.dao.DataDictionaryDao;
import net.locode.platform.resource.service.DictionaryManager;
import org.junit.jupiter.api.Assertions;
import org.junit.jupiter.api.Test;
import org.mockito.MockedStatic;
import org.mockito.Mockito;
import org.springframework.aop.framework.ProxyFactory;
import org.springframework.context.support.ResourceBundleMessageSource;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.datasource.DataSourceTransactionManager;
import org.springframework.jdbc.datasource.DriverManagerDataSource;
import org.springframework.test.util.ReflectionTestUtils;
import org.springframework.transaction.annotation.AnnotationTransactionAttributeSource;
import org.springframework.transaction.interceptor.TransactionInterceptor;
import org.springframework.transaction.support.TransactionTemplate;

import java.sql.Connection;
import java.sql.SQLException;
import java.sql.Statement;
import java.util.List;
import java.util.Locale;
import java.util.UUID;

/** Executes the DDE adapter, transactional manager and native DAOs against isolated JDBC tables. */
class DictionaryManagerOperationH2Test {
    @Test
    void sixOperationsPreserveSiblingsAndDistinguishOmittedFieldsFromExplicitNull() throws Exception {
        try (Fixture f = new Fixture()) {
            JSONObject created = (JSONObject) f.run("catalog", "create", null, null,
                    JSONObject.of("catalogName", "Status", "catalogDesc", "Description", "catalogStyle", "D", "catalogType", "T",
                            "dataDictionaries", JSONArray.of(JSONObject.of("dataCode", "must-not-create"))));
            String catalog = created.getString("catalogCode");
            Assertions.assertNotNull(catalog);
            Assertions.assertEquals("tenant", created.getString("topUnit"));
            Assertions.assertEquals(0, f.count(catalog));
            f.cache.verify(() -> CodeRepositoryCache.evictCache("DataDictionary", catalog));

            f.bind("app", "tenant", catalog, "2", "W");
            f.run("item", "create", catalog, "parent", JSONObject.of("dataValue", "Parent", "dataStatus", "T"));
            f.run("item", "create", catalog, "child", JSONObject.of("dataValue", "Child", "parentCode", "parent", "dataDesc", "Keep", "dataOrder", 7));
            JSONObject updated = (JSONObject) f.run("item", "update", catalog, "child", JSONObject.of("parentCode", null, "dataValue", "Updated"));
            Assertions.assertNull(updated.get("parentCode"));
            Assertions.assertEquals("Keep", updated.getString("dataDesc"));
            Assertions.assertEquals(7, updated.getInteger("dataOrder"));
            Assertions.assertEquals("Parent", f.entries.getDataDictionary(catalog, "parent").getDataValue());
            JSONObject metadata = (JSONObject) f.run("catalog", "update", catalog, null,
                    JSONObject.of("catalogName", "Changed", "catalogDesc", null, "dataDictionaries", new JSONArray()));
            Assertions.assertNull(metadata.get("catalogDesc"));
            Assertions.assertEquals("T", metadata.getString("catalogType"));
            Assertions.assertEquals(2, f.count(catalog));
            Assertions.assertEquals(1, f.run("item", "delete", catalog, "child", null));
            Assertions.assertEquals(0, f.run("item", "delete", catalog, "child", null));
            Assertions.assertNotNull(f.catalogs.getCatalog(catalog));
            Assertions.assertEquals(1, f.count(catalog));
            Assertions.assertEquals(1, f.run("catalog", "delete", catalog, null, null));
            Assertions.assertEquals(0, f.count(catalog));
            Assertions.assertNull(f.catalogs.getCatalog(catalog));
        }
    }

    @Test
    void duplicateCreatesMissingUpdatesAndForeignCatalogsCannotWrite() throws Exception {
        try (Fixture f = new Fixture()) {
            f.run("catalog", "create", "catalog", null, JSONObject.of("catalogName", "Original", "catalogStyle", "D"));
            f.bind("app", "tenant", "catalog", "2", "W");
            f.run("item", "create", "catalog", "one", JSONObject.of("dataValue", "Original"));
            Assertions.assertThrows(ObjectException.class,
                    () -> f.run("item", "create", "catalog", "one", JSONObject.of("dataValue", "Overwrite")));
            Assertions.assertThrows(ObjectException.class,
                    () -> f.run("item", "update", "catalog", "missing", JSONObject.of("dataValue", "Must not create")));
            Assertions.assertThrows(ObjectException.class,
                    () -> f.run("catalog", "create", "catalog", null, JSONObject.of("catalogName", "Overwrite")));
            Assertions.assertThrows(ObjectException.class,
                    () -> f.run("catalog", "update", "missing", null, JSONObject.of("catalogName", "Must not create")));
            Mockito.when(f.context.fetchTopUnit()).thenReturn("foreign");
            Assertions.assertThrows(ObjectException.class,
                    () -> f.run("item", "update", "catalog", "one", JSONObject.of("dataValue", "Foreign")));
            Assertions.assertThrows(ObjectException.class,
                    () -> f.run("catalog", "delete", "catalog", null, null));
            Assertions.assertEquals("Original", f.entries.getDataDictionary("catalog", "one").getDataValue());
            Assertions.assertEquals("Original", f.catalogs.getCatalog("catalog").getCatalogName());
            Assertions.assertEquals(1, f.count("catalog"));
        }
    }

    @Test
    void catalogDeletionRollsBackEntriesAndKeepsTheExistingFrameworkDirectoryRule() throws Exception {
        try (Fixture f = new Fixture()) {
            f.run("catalog", "create", "catalog", null, JSONObject.of("catalogStyle", "D"));
            f.bind("app", "tenant", "catalog", "2", "W");
            f.run("item", "create", "catalog", "one", JSONObject.of("dataValue", "Keep"));
            f.cache.clearInvocations();
            Mockito.doAnswer(invocation -> {
                invocation.callRealMethod();
                throw new IllegalStateException("fail after directory deletion");
            }).when(f.catalogs).deleteCatalog("catalog");
            Assertions.assertThrows(IllegalStateException.class, () -> f.run("catalog", "delete", "catalog", null, null));
            Assertions.assertNotNull(f.catalogs.getCatalog("catalog"));
            Assertions.assertEquals("Keep", f.entries.getDataDictionary("catalog", "one").getDataValue());
            f.cache.verifyNoInteractions();
            f.run("catalog", "create", "framework", null, JSONObject.of("catalogStyle", "F"));
            f.bind("app", "tenant", "framework", "2", "W");
            f.run("item", "create", "framework", "one", JSONObject.of("dataValue", "Keep"));
            Assertions.assertThrows(ObjectException.class, () -> f.run("catalog", "delete", "framework", null, null));
            Assertions.assertEquals(1, f.count("framework"));
        }
    }

    @Test
    void allItemWritesRequireTheExecutingApplicationsOwnWritableDictionary() throws Exception {
        try (Fixture f = new Fixture()) {
            f.run("catalog", "create", "catalog", null, JSONObject.of("catalogName", "Catalog"));
            f.bind("app", "tenant", "catalog", "2", "W");
            f.run("item", "create", "catalog", "existing", JSONObject.of("dataValue", "Original"));
            f.jdbc.update("delete from F_APPLICATION_RESOURCES");
            f.assertWritesForbidden();
            f.bind("other", "tenant", "catalog", "2", "W");
            f.assertWritesForbidden();
            f.bind("app", "tenant", "catalog", "2", "R");
            f.assertWritesForbidden();
            f.jdbc.update("update F_APPLICATION_RESOURCES set ASSOCIATION_TYPE='W', RESOURCE_TYPE='1' where APPLICATION_ID='app'");
            f.assertWritesForbidden();
            f.jdbc.update("update F_APPLICATION_RESOURCES set RESOURCE_TYPE='2', TOP_UNIT='other-tenant' where APPLICATION_ID='app'");
            f.assertWritesForbidden();
            f.jdbc.update("update F_APPLICATION_RESOURCES set TOP_UNIT='tenant' where APPLICATION_ID='app'");
            f.jdbc.update("update F_DATA_CATALOG set TOP_UNIT='other-tenant' where CATALOG_CODE='catalog'");
            f.assertWritesForbidden();
        }
    }

    @Test
    void concurrentRevocationMustWaitForTheItemWriteToCommit() throws Exception {
        try (Fixture f = new Fixture(); Connection other = f.source.getConnection();
             Statement revocation = other.createStatement()) {
            f.run("catalog", "create", "catalog", null, JSONObject.of("catalogName", "Catalog"));
            f.bind("app", "tenant", "catalog", "2", "W");
            revocation.execute("set lock_timeout 250");
            String revoke = "update F_APPLICATION_RESOURCES set ASSOCIATION_TYPE='R' where APPLICATION_ID='app' and RESOURCE_ID='catalog'";
            new TransactionTemplate(f.transactions).executeWithoutResult(status -> {
                Assertions.assertDoesNotThrow(() ->
                        f.run("item", "create", "catalog", "existing", JSONObject.of("dataValue", "Original")));
                SQLException blocked = Assertions.assertThrows(SQLException.class, () -> revocation.executeUpdate(revoke));
                Assertions.assertEquals(50200, blocked.getErrorCode(), "H2 lock timeout");
            });
            Assertions.assertEquals(1, revocation.executeUpdate(revoke));
            f.assertWritesForbidden();
        }
    }

    private static class Fixture implements AutoCloseable {
        final MockedStatic<CodeRepositoryCache> cache = Mockito.mockStatic(CodeRepositoryCache.class);
        final DriverManagerDataSource source = new DriverManagerDataSource(
                "jdbc:h2:mem:dictionary_manager_" + UUID.randomUUID() + ";MODE=MySQL;DB_CLOSE_DELAY=-1", "sa", "");
        final JdbcTemplate jdbc = new JdbcTemplate(source);
        final DataSourceTransactionManager transactions = new DataSourceTransactionManager(source);
        final DataCatalogDao catalogs = Mockito.spy(new DataCatalogDao());
        final DataDictionaryDao entries = new DataDictionaryDao();
        final DictionaryManagerOperation operation = new DictionaryManagerOperation();
        final DataOptContext context = Mockito.mock(DataOptContext.class);

        Fixture() {
            jdbc.execute("create table F_DATA_CATALOG (CATALOG_CODE varchar(64) primary key,CATALOG_NAME varchar(200),CATALOG_STYLE varchar(1),CATALOG_TYPE varchar(1),CATALOG_DESC varchar(200),FIELD_DESC clob,NEED_CACHE varchar(1),TOP_UNIT varchar(64),OPT_TYPE varchar(64),CREATE_TIME timestamp,LAST_UPDATE_TIME timestamp,CREATOR varchar(64),LAST_UPDATOR varchar(64),SOURCE_ID varchar(64))");
            jdbc.execute("create table F_DATA_DICTIONARY (CATALOG_CODE varchar(64),DATA_CODE varchar(64),PARENT_CODE varchar(64),EXTRA_CODE varchar(64),DATA_STATUS varchar(1),DATA_VALUE varchar(200),DATA_STYLE varchar(1),DATA_DESC varchar(200),DATA_ORDER integer,LAST_UPDATE_TIME timestamp,primary key(CATALOG_CODE,DATA_CODE))");
            jdbc.execute("create table F_APPLICATION_RESOURCES (APPLICATION_ID varchar(64), TOP_UNIT varchar(64), RESOURCE_ID varchar(64), RESOURCE_TYPE char(1), ASSOCIATION_TYPE char(1), primary key(APPLICATION_ID, RESOURCE_ID))");
            catalogs.setDataSource(source); entries.setDataSource(source);
            ApplicationResourcesDao resources = new ApplicationResourcesDao();
            resources.setDataSource(source);
            DictionaryManagerImpl manager = new DictionaryManagerImpl();
            ReflectionTestUtils.setField(manager, "applicationResourcesDao", resources);
            ReflectionTestUtils.setField(manager, "dataCatalogDao", catalogs);
            ReflectionTestUtils.setField(manager, "dataDictionaryDao", entries);
            ProxyFactory proxy = new ProxyFactory(manager);
            proxy.setInterfaces(DictionaryManager.class);
            proxy.addAdvice(new TransactionInterceptor(transactions, new AnnotationTransactionAttributeSource()));
            ReflectionTestUtils.setField(operation, "dictionaryManager", proxy.getProxy());
            ResourceBundleMessageSource messages = new ResourceBundleMessageSource();
            messages.setBasenames("i18n/messages", "i18n/dde"); messages.setDefaultEncoding("UTF-8");
            ReflectionTestUtils.setField(operation, "messageSource", messages);
            Mockito.when(context.fetchTopUnit()).thenReturn("tenant");
            IOptApiInfo api = Mockito.mock(IOptApiInfo.class);
            Mockito.when(context.getOptApiInfo()).thenReturn(api);
            Mockito.when(api.getApplicationId()).thenReturn("app");
            Mockito.when(context.getCurrentUserCode()).thenReturn("developer");
            Mockito.when(context.getLocale()).thenReturn(Locale.ENGLISH);
        }

        Object run(String object, String action, String catalog, String code, JSONObject data) throws Exception {
            BizModel model = new BizModel();
            ResponseData response = operation.runOpt(model, new OptNode(JSONObject.of("id", "write", "type", "dictManager", "callParams",
                    JSONObject.of("optObject", object, "optType", action, "catalogCode", catalog, "dataCode", code, "data", data))), context);
            Assertions.assertEquals(ResponseData.RESULT_OK, response.getCode());
            return model.getDataSet("write");
        }

        int count(String catalog) {
            return jdbc.queryForObject("select count(*) from F_DATA_DICTIONARY where CATALOG_CODE=?", Integer.class, catalog);
        }

        void bind(String application, String tenant, String catalog, String resourceType, String association) {
            jdbc.update("insert into F_APPLICATION_RESOURCES (APPLICATION_ID, TOP_UNIT, RESOURCE_ID, RESOURCE_TYPE, ASSOCIATION_TYPE) values (?,?,?,?,?)",
                    application, tenant, catalog, resourceType, association);
        }

        void assertWritesForbidden() {
            for (String action : List.of("create", "update", "delete")) {
                String code = "create".equals(action) ? "new" : "existing";
                ObjectException denied = Assertions.assertThrows(ObjectException.class, () ->
                        run("item", action, "catalog", code, JSONObject.of("dataValue", "Changed")));
                Assertions.assertEquals(ResponseData.ERROR_FORBIDDEN, denied.getExceptionCode(), action);
            }
            Assertions.assertNull(entries.getDataDictionary("catalog", "new"));
            Assertions.assertEquals("Original", entries.getDataDictionary("catalog", "existing").getDataValue());
        }

        @Override
        public void close() {
            cache.close();
        }
    }
}
