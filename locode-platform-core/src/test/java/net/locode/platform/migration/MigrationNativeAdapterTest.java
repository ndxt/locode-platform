package net.locode.platform.migration;

import com.alibaba.fastjson2.JSONObject;
import net.locode.platform.application.service.ApplicationResourcesManager;
import net.locode.platform.config.ApplicationProperties;
import net.locode.platform.framework.certification.SecurityMetadata;
import net.locode.platform.framework.dictionary.CodeRepositoryCache;
import net.locode.platform.migration.dto.MigrationObjectType;
import net.locode.platform.migration.service.MigrationNativeAdapter;
import net.locode.platform.migration.service.MigrationPolicy;
import net.locode.platform.resource.dao.DataDictionaryDao;
import net.locode.platform.resource.po.DataDictionary;
import net.locode.platform.resource.service.DictionaryManager;
import net.locode.platform.resource.service.impl.DictionaryManagerImpl;
import net.locode.platform.system.dao.UserInfoDao;
import net.locode.platform.system.dao.UserUnitDao;
import net.locode.platform.system.po.UnitInfo;
import net.locode.platform.system.po.UserInfo;
import net.locode.platform.system.po.UserUnit;
import net.locode.platform.system.service.OrganizeManager;
import net.locode.platform.system.service.RolePowerManager;
import net.locode.platform.system.service.TenantManager;
import net.locode.platform.system.service.impl.UserInfoManagerImpl;
import org.h2.jdbcx.JdbcDataSource;
import org.junit.jupiter.api.Assertions;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.mockito.Mockito;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.datasource.DataSourceTransactionManager;
import org.springframework.test.util.ReflectionTestUtils;
import org.springframework.transaction.support.TransactionTemplate;

import java.util.List;
import java.util.UUID;

/** Real native createUser plus migration adapter in a shared isolated database transaction. */
class MigrationNativeAdapterTest {
    JdbcDataSource ds; JdbcTemplate jdbc; TransactionTemplate tx;
    UserInfoManagerImpl users; UserInfoDao userDao; UserUnitDao relations;
    OrganizeManager organizations; DictionaryManager dictionaries; MigrationNativeAdapter adapter;

    @BeforeEach void prepare() {
        ds = new JdbcDataSource(); ds.setURL("jdbc:h2:mem:" + UUID.randomUUID() + ";DB_CLOSE_DELAY=-1");
        jdbc = new JdbcTemplate(ds); tx = new TransactionTemplate(new DataSourceTransactionManager(ds));
        jdbc.execute("create table native_user(id varchar(30) primary key, status varchar(1), pin varchar(100))");
        jdbc.execute("create table native_relation(id varchar(30), user_id varchar(30), unit_id varchar(30))");
        users = Mockito.spy(new UserInfoManagerImpl()); userDao = Mockito.mock(UserInfoDao.class); relations = Mockito.mock(UserUnitDao.class);
        ReflectionTestUtils.setField(users, "userInfoDao", userDao); ReflectionTestUtils.setField(users, "userUnitDao", relations);
        ReflectionTestUtils.setField(users, "tenantManager", Mockito.mock(TenantManager.class));
        ApplicationProperties properties = new ApplicationProperties(); properties.setApp(new ApplicationProperties.AppConfig());
        properties.getApp().setPswValidityPeriod(90); ReflectionTestUtils.setField(users, "applicationProperties", properties);
        Mockito.doReturn(List.of()).when(users).listUsersByProperties(Mockito.anyMap());
        Mockito.doAnswer(call -> { UserInfo user = call.getArgument(0); user.setUserCode("generated-user");
            jdbc.update("insert into native_user values(?,?,?)", user.getUserCode(), user.getUserStatus(), user.getUserPin()); return null;
        }).when(userDao).saveUserInfo(Mockito.any());
        Mockito.doAnswer(call -> { UserUnit relation = call.getArgument(0); relation.setUserUnitId("generated-relation");
            jdbc.update("insert into native_relation values(?,?,?)", relation.getUserUnitId(), relation.getUserCode(), relation.getUnitCode()); return null;
        }).when(relations).saveNewObject(Mockito.any(UserUnit.class));
        Mockito.doAnswer(call -> { jdbc.update("update native_user set status=? where id=?", call.getArgument(1, String.class), call.getArgument(0, String.class)); return null;
        }).when(users).changeUserStatus(Mockito.anyString(), Mockito.anyString());
        Mockito.when(relations.isInTenant(Mockito.anyString(), Mockito.anyString())).thenAnswer(call ->
                jdbc.queryForObject("select count(*) from native_relation where user_id=?", Integer.class, call.getArgument(1, String.class)) > 0);
        organizations = Mockito.mock(OrganizeManager.class); dictionaries = Mockito.mock(DictionaryManager.class);
        UnitInfo unit = new UnitInfo(); unit.setUnitCode("unit"); unit.setTopUnit(MigrationPolicy.TENANT);
        Mockito.when(organizations.getUnitByCode("unit")).thenReturn(unit);
        Mockito.when(organizations.listUserUnits(Mockito.anyString(), Mockito.anyString())).thenReturn(List.of());
        Mockito.when(dictionaries.listDataDictionaries(Mockito.anyMap())).thenReturn(List.of(new DataDictionary()));
        adapter = new MigrationNativeAdapter(users, organizations, Mockito.mock(RolePowerManager.class), dictionaries,
                relations, Mockito.mock(ApplicationResourcesManager.class), ds);
    }
    JSONObject initial() { return JSONObject.of("unitCode", "unit", "userStation", "ST", "userRank", "RT", "relType", "T", "rankMemo", ""); }
    JSONObject user() { return JSONObject.of("loginName", "migration-test", "userName", "测试人员", "userStatus", "F"); }

    @Test void nativeNewUserHasInitialRelationAndKeepsInactiveStateWithoutImportedPassword() {
        try (var cache = Mockito.mockStatic(CodeRepositoryCache.class); var security = Mockito.mockStatic(SecurityMetadata.class)) {
            String id = tx.execute(status -> adapter.apply(MigrationObjectType.USER, null, user(), "admin", initial()));
            Assertions.assertEquals("generated-user", id);
            Assertions.assertEquals("F", jdbc.queryForObject("select status from native_user", String.class));
            Assertions.assertEquals(1, jdbc.queryForObject("select count(*) from native_relation where user_id='generated-user'", Integer.class));
            Assertions.assertEquals("用户根据email或者phone找回密码", jdbc.queryForObject("select pin from native_user", String.class));
            Mockito.verify(users).createUser(Mockito.any(UserInfo.class), Mockito.any(UserUnit.class));
            cache.verify(() -> CodeRepositoryCache.evictCache("UserInfo", MigrationPolicy.TENANT), Mockito.atLeast(2));
            cache.verify(() -> CodeRepositoryCache.evictCache("UserUnit", MigrationPolicy.TENANT), Mockito.atLeast(2));
        }
    }
    @Test void missingStationRollsBackNativeUserAndInitialRelation() {
        Mockito.when(dictionaries.listDataDictionaries(Mockito.anyMap())).thenReturn(List.of());
        try (var cache = Mockito.mockStatic(CodeRepositoryCache.class)) {
            Assertions.assertThrows(com.centit.support.common.ObjectException.class, () -> tx.execute(status -> adapter.apply(MigrationObjectType.USER, null, user(), "admin", initial())));
            Assertions.assertEquals(0, jdbc.queryForObject("select count(*) from native_user", Integer.class));
            Assertions.assertEquals(0, jdbc.queryForObject("select count(*) from native_relation", Integer.class));
        }
    }
    @Test void crossTenantInitialUnitRollsBackNativeUser() {
        UnitInfo wrong = new UnitInfo(); wrong.setTopUnit("other-tenant");
        Mockito.when(organizations.getUnitByCode("unit")).thenReturn(wrong);
        try (var cache = Mockito.mockStatic(CodeRepositoryCache.class)) {
            Assertions.assertThrows(com.centit.support.common.ObjectException.class, () -> tx.execute(status -> adapter.apply(MigrationObjectType.USER, null, user(), "admin", initial())));
            Assertions.assertEquals(0, jdbc.queryForObject("select count(*) from native_user", Integer.class));
        }
    }
    @Test void dictionaryUpsertPreservesUnmentionedItemsAndRefreshesOnlyAfterCommit() {
        DictionaryManagerImpl manager = new DictionaryManagerImpl(); DataDictionaryDao dao = Mockito.mock(DataDictionaryDao.class);
        ReflectionTestUtils.setField(manager, "dataDictionaryDao", dao);
        DataDictionary item = new DataDictionary(); item.setCatalogCode("catalog"); item.setDataCode("one");
        try (var cache = Mockito.mockStatic(CodeRepositoryCache.class)) {
            tx.execute(status -> { manager.upsertDataDictionary(item); cache.verifyNoInteractions(); return null; });
            Mockito.verify(dao).getDataDictionary("catalog", "one"); Mockito.verify(dao).saveNewObject(item);
            Mockito.verifyNoMoreInteractions(dao);
            cache.verify(() -> CodeRepositoryCache.evictCache("DataDictionary", "catalog"));
        }
    }
    @Test void organizationReaderSuppliesMutableNativeFilter() {
        Mockito.when(organizations.listUnitInfosByParams(Mockito.anyString(), Mockito.anyMap())).thenAnswer(call -> {
            java.util.Map<String,Object> filter = call.getArgument(1); filter.put("topUnit", call.getArgument(0)); return List.of();
        });
        Assertions.assertTrue(adapter.read(MigrationObjectType.UNIT).isEmpty());
    }
}
