package net.locode.platform.application.service.impl;

import com.alibaba.fastjson2.JSON;
import com.alibaba.fastjson2.JSONObject;
import net.locode.platform.application.dao.ApplicationDocumentDao;
import net.locode.platform.application.dao.ApplicationInfoDao;
import net.locode.platform.application.dao.ApplicationResourcesDao;
import net.locode.platform.application.dto.WorkspaceSyncOperation;
import net.locode.platform.application.po.ApplicationDocument;
import net.locode.platform.application.po.ApplicationInfo;
import net.locode.platform.application.po.ApplicationResources;
import net.locode.platform.application.service.ProjectWriteGateManager;
import net.locode.platform.application.service.WorkspaceSyncManager;
import net.locode.platform.framework.certification.SecurityMetadata;
import net.locode.platform.framework.common.I18nSupport;
import net.locode.platform.resource.dao.DataServiceDao;
import net.locode.platform.resource.po.DataService;
import net.locode.platform.resource.service.impl.BuiltInH2DatabaseLocator;
import net.locode.platform.system.po.UserInfo;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;
import org.junit.jupiter.params.provider.ValueSource;
import org.mockito.ArgumentCaptor;
import org.mockito.Mock;
import org.mockito.MockedStatic;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.test.util.ReflectionTestUtils;
import org.springframework.context.MessageSource;
import org.springframework.context.i18n.LocaleContext;
import org.springframework.context.i18n.LocaleContextHolder;
import org.springframework.context.support.ResourceBundleMessageSource;

import java.util.List;
import java.util.Locale;
import java.util.function.Supplier;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.Mockito.*;

@ExtendWith(MockitoExtension.class)
class ApplicationResourcesManagerImplTest {

    @Mock
    private ApplicationInfoDao applicationInfoDao;

    @Mock
    private ApplicationResourcesDao applicationResourcesDao;

    @Mock
    private DataServiceDao dataServiceDao;

    @Mock
    private ApplicationDocumentDao applicationDocumentDao;

    @Mock
    private WorkspaceSyncManager workspaceSyncManager;

    @Mock private ProjectWriteGateManager projectWriteGateManager;

    @Mock private BuiltInH2DatabaseLocator builtInH2DatabaseLocator;

    private ApplicationResourcesManagerImpl manager;
    private MessageSource previousMessageSource;
    private LocaleContext previousLocaleContext;

    @BeforeEach
    void setUp() {
        previousMessageSource = (MessageSource) ReflectionTestUtils.getField(I18nSupport.class, "messageSource");
        previousLocaleContext = LocaleContextHolder.getLocaleContext();
        ResourceBundleMessageSource messages = new ResourceBundleMessageSource();
        messages.setBasename("i18n/messages");
        messages.setDefaultEncoding("UTF-8");
        messages.setFallbackToSystemLocale(false);
        new I18nSupport().setMessageSource(messages);
        lenient().when(dataServiceDao.listObjectsBySql(contains("for update"), any(Object[].class)))
                .thenAnswer(call -> { DataService service = dataServiceDao.getDataServiceById((String) ((Object[]) call.getArgument(1))[0]); return service == null ? List.of() : List.of(service); });
        manager = new ApplicationResourcesManagerImpl();
        ReflectionTestUtils.setField(manager, "projectWriteGateManager", projectWriteGateManager);
        ReflectionTestUtils.setField(manager, "builtInH2DatabaseLocator", builtInH2DatabaseLocator);
        lenient().when(projectWriteGateManager.executeResourceConfiguration(anyString(), anyString(), any(), any()))
                .thenAnswer(invocation -> ((Supplier<?>) invocation.getArgument(3)).get());
        lenient().when(projectWriteGateManager.execute(anyString(), anyString(), any(), any(), any()))
                .thenAnswer(invocation -> ((Supplier<?>) invocation.getArgument(4)).get());
        ReflectionTestUtils.setField(manager, "applicationInfoDao", applicationInfoDao);
        ReflectionTestUtils.setField(manager, "applicationResourcesDao", applicationResourcesDao);
        ReflectionTestUtils.setField(manager, "dataServiceDao", dataServiceDao);
        ReflectionTestUtils.setField(manager, "applicationDocumentDao", applicationDocumentDao);
        ReflectionTestUtils.setField(manager, "workspaceSyncManager", workspaceSyncManager);
    }

    @AfterEach
    void restoreLocale() {
        new I18nSupport().setMessageSource(previousMessageSource);
        LocaleContextHolder.setLocaleContext(previousLocaleContext);
    }

    @Test
    void authorizesAgainstTheApplicationsRealTenantAndOverwritesRequestTenant() {
        ApplicationInfo application = application("app-1", "tenant-real");
        ApplicationResources resources = resources("app-1", "tenant-forged");
        UserInfo currentUser = user("user-1");
        when(applicationInfoDao.getObjectById("app-1")).thenReturn(application);

        try (MockedStatic<SecurityMetadata> security = mockStatic(SecurityMetadata.class)) {
            manager.configureApplicationResources(resources, "0", currentUser);

            security.verify(() -> SecurityMetadata.assertResourceAdmin("tenant-real", "user-1"));
            assertEquals("tenant-real", resources.getTopUnit());
            assertEquals("user-1", resources.getAllotUser());
            assertTrue(resources.getAllotTime() != null);
            verify(applicationResourcesDao).saveNewObject(resources);
            // resourceType=2（字典）不触发文档创建
            verifyNoInteractions(workspaceSyncManager);
        }
    }

    @Test
    void doesNotSaveWhenUserIsNotResourceAdminOfTheApplicationsTenant() {
        ApplicationInfo application = application("app-1", "tenant-real");
        ApplicationResources resources = resources("app-1", "tenant-forged");
        UserInfo currentUser = user("user-1");
        when(applicationInfoDao.getObjectById("app-1")).thenReturn(application);

        try (MockedStatic<SecurityMetadata> security = mockStatic(SecurityMetadata.class)) {
            security.when(() -> SecurityMetadata.assertResourceAdmin("tenant-real", "user-1"))
                    .thenThrow(new SecurityException("forbidden"));

            assertThrows(SecurityException.class,
                    () -> manager.configureApplicationResources(resources, "0", currentUser));

            verify(applicationResourcesDao, never()).saveNewObject(resources);
        }
    }

    @ParameterizedTest
    @CsvSource({"zh-CN, 默认分组", "en, Default group"})
    void createsEmptyDesignWithDefaultGroupWhenBindingDatabaseResource(String language, String groupName) {
        LocaleContextHolder.setLocale(Locale.forLanguageTag(language));
        ApplicationInfo application = application("app-1", "tenant-real");
        ApplicationResources resources = databaseResources("app-1", "DB-1");
        UserInfo currentUser = user("user-1");
        when(applicationInfoDao.getObjectById("app-1")).thenReturn(application);
        when(applicationResourcesDao.listObjectsByProperties(anyMap())).thenReturn(List.of());
        when(dataServiceDao.getDataServiceById("DB-1")).thenReturn(dataService("DB-1", "订单库"));
        when(applicationDocumentDao.listDocumentsWithContent("app-1", ApplicationDocument.DOC_TYPE_TABLE_DESIGN))
                .thenReturn(List.of());

        try (MockedStatic<SecurityMetadata> security = mockStatic(SecurityMetadata.class)) {
            manager.configureApplicationResources(resources, "0", currentUser);

            // 首个绑定的数据库资源自动置为默认库
            assertEquals("T", resources.getAsDefault());
            ArgumentCaptor<WorkspaceSyncOperation> operation = ArgumentCaptor.forClass(WorkspaceSyncOperation.class);
            verify(workspaceSyncManager).commitArtifact(eq("app-1"), operation.capture(), eq(currentUser));
            assertEquals("create", operation.getValue().getKind());
            assertEquals("tableDesign", operation.getValue().getDocType());
            assertEquals("订单库", operation.getValue().getNode().getString("name"));
            JSONObject content = JSON.parseObject(operation.getValue().getDraft().getString("docContent"));
            assertEquals("DB-1", content.getString("resourceId"));
            assertEquals("resource-binding", content.getString("managedBy"));
            assertEquals("订单库", content.getString("resourceName"));
            assertEquals(2, content.getIntValue("version"));
            assertEquals("unified", content.getString("format"));
            assertEquals(0, content.getJSONArray("tables").size());
            assertEquals(1, content.getJSONArray("resources").size());
            assertEquals("DB-1", content.getJSONArray("resources").getJSONObject(0).getString("resourceId"));
            JSONObject graph = content.getJSONObject("graph");
            assertEquals("DB-1", graph.getString("id"));
            assertEquals("订单库", graph.getString("name"));
            assertEquals(0, graph.getJSONArray("tables").size());
            assertEquals(0, graph.getJSONArray("relations").size());
            assertEquals(0, graph.getJSONArray("tableIds").size());
            assertEquals(1, graph.getJSONArray("groups").size());
            JSONObject group = graph.getJSONArray("groups").getJSONObject(0);
            assertEquals("default", group.getString("id"));
            assertEquals(groupName, group.getString("name"));
            assertEquals(10, group.getIntValue("order"));
            verifyNoMoreInteractions(workspaceSyncManager);
        }
    }

    @Test
    void skipsDocumentCreationWhenResourceDesignDocumentAlreadyExists() {
        ApplicationInfo application = application("app-1", "tenant-real");
        ApplicationResources resources = databaseResources("app-1", "DB-1");
        UserInfo currentUser = user("user-1");
        when(applicationInfoDao.getObjectById("app-1")).thenReturn(application);
        when(dataServiceDao.getDataServiceById("DB-1")).thenReturn(dataService("DB-1", "订单库"));
        String existingContent = "{\"resources\":[{\"resourceId\":\"DB-1\"}],\"tables\":[],"
                + "\"graph\":{\"groups\":[{\"id\":\"business\",\"name\":\"订单业务\",\"order\":10}]}}";
        ApplicationDocument existing = document("doc-1", "订单库", existingContent);
        when(applicationDocumentDao.listDocumentsWithContent("app-1", ApplicationDocument.DOC_TYPE_TABLE_DESIGN))
                .thenReturn(List.of(existing));

        try (MockedStatic<SecurityMetadata> security = mockStatic(SecurityMetadata.class)) {
            manager.configureApplicationResources(resources, "0", currentUser);

            verifyNoInteractions(workspaceSyncManager);
            assertEquals(existingContent, existing.getDocContent());
        }
    }

    @Test
    void repeatedH2EnsurePreservesResourceBindingAndExistingDesign() {
        DataService database = prepareBuiltInH2();
        database.setUsername("retained-user");
        database.setPassword("retained-password");
        String originalResource = JSON.toJSONString(database);
        when(applicationResourcesDao.isResourceExist("app-1", "app-1_H2")).thenReturn(true);
        String existingContent = "{\"resources\":[{\"resourceId\":\"app-1_H2\"}],\"tables\":[{\"id\":\"keep\"}]}";
        when(applicationDocumentDao.listDocumentsWithContent("app-1", ApplicationDocument.DOC_TYPE_TABLE_DESIGN))
                .thenReturn(List.of(document("doc-1", "Renamed design", existingContent)));

        try (MockedStatic<SecurityMetadata> security = mockStatic(SecurityMetadata.class)) {
            manager.ensureBuiltInH2Resources("app-1", "0", user("user-1"));

            verify(applicationResourcesDao, never()).saveNewObject(any(ApplicationResources.class));
            verify(applicationResourcesDao, never()).listObjectsByProperties(anyMap());
            verify(projectWriteGateManager, never()).markChanged(anyString());
            verifyNoInteractions(workspaceSyncManager);
            assertEquals(originalResource, JSON.toJSONString(database));
        }
    }

    @Test
    void repeatedH2EnsureCreatesOnlyMissingDesignForExistingBinding() {
        prepareBuiltInH2();
        when(applicationResourcesDao.isResourceExist("app-1", "app-1_H2")).thenReturn(true);
        when(applicationDocumentDao.listDocumentsWithContent("app-1", ApplicationDocument.DOC_TYPE_TABLE_DESIGN))
                .thenReturn(List.of());

        try (MockedStatic<SecurityMetadata> security = mockStatic(SecurityMetadata.class)) {
            UserInfo currentUser = user("user-1");
            manager.ensureBuiltInH2Resources("app-1", "0", currentUser);

            verify(applicationResourcesDao, never()).saveNewObject(any(ApplicationResources.class));
            verify(workspaceSyncManager).commitArtifact(eq("app-1"),
                    argThat(operation -> "create".equals(operation.getKind())
                            && "tableDesign".equals(operation.getDocType())), eq(currentUser));
        }
    }

    @ParameterizedTest
    @ValueSource(strings = {"tenant", "type", "id", "url", "url-options", "unconfigured"})
    void h2EnsureRejectsExistingResourceWithDifferentIdentityBeforeBindingOrDocumentAccess(String mismatch) {
        DataService database = prepareBuiltInH2();
        switch (mismatch) {
            case "tenant" -> database.setTopUnit("other-tenant");
            case "type" -> database.setServiceType(DataService.TYPE_ES);
            case "id" -> database.setServiceId("other-app_H2");
            case "url" -> database.setServiceUrl("jdbc:h2:file:C:/other/h2/app-1");
            case "url-options" -> database.setServiceUrl(database.getServiceUrl() + ";INIT=RUNSCRIPT FROM 'other.sql'");
            case "unconfigured" -> when(builtInH2DatabaseLocator.buildDatabaseUrl("app-1")).thenReturn(null);
            default -> throw new IllegalArgumentException(mismatch);
        }

        try (MockedStatic<SecurityMetadata> security = mockStatic(SecurityMetadata.class)) {
            assertThrows(com.centit.support.common.ObjectException.class,
                    () -> manager.ensureBuiltInH2Resources("app-1", "0", user("user-1")));
            verifyNoInteractions(applicationResourcesDao, applicationDocumentDao, workspaceSyncManager);
            verify(projectWriteGateManager, never()).markChanged(anyString());
        }
    }

    private DataService prepareBuiltInH2() {
        when(applicationInfoDao.getObjectById("app-1")).thenReturn(application("app-1", "tenant-real"));
        DataService database = dataService("app-1_H2", "Built-in database");
        database.setTopUnit("tenant-real");
        database.setServiceUrl("jdbc:h2:file:C:/configured/h2/app-1");
        when(dataServiceDao.getDataServiceById("app-1_H2")).thenReturn(database);
        when(builtInH2DatabaseLocator.buildDatabaseUrl("app-1")).thenReturn(database.getServiceUrl());
        return database;
    }

    @Test
    void appendsResourceIdToDocNameWhenSameNameAlreadyUsed() {
        ApplicationInfo application = application("app-1", "tenant-real");
        ApplicationResources resources = databaseResources("app-1", "DB-2");
        UserInfo currentUser = user("user-1");
        when(applicationInfoDao.getObjectById("app-1")).thenReturn(application);
        when(applicationResourcesDao.listObjectsByProperties(anyMap())).thenReturn(List.of());
        when(dataServiceDao.getDataServiceById("DB-2")).thenReturn(dataService("DB-2", "订单库"));
        when(applicationDocumentDao.listDocumentsWithContent("app-1", ApplicationDocument.DOC_TYPE_TABLE_DESIGN))
                .thenReturn(List.of(document("doc-1", "订单库",
                        "{\"resourceId\":\"DB-OTHER\",\"tables\":[]}")));

        try (MockedStatic<SecurityMetadata> security = mockStatic(SecurityMetadata.class)) {
            manager.configureApplicationResources(resources, "0", currentUser);

            verify(workspaceSyncManager).commitArtifact(eq("app-1"),
                    argThat(operation -> "订单库(DB-2)".equals(operation.getNode().getString("name"))), eq(currentUser));
        }
    }

    @Test
    void doesNotCreateDocumentForNonDatabaseDataService() {
        ApplicationInfo application = application("app-1", "tenant-real");
        ApplicationResources resources = databaseResources("app-1", "ES-1");
        UserInfo currentUser = user("user-1");
        when(applicationInfoDao.getObjectById("app-1")).thenReturn(application);
        DataService esService = dataService("ES-1", "搜索集群");
        esService.setServiceType(DataService.TYPE_ES);
        when(dataServiceDao.getDataServiceById("ES-1")).thenReturn(esService);

        try (MockedStatic<SecurityMetadata> security = mockStatic(SecurityMetadata.class)) {
            manager.configureApplicationResources(resources, "0", currentUser);

            verifyNoInteractions(workspaceSyncManager);
        }
    }

    @Test
    void keepsAsDefaultWhenApplicationAlreadyHasDefaultDatabase() {
        ApplicationInfo application = application("app-1", "tenant-real");
        ApplicationResources resources = databaseResources("app-1", "DB-2");
        UserInfo currentUser = user("user-1");
        when(applicationInfoDao.getObjectById("app-1")).thenReturn(application);
        ApplicationResources defaultResource = databaseResources("app-1", "DB-1");
        defaultResource.setAsDefault("T");
        when(applicationResourcesDao.listObjectsByProperties(anyMap()))
                .thenReturn(List.of(defaultResource));
        when(dataServiceDao.getDataServiceById("DB-2")).thenReturn(dataService("DB-2", "报表库"));
        when(applicationDocumentDao.listDocumentsWithContent("app-1", ApplicationDocument.DOC_TYPE_TABLE_DESIGN))
                .thenReturn(List.of());

        try (MockedStatic<SecurityMetadata> security = mockStatic(SecurityMetadata.class)) {
            manager.configureApplicationResources(resources, "0", currentUser);

            assertEquals("F", resources.getAsDefault());
        }
    }

    @Test
    void deletesApplicationTableDesignDocumentWhenUnbindingDatabaseResource() {
        ApplicationResources resources = databaseResources("app-1", "DB-1");
        when(applicationResourcesDao.listObjectsByProperties(anyMap())).thenReturn(List.of(resources));
        when(applicationDocumentDao.listDocumentsWithContent("app-1", ApplicationDocument.DOC_TYPE_TABLE_DESIGN))
                .thenReturn(List.of(
                        document("doc-1", "订单库", "{\"managedBy\":\"resource-binding\",\"resourceId\":\"DB-1\",\"tables\":[]}"),
                        document("doc-2", "报表库", "{\"resourceId\":\"DB-1\",\"tables\":[]}")));

        manager.deleteApplicationResource("app-1", "DB-1", "0", user("user-1"));

        verify(applicationResourcesDao).deleteObjectById(anyMap());
        verify(workspaceSyncManager).commitArtifact(eq("app-1"),
                argThat(operation -> "delete".equals(operation.getKind()) && "doc-1".equals(operation.getRemoteId())), any());
        verifyNoMoreInteractions(workspaceSyncManager);
    }

    @Test
    void doesNotDeleteDocumentWhenUnbindingNonDatabaseResource() {
        ApplicationResources resources = resources("app-1", null);
        when(applicationResourcesDao.listObjectsByProperties(anyMap())).thenReturn(List.of(resources));

        manager.deleteApplicationResource("app-1", "DICT-1", "0", user("user-1"));

        verify(applicationResourcesDao).deleteObjectById(anyMap());
        verifyNoInteractions(workspaceSyncManager);
    }

    private static ApplicationInfo application(String applicationId, String topUnit) {
        ApplicationInfo application = new ApplicationInfo();
        application.setApplicationId(applicationId);
        application.setTopUnit(topUnit);
        return application;
    }

    private static ApplicationResources resources(String applicationId, String topUnit) {
        ApplicationResources resources = new ApplicationResources();
        resources.setApplicationId(applicationId);
        resources.setResourceId("DICT-1");
        resources.setResourceType("2");
        resources.setAssociationType("W");
        resources.setTopUnit(topUnit);
        return resources;
    }

    private static ApplicationResources databaseResources(String applicationId, String resourceId) {
        ApplicationResources resources = new ApplicationResources();
        resources.setApplicationId(applicationId);
        resources.setResourceId(resourceId);
        resources.setResourceType(ApplicationResources.RES_TYPE_DATA_SERVICE);
        resources.setAssociationType("W");
        resources.setTopUnit("tenant-real");
        return resources;
    }

    private static DataService dataService(String serviceId, String serviceName) {
        DataService dataService = new DataService();
        dataService.setServiceId(serviceId);
        dataService.setServiceName(serviceName);
        dataService.setServiceType(DataService.TYPE_DATABASE);
        return dataService;
    }

    private static ApplicationDocument document(String docId, String docName, String docContent) {
        ApplicationDocument document = new ApplicationDocument();
        document.setDocId(docId);
        document.setApplicationId("app-1");
        document.setModuleId("app-1");
        document.setDocType(ApplicationDocument.DOC_TYPE_TABLE_DESIGN);
        document.setDocName(docName);
        document.setDocContent(docContent);
        return document;
    }

    private static UserInfo user(String userCode) {
        UserInfo user = new UserInfo();
        user.setUserCode(userCode);
        return user;
    }
}
