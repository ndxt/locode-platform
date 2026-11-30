package net.locode.platform.resource.service.impl;

import com.alibaba.fastjson2.JSON;
import com.alibaba.fastjson2.JSONObject;
import com.centit.support.common.ObjectException;
import com.centit.support.database.utils.FieldType;
import net.locode.platform.framework.common.I18nSupport;
import net.locode.platform.framework.controller.BaseController;
import net.locode.platform.framework.dictionary.ConstValueRepo;
import net.locode.platform.resource.po.DataService;
import net.locode.platform.resource.po.MetaColumn;
import net.locode.platform.resource.po.MetaTable;
import net.locode.platform.resource.service.MetaDataCache;
import net.locode.platform.resource.transaction.AbstractSourceConnectThreadHolder;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.Assertions;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;
import org.mockito.Answers;
import org.mockito.MockedStatic;
import org.mockito.Mockito;
import org.springframework.context.i18n.LocaleContext;
import org.springframework.context.i18n.LocaleContextHolder;
import org.springframework.context.support.ResourceBundleMessageSource;
import org.springframework.mock.web.MockHttpServletRequest;
import org.springframework.mock.web.MockHttpServletResponse;
import org.springframework.test.util.ReflectionTestUtils;

import java.sql.Connection;
import java.sql.DatabaseMetaData;
import java.sql.DriverManager;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.UUID;
import java.util.function.Consumer;

/** Missing-key errors use real message resources and HTTP serialization; only valid cases use isolated H2. */
class MetaObjectServiceImplPrimaryKeyTest {
    private static final String TABLE_ID = "pk-fixture";
    private static final String ACCESS_MARKER = "SYNTHETIC_ACCESS_VALUE";
    private static final String PASSWORD_MARKER = "SYNTHETIC_PASSWORD_VALUE";
    private static final String OTHER_MARKER = "SYNTHETIC_OTHER_VALUE";
    private MetaObjectServiceImpl service;
    private MetaTable table;
    private Connection connection;
    private Connection h2;
    private MockedStatic<AbstractSourceConnectThreadHolder> connections;
    private Object previousMessages;
    private LocaleContext previousLocale;
    private int statementAttempts;

    @BeforeEach
    void setUp() throws Exception {
        previousMessages = ReflectionTestUtils.getField(I18nSupport.class, "messageSource");
        previousLocale = LocaleContextHolder.getLocaleContext();
        ResourceBundleMessageSource messages = new ResourceBundleMessageSource();
        messages.setBasename("i18n/messages");
        messages.setDefaultEncoding("UTF-8");
        new I18nSupport().setMessageSource(messages);

        table = new MetaTable();
        table.setTableId(TABLE_ID);
        table.setTableName("PK_FIXTURE");
        table.setServiceId("pk-source");
        table.setDeleteTagField("DELETED='T'");
        table.setColumns(new ArrayList<>(List.of(
            column("RECORD_ID", FieldType.LONG, true), column("NAME", FieldType.STRING, false),
            column("FLOW_INST_ID", FieldType.STRING, false), column("NODE_INST_ID", FieldType.STRING, false),
            column("DELETED", FieldType.STRING, false))));
        table.setRelations(List.of());
        table.setParents(List.of());
        DataService source = new DataService();
        source.setServiceId(table.getServiceId());
        MetaDataCache cache = Mockito.mock(MetaDataCache.class);
        Mockito.when(cache.getTableInfo(TABLE_ID)).thenReturn(table);
        Mockito.when(cache.getTableInfoAll(TABLE_ID)).thenReturn(table);
        Mockito.when(cache.getTableInfoWithRelations(TABLE_ID)).thenReturn(table);
        Mockito.when(cache.getDataService(source.getServiceId())).thenReturn(source);
        service = new MetaObjectServiceImpl();
        ReflectionTestUtils.setField(service, "metaDataCache", cache);

        DatabaseMetaData metadata = Mockito.mock(DatabaseMetaData.class);
        Mockito.when(metadata.getURL()).thenReturn("jdbc:mysql:inert-primary-key-fixture");
        connection = Mockito.mock(Connection.class, invocation -> {
            if (invocation.getMethod().getName().contains("Statement")) {
                statementAttempts++;
                throw new AssertionError("Missing-key rejection must not execute SQL");
            }
            if ("getMetaData".equals(invocation.getMethod().getName())) return metadata;
            return Answers.RETURNS_DEFAULTS.answer(invocation);
        });
        connections = Mockito.mockStatic(AbstractSourceConnectThreadHolder.class);
        connections.when(() -> AbstractSourceConnectThreadHolder.fetchConnect(source))
            .thenAnswer(invocation -> connection);
    }

    @AfterEach
    void tearDown() throws Exception {
        if (connections != null) connections.close();
        if (h2 != null) h2.close();
        ReflectionTestUtils.setField(I18nSupport.class, "messageSource", previousMessages);
        LocaleContextHolder.setLocaleContext(previousLocale);
    }

    @ParameterizedTest
    @ValueSource(strings = {"zh-CN", "en"})
    void missingValuesAreNotMetadataErrorsAndNeverExposeParameterContext(String language) throws Exception {
        LocaleContextHolder.setLocale(Locale.forLanguageTag(language));
        Map<String, Object> nullKey = new HashMap<>();
        nullKey.put("recordId", null);
        List<Map<String, Object>> inputs = List.of(
            Map.of(), Map.of("pageNo", 1, "pageSize", 20), Map.of("wrongRecordId", OTHER_MARKER),
            nullKey, sensitiveInput());
        for (Map<String, Object> input : inputs) {
            for (Consumer<Map<String, Object>> read : readers()) {
                ObjectException failure = Assertions.assertThrows(ObjectException.class, () -> read.accept(input));
                assertMissingValue(failure, ObjectException.ORM_METADATA_EXCEPTION, "recordId", language);
            }
        }
        ObjectException failure = Assertions.assertThrows(ObjectException.class,
            () -> service.getObjectById(TABLE_ID, sensitiveInput()));
        assertSafeHttpResponse(failure, false);
        assertSafeHttpResponse(failure, true);
        Assertions.assertEquals(0, statementAttempts);
    }

    @ParameterizedTest
    @ValueSource(strings = {"zh-CN", "en"})
    void byPrimaryKeyWritesKeepTheirCodeAndRejectBeforeDaoErrorsCanReflectData(String language) throws Exception {
        LocaleContextHolder.setLocale(Locale.forLanguageTag(language));
        for (Consumer<Map<String, Object>> write : writers()) {
            ObjectException failure = Assertions.assertThrows(ObjectException.class,
                () -> write.accept(sensitiveInput()));
            assertMissingValue(failure, ObjectException.DATABASE_OPERATE_EXCEPTION, "recordId", language);
            assertSafeHttpResponse(failure, false);
        }
        Assertions.assertEquals(0, statementAttempts);
    }

    @ParameterizedTest
    @ValueSource(strings = {"zh-CN", "en"})
    void genuinelyMissingPrimaryKeyMetadataHasItsOwnSafeMessage(String language) {
        LocaleContextHolder.setLocale(Locale.forLanguageTag(language));
        table.getColumns().get(0).setPrimaryKey(false);
        for (Consumer<Map<String, Object>> read : readers()) {
            ObjectException failure = Assertions.assertThrows(ObjectException.class,
                () -> read.accept(sensitiveInput()));
            assertSafeException(failure, ObjectException.ORM_METADATA_EXCEPTION);
            Assertions.assertTrue(failure.getMessage().contains(language.equals("en")
                ? "has no primary key configured" : "没有配置主键"));
            Assertions.assertFalse(failure.getMessage().contains("recordId"));
        }
        ObjectException writeFailure = Assertions.assertThrows(ObjectException.class,
            () -> service.deleteObject(TABLE_ID, sensitiveInput()));
        assertSafeException(writeFailure, ObjectException.DATABASE_OPERATE_EXCEPTION);
        Assertions.assertEquals(0, statementAttempts);
    }

    @Test
    void compositeKeyErrorNamesOnlyTheMissingPropertyAndNotProvidedKeyValues() {
        table.addColumn(column("PART_ID", FieldType.LONG, true));
        Map<String, Object> input = sensitiveInput();
        input.put("recordId", 9007199254740993L);
        ObjectException failure = Assertions.assertThrows(ObjectException.class,
            () -> service.getObjectById(TABLE_ID, input));
        assertSafeException(failure, ObjectException.ORM_METADATA_EXCEPTION);
        Assertions.assertTrue(failure.getMessage().contains("partId"));
        Assertions.assertFalse(failure.getMessage().contains("recordId"));
        Assertions.assertFalse(failure.getMessage().contains("9007199254740993"));
        Assertions.assertEquals(0, statementAttempts);
    }

    @Test
    void workflowFallbackRequiresAUsableInstanceIdAndAnActualMetadataField() {
        for (Object instanceId : new Object[]{null, "", " \t ", List.of("flow-a")}) {
            Map<String, Object> input = sensitiveInput();
            input.put(ConstValueRepo.WORKFLOW_INST_ID_PROP, instanceId);
            for (Consumer<Map<String, Object>> read : readers()) {
                ObjectException failure = Assertions.assertThrows(ObjectException.class, () -> read.accept(input));
                assertSafeException(failure, ObjectException.ORM_METADATA_EXCEPTION);
                Assertions.assertTrue(failure.getMessage().contains("recordId"));
            }
        }
        table.getColumns().removeIf(column -> column.getColumnName().equals("FLOW_INST_ID"));
        ObjectException missingField = Assertions.assertThrows(ObjectException.class,
            () -> service.getObjectById(TABLE_ID, Map.of(ConstValueRepo.WORKFLOW_INST_ID_PROP, "flow-a")));
        assertSafeException(missingField, ObjectException.ORM_METADATA_EXCEPTION);
        Assertions.assertEquals(0, statementAttempts);
    }

    @Test
    void validZeroKeyColumnAliasAndWorkflowInstanceReadsKeepTheirNativeBehavior() throws Exception {
        openH2(false);
        Assertions.assertEquals("first", service.getObjectById(TABLE_ID, Map.of("recordId", 0)).get("name"));
        Assertions.assertEquals("first", service.getObjectById(TABLE_ID,
            Map.of("recordId", 0, ConstValueRepo.WORKFLOW_INST_ID_PROP, "")).get("name"));
        Assertions.assertEquals("first", service.getObjectById(TABLE_ID, Map.of("RECORD_ID", 0L)).get("name"));
        Assertions.assertEquals("first", service.getObjectWithChildren(TABLE_ID, Map.of("recordId", 0),
            new String[]{"name"}, null, null).get("name"));
        Map<String, Object> workflow = Map.of(ConstValueRepo.WORKFLOW_INST_ID_PROP, "flow-a",
            ConstValueRepo.WORKFLOW_NODE_INST_ID_PROP, "node-a");
        Assertions.assertEquals("first", service.getObjectById(TABLE_ID, workflow).get("name"));
        Assertions.assertEquals("first", service.getObjectWithChildren(TABLE_ID, workflow,
            new String[]{"name"}, null, null).get("name"));
    }

    @Test
    void completeCompositeKeyStillSelectsOnlyTheRequestedRecord() throws Exception {
        openH2(true);
        Assertions.assertEquals("first", service.getObjectById(TABLE_ID,
            Map.of("recordId", 0, "partId", 1)).get("name"));
        Assertions.assertEquals("second", service.getObjectById(TABLE_ID,
            Map.of("recordId", 0, "partId", 2)).get("name"));
    }

    @Test
    void normalPrimaryKeyWritesAndExplicitConditionOperationsRemainAvailable() throws Exception {
        openH2(false);
        Assertions.assertEquals(1, service.updateObjectFields(TABLE_ID, List.of("name"),
            new HashMap<>(Map.of("recordId", 0L, "name", "changed"))));
        Assertions.assertEquals("changed", service.getObjectById(TABLE_ID, Map.of("recordId", 0)).get("name"));
        service.deleteObject(TABLE_ID, Map.of("recordId", 0));
        Assertions.assertNull(service.getObjectById(TABLE_ID, Map.of("recordId", 0)));
        table.getColumns().get(0).setPrimaryKey(false);
        Assertions.assertEquals(1, service.saveObject(TABLE_ID, new HashMap<>(Map.of("recordId", 2, "name", "new"))));
        Assertions.assertEquals(1, service.updateObjectsByProperties(TABLE_ID,
            new HashMap<>(Map.of("name", "updated")), Map.of("recordId", 2)));
        Assertions.assertEquals(1, service.deleteObjectsByProperties(TABLE_ID, Map.of("name", "updated")));
    }

    private List<Consumer<Map<String, Object>>> readers() {
        return List.of(pk -> service.getObjectById(TABLE_ID, pk),
            pk -> service.getObjectWithChildren(TABLE_ID, pk, 0),
            pk -> service.getObjectWithChildren(TABLE_ID, pk, new String[]{"name"}, null, null),
            pk -> service.getObjectWithRelations(TABLE_ID, pk, List.of()));
    }

    private List<Consumer<Map<String, Object>>> writers() {
        return List.of(pk -> service.updateObject(TABLE_ID, pk),
            pk -> service.updateObjectFields(TABLE_ID, List.of("name"), pk),
            pk -> service.updateObjectWithChildren(TABLE_ID, pk, null, 0),
            pk -> service.deleteObject(TABLE_ID, pk),
            pk -> service.deleteObjectWithChildren(TABLE_ID, pk, 0),
            pk -> service.deleteObjectWithRelations(TABLE_ID, pk, List.of()),
            pk -> service.softDeleteObjectWithChildren(TABLE_ID, pk, 0),
            pk -> service.softDeleteObjectWithRelations(TABLE_ID, pk, List.of()));
    }

    private void assertMissingValue(ObjectException failure, int code, String property, String language) {
        assertSafeException(failure, code);
        Assertions.assertTrue(failure.getMessage().contains(property));
        Assertions.assertTrue(failure.getMessage().contains(language.equals("en")
            ? "missing values for primary key properties" : "缺少主键属性值"));
        Assertions.assertFalse(failure.getMessage().contains(language.equals("en")
            ? "has no primary key configured" : "没有配置主键"));
    }

    private void assertSafeException(ObjectException failure, int code) {
        Assertions.assertEquals(code, failure.getExceptionCode());
        Assertions.assertNull(failure.getObjectData());
        Assertions.assertNull(failure.getCause());
        assertNoInputContext(failure.getMessage());
    }

    private void assertSafeHttpResponse(ObjectException failure, boolean debug) throws Exception {
        BaseController controller = new BaseController() { };
        ReflectionTestUtils.setField(controller, "logDebug", debug);
        MockHttpServletResponse response = new MockHttpServletResponse();
        controller.exceptionHandler(failure, new MockHttpServletRequest("GET", "/metadata/fixture"), response);
        String body = response.getContentAsString();
        JSONObject result = JSON.parseObject(body);
        Assertions.assertEquals(failure.getExceptionCode(), result.getIntValue("code"));
        assertNoInputContext(body);
    }

    private void assertNoInputContext(String text) {
        for (String value : List.of(ACCESS_MARKER, PASSWORD_MARKER, OTHER_MARKER,
            "accessToken", "password", "unexpectedField", "wrongRecordId")) {
            Assertions.assertFalse(text.contains(value), "Error must not contain caller data");
        }
    }

    private Map<String, Object> sensitiveInput() {
        return new HashMap<>(Map.of("accessToken", ACCESS_MARKER, "password", PASSWORD_MARKER,
            "unexpectedField", OTHER_MARKER));
    }

    private MetaColumn column(String name, String type, boolean primary) {
        MetaColumn column = new MetaColumn(TABLE_ID, name);
        column.setFieldType(type);
        column.setPrimaryKey(primary);
        return column;
    }

    private void openH2(boolean composite) throws Exception {
        if (composite) table.addColumn(column("PART_ID", FieldType.LONG, true));
        h2 = DriverManager.getConnection("jdbc:h2:mem:" + UUID.randomUUID().toString().replace("-", ""));
        connection = h2;
        try (var statement = h2.createStatement()) {
            statement.execute("create table PK_FIXTURE(RECORD_ID bigint, PART_ID bigint, NAME varchar(64), "
                + "FLOW_INST_ID varchar(64), NODE_INST_ID varchar(64), DELETED varchar(1), primary key(RECORD_ID"
                + (composite ? ", PART_ID" : "") + "))");
            statement.execute("insert into PK_FIXTURE values(0, 1, 'first', 'flow-a', 'node-a', 'F')");
            statement.execute("insert into PK_FIXTURE values(" + (composite ? "0" : "1")
                + ", 2, 'second', 'flow-b', 'node-b', 'F')");
        }
    }
}
