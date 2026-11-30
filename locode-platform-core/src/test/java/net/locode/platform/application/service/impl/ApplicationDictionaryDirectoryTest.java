package net.locode.platform.application.service.impl;

import com.alibaba.fastjson2.JSONArray;
import com.centit.support.common.ObjectException;
import com.centit.support.database.utils.PageDesc;
import net.locode.platform.application.dao.ApplicationInfoDao;
import net.locode.platform.application.po.ApplicationInfo;
import net.locode.platform.framework.certification.SecurityMetadata;
import net.locode.platform.framework.common.ResponseData;
import net.locode.platform.resource.dao.DataCatalogDao;
import org.junit.jupiter.api.Assertions;
import org.junit.jupiter.api.Test;
import org.mockito.Mockito;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.datasource.SingleConnectionDataSource;
import org.springframework.test.util.ReflectionTestUtils;

import java.util.List;
import java.util.Set;
import java.util.UUID;

class ApplicationDictionaryDirectoryTest {
    private final ApplicationInfoDao applications = Mockito.mock(ApplicationInfoDao.class);
    private final ApplicationManagerImpl manager = new ApplicationManagerImpl();
    private final ApplicationInfo app = new ApplicationInfo();

    ApplicationDictionaryDirectoryTest() {
        app.setApplicationId("app");
        app.setTopUnit("tenant");
        app.setAppStatus("T");
        Mockito.when(applications.getObjectExcludeLazyById("app")).thenReturn(app);
        ReflectionTestUtils.setField(manager, "applicationInfoDao", applications);
    }

    @Test
    void memberOnlySeesCurrentAssociationsForLocalAndSharedCatalogs() {
        SingleConnectionDataSource database = new SingleConnectionDataSource(
                "jdbc:h2:mem:dict_" + UUID.randomUUID(), "sa", "", true);
        try (var auth = Mockito.mockStatic(SecurityMetadata.class)) {
            auth.when(() -> SecurityMetadata.isTenantUser("tenant", "member")).thenReturn(true);
            JdbcTemplate jdbc = new JdbcTemplate(database);
            jdbc.execute("create table f_data_catalog(catalog_code varchar primary key, catalog_name varchar, "
                    + "catalog_style varchar, catalog_type varchar, catalog_desc varchar, field_desc varchar, "
                    + "last_update_time timestamp, create_time timestamp, opt_type varchar, need_cache varchar, "
                    + "creator varchar, last_updator varchar, top_unit varchar)");
            jdbc.execute("create table f_application_resources(application_id varchar, resource_id varchar, "
                    + "resource_type varchar, association_type varchar, top_unit varchar)");
            jdbc.update("insert into f_data_catalog(catalog_code,top_unit) values "
                    + "('local','tenant'),('shared','system'),('foreign','other'),"
                    + "('otherApp','tenant'),('wrongType','tenant'),('wrongTenant','tenant')");
            jdbc.update("insert into f_application_resources values "
                    + "('app','local','2','W','tenant'),('app','shared','2','R','tenant'),"
                    + "('app','foreign','2','W','tenant'),('other-app','otherApp','2','W','tenant'),"
                    + "('app','wrongType','1','W','tenant'),('app','wrongTenant','2','R','other')");
            DataCatalogDao dao = new DataCatalogDao();
            dao.setDataSource(database);
            ReflectionTestUtils.setField(manager, "dataCatalogDao", dao);
            PageDesc page = new PageDesc();
            JSONArray rows = manager.listApplicationDataCatalogs("app", "member", true, page);
            Assertions.assertEquals(2, rows.size());
            Assertions.assertEquals(Set.of("local", "shared"), Set.of(
                    rows.getJSONObject(0).getString("catalogCode"), rows.getJSONObject(1).getString("catalogCode")));
            Assertions.assertEquals(2, page.getTotalRows());
            jdbc.update("delete from f_application_resources where application_id='app' and resource_id='local'");
            rows = manager.listApplicationDataCatalogs("app", "member", true, new PageDesc());
            Assertions.assertEquals(1, rows.size());
            Assertions.assertEquals("shared", rows.getJSONObject(0).getString("catalogCode"));
            Assertions.assertEquals("R", rows.getJSONObject(0).getString("associationType"));
            auth.verify(() -> SecurityMetadata.assertAdminOrDeveloper("tenant", "app", "member"), Mockito.never());
            app.setAppStatus("F");
            for (boolean userSession : List.of(true, false)) {
                Assertions.assertEquals(1, manager.listApplicationDataCatalogs(
                        "app", "developer", userSession, new PageDesc()).size());
            }
            auth.verify(() -> SecurityMetadata.assertAdminOrDeveloper("tenant", "app", "developer"), Mockito.times(2));
        } finally {
            database.destroy();
        }
    }

    @Test
    void patInactiveApplicationAndNonMembersRequireExistingDeveloperAuthorization() {
        try (var auth = Mockito.mockStatic(SecurityMetadata.class)) {
            auth.when(() -> SecurityMetadata.isTenantUser("tenant", "member")).thenReturn(true);
            for (String user : List.of("member", "outsider")) {
                auth.when(() -> SecurityMetadata.assertAdminOrDeveloper("tenant", "app", user))
                        .thenThrow(new ObjectException(ResponseData.ERROR_FORBIDDEN, "denied"));
            }
            Assertions.assertEquals(ResponseData.ERROR_FORBIDDEN, Assertions.assertThrows(ObjectException.class,
                    () -> manager.listApplicationDataCatalogs("app", "member", false, new PageDesc())).getExceptionCode());
            Assertions.assertEquals(ResponseData.ERROR_FORBIDDEN, Assertions.assertThrows(ObjectException.class,
                    () -> manager.listApplicationDataCatalogs("app", "outsider", true, new PageDesc())).getExceptionCode());
            app.setAppStatus("F");
            Assertions.assertEquals(ResponseData.ERROR_FORBIDDEN, Assertions.assertThrows(ObjectException.class,
                    () -> manager.listApplicationDataCatalogs("app", "member", true, new PageDesc())).getExceptionCode());
            auth.verify(() -> SecurityMetadata.assertAdminOrDeveloper("tenant", "app", "member"), Mockito.times(2));
            auth.verify(() -> SecurityMetadata.assertAdminOrDeveloper("tenant", "app", "outsider"));
        }
    }
}
