package net.locode.platform.application.service.impl;

import com.alibaba.fastjson2.JSONObject;
import com.centit.support.common.ObjectException;
import net.locode.platform.application.controller.ModuleController;
import net.locode.platform.application.dao.ModuleInfoDao;
import net.locode.platform.application.dto.MenuMutationRequest;
import net.locode.platform.application.dto.MenuSnapshot;
import net.locode.platform.application.po.ModuleInfo;
import net.locode.platform.application.service.ApplicationManager;
import net.locode.platform.application.service.ProjectWriteTargetResolver;
import net.locode.platform.dde.dao.RolePowerDao;
import net.locode.platform.framework.certification.SecurityMetadata;
import net.locode.platform.framework.session.SessionDataUtils;
import net.locode.platform.page.po.PageDraft;
import net.locode.platform.page.service.PageDefineManager;
import org.junit.jupiter.api.Assertions;
import org.junit.jupiter.api.Test;
import org.mockito.Mockito;
import org.springframework.aop.framework.ProxyFactory;
import org.springframework.mock.web.MockHttpServletRequest;
import org.springframework.test.util.ReflectionTestUtils;
import org.springframework.transaction.annotation.AnnotationTransactionAttributeSource;
import org.springframework.transaction.interceptor.TransactionInterceptor;

import java.util.ArrayList;
import java.util.List;

/** Native module DAO/manager and project row lock, with isolated H2 and no real server or business database. */
class MenuMutationH2Test {
    @Test
    void completeSnapshotIncludesHiddenOrdinaryModulesAndAllPreservedContentInItsFingerprint() {
        Fixture fixture = new Fixture();
        fixture.row("visible", "app", "O", "T", null);
        fixture.row("hidden", "app", "O", "F", null);
        fixture.row("common", "app", "C", "T", null);
        fixture.row("entry", "app", "A", "T", null);
        fixture.row("foreign", "other", "O", "T", null);
        MenuSnapshot before = fixture.manager.getMenuSnapshot("app");
        Assertions.assertEquals("app", before.getApplicationId());
        Assertions.assertEquals(List.of("hidden", "visible"), before.getModules().stream().map(ModuleInfo::getModuleId).toList());
        fixture.environment.jdbc.update("update F_MODULE_INFO set MODULE_CONFIG=? where MODULE_ID='hidden'", "{\"keep\":{\"a\":2}}");
        MenuSnapshot changed = fixture.manager.getMenuSnapshot("app");
        Assertions.assertNotEquals(before.getFingerprint(), changed.getFingerprint());
        fixture.environment.jdbc.update("update F_MODULE_INFO set MODULE_CONFIG=? where MODULE_ID='hidden'", "{\"keep\":{\"a\":1}}");
        Assertions.assertEquals(before.getFingerprint(), fixture.manager.getMenuSnapshot("app").getFingerprint());
        fixture.environment.assertCounters(3, 7);
    }

    @Test
    void mixedBatchPreservesUnselectedDataUsesExactIdsAndNativeChildFirstDeletionThenFencesReplay() {
        Fixture fixture = new Fixture();
        fixture.row("existing", "app", "O", "F", null);
        fixture.row("old-parent", "app", "O", "T", null);
        fixture.row("old-child", "app", "O", "F", "old-parent");
        fixture.grant("old-parent"); fixture.grant("old-child"); fixture.grant("existing");
        MenuMutationRequest command = fixture.command();
        command.setCreates(List.of(JSONObject.of("moduleId", "new-child", "moduleName", "Child", "preModuleId", "new-parent"),
                JSONObject.of("moduleId", "new-parent", "moduleName", "Parent", "orderInd", "9007199254740993")));
        command.setUpdates(List.of(JSONObject.of("moduleId", "existing", "pageCode", "page", "moduleName", "Renamed")));
        command.setDeleteModuleIds(List.of("old-parent", "old-child"));
        MenuSnapshot committed = fixture.commit(command, "7");
        Assertions.assertEquals(List.of("existing", "new-child", "new-parent"), committed.getModules().stream().map(ModuleInfo::getModuleId).toList());
        ModuleInfo existing = fixture.dao.getModuleById("existing");
        Assertions.assertEquals("page", existing.getPageCode()); Assertions.assertEquals("F", existing.getIsInToolbar());
        Assertions.assertEquals(JSONObject.parseObject("{\"keep\":{\"a\":1}}"), existing.getModuleConfig());
        Assertions.assertEquals("Preserved description", existing.getModuleDesc()); Assertions.assertEquals("source", existing.getSourceId());
        Assertions.assertEquals("initial-author", existing.getCreator());
        Assertions.assertEquals(9007199254740993L, fixture.dao.getModuleById("new-parent").getOrderInd());
        Assertions.assertEquals("new-child", fixture.dao.getModuleById("new-child").getModuleId());
        Assertions.assertEquals(1, fixture.environment.jdbc.queryForObject("select count(*) from F_ROLE_POWER", Integer.class));
        fixture.environment.assertCounters(4, 7);
        Assertions.assertThrows(ObjectException.class, () -> fixture.commit(command, "7"));
        Assertions.assertEquals(committed.getFingerprint(), fixture.manager.getMenuSnapshot("app").getFingerprint());
        fixture.environment.assertCounters(4, 7);
    }

    @Test
    void noOpKeepsContentAuditAndCountersAndExplicitNullClearsOnlySelectedPageBinding() {
        Fixture fixture = new Fixture(); fixture.row("menu", "app", "O", "F", null);
        fixture.environment.jdbc.update("update F_MODULE_INFO set PAGE_CODE='page' where MODULE_ID='menu'");
        ModuleInfo original = fixture.dao.getModuleById("menu");
        MenuMutationRequest command = fixture.command();
        command.setUpdates(List.of(JSONObject.of("moduleId", "menu", "moduleName", "menu", "orderInd", "5")));
        Assertions.assertEquals(command.getExpectedFingerprint(), fixture.commit(command, "7").getFingerprint());
        Assertions.assertEquals(original.getLastUpdateTime(), fixture.dao.getModuleById("menu").getLastUpdateTime());
        Assertions.assertEquals("initial-author", fixture.dao.getModuleById("menu").getLastUpdator());
        fixture.environment.assertCounters(3, 7);
        command = fixture.command();
        command.setUpdates(List.of(JSONObject.of("moduleId", "menu", "pageCode", null)));
        fixture.commit(command, "7");
        ModuleInfo cleared = fixture.dao.getModuleById("menu");
        Assertions.assertNull(cleared.getPageCode()); Assertions.assertEquals(original.getModuleConfig(), cleared.getModuleConfig());
        Assertions.assertEquals(original.getModuleDesc(), cleared.getModuleDesc());
        fixture.environment.assertCounters(4, 7);
    }

    @Test
    void contentCasRejectsConcurrentSameGenerationChangesAndGateRejectsBadGenerationsBeforeMutation() {
        Fixture fixture = new Fixture(); fixture.row("hidden", "app", "O", "F", null);
        MenuMutationRequest command = fixture.command();
        command.setCreates(List.of(JSONObject.of("moduleId", "new", "moduleName", "New")));
        fixture.environment.jdbc.update("update F_MODULE_INFO set MODULE_DESC='Concurrent edit' where MODULE_ID='hidden'");
        Assertions.assertThrows(ObjectException.class, () -> fixture.commit(command, "7"));
        for (String generation : new String[]{null, "07", "6"}) {
            Assertions.assertThrows(ObjectException.class, () -> fixture.commit(fixture.command(), generation));
        }
        Assertions.assertNull(fixture.dao.getModuleById("new")); fixture.environment.assertCounters(3, 7);
    }

    @Test
    void nativeDependencyFailureAtEndRollsBackPriorCreateUpdateGrantsAndCounters() {
        Fixture fixture = new Fixture(); fixture.row("existing", "app", "O", "F", null);
        fixture.row("blocked", "app", "O", "T", null); fixture.grant("blocked");
        fixture.environment.jdbc.update("insert into F_OPT_API_DRAFT (MODULE_ID) values ('blocked')");
        MenuMutationRequest command = fixture.command();
        command.setCreates(List.of(JSONObject.of("moduleId", "new", "moduleName", "New")));
        command.setUpdates(List.of(JSONObject.of("moduleId", "existing", "moduleName", "Changed")));
        command.setDeleteModuleIds(List.of("blocked"));
        Assertions.assertThrows(ObjectException.class, () -> fixture.commit(command, "7"));
        Assertions.assertNull(fixture.dao.getModuleById("new"));
        Assertions.assertEquals("existing", fixture.dao.getModuleById("existing").getModuleName());
        Assertions.assertNotNull(fixture.dao.getModuleById("blocked"));
        Assertions.assertEquals(1, fixture.environment.jdbc.queryForObject("select count(*) from F_ROLE_POWER", Integer.class));
        Assertions.assertEquals(command.getExpectedFingerprint(), fixture.manager.getMenuSnapshot("app").getFingerprint());
        fixture.environment.assertCounters(3, 7);
    }

    @Test
    void identityTreePageAndPatchValidationCannotChangeOtherApplicationsOrInternalModules() {
        Fixture fixture = new Fixture(); fixture.row("menu", "app", "O", "T", null);
        fixture.row("child", "app", "O", "T", "menu");
        fixture.row("foreign", "other", "O", "T", null);
        fixture.row("common", "app", "C", "T", null); fixture.row("entry", "app", "A", "T", null);
        List<MenuMutationRequest> invalid = new ArrayList<>();
        for (JSONObject patch : List.of(JSONObject.of("moduleId", "foreign", "moduleName", "Taken"),
                JSONObject.of("moduleId", "created", "moduleName", "New", "moduleType", "C"),
                JSONObject.of("moduleId", "created", "moduleName", "New", "applicationId", "other"),
                JSONObject.of("moduleId", "created", "moduleName", "New", "preModuleId", "foreign"),
                JSONObject.of("moduleId", "created", "moduleName", "New", "preModuleId", "common"),
                JSONObject.of("moduleId", "created", "moduleName", "New", "preModuleId", "missing"))) {
            MenuMutationRequest request = fixture.command(); request.setCreates(List.of(patch)); invalid.add(request);
        }
        for (JSONObject patch : List.of(JSONObject.of("moduleId", "foreign", "moduleName", "Changed"),
                JSONObject.of("moduleId", "common", "moduleName", "Changed"),
                JSONObject.of("moduleId", "entry", "moduleName", "Changed"),
                JSONObject.of("moduleId", "menu", "moduleConfig", JSONObject.of("replaced", true)),
                JSONObject.of("moduleId", "menu", "preModuleId", "child"),
                JSONObject.of("moduleId", "menu", "pageCode", "foreign-page"),
                JSONObject.of("moduleId", "menu", "orderInd", "9223372036854775808"),
                JSONObject.of("moduleId", "menu", "orderInd", 1.5))) {
            MenuMutationRequest request = fixture.command(); request.setUpdates(List.of(patch)); invalid.add(request);
        }
        for (String id : List.of("foreign", "common", "entry", "menu")) {
            MenuMutationRequest request = fixture.command(); request.setDeleteModuleIds(List.of(id)); invalid.add(request);
        }
        MenuMutationRequest duplicate = fixture.command();
        duplicate.setUpdates(List.of(JSONObject.of("moduleId", "menu", "moduleName", "Changed")));
        duplicate.setDeleteModuleIds(List.of("menu")); invalid.add(duplicate);
        MenuMutationRequest excessive = fixture.command();
        excessive.setCreates(java.util.stream.IntStream.range(0, 101)
                .mapToObj(index -> JSONObject.of("moduleId", "new" + index, "moduleName", "New")).toList()); invalid.add(excessive);
        for (MenuMutationRequest request : invalid) {
            Assertions.assertThrows(ObjectException.class, () -> fixture.commit(request, "7"));
            Assertions.assertEquals(request.getExpectedFingerprint(), fixture.manager.getMenuSnapshot("app").getFingerprint());
        }
        Assertions.assertEquals("foreign", fixture.dao.getModuleById("foreign").getModuleName());
        fixture.environment.assertCounters(3, 7);
    }

    @Test
    void unselectedLegacyParentIsPreservedButExplicitMovesAndNewDanglingRelationsAreRejected() {
        Fixture fixture = new Fixture(); fixture.row("common", "app", "C", "T", null);
        fixture.row("legacy", "app", "O", "T", "common"); fixture.row("dangling", "app", "O", "F", "old-missing");
        MenuMutationRequest command = fixture.command();
        command.setUpdates(List.of(JSONObject.of("moduleId", "legacy", "moduleName", "Renamed"),
                JSONObject.of("moduleId", "dangling", "moduleName", "Still hidden")));
        fixture.commit(command, "7");
        Assertions.assertEquals("common", fixture.dao.getModuleById("legacy").getPreModuleId());
        Assertions.assertEquals("old-missing", fixture.dao.getModuleById("dangling").getPreModuleId());
        MenuMutationRequest move = fixture.command();
        move.setUpdates(List.of(JSONObject.of("moduleId", "dangling", "preModuleId", "common")));
        Assertions.assertThrows(ObjectException.class, () -> fixture.commit(move, "7"));
        fixture.environment.assertCounters(4, 7);
    }

    @Test
    void readsUseActualActiveApplicationTenantAndDeveloperAuthorityIncludingEmptyCatalogs() {
        Fixture fixture = new Fixture(); MockHttpServletRequest request = new MockHttpServletRequest();
        try (var session = Mockito.mockStatic(SessionDataUtils.class); var security = Mockito.mockStatic(SecurityMetadata.class)) {
            session.when(() -> SessionDataUtils.assertGetSessionUser(request)).thenReturn(fixture.environment.user);
            request.addHeader("X-Top-Unit", "untrusted-tenant");
            MenuSnapshot snapshot = fixture.controller.getMenuSnapshot("app", request);
            Assertions.assertEquals("app", snapshot.getApplicationId()); Assertions.assertTrue(snapshot.getModules().isEmpty());
            security.verify(() -> SecurityMetadata.assertTenantUser("tenant", "author"));
            security.verify(() -> SecurityMetadata.assertAdminOrDeveloper("tenant", "app", "author"));
            security.when(() -> SecurityMetadata.assertAdminOrDeveloper("tenant", "app", "author"))
                    .thenThrow(new ObjectException(ObjectException.DATA_VALIDATE_ERROR, "Synthetic denial"));
            Assertions.assertThrows(ObjectException.class, () -> fixture.controller.getMenuSnapshot("app", request));
            security.reset(); fixture.environment.jdbc.update("update F_APPLICATION_INFO set APP_STATUS='F'");
            Assertions.assertThrows(ObjectException.class, () -> fixture.controller.getMenuSnapshot("app", request));
            security.verifyNoInteractions();
        }
    }

    @Test
    void paddedMenuIdentitiesPersistAndRelateByTheCanonical32CharacterValue() {
        Fixture fixture = new Fixture();
        String parent = "P".repeat(32);
        MenuMutationRequest command = fixture.command();
        command.setCreates(List.of(JSONObject.of("moduleId", " " + parent + " ", "moduleName", "Parent", "applicationId", " app "),
            JSONObject.of("moduleId", " child ", "moduleName", "Child", "preModuleId", " " + parent + " ", "pageCode", " page ")));
        fixture.commit(command, "7");
        Assertions.assertNotNull(fixture.dao.getModuleById(parent));
        ModuleInfo child = fixture.dao.getModuleById("child");
        Assertions.assertEquals(parent, child.getPreModuleId());
        Assertions.assertEquals("page", child.getPageCode());
        command = fixture.command();
        command.setUpdates(List.of(JSONObject.of("moduleId", " child ", "moduleName", "Updated")));
        fixture.commit(command, "7");
        Assertions.assertEquals("Updated", fixture.dao.getModuleById("child").getModuleName());
        command = fixture.command(); command.setDeleteModuleIds(List.of(" " + parent + " ", " child "));
        fixture.commit(command, "7");
        Assertions.assertTrue(fixture.manager.getMenuSnapshot("app").getModules().isEmpty());
    }

    @Test
    void normalizedDuplicateOrOverlongMenuIdsCannotMutateTheSnapshot() {
        Fixture fixture = new Fixture(); fixture.row("menu", "app", "O", "T", null);
        List<MenuMutationRequest> invalid = new ArrayList<>();
        MenuMutationRequest duplicate = fixture.command();
        duplicate.setUpdates(List.of(JSONObject.of("moduleId", " menu ", "moduleName", "Changed")));
        duplicate.setDeleteModuleIds(List.of("menu")); invalid.add(duplicate);
        for (String field : List.of("moduleId", "preModuleId", "pageCode")) {
            MenuMutationRequest command = fixture.command();
            JSONObject create = JSONObject.of("moduleId", "new", "moduleName", "New");
            create.put(field, " " + "X".repeat(33) + " ");
            command.setCreates(List.of(create)); invalid.add(command);
        }
        for (MenuMutationRequest command : invalid) {
            Assertions.assertThrows(ObjectException.class, () -> fixture.commit(command, "7"));
            Assertions.assertEquals(command.getExpectedFingerprint(), fixture.manager.getMenuSnapshot("app").getFingerprint());
        }
        Assertions.assertEquals("menu", fixture.dao.getModuleById("menu").getModuleName());
        fixture.environment.assertCounters(3, 7);
    }

    private static final class Fixture {
        final ProjectWriteGateManagerH2Test.Environment environment = new ProjectWriteGateManagerH2Test.Environment();
        final ModuleInfoDao dao = new ModuleInfoDao();
        final ModuleManagerImpl manager = new ModuleManagerImpl();
        final ModuleController controller;

        Fixture() {
            ProjectWriteGateManagerH2Test.schema(environment.jdbc, ModuleInfo.class);
            for (String table : List.of("F_OPT_API_DRAFT", "F_OPT_API_INFO", "F_FLOW_DEFINE", "F_FLOW_VARIABLE_DEFINE",
                    "F_FLOW_ROLE_DEFINE", "F_FLOW_ORGANIZE_DEFINE", "F_FLOW_STAGE_DEFINE", "F_FLOW_INSTANCE", "F_ROLE_RELEGATE", "F_OPT_DATA_SCOPE")) {
                environment.jdbc.execute("create table " + table + " (MODULE_ID varchar(32))");
            }
            environment.jdbc.execute("create table F_ROLE_POWER (ROLE_CODE varchar(32), OPT_API_ID varchar(32), POWER_TYPE varchar(1), OPT_SCOPE_CODES varchar(2000), LAST_UPDATOR varchar(32), LAST_UPDATE_TIME timestamp)");
            dao.setDataSource(environment.applications.getDataSource());
            RolePowerDao powers = new RolePowerDao(); powers.setDataSource(environment.applications.getDataSource());
            PageDefineManager pages = Mockito.mock(PageDefineManager.class);
            PageDraft page = new PageDraft(); page.setApplicationId("app");
            PageDraft foreignPage = new PageDraft(); foreignPage.setApplicationId("other");
            Mockito.when(pages.getPageDraft("page")).thenReturn(page);
            Mockito.when(pages.getPageDraft("foreign-page")).thenReturn(foreignPage);
            ReflectionTestUtils.setField(manager, "moduleInfoDao", dao);
            ReflectionTestUtils.setField(manager, "rolePowerDao", powers);
            ReflectionTestUtils.setField(manager, "pageDefineManager", pages);
            ReflectionTestUtils.setField(manager, "projectWriteGateManager", environment.gate);
            ApplicationManager applications = Mockito.mock(ApplicationManager.class);
            Mockito.when(applications.getApplicationInfoById(Mockito.anyString())).thenAnswer(
                    call -> environment.applications.getObjectById(call.getArgument(0, String.class)));
            ModuleController target = new ModuleController();
            ReflectionTestUtils.setField(target, "applicationManager", applications);
            ReflectionTestUtils.setField(target, "moduleManager", manager);
            ReflectionTestUtils.setField(target, "projectWriteGateManager", environment.gate);
            ProxyFactory proxy = new ProxyFactory(target); proxy.setProxyTargetClass(true);
            proxy.addAdvice(new TransactionInterceptor(environment.transactions, new AnnotationTransactionAttributeSource()));
            controller = (ModuleController) proxy.getProxy();
        }

        void row(String id, String application, String type, String visible, String parent) {
            environment.jdbc.update("insert into F_MODULE_INFO (MODULE_ID,APPLICATION_ID,MODULE_TYPE,MODULE_NAME,IS_IN_TOOLBAR,PRE_MODULE_ID,ORDER_IND,MODULE_CONFIG,MODULE_DESC,SOURCE_ID,CREATOR,LAST_UPDATOR,CREATE_TIME,LAST_UPDATE_TIME) values (?,?,?,?,?,?,5,?,'Preserved description','source','initial-author','initial-author',TIMESTAMP '2026-01-01 00:00:00',TIMESTAMP '2026-01-01 00:00:00')",
                    id, application, type, id, visible, parent, "{\"keep\":{\"a\":1}}");
        }

        void grant(String id) { environment.jdbc.update("insert into F_ROLE_POWER (ROLE_CODE,OPT_API_ID,POWER_TYPE) values ('role',?,'M')", id); }

        MenuMutationRequest command() {
            MenuMutationRequest request = new MenuMutationRequest();
            request.setExpectedFingerprint(manager.getMenuSnapshot("app").getFingerprint());
            return request;
        }

        MenuSnapshot commit(MenuMutationRequest command, String generation) {
            MockHttpServletRequest request = new MockHttpServletRequest();
            if (generation != null) request.addHeader(ProjectWriteTargetResolver.GENERATION_HEADER, generation);
            try (var session = Mockito.mockStatic(SessionDataUtils.class); var security = Mockito.mockStatic(SecurityMetadata.class)) {
                session.when(() -> SessionDataUtils.assertGetSessionUser(request)).thenReturn(environment.user);
                return controller.mutateMenus("app", command, request);
            }
        }
    }
}
